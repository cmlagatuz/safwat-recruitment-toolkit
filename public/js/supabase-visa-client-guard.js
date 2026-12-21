/* R-01 Client editor notice; no auto-modification or read-only lock.
 * Client belongs to one Visa ID. Backend permits changes only on unlinked
 * visas, one per revision-confirmed save. Linked history stays protected. */
(function(root){
 'use strict';
 const bridge=root.SafwatSupabaseBridge;
 if(!bridge||typeof root.openVisaForm!=='function')return;
 const open=root.openVisaForm;
 root.openVisaForm=function(visaId){
  const out=open.apply(this,arguments);
  if(!visaId)return out;
  const input=root.document.getElementById('vf_client');
  const header=root.document.getElementById('modalTitle');
  if(!input||!header?.textContent?.includes(String(visaId)))return out;
  input.readOnly=false;
  input.removeAttribute('aria-readonly');
  input.title='Edits this visa only. Linked visas cannot be reassigned without unlinking through the approved process.';
  const original=bridge.verifiedVisaClient?.(visaId);
  const hint=root.document.createElement('p');
  hint.className='hint';
  hint.dataset.safwatClientEdit='1';
  hint.textContent='Client is editable for this visa only. A linked candidate must be safely unlinked before a Client change.';
  if(typeof original==='string'&&original!==input.value)
    hint.textContent+=' Original saved Client: '+original+'.';
  input.insertAdjacentElement('afterend',hint);
  return out;
 };
})(window);
