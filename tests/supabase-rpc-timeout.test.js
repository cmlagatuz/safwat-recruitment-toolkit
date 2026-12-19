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
