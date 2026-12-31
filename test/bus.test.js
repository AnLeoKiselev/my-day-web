const test = require('node:test'), assert = require('node:assert'), fs = require('fs'), os = require('os'), path = require('path'), vm = require('vm');
const { build } = require('../tools/build-bus-data.js');
const web = f => fs.readFileSync(path.join(__dirname, '..', 'web', f), 'utf8');

function sample() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gtfs-'));
  const put = (n, t) => fs.writeFileSync(path.join(dir, n + '.txt'), t);
  put('stops', 'stop_id,stop_name,stop_lat,stop_lon,stop_code\n1,Alfa,46.06,11.13,a\n2,"Beta, Sud",46.05,11.13,b\n3,Piazza Dante,46.072,11.119,c\n');
  put('routes', 'route_id,route_short_name,route_color,route_text_color\nr,7,008C80,FFFFFF\n');
  put('trips', 'trip_id,route_id,service_id,trip_headsign,direction_id,shape_id\nt,r,s,Centro,0,sh\n');
  put('stop_times', 'trip_id,stop_id,stop_sequence,departure_time,arrival_time,shape_dist_traveled\nt,3,3,10:20:00,10:20:00,2\nt,1,1,10:00:00,10:00:00,0\nt,2,2,10:10:00,10:10:00,1\n');
  put('shapes', 'shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence,shape_dist_traveled\nsh,46.05,11.13,2,1\nsh,46.06,11.13,1,0\n');
  put('calendar', 'service_id,start_date,end_date,sunday,monday,tuesday,wednesday,thursday,friday,saturday\ns,20260101,20271231,1,1,1,1,1,1,1\n');
  return dir;
}

test('timetable is converted to the network the map reads', () => {
  const net = build(sample());
  assert.deepStrictEqual(net.stops.map(s => s[1]), ['Alfa', 'Beta, Sud', 'Piazza Dante']);
  assert.deepStrictEqual(net.trips[0].slice(4, 6), [[0, 1, 2], [36000, 36600, 37200]]);
  assert.strictEqual(net.shapes.sh[0][0], 46.06);
  assert.strictEqual(net.colors['7'].c, '008c80');
});

test('the map script runs with browser stand-ins and builds its page', async () => {
  const net = build(sample()), context = { window: {}, console, setTimeout, clearTimeout };
  vm.createContext(context);
  vm.runInContext(web('bus-map.js'), context);
  const files = { 'trento-transit-network.json': net, 'trento-transit-gtfs-v6.json': { fetched: net.fetched, calendar: net.calendar, stops: { C: { id: '1', lat: 46.06, lon: 11.13, name: 'Alfa', rows: [] } } } };
  let page;
  await new Promise((done, fail) => {
    context.window.runTrentoMap({ homeIds: ['1'], rinkToIds: ['2'], rinkFromIds: ['2'] }, {
      FileManager: { local: () => ({ documentsDirectory: () => '', joinPath: (a, b) => b, fileExists: p => p in files, readString: p => JSON.stringify(files[p]) }) },
      Keychain: { contains: k => k === 'trento-google-maps-key', get: () => 'KEY', set() {} },
      Alert: class { addAction() {} async presentAlert() { fail(new Error(this.message)); return -1; } },
      Location: { setAccuracyToHundredMeters() {}, current: async () => ({ latitude: 46.06, longitude: 11.13 }) },
      Timer: { schedule: (ms, r, run) => setTimeout(run, 5).unref() },
      Request: class { async loadJSON() { return { entity: [] }; } },
      WebView: class { async loadHTML(html, run) { page = { html, run }; done(); } present() { return new Promise(() => {}); } },
      Safari: {}, Script: { complete() {} }, Pasteboard: {}, DocumentPicker: {}, args: { queryParameters: {} }
    }).catch(fail);
  });
  assert.match(page.html, /id='departures'/);
  assert.strictEqual(typeof page.run.page, 'function');
  assert.strictEqual(page.run.data.stop.name, 'Alfa');
});

test('no personal stops are published', () => {
  for (const f of ['bus-map.js', 'bus.js', 'bus.html']) assert.doesNotMatch(web(f), /gorizia|adamello|ghiaie|fersina|\b352\b|\b260\b|3149/i, f);
});
