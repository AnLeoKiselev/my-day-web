const test = require('node:test'), assert = require('node:assert');
const { plan, predictions, serviceStart } = require('../web/planner.js');

const base = serviceStart(2027, 1, 4), now = base + 12 * 3600;
const S = (id, lat, lon) => [id, 'Stop ' + id, lat, lon, ''];
const T = (number, idx, mins, id) => [number, 'd', '0', 'h', idx, mins.map(m => 12 * 3600 + m * 60), id, 'r' + number, ''];
const net = { stops: [S('a', 46.00, 11.00), S('b', 46.02, 11.00), S('c', 46.04, 11.00), S('d', 46.04, 11.02)],
  trips: [T('18', [0, 1, 2], [10, 15, 20], 't1'), T('18', [0, 1, 2], [40, 45, 50], 't2'), T('7', [2, 3], [25, 35], 't3')],
  calendar: { d: ['20270101', '20271231', 1, 1, 1, 1, 1, 1, 1] }, exceptions: {} };
const at = i => ({ lat: net.stops[i][2], lon: net.stops[i][3] });

test('direct bus: next departure first, later one offered', () => {
  const r = plan(net, at(0), at(2), now);
  assert.deepEqual(r.options.map(o => o.legs[0].tripId), ['t1', 't2']);
  assert.equal(r.options[0].arrive, now + 20 * 60);
});

test('one change when no single bus goes there', () => {
  const o = plan(net, at(0), at(3), now).options[0];
  assert.deepEqual(o.legs.map(l => l.number), ['18', '7']);
  assert.equal(o.arrive, now + 35 * 60);
});

test('a bus that cannot be reached on foot is not offered', () => {
  const far = { lat: 45.996, lon: 11.00 };
  assert.ok(plan(net, far, at(2), now + 8 * 60).options.every(o => o.leave >= now + 8 * 60 - 30));
});

test('live prediction moves the trip, a cancelled trip disappears', () => {
  const feed = { header: { timestamp: now }, entity: [
    { id: '1', trip_update: { trip: { trip_id: 't1' }, stop_time_update: [{ stop_id: 'a', departure: { time: now + 13 * 60 } }] } },
    { id: '2', trip_update: { trip: { trip_id: 't2', schedule_relationship: 'CANCELED' } } }] };
  const r = plan(net, at(0), at(2), now, predictions(feed, now));
  assert.equal(r.options.length, 1);
  assert.equal(r.options[0].legs[0].depart, now + 13 * 60);
  assert.equal(r.options[0].legs[0].live, true);
});

test('an area destination is reached at any stop inside it', () => {
  const o = plan(net, at(0), { lat: 46.02, lon: 11.0, radius: 500 }, now).options[0];
  assert.equal(o.legs[0].to, 1);
  assert.equal(o.walkEnd, 0);
});

test('no service on another weekday set', () => {
  assert.equal(plan({ ...net, calendar: { d: ['20270101', '20271231', 0, 0, 0, 0, 0, 0, 0] } }, at(0), at(2), now).options.length, 0);
});
