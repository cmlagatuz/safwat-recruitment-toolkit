'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sql=fs.readFileSync('supabase/migrations/20261218154902_safwat_incremental_workspace_save_no_bulk_delete.sql','utf8');
test('Supabase saves never delete and rebuild all candidate or visa records',()=>{
  assert.doesNotMatch(sql,/\bdelete\s+from\s+public\.(recruitment_cases|visa_records|campaigns|ceo_cases)\b/i);
  assert.doesNotMatch(sql,/\btruncate\b|\bdrop\s+table\b/i);
  assert.match(sql,/create\s+or\s+replace\s+function\s+safwat_private\.commit_full_workspace/i);
  for(const table of ['recruitment_cases','visa_records','campaigns','ceo_cases']){
    assert.match(sql,new RegExp('on conflict\\(row_no\\) do update set data=excluded\\.data[\\s\\S]+?where public\\.'+table+'\\.data is distinct from excluded\\.data','i'),
    'Safeguard missing on '+table);
  }
});
test('CAS, approved client scopes, and permanent Candidate IDs are protected',()=>{
  assert.match(sql,/safwat_private\.authorized\('edit',null\)/);
  assert.match(sql,/p\.client_scopes is not null/);
  assert.match(sql,/current_revision\s*<>\s*expected_revision/);
  assert.match(sql,/existing Candidate IDs or process positions changed/i);
  assert.match(sql,/candidate_profile_id::text/);
  assert.match(sql,/x\.value->>'createdAt' is distinct from c\.data->>'createdAt'/);
  assert.match(sql,/incoming workspace is missing existing records/);
});
test('visa identity and reciprocal same-client candidate links remain intact',()=>{
  assert.match(sql,/existing visa identity or positions changed/i);
  assert.match(sql,/v\.client\s*=\s*c\.client/);
  assert.match(sql,/c\.data->>'linkedVisaId'\s*=\s*v\.visa_id/);
  assert.match(sql,/linked_case_row_no is distinct from q\.case_row/);
  assert.match(sql,/count\(c\.row_no\)\s*=\s*1/);
  assert.match(sql,/update public\.visa_records v set linked_case_row_no/);
});
test('write metadata and audit history have not been removed',()=>{
  assert.match(sql,/new_audit_count > 30/);
  assert.match(sql,/where e\.event_id=a\.value->>'id'/);
  assert.match(sql,/actor_email/);
  assert.match(sql,/next_revision:=current_revision\+1/);
  assert.match(sql,/where id=1/);
  assert.match(sql,/SECURITY DEFINER/i);
  assert.match(sql,/SET search_path TO ''/i);
});
