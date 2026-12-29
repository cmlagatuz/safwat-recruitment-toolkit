-- Strict dates mirror toolkit-core. A bad historical date must not break a page.
create function safwat_private.report_day(raw text)
returns date language plpgsql immutable strict security invoker set search_path=''
as $day$
declare parts text[];
begin
 parts:=regexp_match(btrim(raw),'^([0-9]{4})[-/.]([0-9]{1,2})[-/.]([0-9]{1,2})($|T[0-9]{2}:[0-9]{2})');
 if parts is not null then return make_date(parts[1]::int,parts[2]::int,parts[3]::int); end if;
 parts:=regexp_match(btrim(raw),'^([0-9]{1,2})[-/.]([0-9]{1,2})[-/.]([0-9]{4})$');
 if parts is not null then return make_date(parts[3]::int,parts[2]::int,parts[1]::int); end if;
 return null;
exception when datetime_field_overflow then return null;
end
$day$;
revoke all on function safwat_private.report_day(text) from public,anon;
grant execute on function safwat_private.report_day(text) to authenticated;

-- Read-only paging. No parallel store, write privileges or caller-provided identity.
-- Every relation below is filtered by its existing authenticated RLS policy.
create function public.safwat_report_page(spec jsonb)
returns jsonb language plpgsql stable security invoker set search_path=''
as $page$
declare
  section text := spec->>'section';
  n integer := least(50,greatest(1,coalesce((spec->>'size')::integer,50)));
  pos integer := least(100000000,greatest(0,coalesce((spec->>'offset')::integer,0)));
  q text := lower(trim(coalesce(spec->>'search','')));
  filters jsonb := coalesce(spec->'filters','{}');
  project text := nullif(trim(spec->>'project'),'');
  sort_by text := coalesce(spec->>'sort','');
  today date := (current_timestamp at time zone 'Asia/Riyadh')::date;
  stale int := least(365,greatest(1,coalesce((spec->>'stale')::int,14)));
  horizon int := least(365,greatest(0,coalesce((spec->>'horizon')::int,30)));
  rev bigint;
  result jsonb;
begin
  if not coalesce(safwat_private.authorized('read',null),false) then
    raise exception 'Approved staff only' using errcode='42501';
  end if;
  select revision into strict rev from public.workspace_state where id=1;
  if pg_column_size(spec)>131072 or jsonb_typeof(filters)<>'object' then
    raise exception 'Invalid report filters' using errcode='22023';
  end if;
  if section in ('home','operations','handover','data-quality','projects') then
    -- No raw case or visa payload in the aggregate response. Limit action details
    -- independently of the full-set counts used on the overview.
    with c as materialized (
      select row_no,case_id id,coalesce(nullif(btrim(client),''),'(Unassigned)') cl,
       data->>'name' nm,data->>'passport' pass,data->>'agency' ag,
       coalesce(nullif(trim(data->>'stage'),''),'(Unspecified)') stage,
       case when upper(trim(data->>'stage')) in ('DEPLOYED','ACTIVE','TRANSFERRED','DEPLOYED APPLICANTS') then 'deployed'
         when upper(trim(data->>'stage')) in ('UNFIT','WITHDRAWN/BACKOUT','WITHDRAWN','WITHDRAWED APPLICATION','BACKOUT','REJECTED','CANCELLED','CANCELED','TERMINATED','AWOL','END OF SERVICE') then 'closed'
         else 'active' end bucket,
       coalesce(safwat_private.report_day(data->>'updatedAt'),safwat_private.report_day(data->>'createdAt'),safwat_private.report_day(data->>'requestDate')) dt,
       safwat_private.report_day(data->>'dateArrivalKsa') arrival,safwat_private.report_day(data->>'dateWorkStarted') started,
       data->>'needsReview'='true' flagged,candidate_profile_id
      from public.recruitment_cases
    ), v as materialized (
      select row_no,visa_id id,coalesce(nullif(btrim(client),''),'(Unassigned)') cl,
       data->>'fullName' nm,data->>'passport' pass,data->>'registeredAgencyName' ag,
       upper(trim(data->>'statusVisa')) status, data->>'expirationDate' expiry,
       data->>'candidateVisaExpiration' entry,safwat_private.report_day(data->>'arrivalDate') arrival
      from public.visa_records
    ), deadlines as (
      select v.*,d.label,d.raw,safwat_private.report_day(d.raw) dt
      from v cross join lateral (values
        ('Qiwa visa',case when status is distinct from 'USED' then expiry end),
        ('Candidate entry visa',case when arrival is null then entry end)) d(label,raw)
      where coalesce(status,'') not in ('CANCELLED','CANCELED','EXPIRED') and coalesce(d.raw,'')<>''
    ), actions as materialized (
      select 'case' kind,row_no,id,cl,nm,pass,ag,stage status,t.typ,t.priority,t.reason,dt,today-dt days
      from c cross join lateral (values
        ('follow-up',2,case when today-dt>=stale then 'No recorded update for '||(today-dt)||' days' end),
        ('data-quality',3,case when dt is null then 'Missing or invalid activity date' end),
        ('data-quality',3,case when cl='(Unassigned)' then 'Assign a client' end),
        ('data-quality',3,case when flagged then 'Record flagged for review' end)
      ) t(typ,priority,reason) where bucket='active' and reason is not null
      union all
      select 'visa',row_no,id,cl,nm,pass,ag,status,
        case when dt is null then 'data-quality' else 'expiry' end,
        case when dt is null then 3 when dt-today<=7 then 1 else 2 end,
        case when dt is null then 'Invalid '||lower(label)||' expiry'
          else label||': '||case when dt<today then 'expired '||(today-dt)||' days ago'
          when dt=today then 'expires today' else 'expires in '||(dt-today)||' days' end end,
        dt,dt-today from deadlines where dt is null or dt-today<=horizon
    ), clients as (
      select cl,count(*) filter(where k='c') total,count(*) filter(where bucket='active') active,
        count(*) filter(where bucket='deployed') deployed,count(*) filter(where bucket='closed') closed,
        count(*) filter(where bucket='deployed' and arrival is not null) arrived,
        count(*) filter(where bucket='deployed' and started is not null) started,
        count(*) filter(where k='v') visas,count(*) filter(where k='v' and bucket='UNUSED') available,
        count(*) filter(where k='follow-up') stale,count(*) filter(where k='expiry') alerts
      from (select cl,'c' k,bucket,arrival,started from c union all
        select cl,'v',status,null,null from v union all select cl,typ,null,null,null from actions) z group by cl
    ), projects as (
      select * from clients where section='projects' and cl<>'(Unassigned)' and strpos(lower(cl),q)>0
    ), matched as (
      select * from actions a where (filters->>'client' is null or filters->>'client'=a.cl)
        and (filters->>'type' is null or filters->>'type'=a.typ)
        and (q='' or not exists (select 1 from regexp_split_to_table(q,'\s+') t
         where strpos(lower(concat_ws(' ',id,nm,cl,ag,status,reason,pass)),t)=0))
    )
    select jsonb_build_object(
      'clients',case when section<>'projects' then coalesce((select jsonb_agg(to_jsonb(g) order by cl) from clients g),'[]') end,
      'cases',(select count(*) from c),'visas',(select count(*) from v),
      'quarantined',(
        select count(*) from (
          select c.row_no from public.recruitment_cases c where nullif(c.data->>'linkedVisaId','') is not null
            and not exists (select 1 from public.visa_records v where v.linked_case_row_no=c.row_no
              and c.client=v.client and v.visa_id=c.data->>'linkedVisaId' and c.case_id=v.data->>'linkedRecruitmentCaseId')
          union all
          select v.row_no from public.visa_records v where nullif(v.data->>'linkedRecruitmentCaseId','') is not null
            and not exists (select 1 from public.recruitment_cases c where c.row_no=v.linked_case_row_no
              and c.client=v.client and v.visa_id=c.data->>'linkedVisaId' and c.case_id=v.data->>'linkedRecruitmentCaseId')
        ) broken),
      'profiles',(select count(distinct candidate_profile_id) from c),
      'reused',(select count(*)-count(distinct id) from c),
      'stages',(select jsonb_object_agg(stage,cnt) from (select stage,count(*) cnt from c group by stage) k),
      'statuses',(select jsonb_object_agg(status,cnt) from (select status,count(*) cnt from v where status is not null group by status) k),
      'actions',(select jsonb_object_agg(typ,cnt) from (select typ,count(*) cnt from actions group by typ) k),
      'total',case when section='projects' then (select count(*) from projects) else (select count(*) from matched) end,
      'rows',case when section='projects' then
        coalesce((select jsonb_agg(to_jsonb(pr) order by cl) from (select * from projects order by cl limit n offset pos) pr),'[]')
        else coalesce((select jsonb_agg(to_jsonb(r)-'pass') from
        (select * from matched order by priority,typ,case when typ='expiry' then days else -days end,cl,id,row_no,reason
          limit case section when 'home' then 4 when 'operations' then n else 0 end offset pos) r),'[]') end
    ) into result;
  elsif section in ('visa','pipeline','tracker','blocks','expiry','database','find') then
    if section='tracker' and project is null then raise exception 'Choose a client'; end if;
    -- Never display a linked person on a reused identifier, blank client,
    -- cross-client match or unconfirmed one-sided link.
    with cases as materialized (
      select row_no,data,client,case_id,count(*) over (partition by case_id)=1 unique_id from public.recruitment_cases
    ), visas as materialized (
      select row_no,data,client,visa_id,linked_case_row_no,count(*) over (partition by visa_id)=1 unique_id from public.visa_records
    ), source as materialized (
      select 'case' kind,c.row_no,c.data d,v.data linked
      from cases c left join visas v
        on v.linked_case_row_no=c.row_no and v.client=c.client and v.visa_id=c.data->>'linkedVisaId'
        and c.unique_id and v.unique_id and nullif(btrim(c.client),'') is not null
        and v.data->>'linkedRecruitmentCaseId'=c.case_id
      where section in ('pipeline','tracker','database','find') and (project is null or btrim(c.client)=project)
      union all
      select 'visa',v.row_no,v.data,c.data
      from visas v left join cases c
        on v.linked_case_row_no=c.row_no and v.client=c.client and v.visa_id=c.data->>'linkedVisaId'
        and c.unique_id and v.unique_id and nullif(btrim(c.client),'') is not null
        and v.data->>'linkedRecruitmentCaseId'=c.case_id
      where section in ('visa','blocks','expiry','database','find') and (project is null or btrim(v.client)=project)
    ), projected as materialized (
      select *,row_number() over(order by case when section='tracker' then lower(d->>'id') end,row_no,kind)-1 ordinal,
        case when section='tracker' then
          jsonb_build_object('agency',coalesce(nullif(d->>'agency',''),linked->>'registeredAgencyName'),
           'actualStamp',coalesce(nullif(linked->>'visaStampingDate',''),linked->>'candidateVisaDate'),
           'arrival',coalesce(nullif(d->>'dateArrivalKsa',''),linked->>'arrivalDate'),
           'training',coalesce(nullif(d->>'trainingFingerStatus',''),d->>'biometricsStatus'),
           'visaStatus',coalesce(linked->>'statusVisa','Not linked'),
           'visaExpiry',linked->>'candidateVisaExpiration','mofaApplication',linked->>'mofaApplicationNumber',
           'svp',case when coalesce(d->>'dateSvpResult','')<>'' then 'Completed'
            when coalesce(d->>'dateSvpOutset','')<>'' or upper(d->>'stage')='SVP/QVP ON PROGRESS' then 'Ongoing'
            when upper(d->>'stage')='FOR SKILLS VERIFICATION APPOINTMENT' then 'Scheduled' else 'Not recorded' end)
         else '{}'::jsonb end as extra
      from source
    ), indexed as materialized (
      select *,d||extra attrs from projected
    ), matched as materialized (
      select * from indexed i
      where (q='' or strpos(lower(concat_ws(' ',d->>'id',d->>'name',d->>'fullName',d->>'passport',d->>'iqama',
         d->>'position',d->>'client',d->>'stage',d->>'nationality',d->>'gender',d->>'agency',d->>'registeredAgencyName',
         d->>'visaDocumentNumber',d->>'visaCategory',d->>'visaNumber',d->>'sponsorId',d->>'sponsor',d->>'crNumber',
         d->>'recruitmentType',d->>'stampingCity',d->>'qiwaVisaDate',d->>'expirationDate',d->>'agencyDelegationNumber',
         d->>'ratificationDate',d->>'candidateVisaDate',d->>'candidateVisaExpiration',d->>'legacyStatus',
         linked->>'id',linked->>'sponsorId',linked->>'crNumber',linked->>'statusVisa',linked->>'stampingCity',d->>'statusVisa',d->>'mofaApplicationNumber',d->>'notes',
         linked->>'name',linked->>'visaDocumentNumber',linked->>'visaNumber',linked->>'mofaApplicationNumber',linked->>'registeredAgencyName')),q)>0)
        and not exists (select 1 from jsonb_each_text(filters) f where coalesce(nullif(trim(attrs->>f.key),''),case
           when f.key='stage' and f.value='(Unspecified)' then '(Unspecified)'
           when f.key='client' and f.value='(Unassigned)' then '(Unassigned)' else 'Not recorded' end) is distinct from f.value)
        and (coalesce(spec->>'passports','')='' or upper(regexp_replace(d->>'passport','\s','','g'))=any(regexp_split_to_array(upper(spec->>'passports'),'[\s,;|]+')))
        and (coalesce(spec->>'bucket','')='' or spec->>'bucket'=case
          when upper(trim(d->>'stage')) in ('DEPLOYED','ACTIVE','TRANSFERRED','DEPLOYED APPLICANTS') then 'deployed'
          when upper(trim(d->>'stage')) in ('UNFIT','WITHDRAWN/BACKOUT','WITHDRAWN','WITHDRAWED APPLICATION','BACKOUT','REJECTED','CANCELLED','CANCELED','TERMINATED','AWOL','END OF SERVICE') then 'closed' else 'active' end)
        and (section<>'expiry' or (upper(d->>'statusVisa') in ('UNUSED','ALLOCATED')
         and safwat_private.report_day(d->>'expirationDate')-today<=horizon))
    ), blocks as (
      select d->>'visaDocumentNumber' doc,d->>'sponsorId' sponsor,d->>'nationality' nationality,d->>'stampingCity' city,
        d->>'gender' gender,d->>'client' client,d->>'visaCategory' category,d->>'registeredAgencyName' agency,
        count(*) filter(where d->>'statusVisa'='USED') used,count(*) filter(where d->>'statusVisa'='UNUSED') unused,
        count(*) filter(where d->>'statusVisa'='ALLOCATED') allocated,count(*) filter(where d->>'statusVisa'='EXPIRED') expired,
        count(*) filter(where d->>'statusVisa'='CANCELLED') cancelled,count(*) total,
        min(safwat_private.report_day(d->>'expirationDate')) expires
      from matched where section in ('blocks','expiry') group by 1,2,3,4,5,6,7,8
    ), page_rows as (
      select jsonb_build_object('kind',kind,'record',d,'linked',linked,'ordinal',ordinal) item
      from matched where section not in ('blocks','expiry')
      order by case when sort_by='name-desc' then lower(coalesce(d->>'name',d->>'fullName')) end desc,
        case when sort_by='name' then lower(coalesce(d->>'name',d->>'fullName')) when sort_by='client' then lower(d->>'client') end,
        ordinal limit n offset pos
    ), options as (
      select k,jsonb_agg(val order by val) vals from (
       select distinct k,coalesce(nullif(btrim(i.attrs->>k),''),'Not recorded') val
       from indexed i cross join lateral unnest(case
        when section='tracker' then array['stage','nationality','position','agency','policeClearanceStatus','tasheerStatus',
         'mofaStatus','training','medicalStatus','dateMedicalOutset','dateMedicalResult','svp','dateSvpOutset','dateSvpResult',
         'dateBioOutset','dateBioResult','dateOfferSent','dateOfferSigned','confirmedFlightDate','arrival','visaStatus',
         'actualStamp','visaExpiry','mofaApplication']
        when section='pipeline' then array['client','nationality','position','recruitmentType','stage','agency']
        when section in ('visa','blocks','expiry') then array['client','nationality','gender','visaCategory','statusVisa','sponsor','registeredAgencyName']
        else array[]::text[] end) k where spec->>'options'='true'
      ) f group by k
    )
    select jsonb_build_object(
      'options',(select jsonb_object_agg(k,vals) from options),
      'count',(select count(*) from source),
      'matches',(select count(*) from matched),
      'totals',(select jsonb_object_agg(label,cnt) from (select coalesce(d->>'statusVisa',d->>'stage','Not recorded') label,count(*) cnt from matched group by 1) g),
      'total',case when section in ('blocks','expiry') then (select count(*) from blocks) else (select count(*) from matched) end,
      'rows',coalesce(case when section in ('blocks','expiry') then
       (select jsonb_agg(to_jsonb(b)) from (select * from blocks order by case when section='expiry' then expires end,
          doc,sponsor,nationality,city,gender,client,category,agency limit n offset pos) b)
       else (select jsonb_agg(item) from page_rows) end,'[]')) into result;
  else raise exception 'Unknown report' using errcode='22023';
  end if;
  return result||jsonb_build_object('version',rev,'offset',pos,'size',n);
end
$page$;
revoke all on function public.safwat_report_page(jsonb) from public,anon;
grant execute on function public.safwat_report_page(jsonb) to authenticated;

-- HR-03's existing RPCs own field redaction, client membership and write policy.
-- Keep form option keys separate from the bounded display records.
create function public.safwat_hr_catalog_page(spec jsonb)
returns jsonb language plpgsql stable security invoker set search_path=''
as $catalog$
declare
 scope_id uuid := (spec->>'client')::uuid;
 tab text := spec->>'tab';
 source jsonb;
 result jsonb;
 q text := lower(btrim(coalesce(spec->>'search','')));
 off integer := greatest(0,coalesce((spec->>'offset')::integer,0));
 kind text;
 keys text[];
begin
 if scope_id is null then source:=public.hrms_phase3_catalog();
 else source:=public.hrms_phase3_scoped_catalog(scope_id); end if;
 if tab is not null then
   if tab not in ('clients','aliases','workUnits','contacts','requests','requestLines','agencies','sourcing','interviews','requestHistory')
     or (scope_id is not null and tab='aliases') then raise exception 'Unavailable register' using errcode='42501';end if;
   with matches as (
     select x,i from jsonb_array_elements(source->tab) with ordinality r(x,i)
     where q='' or exists (select 1 from jsonb_each_text(x) a where strpos(lower(a.value),q)>0)
   ) select jsonb_build_object('total',(select count(*) from matches),'count',jsonb_array_length(source->tab),
       'rows',coalesce((select jsonb_agg(x order by i) from (select x,i from matches order by i limit 50 offset off) z),'[]')) into result;
   return result;
 end if;
 result:=jsonb_build_object('staff',coalesce(source->'staff','[]'),'memberships',
   (select coalesce(jsonb_agg(x),'[]') from (select x from jsonb_array_elements(source->'memberships') x limit 101) m));
 for kind,keys in select * from (values
   ('clients',array['id','client_code','legal_name','status']),
   ('workUnits',array['id','client_id','unit_code','display_name']),
   ('requests',array['id','request_number','client_id','status']),
   ('requestLines',array['id','request_id','position_title','quantity']),
   ('agencies',array['id','agency_code','legal_name','status']),
   ('sourcing',array['id','request_line_id','status']),
   ('interviews',array['id','sourcing_event_id','starts_at','status'])
 ) as fields(k,f) loop
   result:=result||jsonb_build_object(kind,(select coalesce(jsonb_agg(
      (select jsonb_object_agg(a.key,a.value) from jsonb_each(row_data) a where a.key=any(keys))
      order by seq),'[]') from jsonb_array_elements(source->kind) with ordinality items(row_data,seq)));
 end loop;
 return result;
end
$catalog$;
revoke all on function public.safwat_hr_catalog_page(jsonb) from public,anon;
grant execute on function public.safwat_hr_catalog_page(jsonb) to authenticated;
