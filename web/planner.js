// Trip planner over the compact timetable (bus-net.json): walk, one bus or two, walk.
// Pure functions, no page or map in here, so it can be tested with node.
(function (root) {
  'use strict';
  const TZ = 'Europe/Rome';
  const fmt = new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  const parts = ms => { const o = {}; for (const p of fmt.formatToParts(new Date(Math.floor(ms / 1000) * 1000))) if (p.type !== 'literal') o[p.type] = Number(p.value); return o; };
  const offset = ms => { const p = parts(ms); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000; };
  // GTFS counts seconds from "noon minus 12 h" of the service day, which also holds on clock-change days.
  const serviceStart = (y, m, d) => { const noon = Date.UTC(y, m - 1, d, 12); return (noon - offset(noon)) / 1000 - 43200; };

  const meters = (a, b) => {
    const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) * r / 2), y = (b.lat - a.lat) * r;
    return Math.hypot(x, y) * 6371000;
  };
  // Streets are longer than the straight line; 1.25 m/s is an ordinary walking pace.
  const walkSec = m => Math.round(m * 1.3 / 1.25);
  const point = s => ({ lat: s[2], lon: s[3] });

  function activeDays(net, now) {
    const today = parts(now * 1000), days = [];
    for (const shift of [-1, 0]) {
      const date = new Date(Date.UTC(today.year, today.month - 1, today.day + shift));
      const y = date.getUTCFullYear(), m = date.getUTCMonth() + 1, d = date.getUTCDate();
      const key = String(y) + String(m).padStart(2, '0') + String(d).padStart(2, '0'), dow = date.getUTCDay();
      const active = id => {
        const e = Number(net.exceptions?.[id]?.[key]);
        if (e === 1) return true;
        if (e === 2) return false;
        const c = net.calendar?.[id];
        return !!(c && key >= c[0] && key <= c[1] && Number(c[2 + dow]));
      };
      days.push({ key, base: serviceStart(y, m, d), active });
    }
    return days;
  }

  function near(net, place, radius) {
    const all = net.stops.map((s, i) => ({ i, m: meters(place, point(s)) })).sort((a, b) => a.m - b.m);
    const inside = all.filter(x => x.m <= radius);
    return inside.length ? inside : all.slice(0, 3).filter(x => x.m <= 2000);
  }

  const routeKey = x => String(x ?? '').replace(/^u/, '');

  // The live feed does not always use the timetable's trip number. Then the bus is recognised by its line
  // and by the time it should have been at a stop (forecast minus delay). Only an unambiguous match counts.
  function sameBus(net, trip, base, predictions, known) {
    const route = routeKey(trip[7]), idx = trip[4], secs = trip[5];
    const found = Object.keys(predictions).filter(id => {
      const p = predictions[id];
      return !known.has(id) && p.route && routeKey(p.route) === route && idx.some((n, i) => {
        const stop = net.stops[n][0], late = p.late?.[stop] ?? p.delay;
        return p.stops?.[stop] && Number.isFinite(late) && Math.abs(p.stops[stop] - late - (base + secs[i])) <= 60;
      });
    });
    return found.length === 1 ? found[0] : null;
  }

  // A bus late by more than an hour, or early by more than twenty minutes, is taken for bad data.
  const plausible = d => Number.isFinite(d) && d >= -1200 && d <= 3600;
  function delayAt(p, stop, planned) {
    const d = p.stops?.[stop] ? p.stops[stop] - planned : p.late?.[stop];
    return plausible(d) ? d : undefined;
  }
  // The delay differs from stop to stop: each takes its own forecast, or the last one before it.
  function stopDelays(net, idx, planned, p) {
    const own = idx.map((n, i) => delayAt(p, net.stops[n][0], planned[i]));
    let last = own.find(d => d !== undefined) ?? (plausible(p.delay) ? p.delay : undefined);
    if (last === undefined) return null;
    return own.map(d => (last = d ?? last));
  }

  // predictions: { tripId: { canceled, route, stops: { stopId: unixTime }, late: { stopId: seconds }, delay } }
  function plan(net, from, to, now, predictions = {}, options = {}) {
    const horizon = now + (options.horizon || 3 * 3600);
    const origins = new Map(near(net, from, 700).map(x => [x.i, x.m]));
    // A destination with a radius is an area ("the centre"): getting off anywhere inside it is arriving.
    const targets = new Map(near(net, to, to.radius || 700).map(x => [x.i, to.radius && x.m <= to.radius ? 0 : x.m]));
    const direct = meters(from, to);
    const walkOnly = direct <= (options.maxWalk || 2500) ? { sec: walkSec(direct), meters: Math.round(direct * 1.3) } : null;

    const runs = [], known = new Set(net.trips.map(t => t[6]));
    for (const day of activeDays(net, now)) {
      for (const t of net.trips) {
        const [number, service, , headsign, idx, secs, tripId, routeId, shape] = t;
        if (!day.active(service)) continue;
        if (day.base + secs[secs.length - 1] < now - 3600 || day.base + secs[0] > horizon) continue;
        let p = predictions[tripId], feedId, shift = 0, live = false;
        if (day.base + secs[0] < now + 5400 && day.base + secs[secs.length - 1] > now - 3600) {
          if (!p) { feedId = sameBus(net, t, day.base, predictions, known); p = predictions[feedId]; }
        } else p = null;
        if (p) {
          if (p.canceled) continue;
          const delays = stopDelays(net, idx, secs.map(s => day.base + s), p);
          if (delays) { shift = delays; live = true; }
        }
        const plan = secs.map(s => day.base + s), times = shift ? plan.map((t, i) => t + shift[i]) : plan;
        runs.push({ number: String(number), headsign, idx, times, plan, old: live && !!p.old, tripId, feedId: feedId || undefined, routeId, shape, live, day: day.key });
      }
    }

    const leg = (run, a, b) => ({ number: run.number, headsign: run.headsign, tripId: run.tripId, feedId: run.feedId, routeId: run.routeId, shape: run.shape,
      live: run.live, old: run.old, plan: run.plan.slice(a, b + 1), start: run.times[0], from: run.idx[a], to: run.idx[b], depart: run.times[a], arrive: run.times[b], stops: run.idx.slice(a, b + 1), approach: run.idx.slice(0, a + 1) });
    const found = [], reach = new Map();
    const finish = (legs, startM, endM, gapM) => {
      const first = legs[0], last = legs[legs.length - 1];
      found.push({ legs, walkStart: walkSec(startM), walkEnd: walkSec(endM), walkMeters: Math.round((startM + endM + gapM) * 1.3),
        leave: first.depart - walkSec(startM), arrive: last.arrive + walkSec(endM) });
    };

    for (const run of runs) {
      for (let a = 0; a < run.idx.length - 1; a++) {
        const startM = origins.get(run.idx[a]);
        if (startM === undefined || run.times[a] < now + walkSec(startM) - 30 || run.times[a] > horizon) continue;
        let bestB = -1;
        for (let b = a + 1; b < run.idx.length; b++) {
          const stop = run.idx[b], endM = targets.get(stop);
          if (endM !== undefined && (bestB < 0 || run.times[b] + walkSec(endM) < run.times[bestB] + walkSec(targets.get(run.idx[bestB])))) bestB = b;
          const old = reach.get(stop);
          if (!old || run.times[b] < old.arrive) reach.set(stop, { arrive: run.times[b], leg: leg(run, a, b), startM });
        }
        if (bestB >= 0) finish([leg(run, a, bestB)], startM, targets.get(run.idx[bestB]), 0);
      }
    }

    if (options.transfers !== false) {
      const reached = [...reach.keys()], cache = new Map();
      const around = i => {
        if (!cache.has(i)) cache.set(i, reached.map(j => ({ j, m: meters(point(net.stops[i]), point(net.stops[j])) })).filter(x => x.m <= 200));
        return cache.get(i);
      };
      for (const run of runs) {
        let board = null;
        for (let b = 0; b < run.idx.length; b++) {
          const endM = targets.get(run.idx[b]);
          if (board && endM !== undefined) finish([board.first.leg, leg(run, board.k, b)], board.first.startM, endM, board.gap);
          if (board || run.times[b] > horizon) continue;
          for (const { j, m } of around(run.idx[b])) {
            const first = reach.get(j), wait = run.times[b] - first.arrive - walkSec(m);
            if (first.leg.tripId !== run.tripId && first.leg.number !== run.number && wait >= 60 && wait <= 2700) { board = { first, k: b, gap: m }; break; }
          }
        }
      }
    }

    // Fewer changes wins unless changing saves more than five minutes; leaving later beats leaving earlier.
    const cost = o => o.arrive + (o.legs.length - 1) * 300 + o.walkMeters / 10;
    found.sort((x, y) => cost(x) - cost(y) || y.leave - x.leave);
    const kept = [], seen = new Set();
    for (const o of found) {
      const key = o.legs.map(l => l.tripId + l.depart).join('|'), first = o.legs[0].tripId;
      if (seen.has(first) || kept.some(k => k.leave >= o.leave && k.arrive <= o.arrive && k.legs.length <= o.legs.length)) continue;
      if (walkOnly && o.arrive >= now + walkOnly.sec && walkOnly.sec <= 900) continue;
      seen.add(first);
      o.key = key;
      kept.push(o);
    }
    kept.sort((x, y) => cost(x) - cost(y));
    const best = kept.slice(0, 1), later = kept.slice(1).filter(o => o.arrive <= (best[0]?.arrive || 0) + 5400).sort((a, b) => a.leave - b.leave);
    return { options: [...best, ...later].slice(0, 4), walkOnly };
  }

  function predictions(feed, now) {
    const out = {};
    for (const e of feed?.entity || []) {
      const u = e.trip_update, id = u?.trip?.trip_id;
      const stamp = Number(u?.timestamp || feed.header?.timestamp || 0);
      if (!id || String(e.id || '').startsWith('phantom_') || now - stamp > 180 || now - stamp < -30) continue;
      const stops = {}, late = {};
      for (const s of u.stop_time_update || []) {
        const time = Number(s.departure?.time || s.arrival?.time || 0);
        if (!s.stop_id || ['SKIPPED', 'NO_DATA', '1', '2'].includes(String(s.schedule_relationship))) continue;
        if (time) stops[s.stop_id] = time;
        const delay = s.departure?.delay ?? s.arrival?.delay;
        if (delay != null) late[s.stop_id] = Number(delay);
      }
      out[id] = { canceled: ['CANCELED', 'CANCELLED', '3'].includes(String(u.trip.schedule_relationship)), route: u.trip.route_id, stops, late, delay: u.delay == null ? undefined : Number(u.delay) };
    }
    return out;
  }

  function findRun(net, l) {
    const t = net.trips.find(t => t[6] === l.tripId);
    if (!t) return null;
    const idx = t[4], secs = t[5];
    let best = null;
    for (const day of activeDays(net, l.depart)) idx.forEach((n, a) => {
      const off = Math.abs(day.base + secs[a] - l.depart);
      if (n === l.from && (!best || off < best.off)) best = { off, a, base: day.base };
    });
    const b = best ? idx.indexOf(l.to, best.a + 1) : -1;
    return b < 0 ? null : { idx, planned: secs.map(s => best.base + s), a: best.a, b };
  }

  // A chosen trip keeps getting fresh forecasts after the search has stopped offering it.
  function retime(net, option, predicted) {
    for (const l of option.legs) {
      const p = predicted[l.feedId || l.tripId];
      // Without fresh data the last forecast stays, marked as old.
      if (!p) { if (l.live) l.old = true; continue; }
      l.canceled = !!p.canceled;
      if (p.canceled) continue;
      // The whole run is read from the timetable: a delay may be reported only before the boarding stop,
      // and a trip stored by an older version carries no scheduled times of its own.
      const run = findRun(net, l);
      if (!run) continue;
      const { idx, planned, a, b } = run, delays = stopDelays(net, idx, planned, p);
      if (!delays) continue;
      // Stops the bus has passed leave the feed: then the departure stays as it was.
      const behind = idx.slice(0, a + 1).some((n, i) => delayAt(p, net.stops[n][0], planned[i]) !== undefined);
      if (behind || (Object.keys(p.stops || {}).length + Object.keys(p.late || {}).length === 0)) {
        const move = planned[a] + delays[a] - l.depart; l.depart += move; l.start += move;
      }
      l.arrive = planned[b] + delays[b];
      l.live = true; l.old = !!p.old;
    }
    option.arrive = option.legs.at(-1).arrive + option.walkEnd;
    option.leave = option.legs[0].depart - option.walkStart;
    return option;
  }

  // The index of the leg whose bus has been missed, or -1. Without a position nothing can be claimed.
  function missed(net, o, now, position, startedAt) {
    if (!position) return -1;
    const stop = i => ({ lat: net.stops[i][2], lon: net.stops[i][3] });
    for (let i = 0; i < o.legs.length; i++) {
      const l = o.legs[i], waiting = meters(position, stop(l.from)) < 100;
      if (now > l.depart + 90 && now < l.arrive + 600 && (waiting || (i === 0 && startedAt && meters(position, startedAt) < 100 && meters(position, stop(l.to)) > 300))) return i;
    }
    // Still before the first stop and too far to make it.
    const first = o.legs[0];
    return now < first.depart && walkSec(meters(position, stop(first.from))) > first.depart - now + 90 ? 0 : -1;
  }

  // The part of a line still ahead of a point on it, or null when the point is not near the line.
  // A route can come back along the same street, so of the near places the one that fits the time passed wins.
  function remaining(points, where, fraction) {
    const p = { lat: where.lat, lon: where.lng }, k = Math.cos(p.lat * Math.PI / 180), near = [];
    let total = 0;
    for (let i = 0; i + 1 < points.length; i++) {
      const a = points[i], b = points[i + 1], dx = (b.lng - a.lng) * k, dy = b.lat - a.lat, l = dx * dx + dy * dy;
      const f = l ? Math.max(0, Math.min(1, ((p.lon - a.lng) * k * dx + (p.lat - a.lat) * dy) / l)) : 0;
      const q = { lat: a.lat + dy * f, lng: a.lng + (b.lng - a.lng) * f };
      const length = meters({ lat: a.lat, lon: a.lng }, { lat: b.lat, lon: b.lng });
      const off = meters(p, { lat: q.lat, lon: q.lng });
      if (off <= 80) near.push({ i, q, off, at: total + f * length });
      total += length;
    }
    if (!near.length || !total) return null;
    // Only the places about as close as the closest compete: a neighbouring stretch must not win on time.
    const closest = Math.min(...near.map(x => x.off));
    const best = near.filter(x => x.off <= closest + 15).reduce((x, y) => Math.abs(y.at / total - fraction) < Math.abs(x.at / total - fraction) ? y : x);
    return [best.q, ...points.slice(best.i + 1)];
  }

  // What the traveller should do right now. position may be null.
  function nextStep(net, o, now, position) {
    const name = i => net.stops[i][1], close = (i, m) => !!position && meters(position, { lat: net.stops[i][2], lon: net.stops[i][3] }) < m;
    const first = o.legs[0];
    if (now < first.depart) {
      if (close(first.from, 60)) return { kind: 'wait', leg: 0, title: 'Ждите автобус', until: first.depart, note: name(first.from) };
      if (now < o.leave) return { kind: 'leave', leg: 0, title: 'Выходите', until: o.leave, note: 'до остановки ' + name(first.from) };
      return { kind: 'walk', leg: 0, title: 'Идите на остановку', until: first.depart, note: name(first.from) };
    }
    for (let i = 0; i < o.legs.length; i++) {
      const l = o.legs[i];
      if (now < l.depart) return { kind: 'wait', leg: i, title: 'Ждите автобус', until: l.depart, note: name(l.from) };
      if (now <= l.arrive) {
        const soon = l.stops.length > 1 && close(l.stops.at(-2), 200);
        return { kind: soon ? 'off' : 'ride', leg: i, title: soon ? 'Выходите на следующей' : 'Едете, выходить', until: l.arrive, note: name(l.to) };
      }
    }
    if (now < o.arrive - 30) return { kind: 'finish', title: 'Идите до места', until: o.arrive, note: 'от ' + name(o.legs.at(-1).to) };
    return { kind: 'done', title: 'Вы на месте', until: null, note: '' };
  }

  const api = { remaining, missed, retime, nextStep, plan, predictions, meters, walkSec, serviceStart };
  root.Planner = api;
  if (typeof module === 'object') module.exports = api;
})(typeof window === 'object' ? window : globalThis);
