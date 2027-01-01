// The bus tab: where to go → when to leave, which bus, the route; «Поехали» shows it step by step.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const CONFIG = 'bus-config', PREFS = 'trip-prefs', PLACES = 'trip-places', ACTIVE = 'trip-active';
  const FEEDS = 'https://proxy.busone.app/trentino/gtfs-rt/';
  // The entrance used by the footpath graph; the centre is an area, any stop inside it counts.
  const HOME = { id: 'home', name: 'Дом', lat: 46.05928, lon: 11.13188 };
  const CENTER = { id: 'center', name: 'Центр', lat: 46.0672, lon: 11.1212, radius: 650 };
  const LINE_COLORS = { 2: '#c2410c', 7: '#00807a', 18: '#3949ab' };

  const read = (key, fallback) => { try { return JSON.parse(localStorage.getItem(key)) ?? fallback; } catch (e) { return fallback; } };
  const write = (key, value) => { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } };
  const prefs = Object.assign({ d3: true, approach: true, ride: true }, read(PREFS, {}));
  const custom = read(PLACES, []).filter(p => p && Number.isFinite(p.lat) && Number.isFinite(p.lon));

  let net, map, libs, position = null, gps = 'wait', dest = null, result = { options: [], walkOnly: null }, selected = null, going = false;
  let more = false, picked = null, script = '', startedAt = null, mini = false, tripFeed = null, vehicleFeed = null, drawn = [], markers = [], fitted = '', places = [], token = null, googleSearch = true, wake = null;

  const el = (tag, cls, text) => { const x = document.createElement(tag); if (cls) x.className = cls; if (text != null) x.textContent = text; return x; };
  const now = () => Date.now() / 1000;
  const clock = t => new Date(t * 1000).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Rome' });
  const minutes = s => Math.max(1, Math.round(s / 60));
  // Door to door, walking included.
  const span = o => { const m = minutes(o.arrive - o.leave); return m < 60 ? m + ' мин' : Math.floor(m / 60) + ' ч ' + (m % 60) + ' мин'; };
  const color = n => { const c = net.colors?.[n]?.c; return LINE_COLORS[n] || (c ? '#' + c : '#527ea8'); };
  const badge = n => { const b = el('span', 'line', n); b.style.background = color(n); return b; };
  const stopName = i => net.stops[i][1];
  const at = i => ({ lat: net.stops[i][2], lng: net.stops[i][3] });
  const origin = () => position || HOME;

  function allPlaces() {
    const rink = net.stops.find(s => String(s[1]).toLowerCase().replace(/[^a-z]/g, '').includes('parcheggioghiaie'));
    return [HOME, ...(rink ? [{ id: 'rink', name: 'Хоккей', lat: rink[2], lon: rink[3] }] : []), CENTER, ...custom];
  }

  // ---- planning ----
  // A lost feed must not put a late bus back on time: the last forecast is kept for ten minutes.
  const memory = new Map();
  function forecasts() {
    const time = now(), fresh = Planner.predictions(tripFeed, time), out = {};
    for (const [id, p] of Object.entries(fresh)) memory.set(id, { p, at: Math.min(time, Number(tripFeed?.header?.timestamp) || time) });
    for (const [id, m] of memory) {
      if (time - m.at > 600) memory.delete(id);
      else out[id] = fresh[id] || { ...m.p, old: true };
    }
    return out;
  }
  function compute() {
    if (!net || !dest) return;
    // A trip long past its arrival ends by itself, also in an app that was never closed.
    if (going && selected && now() > selected.arrive + 600) { leaveTrip(); selected = null; picked = null; }
    const predicted = forecasts();
    result = Planner.plan(net, origin(), dest, now(), predicted);
    // While travelling the chosen trip stays, even after the bus has left the first stop.
    // On the way only its times change: a new search would move the boarding stop along with the rider.
    if (going) { if (selected) Planner.retime(net, selected, predicted); }
    else selected = result.options.find(o => o.key === picked?.key) || result.options.find(o => o.legs[0].tripId === picked?.legs[0].tripId) || result.options[0] || null;
    if (going) keep();
    render();
  }

  // The trip in progress is stored, so a restarted app returns to it.
  function keep() {
    write(ACTIVE, { dest: { id: dest.id, name: dest.name, lat: dest.lat, lon: dest.lon, radius: dest.radius }, startedAt, mini,
      stopIds: selected.legs.map(l => net.stops[l.from][0]), option: selected });
  }
  function leaveTrip() {
    going = false; mini = false; startedAt = null; fitted = '';
    wake?.release?.();
    try { localStorage.removeItem(ACTIVE); } catch (e) {}
  }
  const stayAwake = () => navigator.wakeLock?.request('screen').then(l => { wake = l; }, () => {});
  function resume() {
    const saved = read(ACTIVE, null);
    // A new timetable may renumber the stops: then the stored trip no longer means anything.
    const fits = saved?.option?.legs?.every((l, i) => net.stops[l.from]?.[0] === saved.stopIds?.[i] && net.stops[l.to]);
    if (!fits || now() > saved.option.arrive + 600) return false;
    dest = saved.dest; selected = saved.option; startedAt = saved.startedAt; mini = !!saved.mini; going = true;
    result = { options: [selected], walkOnly: null };
    stayAwake();
    return true;
  }

  // Missed the bus: search again from here and go on with the next one.
  function takeNext(lost) {
    const skip = selected.legs[lost].tripId;
    const next = Planner.plan(net, origin(), dest, now(), forecasts()).options.find(o => !o.legs.some(l => l.tripId === skip));
    if (!next) { alert('Следующего рейса в ближайшие 3 часа не нашлось.'); return; }
    selected = next; startedAt = position; fitted = '';
    keep(); render();
  }

  function setDestination(place) {
    leaveTrip(); dest = place; selected = null; picked = null;
    more = false; searching(false);
    chips(); compute();
  }

  function chips() {
    const box = $('chips');
    box.replaceChildren(...places.map(p => {
      const b = el('button', dest && p.id === dest.id ? 'on' : '', p.name);
      b.type = 'button';
      b.onclick = () => { if (b.dataset.held) { delete b.dataset.held; return; } setDestination(p); };
      if (String(p.id).startsWith('p')) holdToDelete(b, p);
      return b;
    }));
    if (dest && !places.some(p => p.id === dest.id)) {
      const save = el('button', '', '+ Сохранить'); save.type = 'button';
      save.onclick = () => {
        const name = prompt('Название места', dest.name)?.trim();
        if (!name) return;
        const place = { id: 'p' + Date.now(), name, lat: dest.lat, lon: dest.lon };
        custom.push(place);
        if (!write(PLACES, custom)) alert('Телефон не дал сохранить место.');
        places = allPlaces(); setDestination(place);
      };
      box.prepend(save);
    }
  }

  // A long press on a saved place shows a cross on it; the cross deletes, a tap elsewhere hides it.
  function holdToDelete(chip, place) {
    let timer = null, from = null;
    const stop = () => { clearTimeout(timer); timer = null; };
    chip.onpointerdown = e => {
      delete chip.dataset.held;
      from = [e.clientX, e.clientY];
      timer = setTimeout(() => {
        chip.dataset.held = '1';
        if (chip.querySelector('.cross')) return;
        const cross = el('span', 'cross', '✕');
        cross.setAttribute('role', 'button');
        cross.setAttribute('aria-label', 'Удалить ' + place.name);
        cross.onclick = event => {
          event.stopPropagation();
          custom.splice(custom.findIndex(p => p.id === place.id), 1); write(PLACES, custom);
          places = allPlaces();
          if (dest?.id === place.id) setDestination(places[0]); else chips();
        };
        chip.append(cross);
        chip.scrollIntoView({ inline: 'end', block: 'nearest' });
        const away = event => { if (chip.contains(event.target)) return; cross.remove(); document.removeEventListener('pointerdown', away, true); };
        document.addEventListener('pointerdown', away, true);
      }, 500);
    };
    chip.onpointermove = e => { if (timer && Math.hypot(e.clientX - from[0], e.clientY - from[1]) > 10) stop(); };
    chip.onpointerup = chip.onpointercancel = chip.onpointerleave = stop;
    chip.oncontextmenu = e => e.preventDefault();
  }

  // ---- bottom sheet ----
  function chain(o) {
    const row = el('div', 'chain');
    const add = x => { if (row.childNodes.length) row.append(el('span', 'muted', '›')); row.append(x); };
    add(el('span', '', 'пешком ' + minutes(o.walkStart) + ' мин'));
    for (const l of o.legs) {
      const part = el('span'); part.append(badge(l.number), ' ' + clock(l.depart)); add(part);
    }
    if (o.walkEnd > 45) add(el('span', '', 'пешком ' + minutes(o.walkEnd) + ' мин'));
    return row;
  }

  function leaveText(o) {
    const d = o.leave - now();
    if (d < 30) return 'сейчас';
    return d < 3600 ? minutes(d) + ' мин' : clock(o.leave);
  }

  const source = o => o.legs.some(l => l.old) ? 'нет свежих данных, прогноз мог устареть' : o.legs.some(l => l.live) ? 'прогноз BusOne' : 'по расписанию';
  const where = () => gps === 'ok' ? '' : gps === 'wait' ? ' · ищу вас, пока считаю от дома' : ' · нет геолокации, считаю от дома';

  // Where the bus of this leg is, in words: the map alone cannot say why there is no bus on it.
  const vehicle = tripId => (vehicleFeed?.entity || []).map(e => e.vehicle).find(v => v?.trip?.trip_id === tripId && v.position && now() - Number(v.timestamp || vehicleFeed.header?.timestamp || 0) < 180);
  function busNote(leg) {
    if (now() >= leg.depart) return '';
    if (vehicle(leg.feedId || leg.tripId)) return 'автобус на карте, позиция расчётная';
    if (now() < leg.start) return 'рейс начнётся в ' + clock(leg.start) + ', автобуса на карте пока нет';
    return 'положения этого автобуса сейчас нет';
  }

  function stepCard(o) {
    const off = going ? o.legs.findIndex(l => l.canceled && now() < l.arrive) : -1;
    if (off >= 0) {
      const card = el('div', 'next urgent'), title = el('strong', '', 'Рейс отменён: ');
      title.append(badge(o.legs[off].number));
      const next = el('button', 'go', 'Показать следующий'); next.type = 'button';
      next.onclick = () => takeNext(off);
      card.append(title, el('div', 'muted', 'был в ' + clock(o.legs[off].depart) + ' от ' + stopName(o.legs[off].from)), next);
      return card;
    }
    const lost = going ? Planner.missed(net, o, now(), position, startedAt) : -1;
    if (lost >= 0) {
      const card = el('div', 'next urgent'), title = el('strong', '', 'Похоже, вы не успеваете на ');
      title.append(badge(o.legs[lost].number));
      const next = el('button', 'go', 'Показать следующий'); next.type = 'button';
      next.onclick = () => takeNext(lost);
      card.append(title, el('div', 'muted', 'отправление в ' + clock(o.legs[lost].depart) + ' от ' + stopName(o.legs[lost].from)), next);
      return card;
    }
    const s = Planner.nextStep(net, o, now(), position), card = el('div', 'next' + (s.kind === 'off' ? ' urgent' : ''));
    // The clock alone cannot tell that the traveller is there.
    const away = s.kind === 'done' && position && Planner.meters(position, dest) > Math.max(300, dest.radius || 0);
    const title = el('strong', '', away ? 'Время поездки прошло' : s.title);
    if (['wait', 'walk', 'ride', 'off'].includes(s.kind)) title.append(' ', badge(o.legs[s.leg].number));
    card.append(title);
    if (s.until) card.append(el('div', 'big', s.until - now() < 30 ? 'сейчас' : s.until - now() < 3600 ? 'через ' + minutes(s.until - now()) + ' мин' : 'в ' + clock(s.until)));
    if (s.note) card.append(el('div', 'muted', s.note));
    if (['wait', 'walk', 'leave'].includes(s.kind)) card.append(el('div', 'muted', busNote(o.legs[s.leg])));
    if (s.kind === 'done') {
      // Also in the folded panel, which has no cross.
      const end = el('button', 'go', 'Закончить поездку'); end.type = 'button';
      end.onclick = () => { leaveTrip(); compute(); };
      card.append(end);
    }
    return card;
  }

  // A web page cannot ring later by itself: Scriptable schedules the notification, three minutes ahead of leaving.
  function bell(o) {
    if (o.legs.some(l => l.canceled)) return null;
    const when = o.leave - 180;
    if (when < now() + 30) return null;
    const text = 'Выйти в ' + clock(o.leave) + ': автобус ' + o.legs[0].number + ' в ' + clock(o.legs[0].depart) + ' от ' + stopName(o.legs[0].from);
    const link = el('a', 'bell', '🔔 ' + clock(when));
    link.href = 'scriptable:///run/' + encodeURIComponent('Trento Reminder') + '?at=' + Math.round(when) + '&text=' + encodeURIComponent(text);
    link.target = '_top';
    link.setAttribute('aria-label', 'Напомнить о выходе в ' + clock(when));
    return link;
  }

  // How the bus of this leg runs against the timetable, as far as it is known.
  function delayText(l) {
    if (l.old) return 'прогноз устарел';
    if (!l.live || !l.plan) return 'по расписанию';
    const late = Math.round((l.depart - l.plan[0]) / 60);
    return late > 0 ? '+' + late + ' мин' : late < 0 ? 'раньше на ' + -late + ' мин' : 'вовремя';
  }

  function renderPlan(sheet) {
    if (!dest) { sheet.append(el('p', 'muted', 'Выберите место сверху или нажмите точку на карте.')); return; }
    const o = selected;
    if (!o) {
      sheet.append(el('strong', '', dest.name));
      sheet.append(el('p', 'muted', position && Planner.meters(position, dest) < 120 ? 'Вы уже здесь.' : result.walkOnly ? 'Пешком ' + minutes(result.walkOnly.sec) + ' мин. Автобуса быстрее в ближайшие 3 часа нет.' : 'В ближайшие 3 часа подходящих рейсов не нашлось.' + where()));
      return;
    }
    const wait = o.leave - now(), row = el('div', 'brief'), left = el('div'), mid = el('div', 'mid');
    left.append(el('div', 'big', leaveText(o)), el('div', 'muted', wait < 30 ? 'выходите' : wait < 3600 ? 'до выхода' : 'время выхода'));
    const lines = el('div');
    o.legs.forEach((l, i) => { if (i) lines.append(' › '); lines.append(badge(l.number)); });
    lines.append(' в ' + clock(o.legs[0].depart));
    const note = delayText(o.legs[0]);
    lines.append(' ');
    lines.append(el('span', note.startsWith('+') ? 'note late' : 'note muted', '· ' + note));
    mid.append(lines, el('div', 'muted', 'будете в ' + clock(o.arrive)));
    row.append(left, mid);
    const ring = bell(o);
    if (ring) row.append(ring);
    sheet.append(row);
    if (result.options.length > 1) {
      const list = el('div', 'picks');
      for (const x of result.options) {
        const b = el('button', x.key === o.key ? 'on' : ''); b.type = 'button';
        b.setAttribute('aria-pressed', x.key === o.key);
        b.append(...x.legs.map(l => badge(l.number)), el('span', '', clock(x.legs[0].depart)));
        const late = delayText(x.legs[0]);
        if (late.startsWith('+')) b.append(el('span', 'late', late.replace(' мин', '')));
        b.setAttribute('aria-label', 'Автобус ' + x.legs[0].number + ' на остановке в ' + clock(x.legs[0].depart));
        b.onclick = () => { selected = picked = x; fitted = ''; render(); };
        list.append(b);
      }
      sheet.append(list);
    }
    const go = el('button', 'go', 'Поехали'); go.type = 'button';
    go.onclick = () => { going = true; more = false; startedAt = position; fitted = ''; stayAwake(); keep(); render(); };
    sheet.append(go);
    // Everything else waits behind a swipe up.
    if (!more) return;
    sheet.append(el('div', 'muted', dest.name + ' · в пути ' + span(o)), chain(o),
      el('div', 'muted', 'от ' + stopName(o.legs[0].from) + (o.legs.length > 1 ? ' · пересадка: ' + stopName(o.legs[1].from) : '') + ' · ' + source(o) + where()));
    if (result.walkOnly && result.walkOnly.sec < 1500) sheet.append(el('div', 'muted', 'Или целиком пешком: ' + minutes(result.walkOnly.sec) + ' мин'));
  }

  function renderTrip(sheet) {
    const o = selected;
    const head = el('div', 'head top'), title = el('div'), close = el('button', 'close', '✕');
    close.type = 'button'; close.setAttribute('aria-label', 'Выйти из поездки');
    close.onclick = () => { leaveTrip(); compute(); };
    title.append(el('strong', '', dest.name), el('div', 'muted', 'прибытие в ' + clock(o.arrive) + ' · в пути ' + span(o) + ' · ' + source(o)));
    head.append(title, close);
    sheet.append(head, stepCard(o));
    const ring = bell(o);
    if (ring) sheet.append(ring);
    const step = (time, title, note, until, line) => {
      const row = el('div', 'step' + (now() > until ? ' done' : '')), body = el('div'), head = el('strong', '', title);
      if (line) head.append(' ', badge(line));
      body.append(head, el('span', 'muted', note));
      row.append(el('time', '', clock(time)), body);
      sheet.append(row);
    };
    step(o.leave, 'Выходите', minutes(o.walkStart) + ' мин пешком до ' + stopName(o.legs[0].from), o.legs[0].depart);
    o.legs.forEach((l, i) => {
      if (i) {
        const before = o.legs[i - 1], move = stopName(before.to) === stopName(l.from) ? 'на той же остановке' : 'перейдите на ' + stopName(l.from);
        step(before.arrive, 'Пересадка: ждать ' + minutes(l.depart - before.arrive) + ' мин', move, l.depart);
      }
      step(l.depart, 'Садитесь на', stopName(l.from) + ' · в сторону ' + (l.headsign || stopName(l.stops.at(-1))), l.depart + 30, l.number);
      step(l.arrive, 'Выйдите: ' + stopName(l.to), (l.stops.length - 1) + ' ост. · предупредим за одну, пока экран открыт', l.arrive + 60);
    });
    step(o.arrive, 'На месте', o.walkEnd > 45 ? minutes(o.walkEnd) + ' мин пешком от остановки' : 'остановка у цели', o.arrive + 600);
    const back = el('button', 'back', 'Другие варианты'); back.type = 'button';
    back.onclick = () => { leaveTrip(); compute(); };
    sheet.append(back);
  }

  function render() {
    const sheet = $('sheet'), scroll = sheet.scrollTop, across = sheet.dataset.dest === dest?.id ? sheet.querySelector('.picks')?.scrollLeft || 0 : 0;
    sheet.dataset.dest = dest?.id || '';
    const grab = el('button', 'grab'); grab.type = 'button';
    const opens = mini || (!going && !more);
    grab.setAttribute('aria-label', opens ? 'Развернуть панель' : 'Свернуть панель');
    grab.onclick = () => fold(opens ? 1 : -1);
    sheet.replaceChildren(grab);
    $('app').classList.toggle('trip', going && !!selected);
    $('app').classList.toggle('mini', mini && !!selected);
    if (mini && selected) sheet.append(stepCard(selected)); else if (going && selected) renderTrip(sheet); else renderPlan(sheet);
    sheet.scrollTop = scroll;
    const picks = sheet.querySelector('.picks');
    if (picks) picks.scrollLeft = across;
    draw();
  }

  // step -1 folds the panel by one level, +1 opens it: next step ‹ short card › details.
  function fold(step) {
    if (!selected) return;
    if (step < 0) { if (more) more = false; else mini = true; }
    else if (mini) mini = false; else if (!going) more = true;
    fitted = '';
    if (going) keep();
    $('sheet').scrollTop = 0;
    render();
  }
  function swipes() {
    let start = null;
    const sheet = $('sheet');
    sheet.addEventListener('touchstart', e => { start = { x: e.touches[0].clientX, y: e.touches[0].clientY, top: sheet.scrollTop }; }, { passive: true });
    sheet.addEventListener('touchend', e => {
      if (!start) return;
      const dx = e.changedTouches[0].clientX - start.x, dy = e.changedTouches[0].clientY - start.y;
      if (Math.abs(dy) > Math.abs(dx)) {
        if (dy > 60 && start.top <= 0) fold(-1);
        else if (dy < -40 && (mini || (!going && !more))) fold(1);
      }
      start = null;
    }, { passive: true });
  }

  // ---- map ----
  // The stretch of the route shape between the stops; straight lines between stops when the shape does not fit.
  function path(leg, stops) {
    const shape = net.shapes?.[leg.shape];
    if (shape && stops.length > 1) {
      let from = 0;
      const idx = [];
      for (const s of stops) {
        let best = -1, d = Infinity;
        for (let i = from; i < shape.length; i++) {
          const m = Planner.meters({ lat: net.stops[s][2], lon: net.stops[s][3] }, { lat: shape[i][0], lon: shape[i][1] });
          if (m < d) { d = m; best = i; }
          if (d < 40 && m > d + 150) break;
        }
        if (best < 0 || d > 90) break;
        idx.push(best); from = best;
      }
      if (idx.length === stops.length && idx.at(-1) > idx[0]) return shape.slice(idx[0], idx.at(-1) + 1).map(p => ({ lat: p[0], lng: p[1] }));
    }
    return stops.map(at);
  }

  function line(points, options) { drawn.push(new libs.Polyline(Object.assign({ map, path: points, clickable: false }, options))); }
  const dots = (colour, scale) => ({ strokeOpacity: 0, icons: [{ icon: { path: 'M 0,-1 0,1', strokeOpacity: 1, strokeColor: colour, scale }, offset: '0', repeat: '14px' }] });
  function pin(position, cls, title, text, background) {
    const content = el('div', cls, text);
    if (background) content.style.background = background;
    markers.push(new libs.Marker({ map, position, content, title }));
  }
  function walk(a, b, bounds) {
    const way = window.busWalk && window.walkRoute?.(window.busWalk, [a.lat, a.lng], [b.lat, b.lng]);
    const points = way ? way.points.map(p => ({ lat: p[0], lng: p[1] })) : [a, b];
    line(points, dots('#1d4ed8', 3));
    points.forEach(p => bounds.extend(p));
  }

  const driven = new Map();
  function draw() {
    if (!map) return;
    for (const x of drawn) x.setMap(null);
    for (const m of markers) m.map = null;
    drawn = []; markers = [];
    const me = { lat: origin().lat, lng: origin().lon }, bounds = new libs.LatLngBounds();
    pin(me, 'me', position ? 'Вы здесь' : 'Дом');
    bounds.extend(me);
    if (!dest) return;
    const end = { lat: dest.lat, lng: dest.lon };
    markers.push(new libs.Marker({ map, position: end, title: dest.name, content: new libs.Pin({ background: '#c2410c', borderColor: '#fff', glyphColor: '#fff' }).element }));
    bounds.extend(end);
    const o = selected;
    if (!o) {
      if (result.walkOnly) walk(me, end, bounds);
    } else {
      walk(me, at(o.legs[0].from), bounds);
      o.legs.forEach((l, i) => {
        pin(at(l.from), 'stop', stopName(l.from));
        pin(at(l.to), 'stop', stopName(l.to));
        if (i) walk(at(o.legs[i - 1].to), at(l.from), bounds);
        const ride = path(l, l.stops);
        // What the bus has already driven is not drawn: the rider's own place tells it best, then the bus.
        let ahead = ride;
        if (now() > l.depart) {
          const fraction = Math.min(1, (now() - l.depart) / Math.max(60, l.arrive - l.depart)), seen = vehicle(l.feedId || l.tripId);
          const key = l.tripId + ':' + l.from + ':' + l.to;
          const found = (going && position && Planner.remaining(ride, me, fraction)) ||
            (seen && Planner.remaining(ride, { lat: Number(seen.position.latitude), lng: Number(seen.position.longitude) }, fraction));
          // With nothing to go by, what was cut stays cut; a ride that is over has no line at all.
          if (found) driven.set(key, found);
          ahead = found || (now() > l.arrive ? [] : driven.get(key) || ride);
        }
        if (prefs.ride) { line(ahead, { strokeColor: '#fff', strokeWeight: 9 }); line(ahead, { strokeColor: color(l.number), strokeWeight: 5 }); }
        ride.forEach(p => bounds.extend(p));
        // Only the buses of this trip are shown: no strangers of the same line.
        const bus = vehicle(l.feedId || l.tripId);
        if (i === 0 && prefs.approach && l.approach.length > 1 && now() < l.depart) {
          // From the stop the bus is heading to (when known), otherwise the last few stops before ours.
          const near = bus ? l.approach.findIndex(s => net.stops[s][0] === bus.stop_id) : -1;
          const part = path(l, l.approach.slice(near >= 0 ? near : -6));
          const points = bus && near >= 0 ? [{ lat: Number(bus.position.latitude), lng: Number(bus.position.longitude) }, ...part] : part;
          line(points, dots(color(l.number), 4));
          if (bus) points.forEach(p => bounds.extend(p));
        }
        if (bus) pin({ lat: Number(bus.position.latitude), lng: Number(bus.position.longitude) }, 'bus', 'Автобус №' + l.number + ' · расчётная позиция', l.number, color(l.number));
      });
      walk(at(o.legs.at(-1).to), end, bounds);
    }
    // Not the departure time: a new delay must not throw away the zoom the owner has chosen.
    const signature = dest.id + (o ? o.legs.map(l => l.tripId + ':' + l.from + ':' + l.to).join() : '') + going + mini + more + gps;
    if (signature !== fitted) {
      fitted = signature;
      map.fitBounds(bounds, { top: going ? 30 : 70, bottom: 40, left: 40, right: 40 });
    }
  }

  function startMap(key) {
    window.initTripMap = async () => {
      const maps = await google.maps.importLibrary('maps'), marker = await google.maps.importLibrary('marker'), core = await google.maps.importLibrary('core');
      libs = { Polyline: maps.Polyline, Marker: marker.AdvancedMarkerElement, Pin: marker.PinElement, LatLngBounds: core.LatLngBounds };
      map = new maps.Map($('map'), { center: { lat: origin().lat, lng: origin().lon }, zoom: 15, mapId: 'DEMO_MAP_ID', tilt: prefs.d3 ? 45 : 0, disableDefaultUI: true, gestureHandling: 'greedy', clickableIcons: true });
      // Any tap on the map is a destination; Google's own places come with their name.
      map.addListener('click', async event => {
        event.stop?.();
        searching(false); $('menu').hidden = true;
        if (going) return;
        const id = 'tap' + Date.now();
        setDestination({ id, name: 'Точка на карте', lat: event.latLng.lat(), lon: event.latLng.lng() });
        if (!event.placeId) return;
        try {
          const { Place } = await google.maps.importLibrary('places');
          const place = new Place({ id: event.placeId, requestedLanguage: 'ru' });
          await place.fetchFields({ fields: ['displayName'] });
          if (dest.id === id && place.displayName) { dest.name = place.displayName; chips(); render(); }
        } catch (e) { /* Places API is not enabled: the point stays without a name. */ }
      });
      fitted = ''; draw();
    };
    const script = document.createElement('script');
    script.async = true;
    script.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(key) + '&callback=initTripMap&loading=async&v=quarterly&language=ru';
    script.onerror = () => { $('map').textContent = 'Google Maps не загрузились. Маршрут всё равно посчитан ниже.'; };
    document.body.append(script);
  }

  // ---- search: saved places and stops always, Google addresses when Places API is enabled ----
  let searchTimer = null, searchNo = 0;
  function row(title, note, pick) {
    const b = el('button', '', title); b.type = 'button';
    if (note) b.append(el('small', '', note));
    b.onclick = pick;
    return b;
  }
  async function search() {
    const text = $('q').value.trim(), box = $('results'), mine = ++searchNo;
    if (text.length < 2) { box.hidden = true; return; }
    const low = text.toLowerCase(), seen = new Set();
    const local = places.filter(p => p.name.toLowerCase().includes(low)).map(p => row(p.name, 'Моё место', () => setDestination(p)));
    for (const s of net.stops) {
      if (local.length >= 5 || seen.has(s[1]) || !String(s[1]).toLowerCase().includes(low)) continue;
      seen.add(s[1]);
      local.push(row(s[1], 'Остановка', () => setDestination({ id: 's' + s[0], name: s[1], lat: s[2], lon: s[3] })));
    }
    box.replaceChildren(...local);
    box.hidden = false;
    if (text.length < 3 || !googleSearch || !window.google?.maps?.importLibrary) {
      if (!googleSearch) box.append(el('p', '', 'Поиск адресов Google не включён, ищу только остановки и мои места.'));
      return;
    }
    try {
      const { AutocompleteSuggestion, AutocompleteSessionToken } = await google.maps.importLibrary('places');
      token ||= new AutocompleteSessionToken();
      const { suggestions } = await AutocompleteSuggestion.fetchAutocompleteSuggestions({ input: text, sessionToken: token, language: 'ru', region: 'it', locationBias: { center: { lat: 46.067, lng: 11.121 }, radius: 15000 } });
      if (mine !== searchNo) return;
      for (const { placePrediction: p } of suggestions.slice(0, 5)) {
        box.append(row(p.mainText?.text || p.text.text, p.secondaryText?.text, async () => {
          try {
            const place = p.toPlace();
            await place.fetchFields({ fields: ['location'] });
            token = null;
            setDestination({ id: 'g' + Date.now(), name: p.mainText?.text || p.text.text, lat: place.location.lat(), lon: place.location.lng() });
          } catch (e) { box.replaceChildren(el('p', '', 'Не получилось открыть это место. Нажмите его на карте.')); }
        }));
      }
    } catch (e) {
      googleSearch = false;
      box.append(el('p', '', 'Поиск адресов Google не включён, ищу только остановки и мои места.'));
    }
  }

  // ---- data ----
  async function feed(name) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
    try { return await (await fetch(FEEDS + name, { cache: 'no-store', signal: stop.signal })).json(); }
    catch (e) { return null; }
    finally { clearTimeout(timer); }
  }
  async function refresh() {
    if (document.hidden) return;
    const [trips, vehicles] = await Promise.all([feed('trip-updates.json'), feed('vehicle-positions.json')]);
    tripFeed = trips || tripFeed; vehicleFeed = vehicles || vehicleFeed;
    compute();
  }

  function locate() {
    if (!navigator.geolocation) { gps = 'no'; return; }
    navigator.geolocation.watchPosition(p => {
      const next = { lat: p.coords.latitude, lon: p.coords.longitude };
      const moved = !position || Planner.meters(position, next) > 25;
      const first = gps !== 'ok';
      position = next; gps = 'ok';
      // Away from home the default is the way back, at home it is the rink.
      if (first && dest?.auto) {
        const pick = Planner.meters(position, HOME) < 800 ? places.find(x => x.id === 'rink') || CENTER : HOME;
        dest = Object.assign({ auto: true }, pick); chips();
      }
      if (moved) compute();
    }, () => { if (!position) { gps = 'no'; compute(); } }, { enableHighAccuracy: true, maximumAge: 10000, timeout: 15000 });
  }

  function searching(open) {
    $('q').hidden = !open; $('chips').hidden = open; $('results').hidden = true;
    $('find').textContent = open ? '✕' : '🔍';
    $('find').setAttribute('aria-label', open ? 'Закрыть поиск' : 'Куда едем? Поиск');
    if (open) $('q').focus(); else $('q').value = '';
  }

  function settings() {
    $('find').onclick = () => { $('menu').hidden = true; searching($('q').hidden); };
    $('settings').onclick = () => { $('menu').hidden = !$('menu').hidden; $('results').hidden = true; };
    for (const name of ['d3', 'approach', 'ride']) {
      const box = $('pref-' + name);
      box.checked = !!prefs[name];
      box.onchange = () => { prefs[name] = box.checked; write(PREFS, prefs); map?.setTilt(prefs.d3 ? 45 : 0); draw(); };
    }
    $('locate').onclick = () => {
      if (!position) { alert('Пока нет геолокации. Проверьте, разрешён ли доступ к ней.'); return; }
      map?.panTo({ lat: position.lat, lng: position.lon });
      map?.setZoom(16);
    };
    // Fetched ahead: the phone allows copying only straight after a tap.
    fetch('trento-reminder.js?v=v4.8.6').then(r => r.ok ? r.text() : '').then(text => { script = text; }, () => {});
    $('menu-script').onclick = () => {
      navigator.clipboard?.writeText(script).then(
        () => alert('Скопировано. Откройте Scriptable, нажмите «+», вставьте и назовите скрипт Trento Reminder.'),
        () => alert('Не получилось скопировать.'));
    };
    $('menu-key').onclick = () => { $('menu').hidden = true; setup(); };
  }

  function setup() {
    $('app').hidden = true; $('message').hidden = true; $('setup').hidden = false;
    $('cfg-key').value = read(CONFIG, null)?.key || '';
    $('setup').onsubmit = event => {
      event.preventDefault();
      if (!write(CONFIG, { key: $('cfg-key').value.trim() })) { $('setup-message').textContent = 'Телефон не дал сохранить ключ.'; return; }
      location.reload();
    };
  }

  async function start() {
    try {
      const response = await fetch('bus-net.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP');
      net = await response.json();
    } catch (e) { $('message').textContent = 'Расписание не загрузилось. Откройте вкладку ещё раз.'; return; }
    const key = read(CONFIG, null)?.key;
    if (!key) return setup();
    $('message').hidden = true; $('app').hidden = false;
    places = allPlaces();
    if (!resume()) dest = Object.assign({ auto: true }, places.find(p => p.id === 'rink') || CENTER);
    settings(); swipes(); chips();
    $('q').oninput = () => { clearTimeout(searchTimer); $('menu').hidden = true; searchTimer = setTimeout(search, 300); };
    try { window.busWalk = await (await fetch('bus-walk.json?v=v4.8.6')).json(); } catch (e) {}
    startMap(key);
    if (going) render(); else compute();
    locate(); refresh();
    setInterval(refresh, 15000);
    document.addEventListener('visibilitychange', () => { if (document.hidden) return; if (going) stayAwake(); refresh(); });
  }
  start();
})();
