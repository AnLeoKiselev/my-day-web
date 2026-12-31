// Runs the published bus page against a real timetable with a recording stand-in for Google Maps.
// Usage: node tools/check-bus.cjs <dir with the web files and bus-net.json>
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.resolve(process.argv[2]);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((q, r) => {
  const file = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!file.startsWith(root) || !fs.existsSync(file)) { r.statusCode = 404; return r.end(); }
  r.setHeader('content-type', types[path.extname(file)] || 'text/plain'); r.end(fs.readFileSync(file));
});
const FAKE = `window.drawn=[];
const at=p=>p&&[+(p.lat??0).toFixed?.(4),+(p.lng??0).toFixed?.(4)];
class Line{constructor(o){this.o=o;this.on=!!o.map;drawn.push(this)}setMap(m){this.on=!!m}}
class MapStub{addListener(){}fitBounds(){}moveCamera(){}panTo(){}setTilt(){}setZoom(){}getZoom(){return 16}getHeading(){return 0}}
window.google={maps:{RenderingType:{VECTOR:1},LatLngBounds:class{extend(){}},event:{addListenerOnce(){}},
importLibrary:async n=>n==='maps'?{Map:MapStub,Polyline:Line}:{AdvancedMarkerElement:class{}}}};
window.lines=()=>drawn.filter(l=>l.on).map(l=>{const p=l.o.path||[];return (l.o.strokeColor||'')+' '+p.length+'pt '+JSON.stringify(at(p[0]))+'>'+JSON.stringify(at(p[p.length-1]))});
window.initMap&&window.initMap();`;
(async () => {
  const net = JSON.parse(fs.readFileSync(path.join(root, 'bus-net.json')));
  const where = id => { const s = net.stops.find(x => String(x[0]) === id); return s && { latitude: s[2], longitude: s[3] }; };
  for (const id of ['352', '260', '3149']) console.log('stop', id, JSON.stringify(net.stops.find(x => String(x[0]) === id)?.slice(1, 4)));
  const lines = new Map();
  for (const t of net.trips) {
    const ids = t[4].map(i => String(net.stops[i][0]));
    for (const from of ['352', '260', '3149']) { const a = ids.indexOf(from); if (a >= 0 && a < ids.length - 1) lines.set(from + ' line ' + t[0] + ' to ' + net.stops[t[4].at(-1)][1], 1); }
  }
  console.log([...lines.keys()].sort().join('\n'));
  await new Promise(done => server.listen(0, done));
  const browser = await chromium.launch();
  const places = { home: where('352'), rink: where('3149'), centre: { latitude: 46.0701, longitude: 11.1214 }, nogps: null };
  for (const [place, geo] of Object.entries(places)) {
    const context = await browser.newContext({ viewport: { width: 390, height: 780 }, timezoneId: 'Europe/Rome', permissions: geo ? ['geolocation'] : [], geolocation: geo || undefined });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await context.route('https://maps.googleapis.com/**', r => r.fulfill({ contentType: 'text/javascript', body: FAKE }));
    await context.route('https://proxy.busone.app/**', r => r.fulfill({ json: { header: { timestamp: 1799735400 }, entity: [] }, headers: { 'access-control-allow-origin': '*' } }));
    await page.clock.install({ time: new Date('2027-01-12T07:30:00+01:00') });
    await page.goto(`http://127.0.0.1:${server.address().port}/bus.html`);
    await page.evaluate(() => localStorage.setItem('bus-config', JSON.stringify({ key: 'CHECK' })));
    await page.reload();
    for (let i = 0; i < 60 && !(await page.locator('#switch button').count()); i++) { await page.clock.runFor(1000); await new Promise(r => setTimeout(r, 500)); }
    await page.clock.runFor(8000);
    const buttons = await page.locator('#switch button').allInnerTexts();
    for (const name of buttons) {
      await page.locator('#switch button', { hasText: name }).click();
      await page.clock.runFor(6000);
      console.log(`\n== ${place} / ${name}`);
      console.log('heading:', (await page.locator('#heading').innerText()).replace(/\n/g, ' '));
      console.log('cards:', (await page.locator('#hero, #departures').allInnerTexts()).join(' ').replace(/\s+/g, ' ').slice(0, 420));
      console.log('lines:', (await page.evaluate(() => window.lines ? window.lines() : ['map not started'])).join(' | '));
    }
    if (!buttons.length) console.log(`\n== ${place}: no switch`, (await page.locator('body').innerText()).slice(0, 300));
    if (errors.length) console.log('errors:', errors.slice(0, 5).join(' / '));
    await context.close();
  }
  await browser.close(); server.close();
})().catch(e => { console.error(e); process.exit(1); });
