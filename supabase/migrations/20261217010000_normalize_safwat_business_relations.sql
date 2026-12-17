-- Safwat normalized backend, 2026-12-17.
-- One source table for each independent business entity; no client/agency lookup
-- tables because the export provides no independent client/agency master records.
-- No additional visa-document metadata table: storage.objects + the visa record
-- are authoritative. Legacy fields remain verbatim in data JSONB.
begin;

create table public.recruitment_cases (
  row_no integer primary key check (row_no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  case_id text generated always as (data ->> 'id') stored,
  client text generated always as (data ->> 'client') stored,
  constraint recruitment_case_identity check (
    nullif(data ->> 'id', '') is not null and nullif(data ->> 'client', '') is not null)
);
create index recruitment_cases_client_case_idx on public.recruitment_cases (client, case_id);

create table public.visa_records (
  row_no integer primary key check (row_no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  visa_id text generated always as (data ->> 'id') stored,
  client text generated always as (data ->> 'client') stored,
  linked_case_row_no integer references public.recruitment_cases(row_no) on delete set null,
  constraint visa_identity check (
    nullif(data ->> 'id', '') is not null and nullif(data ->> 'client', '') is not null)
);
create unique index visa_records_client_id_idx on public.visa_records(client, visa_id);
create unique index visa_records_verified_link_idx
  on public.visa_records(linked_case_row_no) where linked_case_row_no is not null;

create table public.campaigns (
  row_no integer primary key check (row_no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  campaign_id text generated always as (data ->> 'id') stored,
  client text generated always as (data ->> 'client') stored,
  constraint campaign_identity check (nullif(data ->> 'id', '') is not null)
);
create unique index campaigns_campaign_id_idx on public.campaigns(campaign_id);

create table public.ceo_cases (
  row_no integer primary key check (row_no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  ceo_case_id text generated always as (data ->> 'id') stored,
  client text generated always as (data ->> 'client') stored,
  constraint ceo_case_identity check (nullif(data ->> 'id', '') is not null)
);
create unique index ceo_cases_case_id_idx on public.ceo_cases(ceo_case_id);

create table public.audit_events (
  row_no integer primary key check (row_no > 0),
  data jsonb not null check (jsonb_typeof(data) = 'object'),
  event_id text generated always as (data ->> 'id') stored
);
create index audit_events_event_id_idx on public.audit_events(event_id);

create table public.workspace_state (
  id smallint primary key default 1 check (id = 1),
  revision bigint not null default 1 check (revision > 0),
  meta jsonb not null check (jsonb_typeof(meta) = 'object' and not (meta ? 'audit')),
  custom_stages jsonb not null default '[]'::jsonb check (jsonb_typeof(custom_stages) = 'array'),
  updated_at timestamptz not null default now()
);

alter table public.staff_profiles add column client_scopes text[] default null;
comment on column public.staff_profiles.client_scopes is
  'NULL = authorized internal staff can access all clients; non-NULL restricts clients.';

insert into public.recruitment_cases(row_no,data)
select ord::integer,value from public.workspace_snapshots s,
  lateral jsonb_array_elements(s.payload->'recruitmentCases') with ordinality x(value,ord)
where s.workspace_key='main';

insert into public.visa_records(row_no,data)
select ord::integer,value from public.workspace_snapshots s,
  lateral jsonb_array_elements(s.payload->'visaRecords') with ordinality x(value,ord)
where s.workspace_key='main';

insert into public.campaigns(row_no,data)
select ord::integer,value from public.workspace_snapshots s,
  lateral jsonb_array_elements(s.payload->'campaigns') with ordinality x(value,ord)
where s.workspace_key='main';

insert into public.ceo_cases(row_no,data)
select ord::integer,value from public.workspace_snapshots s,
  lateral jsonb_array_elements(s.payload->'ceoCases') with ordinality x(value,ord)
where s.workspace_key='main';

insert into public.audit_events(row_no,data)
select ord::integer,value from public.workspace_snapshots s,
  lateral jsonb_array_elements(s.payload->'meta'->'audit') with ordinality x(value,ord)
where s.workspace_key='main';

insert into public.workspace_state(id,revision,meta,custom_stages)
select 1,s.revision,s.payload->'meta' - 'audit',s.payload->'customStages'
from public.workspace_snapshots s where s.workspace_key='main';

-- Materialize only unambiguous, explicitly reciprocal, same-client links.
-- Unmatched or conflicting historic string references remain in JSON verbatim.
with verified as (
 select v.row_no as visa_row, min(c.row_no) as case_row, count(*) as matches
 from public.visa_records v
 join public.recruitment_cases c
   on c.client=v.client and c.case_id=v.data->>'linkedRecruitmentCaseId'
   and c.data->>'linkedVisaId'=v.visa_id
 where nullif(v.data->>'linkedRecruitmentCaseId','') is not null
 group by v.row_no
)
update public.visa_records v set linked_case_row_no=p.case_row
from verified p where v.row_no=p.visa_row and p.matches=1;

-- Verify all keys, values, array ordering, audit history and legacy metadata.
-- Abort the *whole transaction* if normalized roundtrip is not exactly equal.
do $$
declare original jsonb;
declare restored jsonb;
declare verified_links integer;
begin
 select payload into original from public.workspace_snapshots where workspace_key='main';
 if original is null then raise exception 'No source workspace snapshot'; end if;
 select jsonb_build_object(
  'recruitmentCases',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.recruitment_cases),
  'visaRecords',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.visa_records),
  'campaigns',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.campaigns),
  'ceoCases',(select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.ceo_cases),
  'customStages',(select custom_stages from public.workspace_state where id=1),
  'meta',(select meta || jsonb_build_object('audit',
     (select coalesce(jsonb_agg(data order by row_no),'[]'::jsonb) from public.audit_events))
     from public.workspace_state where id=1)
 ) into restored;
 if original is distinct from restored then
   raise exception 'Lossless source-to-relational parity check failed';
 end if;
 select count(*) into verified_links from public.visa_records where linked_case_row_no is not null;
 if verified_links <> 1216 then raise exception 'Verified link count mismatch: %',verified_links; end if;
end $$;

-- Remove the obsolete snapshot: only the normalized tables own data.
drop table public.workspace_snapshots;

-- Policies are deny-by-default and use verified, approved staff profiles.
create schema if not exists safwat_private;
revoke all on schema safwat_private from public;
grant usage on schema safwat_private to authenticated;

create or replace function safwat_private.authorized(operation text, requested_client text default null)
returns boolean language sql stable security definer set search_path=''
as $f$
 select exists (
  select 1 from public.staff_profiles p
  join auth.users u on u.id=p.user_id
  where p.user_id=(select auth.uid())
    and u.email_confirmed_at is not null
    and p.approval_status='approved' and p.disabled=false
    and (case operation
      when 'read' then p.role in ('viewer','editor','admin')
      when 'edit' then p.role in ('editor','admin')
      when 'admin' then p.role='admin'
      else false end)
    and (requested_client is null or p.client_scopes is null
         or requested_client=any(p.client_scopes))
 );
$f$;
revoke all on function safwat_private.authorized(text,text) from public, anon;
grant execute on function safwat_private.authorized(text,text) to authenticated;

alter table public.recruitment_cases enable row level security;
alter table public.visa_records enable row level security;
alter table public.campaigns enable row level security;
alter table public.ceo_cases enable row level security;
alter table public.audit_events enable row level security;
alter table public.workspace_state enable row level security;

create policy "read assigned recruitment cases" on public.recruitment_cases
for select to authenticated using ((select safwat_private.authorized('read',client)));
create policy "read assigned visas" on public.visa_records
for select to authenticated using ((select safwat_private.authorized('read',client)));
create policy "read assigned campaigns" on public.campaigns
for select to authenticated using ((select safwat_private.authorized('read',client)));
create policy "read assigned CEO cases" on public.ceo_cases
for select to authenticated using ((select safwat_private.authorized('read',client)));
create policy "admin read audit" on public.audit_events
for select to authenticated using ((select safwat_private.authorized('admin')));
create policy "read approved workspace state" on public.workspace_state
for select to authenticated using ((select safwat_private.authorized('read')));
create policy "read own profile or admin" on public.staff_profiles
for select to authenticated
using (user_id=(select auth.uid()) or (select safwat_private.authorized('admin')));
create policy "admin updates staff access" on public.staff_profiles
for update to authenticated
using ((select safwat_private.authorized('admin')))
with check ((select safwat_private.authorized('admin')));
-- No direct editing policies on operational tables or audit until atomic CAS
-- persistence and authenticated security tests are implemented.
revoke all on public.recruitment_cases,public.visa_records,public.campaigns,
 public.ceo_cases,public.audit_events,public.workspace_state,public.staff_profiles
 from anon, authenticated;
grant select on public.recruitment_cases,public.visa_records,public.campaigns,
 public.ceo_cases,public.audit_events,public.workspace_state,public.staff_profiles
 to authenticated;
grant update(role,approval_status,disabled,client_scopes,display_name)
 on public.staff_profiles to authenticated;

-- Signup creates a pending, least-privilege profile, never a self-approved one.
create or replace function safwat_private.create_pending_staff_profile()
returns trigger language plpgsql security definer set search_path=''
as $f$
begin
 insert into public.staff_profiles(user_id,email,display_name,role,approval_status,disabled)
 values(new.id,coalesce(new.email,''),nullif(new.raw_user_meta_data->>'full_name',''),
  'viewer','pending',false)
 on conflict (user_id) do nothing;
 return new;
end;
$f$;
revoke all on function safwat_private.create_pending_staff_profile() from public, anon, authenticated;
drop trigger if exists safwat_new_user on auth.users;
create trigger safwat_new_user after insert on auth.users
for each row execute function safwat_private.create_pending_staff_profile();

commit;