-- Preserve the existing invoker, filters, limits and RLS. Return physical
-- positions as well as display ordinals so reused historical IDs are safe.
do $update$
declare ddl text:=pg_get_functiondef('public.safwat_report_page(jsonb)'::regprocedure);
begin
 if strpos(ddl,'''ordinal'',ordinal) item')=0 or strpos(ddl,'c.data d,v.data linked')=0 or
    strpos(ddl,'v.row_no,v.data,c.data')=0 then
   raise exception 'Review report projection before applying changes';
 end if;
 ddl:=replace(ddl,'c.data d,v.data linked','c.data d,v.data linked,v.row_no partner_no');
 ddl:=replace(ddl,'v.row_no,v.data,c.data','v.row_no,v.data,c.data,c.row_no');
 ddl:=replace(ddl,'''ordinal'',ordinal) item','''ordinal'',ordinal,''rowNo'',row_no,''partnerNo'',partner_no) item');
 execute ddl;
end $update$;

-- No record bodies or field values in receipts. Retrying an unacknowledged
-- write returns its original confirmation, including for a new record.
create table safwat_private.staff_change_receipts(
 actor uuid not null, token uuid not null, fingerprint bytea not null,
 answer jsonb not null, created_at timestamptz not null default now(),
 primary key(actor,token)
);
alter table safwat_private.staff_change_receipts enable row level security;
revoke all on safwat_private.staff_change_receipts from public,anon,authenticated;

create function safwat_private.commit_record_changes(request jsonb)
returns jsonb language plpgsql volatile security definer set search_path=''
as $save$
declare
 actor uuid:=auth.uid();
 token_id uuid:=(request->>'token')::uuid;
 fingerprint_value bytea:=sha256(convert_to(request::text,'UTF8'));
 receipt safwat_private.staff_change_receipts%rowtype;
 staff_role text;
 edits jsonb:=request->'changes';
 entry jsonb; delta jsonb; prior jsonb; prev jsonb; merged jsonb;
 kind text; field text; key_id text; idx integer; serial_no bigint; rev bigint;
 creating boolean; reassignment boolean; linked integer; touched text[]:='{}';
 events jsonb:='[]'; moves jsonb:='[]'; target text; reason text;
 response jsonb; audit_no integer; changed integer:=0;
 stamp text:=to_char(clock_timestamp() at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"');
 common constant text[]:=array['client','passport','nationality','notes','visaCategory','gender'];
 case_keys constant text[]:=array['name','position','recruitmentType','stage','agency','email','phone','iqama','iban','birthDate',
   'passportIssueDate','passportExpiryDate','requestDate','selectionDate','dateOfferSent','dateOfferSigned','dateMedicalOutset',
   'dateMedicalResult','medicalExpiryDate','dateSvpOutset','dateSvpResult','dateBioOutset','dateBioResult','dateArrivalKsa',
   'dateArrivedAccommodation','dateWorkStarted','confirmedFlightDate','dateVisaIssued','policeClearanceStatus','tasheerStatus',
   'mofaStatus','trainingFingerStatus','medicalStatus','basicSalary','foodAllowance','housingAllowance','transportationAllowance','specialAllowance'];
 visa_keys constant text[]:=array['fullName','visaDocumentNumber','visaNumber','companyName','crNumber','sponsorId','statusVisa',
   'qiwaVisaDate','expirationDate','candidateVisaDate','candidateVisaExpiration','visaDelegationNumber','agencyDelegationNumber',
   'registeredAgencyName','enjazAgencyName','ratifiedBy','ratificationDate','mofaApplicationNumber','arrivalDate','stampingCity','visaStampingDate'];
begin
 if actor is null or (request->>'actor')::uuid is distinct from actor or
    not coalesce(safwat_private.authorized('edit',null),false) then
    raise exception 'Verified editor required' using errcode='42501';
 end if;
 select p.role into staff_role from public.staff_profiles p where p.user_id=actor
   and p.client_scopes is null and p.disabled=false and p.approval_status='approved';
 if staff_role is null or staff_role not in ('editor','admin','super_admin') then
   raise exception 'Unrestricted editor required' using errcode='42501';
 end if;
 if token_id is null or jsonb_typeof(edits) is distinct from 'array' or
    jsonb_array_length(edits) not between 1 and 100 or octet_length(request::text)>1048576 then
   raise exception 'Invalid change batch' using errcode='22023';
 end if;
 -- Coordinate with legacy CAS writers. No client-wide revision precondition.
 select revision into strict rev from public.workspace_state where id=1 for update;
 select * into receipt from safwat_private.staff_change_receipts r where r.actor=auth.uid() and r.token=token_id;
 if found then
   if receipt.fingerprint<>fingerprint_value then raise exception 'Changed request token' using errcode='22023';end if;
   return receipt.answer;
 end if;
 for entry in select value from jsonb_array_elements(edits) loop
   kind:=entry->>'kind'; delta:=entry->'patch'; prior:=entry->'before';
   creating:=coalesce(entry->>'create'='true',false); linked:=null;
   if kind is null or kind not in ('visa','case') or jsonb_typeof(delta) is distinct from 'object'
     or delta='{}' or jsonb_typeof(prior) is distinct from 'object' then
     raise exception 'Invalid record edit' using errcode='22023';
   end if;
   if creating then
     prev:='{}';
     if kind='case' then
       select coalesce(max(row_no),0)+1,coalesce(max(substring(case_id from '^RC-([0-9]+)$')::bigint),0)+1
       into idx,serial_no from public.recruitment_cases;
     else
       select coalesce(max(row_no),0)+1,coalesce(max(substring(visa_id from '^VR-([0-9]+)$')::bigint),0)+1
       into idx,serial_no from public.visa_records;
     end if;
     key_id:=(case kind when 'case' then 'RC-' else 'VR-' end)||lpad(serial_no::text,greatest(6,length(serial_no::text)),'0');
   else
     idx:=(entry->>'rowNo')::int;key_id:=entry->>'id';
     if kind='case' then
       select data into prev from public.recruitment_cases where row_no=idx for update;
     else
       select data,linked_case_row_no into prev,linked from public.visa_records where row_no=idx for update;
     end if;
     if prev is null or nullif(key_id,'') is null or prev->>'id' is distinct from key_id
       or prev->>'createdAt' is distinct from entry->>'createdAt'
       or prev->>'client' is distinct from entry->>'client'
       or prev->>'candidateProfileId' is distinct from entry->>'candidateProfileId' then
       raise exception 'The record identity or Client changed. Review the current record.' using errcode='P4090';
     end if;
   end if;
   if (kind||idx)=any(touched) then raise exception 'Duplicate record' using errcode='22023';end if;
   touched:=array_append(touched,kind||idx);
   for field in select jsonb_object_keys(delta) loop
     if not (field=any(common) or (kind='case' and field=any(case_keys)) or (kind='visa' and field=any(visa_keys)))
       or jsonb_typeof(delta->field) not in ('string','number','null')
       or length(delta->>field)>(case when field='notes' then 12000 else 500 end) then
       raise exception 'Unsupported change to %',field using errcode='22023';
     end if;
     if not creating and (not (prior ? field) or
        (coalesce(prev->field,'null') is distinct from prior->field and coalesce(prev->field,'null') is distinct from delta->field)) then
       raise exception 'Another edit changed %. Compare the latest record before resubmitting.',field using errcode='P4090';
     end if;
     if field ~ '^(date[A-Z]|.*Date$|expirationDate$|candidateVisaExpiration$)' and nullif(delta->>field,'') is not null
        and (delta->>field !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' or safwat_private.report_day(delta->>field) is null) then
       raise exception 'Invalid date for %',field using errcode='22023';
     end if;
   end loop;
   merged:=prev||delta;
   if (delta ? 'client' or creating) and nullif(trim(merged->>'client'),'') is null then
     raise exception 'Choose a Client' using errcode='22023';
   end if;
   if kind='case' then
     if delta ?| array['basicSalary','foodAllowance','housingAllowance','transportationAllowance','specialAllowance'] then
       merged:=merged||jsonb_build_object('totalSalary',(select sum(case when merged->>k ~ '^-?[0-9]+([.][0-9]+)?$' then (merged->>k)::numeric else 0 end)
          from unnest(array['basicSalary','foodAllowance','housingAllowance','transportationAllowance','specialAllowance']) k));
     end if;
     if ((creating or delta ? 'name') and nullif(trim(merged->>'name'),'') is null)
        or ((creating or delta ? 'stage') and nullif(trim(merged->>'stage'),'') is null) then
       raise exception 'Candidate name and stage are required' using errcode='22023';
     end if;
   else
     if creating and nullif(trim(merged->>'visaDocumentNumber'),'') is null then
       raise exception 'Visa document number required' using errcode='22023';
     end if;
     if (creating or delta ? 'statusVisa') and coalesce(merged->>'statusVisa','') not in ('USED','UNUSED','ALLOCATED','CANCELLED','EXPIRED') then
       raise exception 'Choose a valid visa status' using errcode='22023';
     end if;
     if merged->>'statusVisa'='USED' and (creating or delta ?| array['statusVisa','fullName','passport'])
        and (nullif(trim(merged->>'fullName'),'') is null or nullif(trim(merged->>'passport'),'') is null) then
       raise exception 'Used visas require name and passport' using errcode='22023';
     end if;
     if creating or delta ? 'companyName' then
       merged:=merged||jsonb_build_object('sponsor',case when lower(merged->>'companyName') ~ 'safwat al khaleej|safwat hr' then 'SAFWAT' else 'CLIENT' end);
     end if;
   end if;
   reassignment:=not creating and merged->>'client' is distinct from prev->>'client';
   if reassignment then
     if kind='visa' and jsonb_array_length(edits)=1 and linked is null and
       nullif(prev->>'linkedRecruitmentCaseId','') is null and not exists(select from public.recruitment_cases where data->>'linkedVisaId'=key_id) then
       null; -- Existing single unused/unlinked inventory correction policy.
     else
       if staff_role not in ('admin','super_admin') or delta- 'client'<>'{}' then
         raise exception 'Use a separate administrator Client correction' using errcode='42501';
       end if;
       if target is not null and target<>merged->>'client' then raise exception 'Mixed Client destinations' using errcode='22023';end if;
       target:=merged->>'client';
       moves:=moves||jsonb_build_array(jsonb_build_object('kind',kind,'rowNo',idx,'id',key_id,'fromClient',coalesce(prev->>'client','')));
       continue;
     end if;
   end if;
   if not creating and prev=merged then continue;end if;
   merged:=merged||jsonb_build_object('updatedAt',stamp);
   if creating then
     merged:=merged||jsonb_build_object('id',key_id,'createdAt',stamp);
     if kind='case' then
       insert into public.recruitment_cases(row_no,data) values(idx,merged);
     else
       insert into public.visa_records(row_no,data) values(idx,merged);
     end if;
   elsif kind='case' then update public.recruitment_cases set data=merged where row_no=idx;
   else update public.visa_records set data=merged where row_no=idx;
   end if;
   changed:=changed+1;
   events:=events||jsonb_build_array(jsonb_build_object('id',key_id,'kind',kind,'rowNo',idx,'added',creating,
      'fields',(select jsonb_agg(k) from jsonb_object_keys(delta) k)));
 end loop;
 if target is not null then
   if changed<>0 or jsonb_array_length(moves)<>jsonb_array_length(edits) then
     raise exception 'Review Client corrections separately' using errcode='22023';
   end if;
   reason:=case when staff_role='super_admin' then 'Super Administrator reviewed Client correction' else request->>'reason' end;
   response:=public.safwat_reallocate_clients(rev,moves,target,reason);
   rev:=(response->>'revision')::bigint;changed:=(response->>'changed')::int;
 elsif changed>0 then
   select coalesce(max(row_no),0)+1 into audit_no from public.audit_events;
   insert into public.audit_events(row_no,data) values(audit_no,jsonb_build_object('id',gen_random_uuid()::text,'actorId',actor,
     'type','records.change','entity','workspace','at',stamp,'actorRole',staff_role,'records',events,'resultRevision',rev+1));
   rev:=rev+1;
   update public.workspace_state set revision=rev,updated_at=clock_timestamp() where id=1;
 end if;
 response:=jsonb_build_object('confirmed',true,'token',token_id,'version',rev,'changed',changed);
 insert into safwat_private.staff_change_receipts(actor,token,fingerprint,answer) values(actor,token_id,fingerprint_value,response);
 return response;
end $save$;
revoke all on function safwat_private.commit_record_changes(jsonb) from public,anon,authenticated;
grant execute on function safwat_private.commit_record_changes(jsonb) to authenticated;
create function public.safwat_save_changes(request jsonb) returns jsonb
language sql volatile security invoker set search_path='' set lock_timeout='2500ms'
as $$select safwat_private.commit_record_changes(request)$$;
revoke all on function public.safwat_save_changes(jsonb) from public,anon;
grant execute on function public.safwat_save_changes(jsonb) to authenticated;

-- CSV is projected on the server from the same authorized, filtered pages.
-- One chunk at a time, with a consistent workspace revision across chunks.
create function public.safwat_export_page(spec jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $export$
declare
 page jsonb; section text:=spec->>'section'; cols jsonb:=spec->'columns';
 item jsonb; rec jsonb; partner jsonb; line text; csv text:=''; val text; col text;
begin
 if jsonb_typeof(cols) is distinct from 'array' or jsonb_array_length(cols) not between 1 and 96 or
    octet_length(cols::text)>8000 then raise exception 'Invalid columns' using errcode='22023';end if;
 if section='hrms' then
   if nullif(spec->>'tab','') is null then raise exception 'Choose an HR register';end if;
   page:=public.safwat_hr_catalog_page(spec);
 else
   page:=public.safwat_report_page(spec||'{"size":50,"options":false}'::jsonb);
   if spec->>'version' is not null and page->>'version' is distinct from spec->>'version' then
     raise exception 'Records changed. Restart export.' using errcode='P4090';
   end if;
 end if;
 if section in ('home','handover','data-quality') then
   with groups as (
     select value g from jsonb_array_elements(page->'clients')
     where strpos(lower(value->>'cl'),lower(btrim(coalesce(spec->>'search',''))))>0
       and (section<>'handover' or ((value->>'deployed')::int>0 and
         (coalesce(spec->>'missing','false')<>'true' or
          (value->>'deployed')::int*2>(value->>'arrived')::int+(value->>'started')::int)))
   ), chunk as (
     select g from groups order by case when section='handover' and spec->>'sort'='cases' then (g->>'deployed')::int
        when section='handover' and spec->>'sort'='missing' then (g->>'deployed')::int*2-(g->>'started')::int-(g->>'arrived')::int end desc,
        g->>'cl' limit 50 offset greatest(0,coalesce((spec->>'offset')::int,0))
   ) select jsonb_build_object('rows',coalesce((select jsonb_agg(g) from chunk),'[]'),'total',(select count(*) from groups),'version',page->'version') into page;
 end if;
 for item in select value from jsonb_array_elements(page->'rows') loop
   rec:=coalesce(item->'record',item); partner:=item->'linked';
   if section='tracker' then
     rec:=rec||jsonb_build_object(
       'clientReference',coalesce(spec->>'prefix','')||'-'||lpad(((item->>'ordinal')::int+1)::text,greatest(3,length(((item->>'ordinal')::int+1)::text)),'0'),
       'uid',rec->>'id','medicalDate',rec->>'dateMedicalOutset','police',rec->>'policeClearanceStatus','mofa',rec->>'mofaStatus',
       'passportIssue',coalesce(rec->>'passportIssueDate',rec->>'passportDateOfIssue'),
       'passportExpiry',coalesce(rec->>'passportExpiryDate',rec->>'passportExpirationDate'),
       'birthDate',coalesce(rec->>'birthDate',rec->>'dateOfBirth'),
       'mofaApplication',partner->>'mofaApplicationNumber','tasheer',rec->>'tasheerStatus',
       'training',coalesce(nullif(rec->>'trainingFingerStatus',''),rec->>'biometricsStatus'),
       'visaCategory',partner->>'visaCategory','actualStamp',coalesce(nullif(partner->>'visaStampingDate',''),partner->>'candidateVisaDate'),
       'individualVisa',partner->>'visaNumber','visaExpiry',partner->>'candidateVisaExpiration',
       'confirmedFlight',rec->>'confirmedFlightDate','agency',coalesce(nullif(rec->>'agency',''),partner->>'registeredAgencyName'),
       'recordUpdated',coalesce(rec->>'updatedAt',rec->>'createdAt',rec->>'requestDate'),
       'svp',case when nullif(rec->>'dateSvpResult','') is not null then 'Completed'
          when nullif(rec->>'dateSvpOutset','') is not null or upper(rec->>'stage')='SVP/QVP ON PROGRESS' then 'Ongoing'
          when upper(rec->>'stage')='FOR SKILLS VERIFICATION APPOINTMENT' then 'Scheduled' else 'Not recorded' end);
   elsif section in ('blocks','expiry') then
     rec:=rec||jsonb_build_object('remaining',(rec->>'unused')::int+(rec->>'allocated')::int);
   elsif item ? 'record' then
     rec:=rec||jsonb_build_object('linkedName',partner->>'name','linkedDoc',partner->>'visaDocumentNumber',
       'kind',item->>'kind','display',coalesce(rec->>'name',rec->>'fullName'),'status',coalesce(rec->>'stage',rec->>'statusVisa'));
   end if;
   line:=null;
   for col in select jsonb_array_elements_text(cols) loop
     val:=coalesce(rec->>col,'');
     if val ~ '^[[:space:]]*[=+@-]' or left(val,1) in (chr(9),chr(13),chr(10)) then val:=chr(39)||val;end if;
     line:=concat_ws(',',line,'"'||replace(val,'"','""')||'"');
   end loop;
   csv:=csv||line||chr(13)||chr(10);
 end loop;
 return jsonb_build_object('csv',csv,'version',page->'version','count',jsonb_array_length(page->'rows'),'total',page->'total');
end $export$;
revoke all on function public.safwat_export_page(jsonb) from public,anon;
grant execute on function public.safwat_export_page(jsonb) to authenticated;

-- Reconciliation only reads the originally edited fields from the current
-- RLS-visible records. Identity or ownership changes require a fresh edit.
create function public.safwat_change_review(request jsonb) returns jsonb
language plpgsql stable security invoker set search_path='' as $review$
declare
 edit jsonb; rec jsonb; latest jsonb; out_rows jsonb:='[]';
begin
 if auth.uid() is null or auth.uid() is distinct from (request->>'actor')::uuid
    or not coalesce(safwat_private.authorized('edit',null),false) then
   raise exception 'Editor required' using errcode='42501';
 end if;
 if jsonb_typeof(request->'changes') is distinct from 'array' or jsonb_array_length(request->'changes') not between 1 and 100
    or octet_length(request::text)>1048576 then raise exception 'Invalid change list' using errcode='22023';end if;
 for edit in select value from jsonb_array_elements(request->'changes') loop
   if edit->>'kind'='case' then
     select data into rec from public.recruitment_cases where row_no=(edit->>'rowNo')::int;
   elsif edit->>'kind'='visa' then
     select data into rec from public.visa_records where row_no=(edit->>'rowNo')::int;
   else raise exception 'Invalid kind';end if;
   if rec is null or rec->>'id' is distinct from edit->>'id' or rec->>'client' is distinct from edit->>'client'
      or rec->>'createdAt' is distinct from edit->>'createdAt' or rec->>'candidateProfileId' is distinct from edit->>'candidateProfileId'
      then raise exception 'Record changed. Reopen the current record.' using errcode='P4090';end if;
   select jsonb_object_agg(k,rec->k) into latest from jsonb_object_keys(edit->'patch') k;
   out_rows:=out_rows||jsonb_build_array(latest);
 end loop;
 return out_rows;
end $review$;
revoke all on function public.safwat_change_review(jsonb) from public,anon;
grant execute on function public.safwat_change_review(jsonb) to authenticated;
