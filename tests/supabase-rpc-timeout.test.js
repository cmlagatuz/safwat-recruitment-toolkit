'use strict';
const fs=require('node:fs');
const test=require('node:test');
const assert=require('node:assert/strict');
const sql=fs.readFileSync('supabase/migrations/20261219000000_workspace_rpc_timeout_reliability.sql','utf8');
test('Supabase timeout change is function scoped, does not relax RLS or CAS',()=>{
  assert.match(sql,/alter function public\.safwat_workspace_load\(\)\s+set statement_timeout to '30s';/i);
  assert.match(sql,/alter function public\.safwat_workspace_save\(bigint, jsonb\)\s+set statement_timeout to '30s';/i);
  assert.doesNotMatch(sql,/alter role|alter database|drop policy|disable row level security|security definer|grant /i);
});

test('authenticated REST request timeout is bounded and reloads PostgREST without granting access',()=>{
  const role=fs.readFileSync('supabase/migrations/20261219010000_authenticated_rest_timeout_reliability.sql','utf8');
  assert.match(role,/alter role authenticated set statement_timeout = '30s';/i);
  assert.match(role,/notify pgrst, 'reload config';/i);
  assert.doesNotMatch(role,/alter role anon|alter role service_role|alter role authenticator|grant |drop policy|disable row level security|create policy/i);
});
