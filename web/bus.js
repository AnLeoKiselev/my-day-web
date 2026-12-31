// Runs the Scriptable map inside the site: the Scriptable objects it expects are replaced with browser ones.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const CONFIG = 'bus-config';
  // Colours of «Мой день» in place of the green ones of the Scriptable version.
  const PALETTE = { '#142b23': '#070d1c', '#091b16': '#070d1c', '#10261e': '#0f1a34', '#17352a': '#1b2744', '#163b2d': '#1b2a4e',
    '#9bdab7': '#86aefc', '#7ab99e': '#86aefc', '#8fe0ac': '#c4dcff', '#b5d7c7': '#c4dcff', '#cfe8da': '#c9d3ea' };
  const restyle = css => css.replace(/#[0-9a-f]{6}/gi, c => PALETTE[c.toLowerCase()] || c);
  const load = () => { try { return JSON.parse(localStorage.getItem(CONFIG)) || null; } catch (e) { return null; } };
  const memory = new Map();
  const store = {
    contains: k => { try { return localStorage.getItem('bus-' + k) !== null; } catch (e) { return memory.has(k); } },
    get: k => { try { return localStorage.getItem('bus-' + k); } catch (e) { return memory.get(k); } },
    set: (k, v) => { memory.set(k, v); try { localStorage.setItem('bus-' + k, v); } catch (e) {} }
  };
  // Both sides of a street may carry the same words in another order.
  const words = name => String(name).toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean).sort().join(' ');
  const idsFor = (net, name) => (name ? net.stops.filter(s => words(s[1]) === words(name)).map(s => String(s[0])) : []);

  function stubs(net, config) {
    const point = id => { const s = net.stops.find(x => String(x[0]) === id); return { id, name: s[1], lat: s[2], lon: s[3], rows: [] }; };
    const home = idsFor(net, config.home), to = idsFor(net, config.to), from = idsFor(net, config.from || config.to);
    const feed = { fetched: net.fetched, calendar: net.calendar, exceptions: net.exceptions,
      stops: { C: point(home[0]), H: point(home[home.length - 1]), F: point(from[0]), G1: point(to[0]) } };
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
            // Static markup of the map script itself; no outside data is in it.
            $('root').innerHTML = html.slice(html.indexOf('<body>') + 6, html.indexOf('<script>'));
            $('message').hidden = true;
            $('settings').hidden = false;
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

  function showSetup(net, config) {
    $('message').hidden = true;
    $('root').hidden = true;
    $('settings').hidden = true;
    $('setup').hidden = false;
    $('stop-names').replaceChildren(...[...new Set(net.stops.map(s => s[1]))].sort().map(name => {
      const option = document.createElement('option');
      option.value = name;
      return option;
    }));
    for (const k of ['key', 'home', 'to', 'from']) $('cfg-' + k).value = config?.[k] || '';
    $('setup').onsubmit = event => {
      event.preventDefault();
      const next = Object.fromEntries(['key', 'home', 'to', 'from'].map(k => [k, $('cfg-' + k).value.trim()]));
      const unknown = ['home', 'to', 'from'].find(k => next[k] && !idsFor(net, next[k]).length);
      if (unknown) { $('setup-message').textContent = 'Не нашёл остановку «' + next[unknown] + '». Выберите из списка.'; return; }
      try { localStorage.setItem(CONFIG, JSON.stringify(next)); }
      catch (e) { $('setup-message').textContent = 'Телефон не дал сохранить настройки.'; return; }
      location.reload();
    };
  }

  async function start() {
    let net;
    try {
      const response = await fetch('bus-net.json', { cache: 'no-cache' });
      if (!response.ok) throw new Error('HTTP');
      net = await response.json();
    } catch (e) { $('message').textContent = 'Расписание не загрузилось. Откройте вкладку ещё раз.'; return; }
    const config = load();
    $('settings').onclick = () => showSetup(net, load());
    if (!config?.key || !idsFor(net, config.home).length || !idsFor(net, config.to).length) return showSetup(net, config);
    const { cfg, api } = stubs(net, config);
    window.gm_authFailure = () => showSetup(net, config);
    try { await window.runTrentoMap(cfg, api); }
    catch (e) { $('message').textContent = 'Карта не открылась: ' + e.message; $('message').hidden = false; $('settings').hidden = false; }
  }
  start();
})();
