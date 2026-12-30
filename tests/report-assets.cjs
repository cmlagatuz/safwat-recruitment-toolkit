// Match Firebase's self-hosted script, style, font, image and deep-link routing.
const fs=require('node:fs');
const {headers}=require('../firebase.safwahr.json').hosting;
const policy=headers.flatMap(row=>row.headers).find(h=>h.key==='Content-Security-Policy').value;
const types={js:'text/javascript',css:'text/css',woff2:'font/woff2',png:'image/png',webp:'image/webp',svg:'image/svg+xml'};
module.exports=route=>{
 const p=new URL(route.request().url()).pathname;
 const type=types[p.split('.').at(-1)];
 const file=type?'public'+p:p==='/reports/manage.html'?'public/reports/manage.html':'public/reports/index.html';
 return route.fulfill({status:200,contentType:type||'text/html',body:fs.readFileSync(file),
  headers:type?{}:{'Content-Security-Policy':policy}});
};
