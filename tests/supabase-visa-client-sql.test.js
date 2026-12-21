'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sql=fs.readFileSync('supabase/migrations/20261221121500_single_unlinked_visa_client_edit.sql','utf8');
test('verified SQL retains immutable row identity, CAS, RLS staff authorization and audit',()=>{
 assert.match(sql,/CREATE OR REPLACE FUNCTION safwat_private\.commit_full_workspace/);
 assert.match(sql,/SECURITY DEFINER/);
 assert.match(sql,/safwat_private\.authorized\('edit',null\)/);
 assert.match(sql,/current_revision <> expected_revision/);
 assert.match(sql,/x\.value->>'id' is distinct from v\.visa_id/);
 assert.match(sql,/x\.value->>'createdAt' is distinct from v\.data->>'createdAt'/);
 assert.match(sql,/incoming workspace is missing existing records/);
 assert.match(sql,/new_audit_count > 30/);
});
test('only one unlinked visa Client can be changed per CAS; no blanket update',()=>{
 assert.match(sql,/Only one visa Client may change per save/);
 assert.match(sql,/v\.linked_case_row_no is not null/);
 assert.match(sql,/c\.data->>'linkedVisaId'=v\.visa_id/);
 assert.match(sql,/ic\.value->>'linkedVisaId'=v\.visa_id/);
 assert.match(sql,/nullif\(pg_catalog\.btrim\(x\.value->>'client'\),''\) is null/);
 assert.doesNotMatch(sql,/delete from public\.(visa_records|recruitment_cases)/i);
 assert.match(sql,/on conflict\(row_no\) do update/i);
});
