const { chromium, devices } = require('playwright');
const fs = require('fs'), path = require('path'), assert = require('node:assert/strict');
// Exercise the exact public artifact allowlist, not the source directory that includes omitted assets.
const repo = path.join(__dirname,'..');
const workflow=fs.readFileSync(path.join(repo,'.github/workflows/pages.yml'),'utf8');
const files=/^\s*cp (web\/[^\n]+) dist\/$/m.exec(workflow)[1].split(' ');
const root = fs.mkdtempSync(path.join(repo,'pages-mobile-test-'));
process.on('exit',()=>fs.rmSync(root,{recursive:true,force:true}));
for(const file of files) fs.copyFileSync(path.join(repo,file),path.join(root,path.basename(file)));
// Emulate a still-open H74.2 index requesting the old JS cache key on the next launch.
const cachedIndex = fs.readFileSync(path.join(root,'index.html'),'utf8').replace('h742.js?v=h7421','h742.js?v=h742').replace('app.js?v=h7421','app.js?v=h742').replace('версия 4.8.1 · 01.01.2027','версия 4.8 · 01.01.2027');
const mock = {date:'2026-12-31',mail:[{subject:'Пример письма'}],events:[{time:'19:30',title:'Пример события'}],tasks:[{id:'T1',section:'Личное',title:'Очень длинная тестовая задача для мобильной версии',due:'2026-12-29',status:'В работе',next:'Длинное описание для проверки переноса строки'},{id:'T2',section:'Личное',title:'Вторая задача',due:'2026-12-30',status:'В работе'},{id:'T3',section:'Работа',title:'Рабочая задача',status:'В работе'}],review:[],done:[],spending:{date:'2026-12-30',day:125.99,month:2600},canArrange:true};
(async()=>{
const browser=await chromium.launch({executablePath:process.env.CHROME_BIN || '/usr/bin/google-chrome',headless:true});
for(const {w,cached} of [{w:320},{w:375},{w:390},{w:430},{w:390,cached:true}]) {
 const ctx=await browser.newContext({...devices['iPhone 13'], viewport:{width:w,height:844},serviceWorkers:'block'});
 const page=await ctx.newPage(); const errors=[];
 page.on('pageerror', e=>errors.push(String(e)));
 await page.route('**/*',async r=>{
  const u=new URL(r.request().url());
  if(u.hostname==='anleokiselev.github.io'){
   let n=u.pathname.split('/').pop()||'index.html';
   if(n==='index.html'&&cached) return r.fulfill({contentType:'text/html',body:cachedIndex});
   if(n==='config.js') return r.fulfill({contentType:'application/javascript',body:'window.MY_DAY_CONFIG={clientId:"example.apps.googleusercontent.com",deploymentId:"12345678901234567890",services:{}};'});
   if(fs.existsSync(path.join(root,n))&&fs.statSync(path.join(root,n)).isFile()) return r.fulfill({path:path.join(root,n)});
  }
  if(u.hostname==='accounts.google.com') return r.fulfill({contentType:'application/javascript',body:'window.google={accounts:{oauth2:{initTokenClient(o){return {...o,requestAccessToken(){this.callback({access_token:"synthetic",expires_in:3600,scope:"https://www.googleapis.com/auth/spreadsheets https://www.googleapis.com/auth/calendar.readonly"})}}}}}};'});
  if(u.hostname==='script.googleapis.com') {
   const method=r.request().postDataJSON().function; let result=method==='getStats'?{date:mock.date,snapshots:[],spending:[]}:mock;
   return r.fulfill({json:{done:true,response:{result}},headers:{'access-control-allow-origin':'*'}});
  }
  if(u.hostname==='api.open-meteo.com') return r.fulfill({json:{current:{temperature_2m:8,weather_code:3}},headers:{'access-control-allow-origin':'*'}});
  return r.abort();
 });
 await page.goto('https://anleokiselev.github.io/my-day-web/');
 await page.getByRole('button',{name:'Войти через Google'}).click();await page.locator('#dashboard').waitFor();
 await page.locator('#weather b').waitFor();
 const dimensions=await page.evaluate(()=>{
  let p=e=>e.getBoundingClientRect();
  const tabs=[...document.querySelectorAll('#views button')];
  return {viewport:innerWidth,scrollWidth:document.documentElement.scrollWidth,
    clipped:tabs.filter(b=>b.scrollWidth>b.clientWidth).map(b=>b.textContent),
    mailAboveAdd:p(document.querySelector('#mail-approval')).bottom<=p(document.querySelector('#add-toggle')).top,
    minTap:Math.min(...tabs.map(b=>p(b).height))};
 });
 assert.equal(dimensions.scrollWidth,dimensions.viewport);assert.equal(dimensions.clipped.length,0);assert(dimensions.mailAboveAdd);assert(dimensions.minTap>=44);
 const labels=await page.locator('#areas button span').allTextContents();assert.deepEqual(labels,['Личное','Работа и поиск','Проекты','AI Radar']);
 assert(await page.locator('#decision-status').textContent()==='Количество неизвестно');
 assert(await page.locator('#mail-approval').boundingBox().then(async b=>b.y<(await page.locator('#ring').boundingBox()).y));
 await page.locator('[data-area="AI Radar"]').click();assert(await page.locator('#radar-panel').isVisible());assert(!(await page.locator('#task-content').isVisible()));
 await page.locator('#all-areas').click();assert(await page.locator('#task-content').isVisible());
 if(w===390&&!cached) await page.screenshot({path:process.env.SCREENSHOT_PATH || '/tmp/myday-mobile.png',fullPage:false});
 await page.locator('#mail-approval button').click();await page.locator('#view-approval').waitFor();assert(await page.locator('#view-approval button').isDisabled());assert(await page.getByRole('link',{name:'Открыть тест'}).isVisible());
 await page.locator('#views [data-view=today]').click();await page.locator('#view-today').waitFor();
 await page.locator('#add-toggle').click();await page.locator('#add-panel').waitFor();await page.locator('#add-cancel').click();
 await page.locator('#views [data-view=calls]').click();await page.locator('#view-calls').waitFor();await page.locator('#views [data-view=today]').click();
 assert.deepEqual(errors,[]); console.log(w,cached?'cached H74.2 index':'current index',JSON.stringify(dimensions),'navigation PASS'); await ctx.close();
}
await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
