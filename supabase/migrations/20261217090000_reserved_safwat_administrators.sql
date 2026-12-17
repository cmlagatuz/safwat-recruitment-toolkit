-- Safwat initial administrator activation and least-privilege role management.
-- The two authorized emails are *reserved roles*, NOT fake auth.users.
-- Only Supabase-verified email confirmation (NULL -> non-NULL on auth.users)
-- activates either account. A directly pre-confirmed insert is left pending.
-- Do not switch production login until the Supabase Auth confirmation setting
-- has been verified ON and real staff have completed email verification.
begin;

alter table public.staff_profiles drop constraint staff_profiles_role_check;
alter table public.staff_profiles add constraint staff_profiles_role_check
 check (role in ('viewer','editor','admin','super_admin'));

alter table public.staff_profiles add constraint safwat_super_admin_identity_check
 check (role <> 'super_admin' or (
  lower(btrim(email))='c.lagatuz@safwahr.com'
  and approval_status='approved'
  and disabled=false
  and client_scopes is null
 ));
create unique index if not exists staff_profiles_single_super_admin_idx
 on public.staff_profiles(role) where role='super_admin';

-- Remove the earlier direct-UPDATE policy and every browser UPDATE privilege;
-- all role, approval, scope and disable changes must use audited, checked RPC.
drop policy if exists "admin updates staff access" on public.staff_profiles;
revoke update (role,approval_status,disabled,client_scopes,display_name)
 on public.staff_profiles from authenticated;

create or replace function safwat_private.authorized(
 operation text, requested_client text default null)
returns boolean language sql stable security definer set search_path=''
as $f$
 select exists (
  select 1 from public.staff_profiles p
  join auth.users u on u.id=p.user_id
  where p.user_id=(select auth.uid())
    and u.email_confirmed_at is not null
    and lower(btrim(u.email))=lower(btrim(p.email))
    and p.approval_status='approved'
    and p.disabled=false
    and (case operation
      when 'read' then p.role in ('viewer','editor','admin','super_admin')
      when 'edit' then p.role in ('editor','admin','super_admin')
      when 'admin' then p.role in ('admin','super_admin')
      when 'super_admin' then p.role='super_admin'
        and lower(btrim(u.email))='c.lagatuz@safwahr.com'
      else false end)
    and (requested_client is null
      or p.client_scopes is null or requested_client=any(p.client_scopes))
 );
$f$;
revoke all on function safwat_private.authorized(text,text) from public,anon;
grant execute on function safwat_private.authorized(text,text) to authenticated;

-- Every signup initially receives pending viewer privileges. A reserved
-- administrator identity is assigned ONLY upon an email-confirmation UPDATE.
create or replace function safwat_private.create_pending_staff_profile()
returns trigger language plpgsql security definer set search_path=''
as $f$
begin
 insert into public.staff_profiles
  (user_id,email,display_name,role,approval_status,disabled)
 values (new.id,coalesce(new.email,''),
    nullif(new.raw_user_meta_data->>'full_name',''),
    'viewer','pending',false)
 on conflict (user_id) do nothing;
 return new;
end;
$f$;
revoke all on function safwat_private.create_pending_staff_profile()
 from public,anon,authenticated;

create or replace function safwat_private.activate_reserved_admin_after_confirmation()
returns trigger language plpgsql security definer set search_path=''
as $f$
declare verified_email text;
begin
 if old.email_confirmed_at is not null or new.email_confirmed_at is null then
   return new;
 end if;
 verified_email=lower(btrim(coalesce(new.email,'')));
 if verified_email='c.lagatuz@safwahr.com' then
   update public.staff_profiles
   set role='super_admin',approval_status='approved',
       disabled=false,client_scopes=null
   where user_id=new.id and lower(btrim(email))=verified_email
     and role='viewer' and approval_status='pending';
 elsif verified_email='b.cruz@safwahr.com' then
   update public.staff_profiles
   set role='admin',approval_status='approved',
       disabled=false,client_scopes=null
   where user_id=new.id and lower(btrim(email))=verified_email
     and role='viewer' and approval_status='pending';
 end if;
 return new;
end;
$f$;
revoke all on function safwat_private.activate_reserved_admin_after_confirmation()
 from public,anon,authenticated;
drop trigger if exists safwat_reserved_staff_on_confirm on auth.users;
create trigger safwat_reserved_staff_on_confirm
after update of email_confirmed_at on auth.users
for each row
when (old.email_confirmed_at is null and new.email_confirmed_at is not null)
execute function safwat_private.activate_reserved_admin_after_confirmation();

-- Audited management entry point. Super Administrator manages all non-owner
-- accounts; administrators manage only viewer/editor accounts, not themselves,
-- any admin, or the owner. Neither can grant another super_admin from the UI.
create or replace function safwat_private.manage_staff(
 p_user_id uuid, p_changes jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $f$
declare actor_id uuid;
declare actor_role text;
declare actor_email text;
declare target_record public.staff_profiles%rowtype;
declare next_role text;
declare next_status text;
declare next_disabled boolean;
declare next_scopes text[];
declare next_name text;
declare event_no integer;
declare result jsonb;
begin
 if not safwat_private.authorized('admin',null) then
   raise exception 'Approved administrator access required'
     using errcode='42501';
 end if;
 actor_id=(select auth.uid());
 select role,email into actor_role,actor_email from public.staff_profiles
 where user_id=actor_id and client_scopes is null;
 if actor_role not in ('admin','super_admin') then
   raise exception 'Unrestricted administrator required' using errcode='42501';
 end if;
 if p_user_id is null or p_changes is null or jsonb_typeof(p_changes)<>'object'
     or p_changes='{}'::jsonb
     or exists(select 1 from jsonb_object_keys(p_changes) x(key)
       where x.key not in ('role','approval_status','disabled','client_scopes','display_name'))
 then
   raise exception 'Invalid staff settings change' using errcode='22023';
 end if;
 select * into target_record from public.staff_profiles
 where user_id=p_user_id for update;
 if not found then raise exception 'Staff profile does not exist' using errcode='P0002'; end if;
 if p_user_id=actor_id and p_changes ?| array['role','approval_status','disabled','client_scopes'] then
   raise exception 'Administrators cannot change their own access' using errcode='42501';
 end if;
 if target_record.role='super_admin'
     and (actor_id<>p_user_id or p_changes ?| array['role','approval_status','disabled','client_scopes']) then
   raise exception 'Super Administrator account is protected' using errcode='42501';
 end if;
 if actor_role='admin' and (target_record.role='admin'
     or p_changes->>'role' in ('admin','super_admin')) then
   raise exception 'Only the Super Administrator manages administrators'
     using errcode='42501';
 end if;
 next_role=case when p_changes ? 'role' then p_changes->>'role'
      else target_record.role end;
 next_status=case when p_changes ? 'approval_status' then p_changes->>'approval_status'
      else target_record.approval_status end;
 next_disabled=case when p_changes ? 'disabled' then
   case when jsonb_typeof(p_changes->'disabled')='boolean'
     then (p_changes->>'disabled')::boolean
     else null end
   else target_record.disabled end;
 next_name=case when p_changes ? 'display_name' then p_changes->>'display_name'
     else target_record.display_name end;
 next_scopes=target_record.client_scopes;
 if p_changes ? 'client_scopes' then
   if jsonb_typeof(p_changes->'client_scopes')='null' then
     next_scopes=null;
   elsif jsonb_typeof(p_changes->'client_scopes')='array'
     and jsonb_array_length(p_changes->'client_scopes') between 1 and 50
     and not exists(select 1 from jsonb_array_elements(p_changes->'client_scopes') s(value)
       where jsonb_typeof(s.value)<>'string'
         or length(btrim(s.value #>> '{}')) not between 1 and 120)
   then
      select array_agg(distinct btrim(s.value #>> '{}') order by btrim(s.value #>> '{}'))
        into next_scopes
        from jsonb_array_elements(p_changes->'client_scopes') s(value);
   else
     raise exception 'Client permissions must be a list or unrestricted'
       using errcode='22023';
   end if;
 end if;
 if next_role not in ('viewer','editor','admin','super_admin')
   or next_role='super_admin' and target_record.role<>'super_admin'
   or next_role='admin' and actor_role<>'super_admin'
   or next_status not in ('pending','approved','rejected')
   or next_disabled is null
   or length(coalesce(next_name,''))>120
 then
   raise exception 'Unauthorized or invalid role/settings values'
     using errcode='42501';
 end if;
 if target_record.role='super_admin' and next_role<>'super_admin' then
   raise exception 'Super Administrator cannot be demoted' using errcode='42501';
 end if;
 update public.staff_profiles set
 role=next_role,approval_status=next_status,
 disabled=next_disabled,client_scopes=next_scopes,display_name=next_name
 where user_id=p_user_id;
 -- Serialize audit ordinal assignment. Reuse the single existing audit table.
 perform pg_catalog.pg_advisory_xact_lock(468921,17);
 select coalesce(max(row_no),0)+1 into event_no from public.audit_events;
 insert into public.audit_events(row_no,data) values(event_no,
    jsonb_build_object('id',gen_random_uuid()::text,
      'action','staff-access-update',
      'entity','staffProfile',
      'entityId',p_user_id::text,
      'actor',actor_email,
      'at',to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'previousRole',target_record.role,'newRole',next_role,
      'previousApproval',target_record.approval_status,
      'newApproval',next_status,'disabled',next_disabled,
      'clientScopes',to_jsonb(next_scopes))
 );
 update public.workspace_state set revision=revision+1,updated_at=now() where id=1;
 result=jsonb_build_object('user_id',p_user_id,'email',target_record.email,
    'role',next_role,'approval_status',next_status,
    'disabled',next_disabled,'client_scopes',to_jsonb(next_scopes),
    'display_name',next_name);
 return result;
end;
$f$;
revoke all on function safwat_private.manage_staff(uuid,jsonb)
 from public,anon;
grant execute on function safwat_private.manage_staff(uuid,jsonb)
 to authenticated;

create or replace function public.safwat_manage_staff(
 p_user_id uuid, p_changes jsonb)
returns jsonb language sql volatile security invoker set search_path=''
as $f$
 select safwat_private.manage_staff(p_user_id,p_changes);
$f$;
revoke all on function public.safwat_manage_staff(uuid,jsonb) from public,anon;
grant execute on function public.safwat_manage_staff(uuid,jsonb) to authenticated;

commit;