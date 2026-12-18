'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const manifest=JSON.parse(fs.readFileSync('firebase.json','utf8'));
const full=fs.readFileSync('public/supabase-full.html','utf8');
const code=fs.readFileSync('public/js/supabase-firebase-bridge.js','utf8');
test('Safwat live root, explicit index and expired migration utility redirect to Supabase Auth only',()=>{
 const redirects=manifest.hosting.redirects||[];
 const path=s=>redirects.find(x=>x.source===s);
 for(const origin of ['/','/index.html','/supabase-reconcile.html']){
  assert.deepEqual(path(origin),{source:origin,destination:'/supabase-full.html',type:302});
 }
 assert.deepEqual(manifest.hosting.rewrites,[{source:'**',destination:'/supabase-full.html'}]);
 assert.equal(manifest.hosting.public,'public');
 assert.equal(manifest.hosting.ignore.includes('**/node_modules/**'),true);
});
test('Supabase target app contains no Firebase cloud Auth/RTDB SDK and supports staff approval',()=>{
 assert.match(full,/<script src="\/js\/supabase-firebase-bridge\.js"/);
 assert.match(full,/<script src="\/js\/supabase-backend\.js"/);
 assert.match(full,/client-documentation/);
 assert.doesNotMatch(full,/<script[^>]+(?:firebase-app-compat|firebase-auth-compat|firebase-database-compat)/);
 assert.match(code,/SafwatSupabaseBridge/);
 assert.match(code,/function normalizeProfile/);
 assert.match(code,/approval_status/);
 assert.match(code,/pendingStaff/);
 assert.match(code,/saveWorkspace\(next\.data,env\.version\)/);
 assert.doesNotMatch(code,/service_role|sb_secret_|\.firebaseio\.com|\.firebasedatabase\.app/);
});
test('rollback source remains GitHub history rather than publicly selectable Firebase app',()=>{
 assert.notEqual(manifest.hosting.rewrites[0].destination,'/index.html');
 assert.equal(manifest.hosting.redirects.some(r=>r.source==='/supabase-full.html'),false);
 assert.notEqual(full.length,0);
});
