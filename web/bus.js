// Runs the Scriptable map inside the site: the Scriptable objects it expects are replaced with browser ones.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const CONFIG = 'bus-config';
  // Colours of «Мой день» in place of the green ones of the Scriptable version.
  // Colours of «Мой день» in place of the ones of the Scriptable version.
  const PALETTE = { '#142b23': '#06130f', '#091b16': '#06130f', '#10261e': '#06130f', '#17352a': '#0d221c', '#163b2d': '#0d221c',
    '#9bdab7': '#3cf5a0', '#7ab99e': '#3cf5a0', '#8fe0ac': '#b8ffd8', '#b5d7c7': '#8fa79c', '#cfe8da': '#8fa79c' };
  const restyle = css => css.replace(/#[0-9a-f]{6}/gi, c => PALETTE[c.toLowerCase()] || c);
  const load = () => { try { return JSON.parse(localStorage.getItem(CONFIG)) || null; } catch (e) { return null; } };
  const memory = new Map();
  const store = {
    contains: k => { try { return localStorage.getItem('bus-' + k) !== null; } catch (e) { return memory.has(k); } },
    get: k => { try { return localStorage.getItem('bus-' + k); } catch (e) { return memory.get(k); } },
    set: (k, v) => { memory.set(k, v); try { localStorage.setItem('bus-' + k, v); } catch (e) {} }
  };
  // Fixed stops, the same ones the Scriptable version uses. The API key is never part of the code.
  const HOME = ['352', '260'], RINK_FROM = ['3149'], RINK_TO_NAME = 'parcheggioghiaie';
  const slug = name => String(name).toLowerCase().replace(/[^a-z0-9]/g, '');
  const stopsOf = net => {
    const known = ids => ids.filter(id => net.stops.some(s => String(s[0]) === id));
    return { home: known(HOME), from: known(RINK_FROM), to: net.stops.filter(s => slug(s[1]).includes(RINK_TO_NAME)).map(s => String(s[0])) };
  };

  function stubs(net, config) {
    const point = id => { const s = net.stops.find(x => String(x[0]) === id); return { id, name: s[1], lat: s[2], lon: s[3], rows: [] }; };
    const { home, to, from } = stopsOf(net);
    const feed = { fetched: net.fetched, calendar: net.calendar, exceptions: net.exceptions,
      stops: { H: point(home[0]), C: point(home[home.length - 1]), F: point(from[0]), G1: point(to[0]) } };
    const files = { 'trento-transit-gtfs-v6.json': feed, 'trento-transit-network.json': net };
    const keys = { 'trento-google-maps-key': config.key };
    return {
      cfg: { homeIds: home, rinkToIds: to, rinkFromIds: from },
      api: {
        FileManager: { local: () => ({ documentsDirectory: () => '', joinPath: (a, b) => b, fileExists: p => p in files,
          readString: p => JSON.stringify(files[p]), writeString: () => {} }) },
        Keychain: { contains: k => k in keys || store.contains(k), get: k => keys[k] ?? store.get(k), set: (k, v) => store.set(k, v) },
        Alert: class { addAction() {} addCancelAction() {} addSecureTextField() {} async presentAlert() { $('message').textContent = this.message || ''; $('message').hidden = false; return -1; } },
        Location: {
          setAccuracyToHundredMeters() {},
          current: () => new Promise((done, fail) => navigator.geolocation ? navigator.geolocation.getCurrentPosition(
            p => done({ latitude: p.coords.latitude, longitude: p.coords.longitude, horizontalAccuracy: p.coords.accuracy }), fail,
            { timeout: 7000, maximumAge: 60000 }) : fail(new Error('no geolocation')))
        },
        Timer: { schedule: (ms, repeat, run) => setTimeout(run, ms) },
        Request: class {
          constructor(url) { this.url = url; }
          async loadJSON() {
            const stop = new AbortController(), timer = setTimeout(() => stop.abort(), 8000);
            try { return await (await fetch(this.url, { cache: 'no-store', signal: stop.signal })).json(); }
            finally { clearTimeout(timer); }
          }
        },
        WebView: class {
          async loadHTML(html, run) {
            const style = document.createElement('style');
            style.textContent = restyle(run.css);
            document.head.append(style);
            // The portal's own look goes after the map's styles so that it wins.
            document.head.append($('theme'));
            const labels = { home: 'Домой', hockey: 'На хоккей', center: 'В центр' };
            if (run.data.switch) run.data.switch = run.data.switch.map(([k, label]) => [k, labels[k] || label]);
            // Static markup of the map script itself; no outside data is in it.
            $('root').innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script>'));
            $('message').hidden = true;
            $('settings').hidden = false;
            // The list, then the map; the walking link and the settings button sit on the map.
            $('app').append($('mapbox'));
            $('mapbox').append($('walk'), $('settings'), $('menu'));
            run.page(JSON.parse(JSON.stringify(run.data)));
            const google = document.createElement('script');
            google.async = true;
            google.src = 'https://maps.googleapis.com/maps/api/js?key=' + encodeURIComponent(run.apiKey) + '&callback=initMap&loading=async&v=quarterly&language=ru';
            google.onerror = () => { $('message').textContent = 'Google Maps не загрузились.'; $('message').hidden = false; };
            document.body.append(google);
          }
          present() { return new Promise(() => {}); }
        },
        Safari: { open: url => window.open(url, '_blank', 'noopener') },
        Script: { complete() {} },
        Pasteboard: { copyString: text => navigator.clipboard?.writeText(text) },
        DocumentPicker: { export: async () => {} },
        args: { queryParameters: {} }
      }
    };
  }

  function showSetup(config) {
    $('message').hidden = true;
    $('root').hidden = true;
    $('settings').hidden = true;
    $('menu').hidden = true;
    $('setup').hidden = false;
    $('setup-message').textContent = '';
    $('cfg-key').value = config?.key || '';
    $('setup').onsubmit = event => {
      event.preventDefault();
      try { localStorage.setItem(CONFIG, JSON.stringify({ key: $('cfg-key').value.trim() })); }
      catch (e) { $('setup-message').textContent = 'Телефон не дал сохранить ключ.'; return; }
      location.reload();
    };
  }

  // Everything adjustable lives under the gear button.
  const PREFS = 'bus-prefs';
  window.busPrefs = { d3: true, approach: true, ride: false };
  try { Object.assign(window.busPrefs, JSON.parse(localStorage.getItem(PREFS)) || {}); } catch (e) {}
  function toggleMenu() {
    const menu = $('menu');
    menu.hidden = !menu.hidden;
    $('settings').setAttribute('aria-expanded', String(!menu.hidden));
  }
  for (const name of ['d3', 'approach', 'ride']) {
    const box = $('pref-' + name);
    box.checked = !!window.busPrefs[name];
    box.onchange = () => {
      window.busPrefs[name] = box.checked;
      try { localStorage.setItem(PREFS, JSON.stringify(window.busPrefs)); } catch (e) {}
      window.busApply?.();
    };
  }
  // The compass needs a tap on the phone to be allowed, so it is a button rather than a remembered switch.
  $('menu-compass').onclick = () => {
    $('compass')?.click();
    setTimeout(() => { $('menu-compass').textContent = ($('compass')?.textContent || '🧭').replace('🧭', 'Компас:').trim(); }, 600);
  };
  $('menu-key').onclick = () => { $('menu').hidden = true; showSetup(load()); };

  // Walking route and map credit open outside: inside this frame they would be blocked.
  document.addEventListener('click', event => {
    const link = event.target.closest?.('a[href^="https://"]');
    if (!link) return;
    event.preventDefault();
    window.open(link.href, '_blank', 'noopener');
  });
  // The list of departures is built once; rebuild it after the app was away for a while.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 120000) location.reload();
  });

  async function start() {
    let net;
    try {
      const response = await fetch('bus-net.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP');
      net = await response.json();
    } catch (e) { $('message').textContent = 'Расписание не загрузилось. Откройте вкладку ещё раз.'; return; }
    const config = load();
    $('settings').onclick = () => ($('mapbox') ? toggleMenu() : showSetup(load()));
    const found = stopsOf(net);
    if (!found.home.length || !found.to.length || !found.from.length) { $('message').textContent = 'В расписании не нашлись нужные остановки.'; return; }
    if (!config?.key) return showSetup(config);
    // Footpaths for the walking line; without them the map simply shows no line.
    try { window.busWalk = await (await fetch('bus-walk.json?v=v3.21')).json(); } catch (e) {}
    const { cfg, api } = stubs(net, config);
    try { await window.runTrentoMap(cfg, api); }
    catch (e) { $('message').textContent = 'Карта не открылась: ' + e.message; $('message').hidden = false; $('settings').hidden = false; }
  }
  start();
})();
