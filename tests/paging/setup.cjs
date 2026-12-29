const {PGlite}=require('@electric-sql/pglite'),fs=require('fs');
const setup=async()=>{
const db=new PGlite();
await db.exec(`create schema safwat_private;create role authenticated;create role anon;
create function safwat_private.authorized(text,text) returns boolean language sql as $$select true$$;
create table workspace_state(id integer,revision bigint);insert into workspace_state values(1,42);
create table recruitment_cases(row_no int primary key, data jsonb, client text generated always as(data->>'client') stored,case_id text generated always as(data->>'id') stored,candidate_profile_id text);
create table visa_records(row_no int primary key,data jsonb,client text generated always as(data->>'client') stored,visa_id text generated always as(data->>'id') stored,linked_case_row_no int);
insert into recruitment_cases(row_no,data,candidate_profile_id) select i,jsonb_build_object('client',case when i%2=0 then 'OTHER CLIENT' else 'DEMO CLIENT' end,'id','RC-'||lpad(i::text,6,'0'),'name','SYNTHETIC '||i,'stage',case when i%3=0 then 'DEPLOYED' else 'PENDING OFFER LETTER' end,'passport','CASE'||i,'nationality','FILIPINO','position','ENGINEER','createdAt','2026-05-01','linkedVisaId','VR-'||i),i::text from generate_series(1,2203)i;
insert into visa_records(row_no,data,linked_case_row_no) select i,jsonb_build_object('client',case when i%2=0 then 'OTHER CLIENT' else 'DEMO CLIENT' end,'id','VR-'||i,'fullName','TEST VISA '||i,'statusVisa','UNUSED','visaDocumentNumber','BLOCK-'||(i/12),'linkedRecruitmentCaseId','RC-'||lpad(i::text,6,'0'),'expirationDate','2027-01-14','nationality','FILIPINO'),case when i<=2203 then i end from generate_series(1,2671)i;`);
await db.exec(fs.readFileSync('supabase/migrations/20261229070000_paged_staff_reports.sql','utf8'));
return db;
};
module.exports=setup;
