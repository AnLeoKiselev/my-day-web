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

test('no API key is published', () => {
  for (const f of ['bus-map.js', 'bus.js', 'bus.html']) assert.doesNotMatch(web(f), /AIza[0-9A-Za-z_-]{20}/, f);
});

test('a stretch the route line misses is taken from the road; a good line is kept', async () => {
  const { fill } = require('../tools/road-shapes.js');
  const stops = [['1', 'A', 46.0, 11.0], ['2', 'B', 46.0, 11.002], ['3', 'C', 46.002, 11.004]];
  const net = { stops, shapes: { s: [[46.0, 11.0, null], [46.0, 11.002, null]] },
    trips: [['18', 'x', '0', 'h', [0, 1, 2], [], 't1', 'r', 's'], ['2', 'x', '0', 'h', [0, 1], [], 't2', 'r', 's']] };
  const asked = [];
  const result = await fill(net, new Set([0]), async (a, b) => { asked.push([a, b]); return [a, [46.001, 11.003], b]; });
  assert.equal(asked.length, 1);
  assert.deepEqual(result, { fixed: 1, failed: 0, roads: 1 });
  assert.equal(net.trips[1][8], 's');
  const rebuilt = net.shapes[net.trips[0][8]];
  assert.deepEqual(rebuilt.at(-1).slice(0, 2), [46.002, 11.004]);
  assert.ok(rebuilt.some(p => p[0] === 46.001));
});

test('the walking path follows footpaths around a block, not the straight line', () => {
  const { walkRoute } = require('../web/bus-walk.js');
  // Three sides of a block; the fourth side (the straight line) is built over.
  const graph = { nodes: [[46, 11], [46.001, 11], [46.001, 11.001], [46, 11.001]], edges: [[0, 1], [1, 2], [2, 3]] };
  const route = walkRoute(graph, [46, 11], [46, 11.001]);
  assert.ok(route.meters > 280 && route.meters < 320);
  assert.ok(route.points.some(p => p[0] === 46.001));
  assert.equal(walkRoute(graph, [47, 11], [46, 11.001]), null);
});

test('the walk from home does not leave through the yard towards Via Maranza', () => {
  const { walkRoute } = require('../web/bus-walk.js');
  const graph = JSON.parse(web('bus-walk.json'));
  for (const stop of [[46.059878, 11.131346], [46.059886, 11.132267]]) {
    const route = walkRoute(graph, [46.05928, 11.13188], stop);
    assert.ok(route, 'a path still exists');
    assert.ok(!route.points.slice(1, -1).some(p => p[1] > 11.13250), 'it stays away from the eastern exit');
  }
});
