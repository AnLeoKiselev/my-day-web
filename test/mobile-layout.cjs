const { chromium, webkit, devices } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
// Exercise the exact public artifact allowlist, not the source directory that includes omitted assets.
const repo = path.join(__dirname,'..');
const workflow=fs.readFileSync(path.join(repo,'.github/workflows/pages.yml'),'utf8');
const files=/^\s*cp (web\/[^\n]+) dist\/$/m.exec(workflow)[1].split(' ');
const root = fs.mkdtempSync(path.join(repo,'pages-mobile-test-'));
process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
for(const file of files) fs.copyFileSync(path.join(repo,file),path.join(root,path.basename(file)));
// Emulate the exact static asset query strings used by both older H74.2 indexes.
const index = fs.readFileSync(path.join(root,'index.html'),'utf8');
const cachedIndex = version => index
 .replace('style.css?v=h7422','style.css?v=h742')
 .replace('h742.js?v=h7421',`h742.js?v=${version?'h7421':'h742'}`)
 .replace('app.js?v=h7422',`app.js?v=${version?'h7421':'h742'}`)
 .replace('версия 4.8.5 · 01.01.2027',`версия ${version?'4.8.1':'4.8'} · 01.01.2027`);
const mock = {date:'2026-12-31',mail:[{subject:'Пример письма'}],events:[{time:'19:30',title:'Пример события'}],tasks:[{id:'T1',section:'Личное',title:'Очень длинная тестовая задача для мобильной версии',due:'2026-12-29',status:'В работе',next:'Длинное описание для проверки переноса строки'},{id:'T2',section:'Работа',title:'Рабочая задача',due:'2026-12-30',status:'В работе'},{id:'T3',section:'Поиск',title:'Задача поиска',due:'2026-12-30',status:'В работе'}],review:[],done:[{id:'D1',section:'Личное',title:'Личное выполнено'},{id:'D2',section:'Проекты',title:'Проект выполнен'}],spending:{date:'2026-12-30',day:125.99,month:2600},canArrange:true};
// Verify painted/interactive geometry, not merely document.scrollWidth (which is clipped by design).
async function verifySectors(page,w,unknown){
 const g=await page.evaluate(()=>{
  const box=e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height}};
  const rects=e=>{const out=[];const walk=document.createTreeWalker(e,NodeFilter.SHOW_TEXT);while(walk.nextNode()){const n=walk.currentNode;if(!n.textContent.trim())continue;const r=document.createRange();r.selectNodeContents(n);for(const q of r.getClientRects())out.push({left:q.left,right:q.right,top:q.top,bottom:q.bottom,width:q.width,height:q.height})}return out};
  const areas=[...document.querySelectorAll('#areas .area')];
  const center=rects(document.querySelector('#ring > div:not(#areas)'));
  return {viewport:innerWidth,center,ring:box(document.querySelector('#ring')),items:areas.map(e=>{const s=e.querySelector('span'),r=box(e),sy=rects(s);const inset=parseFloat(getComputedStyle(e,'::after').top);const x=(r.left+r.right)/2,y=r.top-3;return{key:e.dataset.area,label:s.textContent,aria:e.getAttribute('aria-label'),whiteSpace:getComputedStyle(s).whiteSpace,wordBreak:getComputedStyle(s).wordBreak,metric:e.querySelector('b')?.textContent??null,box:r,labelRects:sy,children:[...e.children].filter(c=>getComputedStyle(c).display!=='none').map(box),targetHeight:r.height+2*Math.max(0,-inset),hit:e.contains(document.elementFromPoint(x,y)),pressed:e.getAttribute('aria-pressed')}})};
 });
 const intersects=(a,b)=>a.left<b.right-1&&a.right>b.left+1&&a.top<b.bottom-1&&a.bottom>b.top+1;
 assert.deepEqual(g.items.map(x=>x.key),['Личное','Работа и поиск','Проекты','AI Radar']);
 assert.deepEqual(g.items.map(x=>x.label),['Личное','Работа','Проекты','AI Radar']);
 assert.match(g.items[1].aria,/^Работа и поиск:/);
 assert.deepEqual(g.items.map(x=>x.metric),unknown?['—','—','—','—']:['50%','0%','100%','—']);
 assert.deepEqual(g.items.map(x=>x.pressed),['true','false','false','false']);
 for(const a of g.items){
  assert.equal(a.whiteSpace,'nowrap',`${w}: ${a.label} should not wrap`);
  assert.equal(a.wordBreak,'normal');
  assert.equal(new Set(a.labelRects.map(b=>Math.round(b.top))).size,1,`${w}: ${a.label} broken across lines`);
  assert(a.box.left>=-1&&a.box.right<=g.viewport+1,`${w}: ${a.label} outside screen: ${JSON.stringify(a.box)}`);
  assert(a.targetHeight>=44&&a.box.width>=44,`${w}: ${a.label} not 44px effective hit area`);
  const button=page.locator('#areas .area').filter({hasText:a.label});
  await button.scrollIntoViewIfNeeded();
  assert(await button.evaluate(e=>{const r=e.getBoundingClientRect(),x=(r.left+r.right)/2;return [r.top-3,r.bottom+3].some(y=>y>=0&&y<innerHeight&&e.contains(document.elementFromPoint(x,y))) }),`${w}: ${a.label} pseudo touch area inaccessible`);
  for(const child of [...a.children,...a.labelRects])assert(child.left>=a.box.left-1&&child.right<=a.box.right+1&&child.top>=a.box.top-1&&child.bottom<=a.box.bottom+1,`${w}: clipped ${a.label}`);
  for(const b of g.items.filter(b=>b!==a))assert(!intersects(a.box,b.box),`${w}: pills overlap: ${a.label}/${b.label}`);
  for(const b of g.center)assert(!intersects(a.box,b),`${w}: ${a.label} covers center text: ${JSON.stringify({button:a.box,text:b})}`);
 }
 assert.equal(await page.locator('#ring-value').textContent(),unknown?'—':'40%');
 return g.items.map(({label,box,targetHeight})=>({label,box,targetHeight}));
}
(async()=>{
const engine=process.env.MOBILE_ENGINE||'chromium';
const scale=Number(process.env.MOBILE_TEXT_SCALE||1);
assert([1,1.25,1.5].includes(scale),'supported text scales are 1, 1.25, 1.5');
const shot=process.env.SCREENSHOT_PATH || '/tmp/myday-mobile.png';
const shotFor=(w,h,cached,unknown)=>shot.replace(/\.png$/,'')+`-${engine}-${w}x${h}-${scale}-${cached??'current'}${unknown?'-unknown':''}.png`;
const browser=await (engine==='webkit'?webkit.launch({headless:true}):chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',headless:true}));
const failures=[];
for(const {w,h=844,cached=null,unknown=false} of (scale===1?[{w:320},{w:375},{w:390},{w:430},{w:844,h:390},{w:390,cached:0},{w:390,cached:1},{w:320,unknown:true},{w:390,unknown:true}]:[{w:320},{w:375},{w:390},{w:430}])) {
 const ctx=await browser.newContext({...devices['iPhone 13'], viewport:{width:w,height:h},serviceWorkers:'block'});
 const page=await ctx.newPage(); const errors=[];
 try {
 page.on('pageerror', e=>errors.push(String(e)));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='anleokiselev.github.io'){
   let n=u.pathname.split('/').pop()||'index.html';
   if(n==='index.html'&&cached!==null) return r.fulfill({contentType:'text/html',body:cachedIndex(cached)});
   if(n==='config.js') return r.fulfill({contentType:'application/javascript',body:'window.MY_DAY_CONFIG={clientId:"example.apps.googleusercontent.com",deploymentId:"12345678901234567890",services:{}};'});
   if(fs.existsSync(path.join(root,n))&&fs.statSync(path.join(root,n)).isFile()) return r.fulfill({path:path.join(root,n)});
  }
  if(u.hostname==='accounts.google.com') return r.fulfill({contentType:'application/javascript',body:'window.google={accounts:{oauth2:{initTokenClient(o){return {...o,requestAccessToken(){this.callback({access_token:"synthetic",expires_in:3600,scope:"https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.readonly"})}}}}}};'});
  if(u.hostname==='script.googleapis.com') {
   const method=r.request().postDataJSON().function; let result=method==='getStats'?{date:mock.date,snapshots:[],spending:[]}:unknown?{...mock,done:undefined}:mock;
   return r.fulfill({json:{done:true,response:{result}},headers:{'access-control-allow-origin':'*'}});
  }
  if(u.hostname==='api.open-meteo.com') return r.fulfill({json:{current:{temperature_2m:8,weather_code:3}},headers:{'access-control-allow-origin':'*'}});
  return r.abort();
 });
 await page.goto('https://anleokiselev.github.io/my-day-web/');
 await page.getByRole('button',{name:'Войти через Google'}).click();await page.locator('#dashboard').waitFor();
 await page.locator('#weather b').waitFor();
 // Separate QA evidence models accessibility text scaling without altering production CSS.
 if(scale!==1) await page.evaluate(f=>{for(const e of document.querySelectorAll('#areas .area,#ring-note,#ring-note small,#ring-value'))e.style.fontSize=parseFloat(getComputedStyle(e).fontSize)*f+'px';},scale);
 await page.screenshot({path:shotFor(w,h,cached,unknown),fullPage:false});
 if(w===390&&cached===null&&!unknown)await page.screenshot({path:shot,fullPage:false});
 const dimensions=await page.evaluate(()=>{
  let p=e=>e.getBoundingClientRect();
  const tabs=[...document.querySelectorAll('#views button')];
  return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    clipped:tabs.filter(b=>b.scrollWidth>b.clientWidth).map(b=>b.textContent),
    mailAboveAdd:p(document.querySelector('#mail-approval')).bottom<=p(document.querySelector('#add-toggle')).top,
    minTap:Math.min(...tabs.map(b=>p(b).height))};
 });
 assert.equal(dimensions.scrollWidth,dimensions.viewport);assert.equal(dimensions.clipped.length,0);assert(dimensions.mailAboveAdd);assert(dimensions.minTap>=44);
 const sectorBoxes=await verifySectors(page,w,unknown);
  assert(await page.locator('#decision-status').textContent()==='Количество неизвестно');
 assert(await page.locator('#mail-approval').boundingBox().then(async b=>b.y<(await page.locator('#ring').boundingBox()).y));
 await page.locator('[data-area="Работа и поиск"]').click();
 assert.equal(await page.locator('[data-area="Работа и поиск"]').getAttribute('aria-pressed'),'true');
 assert.deepEqual((await page.locator('[data-card-id]').evaluateAll(es=>es.map(e=>e.dataset.cardId).sort())),['T2','T3']);
 await page.locator('[data-area="Проекты"]').click();assert.equal(await page.locator('[data-area="Проекты"]').getAttribute('aria-pressed'),'true');
 await page.locator('[data-area="AI Radar"]').click();assert(await page.locator('#radar-panel').isVisible());assert(!(await page.locator('#task-content').isVisible()));
 await page.locator('#all-areas').click();assert(await page.locator('#task-content').isVisible());
 await page.locator('#mail-approval button').click();await page.locator('#view-approval').waitFor();assert(await page.locator('#view-approval button').isDisabled());assert(await page.getByRole('link',{name:'Открыть тест'}).isVisible());
 await page.locator('#views [data-view=today]').click();await page.locator('#view-today').waitFor();
 await page.locator('#add-toggle').click();await page.locator('#add-panel').waitFor();await page.locator('#add-cancel').click();
 await page.locator('#views [data-view=calls]').click();await page.locator('#view-calls').waitFor();await page.locator('#views [data-view=today]').click();
 assert.deepEqual(errors,[]); console.log(engine,w,h,cached!==null?'cached H74.2 index '+cached:'current index',unknown?'unknown':'known',JSON.stringify({dimensions,sectorBoxes}),'navigation PASS');
 }catch(e){const name=`${engine} ${w}x${h} ${scale} ${cached??'current'} ${unknown?'unknown':'known'}`;failures.push(`${name}: ${e.message}`);console.error(name,e.stack); } finally {await ctx.close();}
}
await browser.close();
if(failures.length)throw Error(failures.join('\n'));
})().catch(e=>{console.error(e);process.exit(1)});
