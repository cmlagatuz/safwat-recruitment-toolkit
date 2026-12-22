/* Regression: R-05 must remain legible in Graphite, Midnight, and Light.
 * Full site's stylesheet cascade, synthetic applicant/visa data, no live requests. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const source = fs.readFileSync('public/index.html', 'utf8');
const markup = source.replace(/<!--[\s\S]*?-->/g, '')
  .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, '')
  .replace(/<link\b[^>]*>/gi, '');
const fixture = {
  recruitmentCases: [
    {id:'DEMO-01', client:'Construction Demo',name:'SYNTHETIC DEMO APPLICANT',
      position:'MASON',stage:'VISA ON PROGRESS',nationality:'FILIPINO',
      policeClearanceStatus:'Completed',tasheerStatus:'Processing',mofaStatus:'Pending',
      passport:'DO-NOT-RELEASE-111',medicalExpiryDate:'2026-01-01',
      agency:'HORIZON PROFESSIONAL MANAGEMENT SERVICES LICENCE NO. DEMO-ALPHA-2026/9876/REGISTRY/OPERATIONS-TEAM-STAFFING-RECRUITMENT-AND-DEPLOYMENT-DESK',
      linkedVisaId:'DEMO-VISA-01',dateOfferSent:'2026-10-01'},
    {id:'DEMO-02', client:'Construction Demo',name:'SECOND SYNTHETIC APPLICANT',
      position:'DRIVER',stage:'MEDICAL ON PROGRESS',nationality:'INDIAN'}
  ],
  visaRecords: [
    {id:'DEMO-VISA-01', client:'Construction Demo',statusVisa:'ALLOCATED',
      linkedRecruitmentCaseId:'DEMO-01',visaNumber:'DO-NOT-RELEASE-VISA'},
    {id:'DEMO-VISA-ONLY',client:'Visa Only Demo',statusVisa:'USED'}
  ]
};
function luminance(css) {
  // Chromium may return color(srgb ...) after a CSS color-mix() hover.
  // sRGB functional channels already range 0..1, unlike rgb()'s 0..255.
  const raw=String(css).trim();
  const nums=raw.match(/(?:\d*\.)?\d+(?:[eE][+-]?\d+)?/g);
  assert.ok(nums&&nums.length>=3,'Unsupported CSS color: '+css);
  const normalized=raw.startsWith('color(srgb ')
    ? nums.slice(0,3).map(Number)
    : nums.slice(0,3).map(x=>Number(x)/255);
  const channels=normalized.map(c=>c<=.04045 ? c/12.92 : ((c+.055)/1.055)**2.4);
  return channels[0]*.2126+channels[1]*.7152+channels[2]*.0722;
}
function ratio(foreground,background) {
  const a=luminance(foreground),b=luminance(background);
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05);
}
const directorySamples=[
  ['directory name','#ctDirectory .cs-project-name','#ctDirectory .cs-project'],
  ['directory count','#ctDirectory .cs-project strong','#ctDirectory .cs-project'],
  ['directory secondary','#ctDirectory .cs-project small','#ctDirectory .cs-project'],
  ['directory search','#csSearch','#csSearch'],
  ['directory message','#ctDirectory .ct-page-message','#ctDirectory .ct-page-message']
];
const projectSamples=[
  ['client heading','#ctProjectTitle','#ctProject .cs-report'],
  ['report status','#csStatus','#csStatus'],
  ['report notice','#ctProject .ct-information','#ctProject .ct-information'],
  ['filter label','#ctProject .ct-table-controls label:first-child','#ctProject .cs-report'],
  ['search field','#ctSearch','#ctSearch'],
  ['stage select','#ctFilter','#ctFilter'],
  ['privacy text','#ctProject .ct-privacy','#ctProject .cs-report'],
  ['header text','#ctColumns th:nth-child(2)','#ctColumns th:nth-child(2)'],
  ['odd row','#ctRows tr:first-child td:nth-child(2)','#ctRows tr:first-child td:nth-child(2)'],
  ['even row','#ctRows tr:nth-child(2) td:nth-child(2)','#ctRows tr:nth-child(2) td:nth-child(2)'],
  ['completed pill','#ctRows .ct-status-good','#ctRows .ct-status-good'],
  ['processing pill','#ctRows .ct-status-info','#ctRows .ct-status-info'],
  ['pending pill','#ctRows .ct-status-wait','#ctRows .ct-status-wait'],
  ['overview summary','#ctOverview > summary','#ctOverview'],
  ['metric number','#csMetrics .cs-metric strong','#csMetrics .cs-metric'],
  ['metric label','#csMetrics .cs-metric span','#csMetrics .cs-metric'],
  ['download action','#ctDownload','#ctDownload']
];
const profileSamples=[
  ['applicant name','#ctProfileTitle','#ctProfile .ct-profile-header'],
  ['applicant subtitle','#ctProfileSubtitle','#ctProfile .ct-profile-header'],
  ['passport section','#ctProfileBody .ct-detail-card h3','#ctProfileBody .ct-detail-card'],
  ['field label','#ctProfileBody .ct-fields dt','#ctProfileBody .ct-detail-card'],
  ['field content','#ctProfileBody .ct-fields dd','#ctProfileBody .ct-detail-card'],
  ['remark','#ctProfileBody .ct-remark-copy','#ctProfileBody .ct-remark-copy']
];
async function checkPalette(page,mode,samples,surface) {
  await page.evaluate(mode=>{
    document.body.dataset.appearance=mode;
    document.body.classList.toggle('ent-dark',mode!=='light');
  },mode);
  const measured=await page.evaluate(samples=>samples.map(([label,front,back])=>{
    const f=document.querySelector(front),b=document.querySelector(back);
    if(!f||!b)return {label,missing:true};
    return {label,foreground:getComputedStyle(f).color,
      background:getComputedStyle(b).backgroundColor};
  }),samples);
  for(const item of measured) {
    assert.equal(item.missing,undefined,mode+' missing '+item.label);
    const contrast=ratio(item.foreground,item.background);
    assert.ok(contrast>=4.5,mode+' '+item.label+' has '+contrast.toFixed(2)+
      ': '+item.foreground+' on '+item.background+'; require >=4.5');
  }
  const bg=await page.locator(surface).evaluate(el=>getComputedStyle(el).backgroundColor);
  if(mode==='light')assert.ok(luminance(bg)>.76,mode+' surface should be light: '+bg);
  else assert.ok(luminance(bg)<.14,mode+' surface should be dark: '+bg);
}
async function checkActionAlignment(page,mode) {
  const scroller=page.locator('#ctProject .ct-table-scroll');
  await scroller.evaluate(el=>{el.scrollLeft=el.scrollWidth;});
  const values=await page.locator('#ctRows tr:first-child').evaluate(row=>{
    const agencyCell=row.querySelector('td.ct-agency-cell');
    const label=row.querySelector('.ct-agency-name');
    const actionCell=row.querySelector('td.ct-action-cell');
    const button=actionCell?.querySelector('button.ct-view');
    const toBox=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
    const style=getComputedStyle(label);
    return {
      agency:agencyCell?toBox(agencyCell):null,
      label:label?toBox(label):null,
      action:actionCell?toBox(actionCell):null,
      button:button?toBox(button):null,
      lineHeight:parseFloat(style.lineHeight),
      whiteSpace:style.whiteSpace,wordWrap:style.overflowWrap,
      text:label?.textContent,
      actionPosition:getComputedStyle(actionCell).position
    };
  });
  assert.ok(values.agency && values.label && values.action && values.button,
    mode+' must render distinct Agent / Office and action cells');
  assert.match(values.text,/HORIZON PROFESSIONAL MANAGEMENT SERVICES/);
  assert.equal(values.whiteSpace,'normal',mode+' office name must allow wrapping');
  assert.equal(values.wordWrap,'anywhere',mode+' office reference must wrap long tokens');
  assert.ok(values.label.height>values.lineHeight*1.6,
    mode+' full office entry must occupy multiple lines rather than overflow');
  assert.ok(values.agency.right<=values.action.left+1.5,
    mode+' agency cell crosses Actions boundary: '+JSON.stringify(values));
  assert.ok(values.label.right<=values.action.left+1.5,
    mode+' office text block crosses View button: '+JSON.stringify(values));
  assert.ok(values.button.left>=values.action.left-1&&values.button.right<=values.action.right+1,
    mode+' View button must stay fully within its own cell: '+JSON.stringify(values));
  assert.equal(values.actionPosition,'sticky',mode+' Actions column should remain pinned');
  await scroller.evaluate(el=>{el.scrollLeft=Math.floor((el.scrollWidth-el.clientWidth)*.5);});
  // The aggregate report test may have scrolled the page below the tracker.
  // Bring the real button into view before checking the browser hit target.
  const button=page.locator('#ctRows tr:first-child button.ct-view');
  // A real Playwright trial click tests the same actionability as user input:
  // visibility, viewport scrolling, pointer hit target and no interception.
  // Unlike elementFromPoint at a cached coordinate, it handles independently
  // scrolling the page and the horizontal table without triggering navigation.
  await button.click({trial:true,timeout:10000});
}
(async ()=>{
  const browser=await chromium.launch({headless:true,
    ...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{})});
  const page=await browser.newPage({viewport:{width:1440,height:900}});
  const errors=[],external=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',route=>{
    if(route.request().url()==='https://safwat.test/')
      return route.fulfill({status:200,contentType:'text/html',body:markup});
    // Official logo is a local static resource, not an external data transfer.
    if(route.request().url()==='https://safwat.test/images/safwahr-workspace-logo.svg')
      return route.fulfill({status:200,contentType:'image/svg+xml',
        body:fs.readFileSync('public/images/safwahr-workspace-logo.svg')});
    external.push(route.request().url());
    return route.abort();
  });
  try {
    await page.goto('https://safwat.test/',{waitUntil:'domcontentloaded'});
    for (const file of [
      'public/css/legacy/001-root.css',
      'public/css/client-status.css',
      'public/css/client-documentation.css',
      'public/css/client-portal-v2.css',
      'public/css/workspace.css',
      'public/css/appearance.css',
      'public/css/enterprise-finish.css'
    ])await page.addStyleTag({path:file});
    for (const file of [
      'public/js/toolkit-core.js','public/js/legacy/004-navigation.js',
      'public/js/client-status-core.js','public/js/client-status.js',
      'public/js/client-documentation-core.js','public/js/visa-pdf-core.js',
      'public/js/client-documentation.js'
    ])await page.addScriptTag({path:file});
    await page.evaluate(data=>{
      window.DB=data;document.body.dataset.appearance='dark';
      document.body.classList.add('ent-dark','ent-authenticated');
      // In an authenticated staff fixture the sign-in gate is no longer mounted.
      document.getElementById('entAuthGate')?.remove();
    },fixture);
    await page.locator('[data-tab="client-status"]').click();
    assert.equal(await page.locator('#ctDirectory').isVisible(),true);
    for(const mode of ['dark','black','light'])
      await checkPalette(page,mode,directorySamples,'#ctDirectory .cs-picker');

    await page.locator('.cs-project').filter({hasText:'Construction Demo'}).click();
    assert.equal(await page.locator('#ctRows tr').count(),2);
    await page.locator('#ctOverview > summary').click();
    for(const mode of ['dark','black','light']) {
      await checkPalette(page,mode,projectSamples,'#ctProject .cs-report');
      await checkActionAlignment(page,mode);
    }

    await page.locator('#ctRows [data-ct-ordinal="0"]').click();
    assert.equal(await page.locator('#ctProfile').isVisible(),true);
    assert.match(await page.locator('#ctProfileBody').innerText(),/DO-NOT-RELEASE-111/,'recorded passport is immediately shown to staff');
    for(const mode of ['dark','black','light'])
      await checkPalette(page,mode,profileSamples,'#ctProfile .ct-profile-header');
    assert.match(await page.locator('#ctProfileTitle').innerText(),/SYNTHETIC/);

    await page.locator('#ctClose').click();
    await page.locator('#ctBackToDirectory').click();
    await page.locator('.cs-project').filter({hasText:'Visa Only Demo'}).click();
    assert.equal(await page.locator('#ctRows tr').count(),0);
    assert.equal(await page.locator('#ctEmpty').isVisible(),true);
    assert.match(await page.locator('#ctEmpty').innerText(),/No applicant records/);
    assert.match(await page.locator('#csMetrics').textContent(),/Visa/);
    for(const mode of ['dark','black','light'])
      await checkPalette(page,mode,[
        ['empty applicants','#ctEmpty','#ctEmpty'],
        ['empty page controls','#ctPage','#ctProject .cs-report']
      ],'#ctProject .cs-report');
    await page.setViewportSize({width:390,height:844});
    const sizes=await page.locator('.ct-table-scroll').evaluate(el=>({
      left:el.getBoundingClientRect().left,right:el.getBoundingClientRect().right,
      viewport:window.innerWidth,scrollWidth:el.scrollWidth,clientWidth:el.clientWidth
    }));
    assert.ok(sizes.left>=-2&&sizes.right<=sizes.viewport+2,
      'phone scroll container extends outside viewport: '+JSON.stringify(sizes));
    assert.ok(sizes.scrollWidth>sizes.clientWidth,'wide table must scroll within phone');
    // Validate the same Action geometry on a narrow viewport with a long office value.
    await page.locator('#ctBackToDirectory').click();
    await page.locator('.cs-project').filter({hasText:'Construction Demo'}).click();
    for(const mode of ['dark','black','light']) {
      await page.evaluate(next=>{
        document.body.dataset.appearance=next;
        document.body.classList.toggle('ent-dark',next!=='light');
      },mode);
      await checkActionAlignment(page,'phone '+mode);
    }

    await page.evaluate(()=>document.body.classList.remove('ent-authenticated'));
    await page.waitForFunction(()=>document.querySelectorAll('#ctRows tr').length===0);
    assert.equal(await page.locator('#ctEmpty').isVisible(),false);
    assert.deepEqual(errors,[],'no JavaScript exceptions');
    assert.deepEqual(external,[],'no external network requests');
    console.log('R-05 theme PASS: all themes, readable full agency names, pinned accessible View controls, desktop/phone geometry, privacy, session cleanup and network isolation.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
