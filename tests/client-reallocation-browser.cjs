'use strict';
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const kind of ['visa','case','unassigned']){
   const selectedLimit=kind==='unassigned'?50:100;
   const page=await browser.newPage({viewport:{width:1280,height:900}});
   const errors=[];page.on('pageerror',e=>errors.push(e.message));
   const data={
    visaRecords:Array.from({length:100},(_,i)=>({id:'VR-'+String(i+1).padStart(6,'0'),client:'SOURCE',statusVisa:'UNUSED'})),
    recruitmentCases:Array.from({length:100},(_,i)=>({id:'RC-'+String(i+1).padStart(6,'0'),client:'SOURCE',stage:'PENDING'}))
   };
   if(kind==='unassigned'){
    for(let i=0;i<50;i++)delete data.visaRecords[i].client;
    data.visaRecords[0].client='';
   }
   data.visaRecords.push({id:'VR-DEST',client:'TARGET'});
   data.recruitmentCases.push({id:'RC-DEST',client:'TARGET'});
   if(kind==='visa'){
    data.visaRecords[0].linkedRecruitmentCaseId=data.recruitmentCases[0].id;
    data.recruitmentCases[0].linkedVisaId=data.visaRecords[0].id;
   }
   const visaRows=data.visaRecords.slice(0,selectedLimit).map(v=>'<tr><td><input class="visa-row-check" type="checkbox" checked data-id="'+v.id+'"></td></tr>').join('');
   const caseRows=data.recruitmentCases.slice(0,selectedLimit).map((v,i)=>'<tr><td><input type="checkbox" checked></td><td><button data-action="edit-case" data-id="'+v.id+'" data-case-ordinal="'+i+'">Edit</button></td></tr>').join('');
   const html='<button id="visaBulkEditBtn">Bulk Edit Visa</button><table id="visaMainTable"><tbody>'+visaRows+'</tbody></table>'+
    '<div id="entPipeControls"><input id="entPipeSearch" placeholder="Search cases"></div>'+
    '<table id="pipelineMainTable"><tbody>'+caseRows+'</tbody></table>'+
    '<div id="v23Fields"><input type="checkbox" id="v23_useClient" checked><input id="v23_client" value="TARGET"><button id="v23_saveBtn">Apply Bulk</button></div>'+
    '<div id="pipeBulkOverlay"><input type="checkbox" id="pbe_use_client" checked><input id="pbe_client" value="TARGET"><button id="pbe_apply">Apply cases</button></div>';
   await page.setContent(html);
   await page.evaluate(data=>{
    document.body.dataset.appearance='black';
    document.body.style.setProperty('--paper-raised','#121216');
    document.body.style.setProperty('--text','#ededed');
    document.body.style.setProperty('--rule','#303039');
    window.SafwatSupabaseBridge={kind:'supabase-only'};
    let revision=5;
    window.__test={data,rpcCalls:0,messages:[],get revision(){return revision;}};
    window.Toast={err:(...a)=>window.__test.messages.push(a.join(' ')),info:(...a)=>window.__test.messages.push(a.join(' '))};
    const user={id:'11111111-1111-4111-8111-111111111111',email_confirmed_at:'2026-12-24T03:00:00Z'};
    window.SafwatSupabase={
     currentUser:async()=>user,
     profile:async()=>({role:'super_admin',approval_status:'approved',disabled:false,client_scopes:null}),
     loadWorkspace:async()=>({version:revision,data:structuredClone(data)}),
     client:async()=>({rpc:(_name,params)=>{
      window.__test.rpcCalls++;
      if(params.p_reason!==null)return {data:null,error:{message:'Super Admin should not type an approval reason'}};
      if(_name!=='safwat_reallocate_clients'||revision!==params.p_expected_revision)
        return{data:null,error:{message:'Stale revision or unexpected RPC'}};
      for(const row of params.p_records){
       const target=row.kind==='visa'?data.visaRecords:data.recruitmentCases;
       const rec=target[row.rowNo-1];
       if(!rec||rec.id!==row.id||String(rec.client??'').trim()!==row.fromClient)
        return{data:null,error:{message:'Bad source row'}};
      }
      for(const row of params.p_records)(row.kind==='visa'?data.visaRecords:data.recruitmentCases)[row.rowNo-1].client=params.p_new_client;
      revision++;
      return{data:{confirmed:true,revision,changed:params.p_records.length},error:null};
     }})
    };
    window.closeModal=()=>{window.__test.oldModalClosed=true};
   },data);
   await page.addScriptTag({path:path.resolve('public/js/client-reallocation-core.js')});
   await page.addScriptTag({path:path.resolve('public/js/client-reallocation.js')});
   const action=kind==='case'?'#safwatCaseClientCorrection':'#v23_saveBtn';
   await page.waitForSelector(action);
   await page.locator(action).click();
   await page.waitForSelector('#safwatClientReallocationDialog[open]');
   await page.locator('#safwatClientDestination').selectOption('TARGET');
   assert.equal(await page.evaluate(()=>window.__test.rpcCalls),0,'Preview must never modify DB');
   const preview=await page.locator('#safwatClientCorrectionPreview').textContent();
   assert.match(preview,kind==='visa'?/1 linked records added/:kind==='unassigned'?/50 visa/:/100 recruitment process/);
   if(kind==='unassigned')assert.match(preview,/\(Unassigned\)/);
   assert.equal(await page.locator('#safwatClientCorrectionReason').count(),0,'Super Admin needs no typed reason');
   assert.equal(await page.locator('#safwatClientCorrectionApprove').count(),0,'Super Admin needs no extra checkbox');
   assert.equal(await page.locator('#safwatClientCorrectionSave').isEnabled(),true);
   const theme=await page.locator('#safwatClientReallocationDialog').evaluate(e=>({
    background:getComputedStyle(e).backgroundColor,color:getComputedStyle(e).color
   }));
   assert.deepEqual(theme,{background:'rgb(18, 18, 22)',color:'rgb(237, 237, 237)'},
    'Dark mode text must remain legible on the correction dialog');
   await page.locator('#safwatClientCorrectionSave').click();
   await page.waitForFunction(()=>window.__test.rpcCalls===1&&window.__test.revision===6);
   assert.equal(await page.evaluate(()=>window.__test.data.visaRecords[100].client),'TARGET');
   assert.equal(await page.evaluate(()=>window.__test.data.recruitmentCases[100].client),'TARGET');
   const changed=await page.evaluate(k=>(k==='case'?window.__test.data.recruitmentCases:window.__test.data.visaRecords).slice(0,100).filter(x=>x.client==='TARGET').length,kind);
   assert.equal(changed,selectedLimit);
   assert.deepEqual(errors,[]);
   await page.close();
  }
  console.log('R-01/R-02 Super Admin Client correction Chromium PASS: 100 visas + linked case, 100 processes, 50 unassigned visas, legible dark theme, zero extra approval fields, one confirmed audited RPC per batch.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
