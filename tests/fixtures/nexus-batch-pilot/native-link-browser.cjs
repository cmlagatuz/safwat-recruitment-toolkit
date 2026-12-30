/* Browser proof with entirely synthetic CRM responses, no real requests. */
const {chromium}=require('playwright'),assert=require('node:assert/strict'),path=require('node:path');
const fixture=path.join(__dirname,'project-nexus-connector');
const rows=[
 {id:'12345678-1234-4234-9234-123456789abc',ref:'JO00001',name:'Synthetic One',status:'0'},
 {id:'32345678-1234-4234-9234-123456789abc',ref:'JO00002',name:'Synthetic Two',status:'0'}
];
function link(row,signed){
 const u=new URL('https://dev.excp.sa:8002/GenerateDocument.aspx');
 for(const [k,v] of Object.entries({id:'{'+row.id+'}',orglcid:'1033',orgname:'Safwat',typename:'new_joboffer',UID:'{22345678-1234-4234-9234-123456789abc}'}))u.searchParams.set(k,v);
 if(signed){u.searchParams.set('Time','1798617361313');u.searchParams.set('Sign','synthetic');}
 return u.href;
}
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
 try{
  const page=await browser.newPage(),links=[link(rows[0],true),link(rows[1],false)],viewers=rows.map((r,i)=>'https://dev.excp.sa:8002/PDFFiles/PDFFileSynthetic'+i+'.pdf');
  let posts=0,mode='valid';
  await page.route('**/*',async route=>{
   const req=route.request(),url=req.url(),i=links.indexOf(url),j=viewers.indexOf(url);
   if(url==='https://dev.excp.sa:8002/test')return route.fulfill({contentType:'text/html',body:'<html>synthetic test</html>'});
   if(j>=0)return route.fulfill({contentType:'application/pdf',body:'%PDF-1.4\nSynthetic '+j+' official PDF\n%%EOF'});
   if(i<0)return route.abort();
   if(req.method()==='POST'){
    posts++;const form=new URLSearchParams(req.postData());assert.equal(form.get('__VIEWSTATE'),'synthetic-state');assert.equal(form.get('template'),'job');assert.equal(form.get('download'),'Download');assert.equal(form.has('word'),false);
    return route.fulfill({contentType:'text/html',body:'<script>window.location.href="'+viewers[i]+'";</script>'});
   }
   const action=mode==='wrong-action'?links[1-i]:url;
   return route.fulfill({contentType:'text/html',body:'<form method="post" action="'+action.replaceAll('&','&amp;')+'"><input type="hidden" name="__VIEWSTATE" value="synthetic-state"><select name="template" id="MainContent_ddlSysDocs"><option value="job">Job Offer Template</option></select><input type="checkbox" name="word" id="MainContent_chkWord"><input type="submit" name="download" id="MainContent_btnDownload" value="Download"></form>'});
  });
  await page.goto('https://dev.excp.sa:8002/test');
  for(const name of ['core.js','print.js','zip.js'])await page.addScriptTag({path:path.join(fixture,name)});
  const data={links,rows};
  await assert.rejects(page.evaluate(({links,rows})=>SafwatNexusPrint(links[1],rows[1],SafwatNexus),data),/not valid/);assert.equal(posts,0);
  const result=await page.evaluate(async({links,rows})=>{
   const entries=[];
   for(let i=0;i<rows.length;i++){const blob=await SafwatNexusPrint(links[i],rows[i],SafwatNexus,undefined,undefined,true);entries.push({name:SafwatNexus.filename(rows[i]),blob});}
   const zip=await SafwatNexusZip(entries),buf=await zip.arrayBuffer(),dv=new DataView(buf);
   return {pdfs:await Promise.all(entries.map(e=>e.blob.text())),count:dv.getUint16(buf.byteLength-14,true),magic:dv.getUint32(buf.byteLength-22,true),size:zip.size};
  },data);
  assert.deepEqual(result.pdfs,['%PDF-1.4\nSynthetic 0 official PDF\n%%EOF','%PDF-1.4\nSynthetic 1 official PDF\n%%EOF']);
  assert.equal(result.count,2);assert.equal(result.magic,0x06054b50);assert.equal(posts,2);
  mode='wrong-action';await assert.rejects(page.evaluate(({links,rows})=>SafwatNexusPrint(links[1],rows[1],SafwatNexus,undefined,undefined,true),data),/did not preserve/);assert.equal(posts,2);
  console.log('Native 7-field and 5-field CRM form responses: two original synthetic PDFs, ZIP count 2; unapproved 5-field link and mismatched form rejected without POST.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1);});
