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

test('next step follows the trip: leave, wait at the stop, ride, change, arrive', () => {
  const { nextStep } = require('../web/planner.js');
  const o = plan(net, { lat: 45.998, lon: 11.0 }, at(3), now).options[0];
  const kind = (t, where) => nextStep(net, o, t, where || null).kind;
  assert.equal(kind(o.leave - 60), 'leave');
  assert.equal(kind(o.leave + 30), 'walk');
  assert.equal(kind(o.leave - 60, at(0)), 'wait');
  assert.equal(kind(o.legs[0].depart + 60), 'ride');
  assert.equal(kind(o.legs[0].depart + 60, at(1)), 'off');
  assert.equal(kind(o.legs[0].arrive + 60), 'wait');
  assert.equal(kind(o.arrive + 60), 'done');
});

test('a chosen trip takes a fresh forecast', () => {
  const { retime } = require('../web/planner.js');
  const o = plan(net, at(0), at(2), now).options[0];
  retime(net, o, { t1: { stops: { a: o.legs[0].depart + 120 } } });
  assert.equal(o.arrive, now + 22 * 60);
  assert.equal(o.legs[0].live, true);
});

test('a missed bus is noticed only when the position shows it', () => {
  const { missed } = require('../web/planner.js');
  const o = plan(net, at(0), at(2), now).options[0], depart = o.legs[0].depart;
  assert.equal(missed(net, o, depart - 60, at(0)), -1);
  assert.equal(missed(net, o, depart + 120, at(0)), 0);
  assert.equal(missed(net, o, depart + 120, at(1)), -1);
  assert.equal(missed(net, o, depart + 120, null), -1);
  assert.equal(missed(net, o, depart - 60, { lat: 45.99, lon: 11.0 }), 0);
});

test('a delay is shown when the feed uses its own trip number', () => {
  const o0 = plan(net, at(0), at(2), now).options[0], route = net.trips.find(t => t[6] === o0.legs[0].tripId)[7];
  const feed = { header: { timestamp: now }, entity: [{ id: '1', trip_update: { trip: { trip_id: 'other', route_id: route },
    stop_time_update: [{ stop_id: 'a', departure: { time: o0.legs[0].depart + 120, delay: 120 } }] } }] };
  const leg = plan(net, at(0), at(2), now, predictions(feed, now)).options[0].legs[0];
  assert.equal(leg.depart, o0.legs[0].depart + 120);
  assert.equal(leg.live, true);
  assert.equal(leg.feedId, 'other');
});

test('a delay given only in seconds is used', () => {
  const o0 = plan(net, at(0), at(2), now).options[0];
  const feed = { header: { timestamp: now }, entity: [{ id: '1', trip_update: { trip: { trip_id: o0.legs[0].tripId },
    stop_time_update: [{ stop_id: 'a', departure: { delay: 120 } }] } }] };
  assert.equal(plan(net, at(0), at(2), now, predictions(feed, now)).options[0].legs[0].depart, o0.legs[0].depart + 120);
});

const liveFeed = (id, updates, extra = {}) => ({ header: { timestamp: now }, entity: [{ id: '1', trip_update: { trip: { trip_id: id, ...extra }, stop_time_update: updates } }] });

test('each stop takes its own delay', () => {
  const o0 = plan(net, at(0), at(2), now).options[0], l = o0.legs[0];
  const o = plan(net, at(0), at(2), now, predictions(liveFeed(l.tripId, [{ stop_id: 'a', departure: { delay: 480 } }, { stop_id: 'c', arrival: { delay: 120 } }]), now)).options.find(x => x.legs[0].tripId === l.tripId);
  assert.equal(o.legs[0].depart, l.depart + 480);
  assert.equal(o.legs[0].arrive, l.arrive + 120);
});

test('a bus 25 minutes late is not shown on time', () => {
  const l = plan(net, at(0), at(2), now).options[0].legs[0];
  const o = plan(net, at(0), at(2), now, predictions(liveFeed(l.tripId, [{ stop_id: 'a', departure: { delay: 1500 } }]), now)).options.find(x => x.legs[0].tripId === l.tripId);
  assert.equal(o.legs[0].depart, l.depart + 1500);
});

test('after boarding a growing delay moves the arrival only; a lost feed keeps it; a cancellation is seen', () => {
  const { retime } = require('../web/planner.js');
  const o = plan(net, at(0), at(2), now).options[0], l = { ...o.legs[0] };
  retime(net, o, predictions(liveFeed(l.tripId, [{ stop_id: 'c', arrival: { time: l.arrive + 900 } }]), now));
  assert.equal(o.legs[0].depart, l.depart);
  assert.equal(o.legs[0].arrive, l.arrive + 900);
  retime(net, o, {});
  assert.equal(o.legs[0].arrive, l.arrive + 900);
  assert.equal(o.legs[0].old, true);
  retime(net, o, predictions(liveFeed(l.tripId, [], { schedule_relationship: 'CANCELED' }), now));
  assert.equal(o.legs[0].canceled, true);
});

test('a delay reported only before the boarding stop reaches a running trip', () => {
  const { retime } = require('../web/planner.js');
  const o = plan(net, at(1), at(2), now).options[0], l = { ...o.legs[0] };
  assert.equal(net.stops[l.from][0], 'b');
  retime(net, o, predictions(liveFeed(l.tripId, [{ stop_id: 'a', departure: { delay: 900 } }]), now));
  assert.equal(o.legs[0].depart, l.depart + 900);
});

test('a trip stored without its timetable does not gain the delay again on every poll', () => {
  const { retime } = require('../web/planner.js');
  const o = plan(net, at(0), at(2), now).options[0], depart = o.legs[0].depart;
  delete o.legs[0].plan;
  const p = predictions(liveFeed(o.legs[0].tripId, [{ stop_id: 'a', departure: { delay: 360 } }]), now);
  retime(net, o, p); retime(net, o, p); retime(net, o, p);
  assert.equal(o.legs[0].depart, depart + 360);
});

test('only the part of the line still ahead is left', () => {
  const { remaining } = require('../web/planner.js');
  const line = [{ lat: 46, lng: 11 }, { lat: 46.01, lng: 11 }, { lat: 46.02, lng: 11 }];
  assert.deepEqual(remaining(line, { lat: 46.015, lng: 11 }, .7), [{ lat: 46.015, lng: 11 }, line[2]]);
  assert.equal(remaining(line, { lat: 46.015, lng: 11.01 }, .7), null);
  const back = [line[0], line[2], line[0]];
  assert.equal(remaining(back, { lat: 46.01, lng: 11 }, .8).length, 2);
  assert.equal(remaining(back, { lat: 46.01, lng: 11 }, .2).length, 3);
});
