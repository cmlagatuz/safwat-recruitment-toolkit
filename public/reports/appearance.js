// Only a color preference is stored. Report permissions and sessions are separate.
(() => {
  'use strict';
  const html=document.documentElement, key='safwat.reports.appearance';
  let theme='dark';
  try {
    const saved=localStorage.getItem(key)||localStorage.getItem('safwat.workspace.appearance');
    if(['light','dark','black'].includes(saved))theme=saved;
  } catch {}
  html.dataset.theme=theme;
  document.addEventListener('DOMContentLoaded',()=>{
    const toggle=document.getElementById('theme');
    function paint(){
      html.dataset.theme=theme;
      const text=theme==='light'?'Switch to dark':'Switch to light';
      toggle.title=text;
      toggle.setAttribute('aria-label',text);
    }
    paint();
    toggle.onclick=()=>{
      theme=theme==='light'?'dark':'light';
      paint();
      try{localStorage.setItem(key,theme)}catch{}
    };
    const sections=document.querySelectorAll('.rail a');
    const active=()=>{
      for(const a of sections){
        if(a.hash===(location.hash||sections[0].hash))a.setAttribute('aria-current','location');
        else a.removeAttribute('aria-current');
      }
    };
    active();window.addEventListener('hashchange',active);
    const clock=document.getElementById('reportClock');
    const fmt=new Intl.DateTimeFormat('en-GB',{weekday:'long',day:'numeric',month:'long',timeZone:'Asia/Riyadh'});
    const time=new Intl.DateTimeFormat('en-GB',{hour:'2-digit',minute:'2-digit',timeZone:'Asia/Riyadh'});
    function tick(){
      const now=new Date();
      clock.textContent=fmt.format(now)+' · '+time.format(now)+' AST';
      clock.dateTime=now.toISOString();
    }
    tick();setInterval(tick,30000);
    for(const button of document.querySelectorAll('[data-reveal]')){
      const field=document.getElementById(button.dataset.reveal);
      const mask=hide=>{
        field.type=hide?'password':'text';
        button.setAttribute('aria-pressed',String(!hide));
        button.title=hide?'Show password':'Hide password';
        button.setAttribute('aria-label',button.title);
      };
      button.onclick=()=>mask(field.type==='text');
      field.form.addEventListener('submit',()=>mask(true));
      window.addEventListener('pagehide',()=>mask(true));
    }
  });
})();
