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
  assert.deepEqual(path(origin),{source:origin,destination:'/workspace',type:302});
 }
 assert.deepEqual(manifest.hosting.rewrites,[
  {source:'/workspace',destination:'/supabase-full.html'},
  {source:'/hrms/clients',destination:'/hrms-clients.html'},
  {source:'**',destination:'/supabase-full.html'}
 ]);
 const clientPage=fs.readFileSync('public/hrms-clients.html','utf8');
 assert.match(clientPage,/SafwatHrmsPhase3Settings=Object\.freeze\(\{mode:'production'\}\)/);
 assert.match(clientPage,/\/js\/supabase-backend\.js\?v=/);
 assert.match(clientPage,/\/js\/hrms-phase3-staging\.js\?v=/);
 assert.match(full,/href="\/hrms\/clients"/);
 assert.doesNotMatch(clientPage,/service_role|sb_secret_|firebase-database-compat/);
 assert.equal(manifest.hosting.public,'public');
 assert.equal(manifest.hosting.ignore.includes('**/node_modules/**'),true);
});
test('Supabase target app contains no Firebase cloud Auth/RTDB SDK and supports staff approval',()=>{
 assert.match(full,/<script src="\/js\/supabase-firebase-bridge\.js\?v=[^"]+"/);
 assert.match(full,/<script src="\/js\/persistence\.js\?v=20261220-fastsync1"/);
 assert.match(fs.readFileSync('.github/workflows/checks.yml','utf8'),/for asset in js\/persistence\.js/);
 assert.match(fs.readFileSync('.github/workflows/checks.yml','utf8'),/js\/legacy\/090-crudvalidationv500\.js js\/legacy\/098-clairestep1\.js/);
 assert.match(full,/<script src="\/js\/legacy\/098-clairestep1\.js\?v=20261220-saveguard1"/);
 assert.match(full,/<script src="\/js\/supabase-backend\.js\?v=20261220-saveguard1"/);
 assert.match(full,/client-documentation/);
 assert.doesNotMatch(full,/<script[^>]+(?:firebase-app-compat|firebase-auth-compat|firebase-database-compat)/);
 assert.match(code,/SafwatSupabaseBridge/);
 assert.match(code,/function normalizeProfile/);
 assert.match(code,/approval_status/);
 assert.match(code,/pendingStaff/);
 assert.match(code,/saveWorkspace\(raw,env\.version\)/);
 assert.doesNotMatch(code,/service_role|sb_secret_|\.firebaseio\.com|\.firebasedatabase\.app/);
});
test('rollback source remains GitHub history rather than publicly selectable Firebase app',()=>{
 assert.notEqual(manifest.hosting.rewrites[0].destination,'/index.html');
 assert.equal(manifest.hosting.redirects.some(r=>r.source==='/supabase-full.html'||r.source==='/workspace'),false);
 assert.equal(manifest.hosting.headers.find(r=>r.source==='/workspace').headers[0].value,'no-store, max-age=0');
 assert.notEqual(full.length,0);
});

test('Firebase cutover refuses late source edits at live deploy time',()=>{
 const workflow=fs.readFileSync('.github/workflows/checks.yml','utf8');
 const verifier=fs.readFileSync('scripts/verify-firebase-cutover-source.cjs','utf8');
 assert.match(workflow,/Prevent Supabase cutover if Firebase source changed/);
 assert.match(workflow,/node scripts\/verify-firebase-cutover-source\.cjs/);
 assert.match(workflow,/Verify the live Safwat entry point matches the committed source/);
 assert.match(workflow,/safwat-live-redirect\.headers/);
 assert.match(workflow,/public\/supabase-full\.html/);
 assert.match(verifier,/EXPECTED_VERSION=631/);
 assert.match(verifier,/EXPECTED_SOURCE_SHA256='4dc57f30a8694d757f2a5f3803c33f9ed732ebe82dfd26e7883a1a883b27234e'/);
 assert.match(verifier,/if\(before!==after\|\|after!==snapshot\?\.version\)/);
 assert.match(verifier,/if\(digest\(snapshot\.data\)!==EXPECTED_SOURCE_SHA256\)/);
 assert.doesNotMatch(verifier,/\.set\(|\.update\(|\.remove\(|delete\s+from/i);
});

test('SAFWAHR routes HR-03 before the workspace fallback and preserves report links',()=>{
 const {hosting}=JSON.parse(fs.readFileSync('firebase.safwahr.json','utf8'));
 assert.deepEqual(hosting.rewrites,[
  {source:'/reports',destination:'/reports/index.html'},
  {source:'/reports/**',destination:'/reports/index.html'},
  ...manifest.hosting.rewrites
 ]);
});
