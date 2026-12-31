// Footpaths around the places the bus map is used from, out of OpenStreetMap, as a small graph.
// The phone finds the walking path in it itself, so its position is never sent anywhere.
// Run by hand when paths change: node tools/build-walk.js web/bus-walk.json
'use strict';
const fs = require('fs');

// Home stops, the rink, the centre.
const AREAS = [[46.0599, 11.1318], [46.0417, 11.1237], [46.0690, 11.1205]], RADIUS = 900;
const query = '[out:json][timeout:60];(' + AREAS.map(([lat, lon]) =>
  `way(around:${RADIUS},${lat},${lon})["highway"]["highway"!~"^(motorway|trunk|motorway_link|trunk_link|construction|proposed|raceway|corridor|elevator|platform)$"]["foot"!~"^(no|private)$"]["access"!~"^(no|private)$"]["area"!="yes"];`).join('') + ');out body;>;out skel qt;';

// Stretches that are on the map but that the owner says cannot be walked: [from, to], each [lat, lon].
const BLOCKED = [
  [[46.059166, 11.132485], [46.059128, 11.132708]] // the yard drive by home has no way out to Via Maranza
];
const same = (a, b) => Math.abs(a[0] - b[0]) < 2e-6 && Math.abs(a[1] - b[1]) < 2e-6;
const blocked = (a, b) => BLOCKED.some(([p, q]) => (same(a, p) && same(b, q)) || (same(a, q) && same(b, p)));

function compact(elements) {
  const at = new Map(elements.filter(e => e.type === 'node').map(e => [e.id, [e.lat, e.lon]]));
  const links = new Map();
  const link = (a, b) => { if (!links.has(a)) links.set(a, new Set()); links.get(a).add(b); };
  for (const way of elements.filter(e => e.type === 'way'))
    for (let i = 1; i < way.nodes.length; i++) {
      const [a, b] = [way.nodes[i - 1], way.nodes[i]];
      if (at.has(a) && at.has(b) && a !== b && !blocked(at.get(a), at.get(b))) { link(a, b); link(b, a); }
    }
  // Small islands of paths lead nowhere: drop them.
  const seen = new Set(), keep = [];
  for (const start of links.keys()) {
    if (seen.has(start)) continue;
    const part = [start];
    seen.add(start);
    for (let i = 0; i < part.length; i++) for (const next of links.get(part[i])) if (!seen.has(next)) { seen.add(next); part.push(next); }
    if (part.length > 100) keep.push(...part);
  }
  const no = new Map(keep.map((id, i) => [id, i]));
  return {
    nodes: keep.map(id => at.get(id).map(x => Math.round(x * 1e6) / 1e6)),
    edges: keep.flatMap(id => [...links.get(id)].filter(b => no.get(b) > no.get(id)).map(b => [no.get(id), no.get(b)]))
  };
}

module.exports = { compact, blocked };
if (require.main === module) (async () => {
  for (const host of ['https://overpass-api.de', 'https://overpass.kumi.systems', 'https://maps.mail.ru/osm/tools/overpass']) {
    try {
      const reply = await fetch(host + '/api/interpreter', { method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { 'user-agent': 'my-day-web footpaths build', 'content-type': 'application/x-www-form-urlencoded' }, body: 'data=' + encodeURIComponent(query) });
      if (!reply.ok) throw new Error('HTTP ' + reply.status);
      const graph = compact((await reply.json()).elements);
      if (graph.nodes.length < 500) throw new Error('too few paths');
      fs.writeFileSync(process.argv[2], JSON.stringify(graph));
      return console.log('footpaths: nodes ' + graph.nodes.length + ', edges ' + graph.edges.length);
    } catch (e) { console.log(host + ': ' + e.message); }
  }
  process.exit(1);
})();
