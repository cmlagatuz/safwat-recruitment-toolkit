-- Private, bounded rolling operational snapshots. No browser-side workspace.
create table safwat_private.workspace_archives(
  id uuid primary key default gen_random_uuid(), revision bigint not null,
  taken_at timestamptz not null default clock_timestamp(), actor uuid not null,
  content jsonb not null, documents jsonb not null, summary jsonb not null
);
alter table safwat_private.workspace_archives enable row level security;
revoke all on safwat_private.workspace_archives from public,anon,authenticated;

create function safwat_private.staff_tool(spec jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $tool$
declare
  op text:=spec->>'action'; who uuid:=auth.uid(); staff_role text; rev bigint;
  archive_id uuid; doc jsonb; catalog jsonb; paths jsonb; counts jsonb; chunk text;
  pos integer:=greatest(0,coalesce((spec->>'offset')::integer,0));
  vi integer; ci integer; v jsonb; c jsonb; partner integer; object_path text; filename text;
  stamp timestamptz:=clock_timestamp();
begin
  if who is null or who is distinct from (spec->>'actor')::uuid or
    not coalesce(safwat_private.authorized('edit',null),false) then
    raise exception 'Verified staff access required' using errcode='42501';
  end if;
  select p.role into staff_role from public.staff_profiles p where p.user_id=who
    and p.client_scopes is null and not p.disabled and p.approval_status='approved';
  if staff_role is null or staff_role not in ('admin','super_admin','editor') then
    raise exception 'Unrestricted staff only' using errcode='42501';
  end if;
  if op in ('link','unlink','attach') then
    -- The same lock order as the record editor. Only the exact reviewed pair
    -- may change. No broad replacement, inferred passport link or ID rewrite.
    select revision into strict rev from public.workspace_state where id=1 for update;
    vi:=(spec->>'visaRow')::integer;ci:=(spec->>'caseRow')::integer;
    select data,linked_case_row_no into v,partner from public.visa_records where row_no=vi for update;
    select data into c from public.recruitment_cases where row_no=ci for update;
    if v is null or c is null or nullif(btrim(c->>'client'),'') is null or
       c->>'client' is distinct from v->>'client' or c->>'client' is distinct from spec->>'client'
       or v->>'id' is distinct from spec->>'visaId' or c->>'id' is distinct from spec->>'caseId'
       or c->>'candidateProfileId' is distinct from spec->>'profileId'
       or c->>'createdAt' is distinct from spec->>'caseCreated' or v->>'createdAt' is distinct from spec->>'visaCreated'
       or (select count(*) from public.recruitment_cases where case_id=c->>'id')<>1
       or (select count(*) from public.visa_records where visa_id=v->>'id')<>1 then
      raise exception 'Review both identities and the Client' using errcode='P4090';
    end if;
    if op='link' then
      if partner is not null or nullif(v->>'linkedRecruitmentCaseId','') is not null or nullif(c->>'linkedVisaId','') is not null
        or exists(select from public.visa_records where linked_case_row_no=ci or data->>'linkedRecruitmentCaseId'=c->>'id')
        or exists(select from public.recruitment_cases where data->>'linkedVisaId'=v->>'id')
        or nullif(v->>'visaCopyStoragePath','') is not null then
        raise exception 'Existing link or private attachment needs review' using errcode='P4090';
      end if;
      partner:=ci;
    else
      if partner is distinct from ci or v->>'linkedRecruitmentCaseId' is distinct from c->>'id'
        or c->>'linkedVisaId' is distinct from v->>'id' then
        raise exception 'The linked pair changed' using errcode='P4090';
      end if;
      if op='unlink' then
        if nullif(v->>'visaCopyStoragePath','') is not null then raise exception 'Review the attached visa before unlinking';end if;
        partner:=null;
      end if;
    end if;
    if op='attach' then
      object_path:=spec->>'path';filename:=spec->>'name';
      if v->>'visaCopyStoragePath' is distinct from spec->>'previous' or object_path is null or
         object_path !~ '^visas/[a-zA-Z0-9_-]{3,64}/[a-zA-Z0-9._-]{1,160}[.]pdf$'
         or split_part(object_path,'/',2)<>v->>'id' or not exists(
           select from storage.objects o where o.bucket_id='visa-pdfs' and o.name=object_path and o.owner_id=who::text
             and o.metadata->>'mimetype'='application/pdf' and (o.metadata->>'size')::bigint between 1 and 15728640
         ) then raise exception 'Cannot verify private upload or previous attachment' using errcode='P4090';end if;
      v:=v||jsonb_build_object('visaCopyStoragePath',object_path,'visaCopyFileName',split_part(object_path,'/',3),
          'visaCopyOriginalName',left(filename,220),'visaCopyUploadedAt',stamp);
    else
      c:=c||jsonb_build_object('linkedVisaId',case when partner is not null then v->>'id' end,'updatedAt',stamp);
      v:=v||jsonb_build_object('linkedRecruitmentCaseId',case when partner is not null then c->>'id' end);
      update public.recruitment_cases set data=c where row_no=ci;
    end if;
    update public.visa_records set data=v||jsonb_build_object('updatedAt',stamp),linked_case_row_no=partner where row_no=vi;
    update public.workspace_state set revision=rev+1,updated_at=stamp where id=1;
    insert into public.audit_events(row_no,data)
      select coalesce(max(row_no),0)+1,jsonb_build_object('type','visa.'||op,'id',gen_random_uuid(),
        'actorId',who,'at',stamp,'visaRow',vi,'caseRow',ci,'resultRevision',rev+1) from public.audit_events;
    return jsonb_build_object('confirmed',true,'version',rev+1);
  end if;
  if staff_role not in ('admin','super_admin') then
    raise exception 'Administrator access required' using errcode='42501';
  end if;
  if op='snapshot' then
    perform pg_advisory_xact_lock(808932114);
    select revision into strict rev from public.workspace_state where id=1 for share;
    -- HR-03 changes independently of the recruitment revision.
    catalog:=public.hrms_phase3_catalog()-'staff'-'memberships';
    select id into archive_id from safwat_private.workspace_archives
      where revision=rev and content->'hrms'=catalog order by taken_at desc limit 1;
    if not found then
      -- Keep the complete JSON on the server, including custom stages, source
      -- metadata, campaigns, CEO cases, the audit log and identity mapping.
      doc:=public.safwat_workspace_load()->'data';
      if jsonb_typeof(doc->'recruitmentCases') is distinct from 'array' or jsonb_typeof(doc->'visaRecords') is distinct from 'array'
        or jsonb_typeof(doc#>'{meta,audit}') is distinct from 'array' then raise exception 'Incomplete source';end if;
      doc:=doc||jsonb_build_object('candidateProfiles',(select coalesce(jsonb_agg(to_jsonb(p) order by p.id),'[]') from public.candidate_profiles p),
        'workspaceRevision',rev,'hrms',catalog);
      select coalesce(jsonb_agg(distinct value->>'visaCopyStoragePath'),'[]') into paths
        from jsonb_array_elements(doc->'visaRecords') where nullif(value->>'visaCopyStoragePath','') is not null;
      counts:=jsonb_build_object('cases',jsonb_array_length(doc->'recruitmentCases'),'visas',jsonb_array_length(doc->'visaRecords'),
        'events',jsonb_array_length(doc#>'{meta,audit}'),'files',jsonb_array_length(paths));
      insert into safwat_private.workspace_archives(revision,actor,content,documents,summary)
        values(rev,who,doc,paths,counts) returning id into archive_id;
      delete from safwat_private.workspace_archives where id in
        (select id from safwat_private.workspace_archives order by taken_at desc offset 5);
    end if;
    return jsonb_build_object('id',archive_id,'version',rev);
  elsif op='archives' then
    return (select coalesce(jsonb_agg(summary||jsonb_build_object('id',id,'version',revision,'taken',taken_at)
        order by taken_at desc),'[]') from safwat_private.workspace_archives);
  elsif op='download' then
    select substring(content::text from pos+1 for 131072),case when pos=0 then documents end,revision
      into strict chunk,paths,rev from safwat_private.workspace_archives where id=(spec->>'id')::uuid;
    return jsonb_build_object('chunk',chunk,'next',pos+length(chunk),'done',length(chunk)<131072,'version',rev,'documents',paths);
  elsif op='audit' then
    return jsonb_build_object('total',(select count(*) from public.audit_events),'rows',(select coalesce(jsonb_agg(line),'[]')
      from (select jsonb_build_object('row',row_no,'at',data->>'at','type',data->>'type','entity',data->>'entity',
         'revision',data->>'resultRevision','count',case when jsonb_typeof(data->'records')='array' then jsonb_array_length(data->'records') end) line
        from public.audit_events order by row_no desc limit 50 offset pos) r));
  end if;
  raise exception 'Unknown tool' using errcode='22023';
end $tool$;
revoke all on function safwat_private.staff_tool(jsonb) from public,anon,authenticated;
grant execute on function safwat_private.staff_tool(jsonb) to authenticated;
create function public.safwat_staff_tool(spec jsonb) returns jsonb
language sql volatile security invoker set search_path='' set lock_timeout='3s'
as $$select safwat_private.staff_tool(spec)$$;
revoke all on function public.safwat_staff_tool(jsonb) from public,anon;
grant execute on function public.safwat_staff_tool(jsonb) to authenticated;

-- PROJECT D groupings are computed over the same RLS-visible records.
create function public.safwat_analysis_page(spec jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $analysis$
declare
  mode text:=spec->>'section'; q text:=lower(btrim(coalesce(spec->>'search','')));
  pos int:=greatest(0,coalesce((spec->>'offset')::int,0));
  n int:=least(50,greatest(1,coalesce((spec->>'size')::int,50)));
  result jsonb; rev bigint;
begin
  if not coalesce(safwat_private.authorized('read',null),false) then
    raise exception 'Approved staff only' using errcode='42501';
  end if;
  select revision into strict rev from public.workspace_state where id=1;
  if mode='cr' then
    with matches as (
      select coalesce(nullif(btrim(data->>'crNumber'),''),'Not recorded') cr,
       data->>'sponsorId' sponsor,upper(btrim(data->>'statusVisa')) st from public.visa_records
      where strpos(lower(concat_ws(' ',data->>'crNumber',data->>'sponsorId')),q)>0 or q=''
    ), groups as (
      select cr,sponsor,count(*) total,count(*) filter(where st='USED') used,
        count(*) filter(where st='UNUSED') unused,count(*) filter(where st='ALLOCATED') allocated,
        count(*) filter(where st='EXPIRED') expired,count(*) filter(where st='CANCELLED') cancelled
       from matches group by cr,sponsor
    ) select jsonb_build_object('total',(select count(*) from groups),
      'rows',coalesce((select jsonb_agg(to_jsonb(r)) from (select * from groups order by cr,sponsor limit n offset pos) r),'[]')) into result;
  elsif mode in ('agencies','stages','deployments','leaderboard') then
    with source as (
      select coalesce(nullif(btrim(case mode when 'agencies' then data->>'agency' when 'stages' then data->>'stage'
        when 'deployments' then to_char(safwat_private.report_day(data->>'confirmedFlightDate'),'YYYY-MM')
        else client end),''),'Not recorded') label,
        upper(btrim(data->>'stage')) in ('DEPLOYED','ACTIVE','TRANSFERRED','DEPLOYED APPLICANTS') deployed,
        safwat_private.report_day(data->>'dateArrivalKsa') arrival,
        safwat_private.report_day(data->>'dateWorkStarted') started
      from public.recruitment_cases
    ), groups as (
      select label,count(*) total,count(*) filter(where deployed) deployed,count(arrival) arrived,count(started) started
       from source where strpos(lower(label),q)>0 group by label
    ) select jsonb_build_object('total',(select count(*) from groups),
      'rows',coalesce((select jsonb_agg(to_jsonb(r)) from
       (select * from groups order by case when mode='deployments' then label end desc,
        deployed desc,total desc,label limit n offset pos) r),'[]')) into result;
  else raise exception 'Unknown breakdown' using errcode='22023';
  end if;
  return result||jsonb_build_object('version',rev);
end $analysis$;
revoke all on function public.safwat_analysis_page(jsonb) from public,anon;
grant execute on function public.safwat_analysis_page(jsonb) to authenticated;
