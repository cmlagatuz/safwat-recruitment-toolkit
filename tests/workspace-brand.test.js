'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const logo=path.join('public','images','safwahr-workspace-logo.svg');
test('Workspace and reports use the attached orange logo asset, not the legacy SAFWAT stamp',()=>{
 const svg=fs.readFileSync(logo,'utf8');
 assert.match(svg,/<svg\b/);
 assert.match(svg,/fill="#f86635"/,'uploaded logo orange preserved');
 assert.match(svg,/fill-rule="evenodd"/);
 assert.doesNotMatch(svg,/<script|<foreignObject|(?:href|src)=["']https?:\/\//i,'no active external SVG content');
 for(const filename of ['public/index.html','public/supabase-full.html']){
  const html=fs.readFileSync(filename,'utf8');
  assert.match(html,/<title>HR Workspace<\/title>/);
  assert.match(html,/class="ws-brand-logo"\s+src="\/images\/safwahr-workspace-logo\.svg"/);
  assert.match(html,/rel="icon"\s+type="image\/svg\+xml"\s+href="\/images\/safwahr-workspace-logo\.svg\?v=20261222-brand1"/);
  assert.doesNotMatch(html,/<span class="stamp">SAFWAT<\/span>/);
  assert.match(html,/<h1>HR Workspace<\/h1>/,'keep workspace heading');
  assert.match(html,/Recruitment &amp; workforce/,'keep subtitle');
 }
 for(const filename of ['public/reports/index.html','public/reports/manage.html']){
  assert.match(fs.readFileSync(filename,'utf8'),/rel="icon"[^\n]*safwahr-workspace-logo\.svg/);
 }
});
test('Sidebar logo is styled with fixed responsive dimensions for both themes',()=>{
 const css=fs.readFileSync('public/css/hrms-workspace.css','utf8');
 assert.match(css,/\.sidebar \.brand \.ws-brand-logo/);
 assert.match(css,/width: 44px/);
 assert.match(css,/height: 44px/);
 assert.match(css,/object-fit: contain/);
});
