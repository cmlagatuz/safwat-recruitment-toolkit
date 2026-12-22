'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const file=p=>fs.readFileSync(p,'utf8');
test('Report manager uses the two supplied marks only in their requested positions',()=>{
 const html=file('public/reports/manage.html');
 const css=file('public/reports/manage.css');
 assert.doesNotMatch(html,/<div class="symbol">SH<\/div>/);
 assert.match(html,/<div class="report-brand-header"><img src="\/reports\/branding\/header-logo\.svg"/);
 assert.match(html,/<div class="signin-brand-footer" id="adminSignInBrandFooter"/);
 assert.match(html,/<img src="\/reports\/branding\/signin-footer-mark\.svg"/);
 assert.ok(html.indexOf('id="adminSignInBrandFooter"')>html.indexOf('</form></section>'));
 assert.ok(html.indexOf('id="adminSignInBrandFooter"')<html.indexOf('id="adminWorkspace"'));
 assert.match(css,/#adminAuth\[hidden\] \+ #adminSignInBrandFooter\{display:none!important;\}/);
 assert.match(css,/@media\(max-width:720px\)/);
 for(const path of ['public/reports/branding/header-logo.svg','public/reports/branding/signin-footer-mark.svg']){
  const source=file(path);
  assert.match(source,/^<svg xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
  assert.match(source,/<path fill="#e56e4/);
  assert.doesNotMatch(source,/<script|onload=|<foreignObject|https?:\/\/(?!www\.w3\.org)/i);
  assert.ok(source.length>1000,'Must be meaningful artwork, not a placeholder');
 }
});
