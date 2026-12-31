// Public GTFS (unpacked directory) -> compact network file for the bus map, the same shape Trento Sync writes.
'use strict';
const fs = require('fs'), path = require('path');

function csv(s) {
  const rows = [];
  let row = [], v = '', q = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') { if (q && s[i + 1] === '"') { v += '"'; i++; } else q = !q; }
    else if (c === ',' && !q) { row.push(v); v = ''; }
    else if (c === '\n' && !q) { row.push(v.replace(/\r$/, '')); rows.push(row); row = []; v = ''; }
    else v += c;
  }
  if (v || row.length) { row.push(v.replace(/\r$/, '')); rows.push(row); }
  const head = rows.shift().map(x => x.replace(/^\uFEFF/, ''));
  return rows.filter(r => r.length === head.length).map(r => Object.fromEntries(head.map((k, i) => [k, r[i]])));
}
const num = x => (x !== undefined && x !== '' && Number.isFinite(Number(x)) ? Number(x) : null);
const toSec = s => { const m = /^(\d+):(\d\d):(\d\d)$/.exec(String(s || '').trim()); return m ? m[1] * 3600 + m[2] * 60 + +m[3] : null; };

function build(dir) {
  const read = (name, optional) => {
    const file = path.join(dir, name + '.txt');
    if (optional && !fs.existsSync(file)) return [];
    return csv(fs.readFileSync(file, 'utf8'));
  };
  const stops = new Map(read('stops').map(s => [s.stop_id, s]));
  const routeRows = read('routes');
  const routes = new Map(routeRows.map(r => [r.route_id, String(r.route_short_name || r.route_id)]));
  const trips = new Map(read('trips').map(t => [t.trip_id, t]));
  const net = { v: 2, fetched: Date.now(), stops: [], trips: [], colors: {}, shapes: {}, calendar: {}, exceptions: {} };
  const grouped = new Map();
  for (const t of read('stop_times')) {
    if (!trips.has(t.trip_id) || !stops.has(t.stop_id)) continue;
    if (!grouped.has(t.trip_id)) grouped.set(t.trip_id, []);
    let sec = toSec(t.departure_time);
    if (sec === null) sec = toSec(t.arrival_time);
    grouped.get(t.trip_id).push([Number(t.stop_sequence), t.stop_id, sec, num(t.shape_dist_traveled)]);
  }
  const stopNo = new Map();
  for (const [tripId, g] of grouped) {
    g.sort((a, b) => a[0] - b[0]);
    const idx = [], secs = [], seqs = [], dists = [];
    let last = null;
    for (const [seq, sid, sec, dist] of g) {
      const v = sec === null ? last : sec;
      if (v === null) continue;
      last = v;
      let n = stopNo.get(sid);
      if (n === undefined) {
        const s = stops.get(sid);
        n = net.stops.length;
        stopNo.set(sid, n);
        net.stops.push([sid, s.stop_name, Math.round(s.stop_lat * 1e6) / 1e6, Math.round(s.stop_lon * 1e6) / 1e6, String(s.stop_code || '')]);
      }
      idx.push(n); secs.push(v); seqs.push(seq); dists.push(dist);
    }
    if (idx.length < 2) continue;
    const t = trips.get(tripId);
    net.trips.push([routes.get(t.route_id), t.service_id, t.direction_id === undefined ? '' : t.direction_id, t.trip_headsign || '', idx, secs, tripId, t.route_id, t.shape_id || '',
      seqs.every((x, i) => x === seqs[0] + i) ? seqs[0] : seqs,
      dists.every(x => x !== null) ? dists.map(x => Math.round(x * 1000) / 1000) : null]);
  }
  const used = new Set(net.trips.map(x => x[8]).filter(Boolean));
  const points = new Map();
  for (const p of read('shapes', true)) {
    const lat = num(p.shape_pt_lat), lon = num(p.shape_pt_lon);
    if (!used.has(p.shape_id) || lat === null || lon === null) continue;
    const d = num(p.shape_dist_traveled);
    if (!points.has(p.shape_id)) points.set(p.shape_id, []);
    points.get(p.shape_id).push([Number(p.shape_pt_sequence), Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5, d === null ? null : Math.round(d * 1000) / 1000]);
  }
  for (const [id, list] of points) net.shapes[id] = list.sort((a, b) => a[0] - b[0]).map(p => p.slice(1));
  for (const r of routeRows) {
    const hex = x => (/^#?[0-9a-f]{6}$/i.test(String(x || '').trim()) ? String(x).trim().replace('#', '').toLowerCase() : '');
    const name = routes.get(r.route_id);
    if (hex(r.route_color) && !net.colors[name]) net.colors[name] = { c: hex(r.route_color), t: hex(r.route_text_color) };
  }
  for (const c of read('calendar', true)) net.calendar[c.service_id] = [c.start_date, c.end_date,
    ...['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].map(k => +c[k])];
  for (const c of read('calendar_dates', true)) (net.exceptions[c.service_id] ||= {})[c.date] = +c.exception_type;
  if (!net.trips.length) throw new Error('No trips in the timetable');
  return net;
}

module.exports = { build };
if (require.main === module) {
  const net = build(process.argv[2]);
  fs.writeFileSync(process.argv[3], JSON.stringify(net));
  console.log('stops ' + net.stops.length + ', trips ' + net.trips.length + ', shapes ' + Object.keys(net.shapes).length);
}
