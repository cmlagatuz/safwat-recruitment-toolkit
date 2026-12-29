// Only display rows are paged. Reports, exports and data validation keep their full inputs.
(() => {
  'use strict';
  const controls = new Map();
  const $ = id => document.getElementById(id);
  let bundle;
  function load() {
    if (bundle) return;
    bundle = document.createElement('script');
    bundle.src = '/js/vuetify-pagination.js?v=20261229-2';
    bundle.onload = () => controls.forEach(paint);
    document.head.append(bundle);
  }
  function paint(item) {
    const {bar, slot, page, count, size} = item;
    const pages = Math.ceil(count / size);
    bar.hidden = pages < 2;
    if (bar.hidden || !bar.isConnected) return;
    const text = (page * size + 1) + '–' + Math.min(count, (page + 1) * size) + ' of ' + count;
    if (bar.firstChild.textContent !== text) bar.firstChild.textContent = text;
    if (window.SafwatPager) {
      item.vue ||= window.SafwatPager(slot, item.go);
      item.vue.update(page + 1, pages);
    } else {
      // Remain navigable on a slow or failed download.
      if (!slot.children.length) {
        for (const dir of [-1,1]) {
          const b = document.createElement('button');
          b.type = 'button'; b.textContent = dir < 0 ? 'Previous' : 'Next';
          b.onclick = () => item.go(item.page + 1 + dir);
          slot.append(b);
        }
      }
      slot.firstChild.disabled = !page;
      slot.lastChild.disabled = page + 1 >= pages;
      load();
    }
  }
  function range(key, count, anchor, draw, filter = '', size = 50, controlled) {
    if (!anchor) return 0;
    let item = controls.get(key);
    if (!item) {
      const bar = document.createElement('div'), slot = document.createElement('div');
      bar.className = 'sf-pager'; bar.dataset.pages = key;
      const status = document.createElement('span');
      status.setAttribute('role','status'); bar.append(status,slot);
      item = {bar,slot,page:0,go(n) {
        const next = n - 1;
        if (!Number.isInteger(next) || next < 0 || next >= Math.ceil(item.count/item.size) || next === item.page) return;
        item.page = next;
        item.draw(next);
      }};
      controls.set(key,item);
    }
    if (anchor.previousElementSibling !== item.bar) anchor.before(item.bar);
    if (filter !== item.filter) item.page = 0;
    const last = Math.max(0, Math.ceil(count/size) - 1);
    item.page = Math.min(last, Math.max(0, controlled ?? item.page));
    Object.assign(item,{draw,count,size,filter});
    paint(item);
    return item.page * size;
  }
  function slice(key, rows, anchor, draw, filter, size = 50) {
    const start = range(key, rows.length, anchor, draw, filter, size);
    return rows.slice(start,start+size);
  }
  function reset() {
    for (const item of controls.values()) { item.vue?.destroy(); item.bar.remove(); }
    controls.clear();
  }
  window.SafwatPages = {range,slice,reset,
    release(key){const item=controls.get(key);item?.vue?.destroy();item?.bar.remove();controls.delete(key);},
    capture: () => Object.fromEntries([...controls].filter(([,x])=>x.page && x.bar.getClientRects().length).map(([key,x])=>[key,x.page])),
    restore(pages) {
      for (const [key,index] of Object.entries(pages || {})) {
        const item = controls.get(key);
        if (item?.bar.getClientRects().length && Number.isSafeInteger(index) && index >= 0 && item.count)
          item.go(Math.min(index+1,Math.ceil(item.count/item.size)));
      }
    }
  };

  function install(key) {
    const visa = key === 'visa', cap = visa ? 'Visa' : 'Pipeline';
    const table = $(key+'MainTable'), name = 'render'+cap+'MainTable';
    const render = window[name];
    if (!table || !render) return;
    table.classList.add('sf-paged');
    const panel = $('panel-'+key), sort = $('ws-'+key+'-sort');
    const extra = visa ? 'avrSearch' : 'entPipeSearch';
    const collator = new Intl.Collator('en',{numeric:true,sensitivity:'base'});
    const redraw = () => {
      if (window.DB && document.body.classList.contains('ent-authenticated')) window[name](window['get'+cap+'Filtered']());
    };
    const changePage = () => {
      // Bulk actions continue to operate on visible checkboxes only.
      redraw();
      const wrap = table.closest('.rowlist');
      if (wrap) wrap.scrollTop = 0;
    };
    window[name] = function(rows) {
      if (!Array.isArray(rows)) return render.apply(this,arguments);
      const q = $(extra)?.value.trim().toLowerCase();
      if (q) {
        const linked = new Map((visa ? window.DB.recruitmentCases : window.DB.visaRecords).map(r=>[r.id,r]));
        rows = rows.filter(r=>{
          const other = linked.get(visa ? r.linkedRecruitmentCaseId : r.linkedVisaId);
          const fields = visa ? [r.fullName,r.visaDocumentNumber,r.sponsorId,r.crNumber,r.visaCategory,r.nationality,
            r.stampingCity,r.gender,r.qiwaDate,r.expirationDate,r.agencyDelegationNumber,r.ratificationDate,r.registeredAgencyName,
            r.client,r.passport,r.mofaApplicationNumber,r.visaNumber,r.statusVisa,r.candidateVisaDate,r.candidateVisaExpiration,other?.name]
            : [r.name,r.passport,r.iqama,r.client,r.nationality,r.position,r.stage,r.agency,r.recruitmentType,r.visaCategory,
              r.notes,r.id,r.linkedVisaId,r.legacyStatus,other?.visaDocumentNumber,other?.visaNumber,other?.sponsorId,
              other?.crNumber,other?.registeredAgencyName,other?.statusVisa,other?.stampingCity];
          return fields.join(' ').toLowerCase().includes(q);
        });
      }
      if (sort?.value) {
        const field = sort.value === 'client' ? 'client' : visa ? 'fullName' : 'name';
        const dir = sort.value === 'name-desc' ? -1 : 1;
        rows = rows.slice().sort((a,b)=>dir*collator.compare(a[field]||'',b[field]||''));
      }
      const filters = [...panel.querySelectorAll('select[id*="Filter"],input[id$="Search"],.ws-scope-head h3')]
        .filter(el=>!el.id.startsWith('vupb') && (el.value || el.textContent && el.tagName==='H3')).map(el=>[el.id,el.value ?? el.textContent]);
      const start = range(key, rows.length, panel.querySelector('.ws-table-tools'), changePage, JSON.stringify([filters,sort?.value]));
      const result = render.call(this, rows.slice(start,start+50));
      const note = $(key+'RowCapNote');
      if (note && rows.length > 50) note.textContent = rows.length.toLocaleString('en')+' matches · select all applies to this page';
      return result;
    };
    sort?.addEventListener('change',redraw);
    document.addEventListener('input',event=>{if(event.target.id===extra) redraw();});
  }
  document.addEventListener('DOMContentLoaded',()=>{install('visa');install('pipeline');});
})();
