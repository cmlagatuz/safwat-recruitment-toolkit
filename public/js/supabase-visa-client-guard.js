/* Supabase-only R-01 Visa editor: immutable Client comes from the
 * authenticated, revision-scoped server snapshot, never a dirty local draft.
 * No server writes or legacy Firebase changes occur when the form opens.
 */
(function(root){
 'use strict';
 const bridge=root.SafwatSupabaseBridge;
 if(!bridge||typeof bridge.verifiedVisaClient!=='function')return;
 const open=root.openVisaForm;
 if(typeof open!=='function')return;

 root.openVisaForm=function(visaId){
  const result=open.apply(this,arguments);
  if(!visaId)return result; // New visas still require a chosen Client.
  const id=String(visaId);
  const client=bridge.verifiedVisaClient(id);
  const heading=root.document.getElementById('modalTitle');
  const input=root.document.getElementById('vf_client');
  const save=root.document.getElementById('vf_saveBtn');
  // Never edit another form if an unrelated modal is open or hydration failed.
  if(typeof client!=='string'||!input||!save||
     !heading?.textContent?.includes(id))return result;

  const dirty=(root.DB?.visaRecords||[]).find(v=>v?.id===id);
  const wasChanged=dirty&&String(dirty.client??'')!==client;
  input.value=client;
  input.readOnly=true;
  input.setAttribute('aria-readonly','true');
  input.title='Client is locked for existing visas. Transfers require a separate approved process.';
  input.autocomplete='off';
  const hint=root.document.createElement('p');
  hint.className='hint';
  hint.dataset.safwatClientLock='1';
  hint.textContent=wasChanged
   ? 'A previous unsaved edit changed the Client. This form restores the original verified Client when you save; other visa changes are retained.'
   : 'Client is fixed for this visa record. Use a separate approved process for transfers.';
  input.insertAdjacentElement('afterend',hint);

  // Reaffirm this field only when the user explicitly saves. The original
  // legacy save handler then copies it into the one edited record. All other
  // server identity and revision checks remain unchanged.
  save.addEventListener('click',function(e){
   const verified=bridge.verifiedVisaClient(id);
   if(typeof verified!=='string'){
    e.preventDefault();e.stopImmediatePropagation();
    if(root.Toast?.err)root.Toast.err('Save stopped','The verified visa baseline is missing. Keep your draft and reload the workspace.');
    return;
   }
   if(root.document.getElementById('vf_client')===input)input.value=verified;
  },true);
  return result;
 };
})(window);
