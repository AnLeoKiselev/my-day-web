// The operator's route lines miss some stops (line 18 by up to a kilometre). Where a stretch between two stops
// does not fit, it is replaced with the road between them (OSRM on OpenStreetMap data). Only public stop
// coordinates are sent. A failed request leaves that trip's original line untouched.
// Usage: node tools/road-shapes.js <bus-net.json>
'use strict';
const fs = require('fs');

const NEAR = 30, R = Math.PI / 180;
const meters = (a, b) => 6371000 * Math.hypot((a[1] - b[1]) * R * Math.cos((a[0] + b[0]) * R / 2), (a[0] - b[0]) * R);
function project(p, a, b) {
  const c = Math.cos(p[0] * R), dx = (b[1] - a[1]) * c, dy = b[0] - a[0];
  const f = Math.max(0, Math.min(1, ((p[1] - a[1]) * c * dx + (p[0] - a[0]) * dy) / (dx * dx + dy * dy || 1)));
  const point = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
  return { point, f, d: meters(p, point) };
}
// First place at or after `from` where the line passes the stop.
function pass(shape, stop, from) {
  let best = null;
  for (let i = from.i; i < shape.length - 1; i++) {
    const x = project(stop, shape[i], shape[i + 1]);
    if (i === from.i && x.f < from.f) continue;
    if (x.d <= NEAR && (!best || x.d < best.d)) best = { i, f: x.f, d: x.d, point: x.point };
    else if (best && x.d > NEAR) break;
  }
  return best;
}
// Stretch of the operator's line from stop a to stop b, or null when it does not really connect them.
function stretch(shape, a, b, from) {
  const start = pass(shape, a, from) || pass(shape, a, { i: 0, f: 0 });
  const end = start && pass(shape, b, start);
  if (!end) return null;
  const points = [start.point, ...shape.slice(start.i + 1, end.i + 1).map(p => [p[0], p[1]]), end.point];
  const length = points.slice(1).reduce((sum, p, i) => sum + meters(points[i], p), 0);
  return length <= meters(a, b) * 3 + 150 ? { points, end } : null;
}

async function fill(net, stopIndexes, route) {
  const cache = new Map(), done = new Map();
  let fixed = 0, failed = 0, roads = 0;
  for (const trip of net.trips) {
    const [, , , , idx] = trip, id = trip[8];
    if (!idx.some(i => stopIndexes.has(i))) continue;
    const key = id + '|' + idx.join(',');
    if (!done.has(key)) {
      const shape = net.shapes[id] || [], points = [];
      let from = { i: 0, f: 0 }, replaced = 0, ok = true;
      for (let n = 0; n < idx.length - 1 && ok; n++) {
        const a = [net.stops[idx[n]][2], net.stops[idx[n]][3]], b = [net.stops[idx[n + 1]][2], net.stops[idx[n + 1]][3]];
        const own = stretch(shape, a, b, from);
        let part = own?.points;
        if (own) from = own.end;
        else {
          const pair = idx[n] + '>' + idx[n + 1];
          if (!cache.has(pair)) { cache.set(pair, await route(a, b).catch(() => null)); roads++; }
          part = cache.get(pair);
          replaced++;
        }
        if (part) points.push(...part); else ok = false;
      }
      let result = null;
      if (!ok) failed++;
      else if (replaced) {
        result = 'road' + ++fixed;
        net.shapes[result] = points.map(p => [Math.round(p[0] * 1e5) / 1e5, Math.round(p[1] * 1e5) / 1e5, null]);
      }
      done.set(key, result);
    }
    if (done.get(key)) trip[8] = done.get(key);
  }
  return { fixed, failed, roads };
}

async function osrm(a, b) {
  await new Promise(r => setTimeout(r, 1100)); // the public server allows one request a second
  const url = `https://router.project-osrm.org/route/v1/driving/${a[1]},${a[0]};${b[1]},${b[0]}?overview=full&geometries=geojson`;
  const reply = await (await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'my-day-web timetable build' } })).json();
  if (reply.code !== 'Ok') throw new Error(reply.code);
  return reply.routes[0].geometry.coordinates.map(p => [p[1], p[0]]);
}

module.exports = { fill };
if (require.main === module) {
  const net = JSON.parse(fs.readFileSync(process.argv[2]));
  // The stops of web/bus.js: home, the rink platform and the car park stops.
  const wanted = new Set();
  net.stops.forEach((s, i) => { if (['352', '260', '3149'].includes(String(s[0])) || String(s[1]).toLowerCase().replace(/[^a-z0-9]/g, '').includes('parcheggioghiaie')) wanted.add(i); });
  fill(net, wanted, osrm).then(result => {
    fs.writeFileSync(process.argv[2], JSON.stringify(net));
    console.log('route lines rebuilt ' + result.fixed + ', left as they were ' + result.failed + ', road requests ' + result.roads);
  });
}
