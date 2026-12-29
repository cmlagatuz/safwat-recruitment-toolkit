-- No stored reporting copy. All report inputs are RLS-filtered under the caller.
create function public.safwat_project_d(spec jsonb)
returns jsonb language plpgsql stable security invoker set search_path='' as $report$
declare
 today date:=(current_timestamp at time zone 'Asia/Riyadh')::date;
 since_day date:=(spec->>'from')::date; until_day date:=(spec->>'to')::date;
 filters jsonb:=coalesce(spec->'filters','{}'); dim text:=coalesce(spec->>'dimension','stage');
 drill text:=spec->>'drill'; start_at int:=greatest(0,coalesce((spec->>'offset')::int,0));
 rev bigint; result jsonb; mode text:=spec->>'mode';
begin
 if not coalesce(safwat_private.authorized('read',null),false) then
   raise exception 'Approved staff only' using errcode='42501';
 end if;
 if dim not in ('stage','nationality','agency','position','client','gender','recruitmentType') or
   jsonb_typeof(filters)<>'object' or pg_column_size(spec)>16384 then raise exception 'Invalid scope'; end if;
 select revision into strict rev from public.workspace_state where id=1;
 if mode in ('cases','campaigns') then
   with rows as (
     select row_no,data from public.ceo_cases where mode='cases'
     union all select row_no,data from public.campaigns where mode='campaigns'
   ), matching as (
     select * from rows where strpos(lower(data::text),lower(trim(coalesce(spec->>'search',''))))>0
   ) select jsonb_build_object('total',(select count(*) from matching),
     'rows',coalesce((select jsonb_agg(jsonb_build_object('rowNo',row_no,'record',data))
       from (select * from matching order by row_no desc limit 25 offset start_at) r),'[]')) into result;
 elsif mode='slots' then
   if not coalesce(safwat_private.authorized('edit',null),false) then raise insufficient_privilege;end if;
   with slots as (
     select v.row_no, v.data from public.visa_records v join public.recruitment_cases c on c.client=v.client
       where c.row_no=(spec->>'caseRow')::int and c.case_id=spec->>'caseId' and nullif(trim(c.client),'') is not null
       and v.data->>'statusVisa' in ('UNUSED','ALLOCATED') and v.linked_case_row_no is null
       and nullif(v.data->>'linkedRecruitmentCaseId','') is null and nullif(v.data->>'visaCopyStoragePath','') is null
       and nullif(trim(v.data->>'passport'),'') is null and nullif(trim(v.data->>'fullName'),'') is null
       and (nullif(trim(v.data->>'expirationDate'),'') is null or safwat_private.report_day(v.data->>'expirationDate')>=today)
       and not exists(select from public.recruitment_cases r where r.data->>'linkedVisaId'=v.visa_id)
       and strpos(lower(concat_ws(' ',v.visa_id,v.data->>'nationality',v.data->>'visaDocumentNumber',v.data->>'visaCategory')),
         lower(trim(coalesce(spec->>'search',''))))>0
   ) select jsonb_build_object('total',(select count(*) from slots),'rows',coalesce((select jsonb_agg(jsonb_build_object(
       'visaRow',row_no,'visaId',data->>'id','visaCreated',data->>'createdAt','nationality',data->>'nationality',
       'category',data->>'visaCategory','document',data->>'visaDocumentNumber','expiry',data->>'expirationDate',
       'status',data->>'statusVisa')) from (select * from slots order by row_no limit 25 offset start_at) r),'[]')) into result;
 elsif mode='pairs' then
   -- Only propose exact one-to-one same-client matches. The write path
   -- rechecks identities, version and reciprocal links under the revision lock.
   if not coalesce(safwat_private.authorized('edit',null),false) then raise insufficient_privilege;end if;
   with c as (
     select row_no,client,data,case_id,upper(trim(data->>'passport')) pass,
       count(*) over(partition by client,upper(trim(data->>'passport'))) n,count(*) over(partition by case_id) ids
     from public.recruitment_cases
   ),v as (
     select row_no,client,data,visa_id,linked_case_row_no,upper(trim(data->>'passport')) pass,
       count(*) over(partition by client,upper(trim(data->>'passport'))) n,count(*) over(partition by visa_id) ids
     from public.visa_records
   ), pairs as (
     select c.row_no, jsonb_build_object('caseRow',c.row_no,'visaRow',v.row_no,'caseId',c.case_id,'visaId',v.visa_id,
       'caseCreated',c.data->>'createdAt','visaCreated',v.data->>'createdAt','profileId',c.data->>'candidateProfileId',
       'client',c.client,'passport',c.pass,'name',c.data->>'name','fullName',v.data->>'fullName') pair
     from c join v on c.client=v.client and c.pass=v.pass where c.pass ~ '^[A-Z0-9]{5,20}$' and c.pass ~ '[0-9]'
       and nullif(trim(c.client),'') is not null and c.n=1 and v.n=1 and c.ids=1 and v.ids=1
       and v.linked_case_row_no is null and nullif(v.data->>'visaCopyStoragePath','') is null
       and nullif(v.data->>'linkedRecruitmentCaseId','') is null and nullif(c.data->>'linkedVisaId','') is null
       and upper(v.data->>'statusVisa') not in ('CANCELLED','EXPIRED')
   ) select jsonb_build_object('total',(select count(*) from pairs),
       'rows',coalesce((select jsonb_agg(pair) from (select pair from pairs order by row_no limit 25 offset start_at) z),'[]')) into result;
 else
   with source as materialized (
     select 'case' kind,row_no,data d from public.recruitment_cases
     union all select 'visa',row_no,data from public.visa_records
   ), tagged as materialized (
     select *,coalesce(nullif(btrim(d->>'client'),''),'(Unspecified)') cl,
       case when upper(d->>'client') like '%AMERICANA%' then 'AMERICANA'
         when upper(d->>'client') ~ 'ON[ -]DEMAND|SAFWAHR|SAFWA HR' then 'ONDEMAND' else 'OTHER' end project,
       coalesce(nullif(trim(d->>dim),''),'(Unspecified)') label,
       upper(trim(coalesce(d->>'stage',''))) stage, upper(trim(coalesce(d->>'statusVisa',''))) status,
       safwat_private.report_day(d->>'expirationDate') expiry,
       coalesce(safwat_private.report_day(d->>'dateWorkStarted'),safwat_private.report_day(d->>'dateArrivalKsa'),
         safwat_private.report_day(d->>'requestDate'),safwat_private.report_day(d->>'createdAt'),safwat_private.report_day(d->>'updatedAt')) dt,
       coalesce(safwat_private.report_day(d->>'updatedAt'),safwat_private.report_day(d->>'requestDate')) touched,
       coalesce(safwat_private.report_day(d->>'dateWorkStarted')<=today,false) started,
       coalesce(safwat_private.report_day(d->>'dateArrivalKsa')<=today,false) arrived
     from source
   ), scoped as materialized (
     select *,kind='case' and (since_day is null or dt>=since_day) and (until_day is null or dt<until_day) cohort,
       (stage='DEPLOYED' or started) deployed,
       stage in ('WITHDRAWN/BACKOUT','UNFIT','REJECTED','CANCELLED','AWOL','TERMINATED','END OF SERVICE','UNRESPONSIVE','WITHDRAWN','WITHDRAWED APPLICATION','BACKOUT','CANCELED') closed,
       kind='visa' and status in ('UNUSED','ALLOCATED') and expiry<=today+30 alert
     from tagged t where not exists(
       select from jsonb_each_text(filters) f where nullif(f.value,'') is not null
       and (kind='case' or f.key in ('project','client','nationality','agency','gender'))
       and upper(btrim(case when f.key='project' then t.project
           when kind='visa' and f.key='agency' then d->>'registeredAgencyName' else d->>f.key end))
         is distinct from upper(btrim(f.value)))
   ), flags as materialized (
     select *,not deployed and not closed active,
       not deployed and not arrived and (stage='VISA ISSUED' or stage ~ 'FOR DEPLOYMENT|READY FOR TRAVEL') ready,
       kind='visa' and status='ALLOCATED' and nullif(btrim(d->>'linkedRecruitmentCaseId'),'') is null unlinked,
       case when kind='case' and not deployed and not closed and touched<=today then
         case when today-touched<=7 then '0–7' when today-touched<=15 then '8–15' when today-touched<=30 then '16–30'
           when today-touched<=60 then '31–60' else '>60' end end age_band,
       kind='case' and not deployed and not closed and touched<today-60 stale
     from scoped
   ), hits as (
     select * from flags where (spec->>'client' is null or cl=spec->>'client') and
       case drill when 'stale' then stale when 'alerts' then alert
       when 'age' then age_band=spec->>'value' when 'unlinked' then unlinked
       when 'expired' then alert and expiry<today when 'soon' then alert and expiry>=today
       when 'flight' then cohort and to_char(safwat_private.report_day(d->>'confirmedFlightDate'),'YYYY-MM')=spec->>'value'
       when 'visa' then kind='visa' and status=spec->>'value'
       when 'group' then cohort and label=spec->>'value'
       when 'active' then cohort and active when 'deployed' then cohort and deployed
       when 'closed' then cohort and closed and not deployed when 'ready' then cohort and ready
       when 'arrived' then cohort and arrived when 'total' then cohort else false end
   )
   select case when drill is not null then jsonb_build_object('total',(select count(*) from hits),
     'rows',coalesce((select jsonb_agg(jsonb_build_object('id',d->>'id','name',coalesce(d->>'name',d->>'fullName'),
       'client',cl,'position',coalesce(d->>'position',d->>'visaCategory'),'nationality',d->>'nationality',
       'stage',coalesce(d->>'stage',d->>'statusVisa'),'date',case when kind='visa' then expiry when drill in ('stale','age') then touched when drill='flight' then safwat_private.report_day(d->>'confirmedFlightDate') else dt end))
       from (select * from hits order by cl,row_no limit 25 offset start_at) r),'[]'))
   else jsonb_build_object(
     'kpi',(select jsonb_build_object('total',count(*),'active',count(*) filter(where active),
       'deployed',count(*) filter(where deployed),'closed',count(*) filter(where closed and not deployed),
       'arrived',count(*) filter(where arrived),'ready',count(*) filter(where ready)) from flags where cohort),
     'visas',(select coalesce(jsonb_object_agg(status,n),'{}') from (select status,count(*) n from flags where kind='visa' group by status) s),
     'attention',(select jsonb_build_object('expired',count(*) filter(where alert and expiry<today),
       'soon',count(*) filter(where alert and expiry>=today),'stale',count(*) filter(where stale),
       'unlinked',count(*) filter(where unlinked)) from flags),
     'ages',(select coalesce(jsonb_object_agg(age_band,n),'{}') from
       (select age_band,count(*) n from flags where age_band is not null group by age_band) g),
     'groups',(select coalesce(jsonb_agg(to_jsonb(g) order by n desc,label),'[]') from
       (select label,count(*) n from flags where cohort group by label) g),
     'clients',(select coalesce(jsonb_agg(to_jsonb(g) order by cl),'[]') from
       (select cl,count(*) filter(where cohort) total,count(*) filter(where cohort and active) active,
         count(*) filter(where cohort and deployed) deployed,count(*) filter(where stale) stale,count(*) filter(where alert) alerts
        from flags where cohort or stale or alert group by cl) g),
     'trend',(select coalesce(jsonb_agg(to_jsonb(g) order by g.month),'[]') from
       (select to_char(safwat_private.report_day(d->>'confirmedFlightDate'),'YYYY-MM') as month,count(*) n
        from flags where cohort and safwat_private.report_day(d->>'confirmedFlightDate') is not null
        group by 1 order by 1 desc limit 12) g),
     'options',case when spec->>'options'='true' then (select jsonb_object_agg(k,vals) from (
       select k,jsonb_agg(val order by val) vals from (select distinct k,trim(d->>case when k='agency' and kind='visa' then 'registeredAgencyName' else k end) val
       from source cross join lateral unnest(array['client','stage','nationality','position','agency','gender','recruitmentType']) k) s
       where val<>'' group by k) z) end)
   end into result;
 end if;
 return result||jsonb_build_object('version',rev,'today',today);
end $report$;
revoke all on function public.safwat_project_d(jsonb) from public,anon;
grant execute on function public.safwat_project_d(jsonb) to authenticated;

-- Limit writes to one changed operational row or an explicitly approved batch
-- of already reviewed link candidates. No snapshot replacement or bulk purge.
create function safwat_private.save_operations(spec jsonb)
returns jsonb language plpgsql volatile security definer set search_path='' as $save$
declare
 who uuid:=auth.uid(); rev bigint; mode text:=spec->>'mode'; patch jsonb:=spec->'patch';
 idx int:=(spec->>'rowNo')::int; old_row jsonb; next_row jsonb; stamp timestamptz:=clock_timestamp();
 permitted text[]; field text; pair jsonb; response jsonb;
begin
 if who is null or who is distinct from (spec->>'actor')::uuid or not coalesce(safwat_private.authorized('edit',null),false)
  or not exists(select from public.staff_profiles p where p.user_id=who and p.client_scopes is null and not p.disabled
    and p.approval_status='approved' and p.role in ('super_admin','admin','editor')) then raise insufficient_privilege;end if;
 if mode not in ('cases','campaigns','pairs','allocate') or mode is null or pg_column_size(spec)>65536 then raise exception 'Invalid operation';end if;
 select revision into strict rev from public.workspace_state where id=1 for update;
 if mode='allocate' then
   pair:=spec->'pair';
   if rev is distinct from (spec->>'version')::bigint then raise exception 'Refresh before allocating';end if;
   select data into strict old_row from public.recruitment_cases where row_no=(pair->>'caseRow')::int for update;
   select data into strict next_row from public.visa_records where row_no=(pair->>'visaRow')::int for update;
   if coalesce(old_row->>'recruitmentType','')='LOCAL_TRANSFER' or upper(coalesce(old_row->>'stage','')) ~ 'CANCEL|REJECT|WITHDRAW|UNFIT|BACKOUT|DEPLOYED|VISA ISSUED'
      or old_row->>'stage' is distinct from pair->>'stage' or coalesce(next_row->>'statusVisa','') not in ('UNUSED','ALLOCATED')
      or nullif(trim(next_row->>'passport'),'') is not null or nullif(trim(next_row->>'fullName'),'') is not null
      or (nullif(trim(next_row->>'expirationDate'),'') is not null and
         coalesce(safwat_private.report_day(next_row->>'expirationDate')>=(now() at time zone 'Asia/Riyadh')::date,false)=false)
      then raise exception 'Ineligible visa or candidate';end if;
   response:=safwat_private.staff_tool(pair||jsonb_build_object('actor',who,'action','link'));
   update public.visa_records set data=data||jsonb_build_object('statusVisa','ALLOCATED') where row_no=(pair->>'visaRow')::int;
   update public.recruitment_cases set data=data||jsonb_build_object('stage','FOR MEDICAL APPOINTMENT')||
     jsonb_strip_nulls(jsonb_build_object('visaCategory',coalesce(nullif(old_row->>'visaCategory',''),next_row->>'visaCategory'),
       'agency',coalesce(nullif(old_row->>'agency',''),next_row->>'registeredAgencyName'))) where row_no=(pair->>'caseRow')::int;
   insert into public.audit_events(row_no,data)
     select coalesce(max(row_no),0)+1,jsonb_build_object('type','visa.allocate','id',gen_random_uuid(),'at',stamp,'actorId',who,
       'caseRow',pair->'caseRow','visaRow',pair->'visaRow','resultRevision',rev+1) from public.audit_events;
   return response;
 end if;
 if mode='pairs' then
   if rev is distinct from (spec->>'version')::bigint or jsonb_typeof(spec->'pairs') is distinct from 'array'
     or jsonb_array_length(spec->'pairs') not between 1 and 25 then raise exception 'Review matches again';end if;
   for pair in select value from jsonb_array_elements(spec->'pairs') loop
     if not exists(select from public.recruitment_cases c join public.visa_records v on c.client=v.client
        where c.row_no=(pair->>'caseRow')::int and v.row_no=(pair->>'visaRow')::int
        and nullif(upper(trim(c.data->>'passport')),'')=upper(trim(v.data->>'passport'))
        and upper(trim(v.data->>'statusVisa')) not in ('CANCELLED','EXPIRED')) then raise exception 'Passport match changed';end if;
     response:=safwat_private.staff_tool(pair||jsonb_build_object('actor',who,'action','link'));
   end loop;
   return response;
 end if;
 permitted:=case when mode='cases' then array['client','country','name','position','stage','status','joiningDate','lastWorkingDate','delayDays','reason','action','owner']
    else array['client','country','positions','requiredQty','campaignStatus','visaStatus','numVisas','campaignDate','remarks'] end;
 if jsonb_typeof(patch) is distinct from 'object' or patch='{}' then raise exception 'No changes';end if;
 if idx is not null then
   if mode='cases' then select data into strict old_row from public.ceo_cases where row_no=idx for update;
   else select data into strict old_row from public.campaigns where row_no=idx for update;end if;
   if old_row->>'id' is distinct from spec->>'id' or old_row->>'client' is distinct from spec->>'client'
     or old_row->>'createdAt' is distinct from spec->>'createdAt' then raise exception 'Record changed';end if;
 else
   if rev is distinct from (spec->>'version')::bigint then raise exception 'Refresh before adding';end if;
   old_row:=jsonb_build_object('id',(case when mode='cases' then 'CS-' else 'CP-' end)||gen_random_uuid(),'createdAt',stamp);
 end if;
 for field in select jsonb_object_keys(patch) loop
   if not(field=any(permitted)) or jsonb_typeof(patch->field) not in ('string','number') or length(patch->>field)>3000 then raise exception 'Invalid input';end if;
   if field in ('delayDays','requiredQty','numVisas') and patch->>field !~ '^[0-9]{1,8}$' then raise exception 'Invalid quantity';end if;
   if field like '%Date' and patch->>field<>'' and safwat_private.report_day(patch->>field) is null then raise exception 'Invalid date';end if;
   if idx is not null and coalesce(old_row->field,'null') is distinct from spec->'before'->field then raise exception 'Another user edited this field';end if;
 end loop;
 next_row:=old_row||patch||jsonb_build_object('updatedAt',stamp);
 if nullif(btrim(next_row->>'client'),'') is null then raise exception 'Client required';end if;
 if idx is not null and next_row->>'client' is distinct from old_row->>'client' and not coalesce(safwat_private.authorized('admin',null),false)
   then raise insufficient_privilege;end if;
 if mode='cases' then
   if idx is null then select coalesce(max(row_no),0)+1 into idx from public.ceo_cases;
     insert into public.ceo_cases(row_no,data) values(idx,next_row);
   else update public.ceo_cases set data=next_row where row_no=idx;end if;
 else
   if idx is null then select coalesce(max(row_no),0)+1 into idx from public.campaigns;
     insert into public.campaigns(row_no,data) values(idx,next_row);
   else update public.campaigns set data=next_row where row_no=idx;end if;
 end if;
 update public.workspace_state set revision=rev+1,updated_at=stamp where id=1;
 insert into public.audit_events(row_no,data)
    select coalesce(max(row_no),0)+1,jsonb_build_object('type',mode||'.save','id',gen_random_uuid(),'at',stamp,
      'actorId',who,'entity',next_row->>'id','resultRevision',rev+1,'fields',(select jsonb_agg(k) from jsonb_object_keys(patch) k)) from public.audit_events;
 return jsonb_build_object('confirmed',true,'version',rev+1);
end $save$;
revoke all on function safwat_private.save_operations(jsonb) from public,anon;
grant execute on function safwat_private.save_operations(jsonb) to authenticated;
create function public.safwat_save_operations(spec jsonb) returns jsonb language sql volatile security invoker set search_path='' set lock_timeout='3s'
as $$ select safwat_private.save_operations(spec) $$;
revoke all on function public.safwat_save_operations(jsonb) from public,anon;
grant execute on function public.safwat_save_operations(jsonb) to authenticated;

-- Extend the existing filter projection rather than repeating its matching logic.
do $patch$
declare ddl text:=pg_get_functiondef('public.safwat_report_page(jsonb)'::regprocedure);
begin
 if strpos(ddl,'''matches'',(select count(*) from matched),')=0 then raise exception 'Report projection changed';end if;
 ddl:=replace(ddl,'''matches'',(select count(*) from matched),',$addition$
    'matches',(select count(*) from matched),
    'expiring',(select count(*) from matched where upper(trim(d->>'statusVisa')) in ('UNUSED','ALLOCATED')
      and safwat_private.report_day(d->>'expirationDate') between today and today+90),
    'categories',(select jsonb_object_agg(g.cat,g.n) from (select case
      when d->>'needsReview'='true' or st='NEEDS REVIEW' then 'Review'
      when st in ('END OF SERVICE','TERMINATED','AWOL','EXITED AFTER DEPLOYMENT') then 'Exited'
      when st in ('CANCELLED','CANCELED','REJECTED','WITHDRAWN/BACKOUT','UNFIT','CANCELLED / WITHDRAWN','WITHDRAWN','BACKOUT','WITHDRAWED APPLICATION') then 'Cancelled'
      when st in ('ON HOLD','UNDER GRAND HYATT REVIEW') then 'Hold'
      when st='DEPLOYED' or (st='VISA ISSUED' and coalesce(linked->>'sponsor','')<>'SAFWAT') then 'Deployed'
      else 'Active' end cat,count(*) n from matched cross join lateral (select upper(trim(d->>'stage')) st) stages
      where section='pipeline' group by 1) g),
 $addition$);
 execute ddl;
end $patch$;
