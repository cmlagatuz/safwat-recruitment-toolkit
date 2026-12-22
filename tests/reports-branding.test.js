'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const crypto=require('node:crypto');
const file=p=>fs.readFileSync(p,'utf8');
test('Report manager uses authentic owner-uploaded PNG logos in requested positions',()=>{
 const html=file('public/reports/manage.html');
 const css=file('public/reports/manage.css');
 assert.doesNotMatch(html,/<div class="symbol">SH<\/div>/);
 assert.match(html,/<div class="report-brand-header"><img src="\/reports\/branding\/header-logo-uploaded\.png"/);
 assert.match(html,/<div class="signin-brand-footer" id="adminSignInBrandFooter"/);
 assert.match(html,/<img src="\/reports\/branding\/footer-logo-uploaded\.png"/);
 assert.ok(html.indexOf('id="adminSignInBrandFooter"')>html.indexOf('</form></section>'));
 assert.ok(html.indexOf('id="adminSignInBrandFooter"')<html.indexOf('id="adminWorkspace"'));
 assert.match(css,/#adminAuth\[hidden\] \+ #adminSignInBrandFooter\{display:none!important;\}/);
 assert.match(css,/background:linear-gradient\(115deg,#102e38,#134d52\)/);
 assert.match(css,/@media\(max-width:720px\)/);
 for(const [path,gitBlobSha,width,height] of [
  ['public/reports/branding/header-logo-uploaded.png','1dcd84104511b57da9a9781237a78c2147a607b3',420,212],
  ['public/reports/branding/footer-logo-uploaded.png','fdf778aa5c27aa1103af92330c492f2b2d33f95e',560,111]
 ]){
  const bytes=fs.readFileSync(path);
  assert.equal(bytes.subarray(0,8).toString('hex'),'89504e470d0a1a0a','Must be real PNG artwork');
  assert.equal(bytes.readUInt32BE(16),width);
  assert.equal(bytes.readUInt32BE(20),height);
  assert.ok(bytes.length>1000,'Must not be placeholder artwork');
  const header=Buffer.from('blob '+bytes.length+'\0','utf8');
  assert.equal(crypto.createHash('sha1').update(header).update(bytes).digest('hex'),gitBlobSha,
    'Protect the exact cropped transparent user-uploaded image');
 }
});
