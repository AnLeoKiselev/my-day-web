(function (root) {
  'use strict';
  const SCOPES = ['https://www.googleapis.com/auth/spreadsheets', 'https://www.googleapis.com/auth/calendar.readonly'];
  const METHODS = new Set(['getToday', 'markDone', 'addTask', 'arrange', 'getStats']);
  function configured(c) {
    return !!c && /^[\w.-]+\.apps\.googleusercontent\.com$/.test(c.clientId) && /^[A-Za-z0-9_-]{20,}$/.test(c.deploymentId);
  }
  function createSession(config, deps = {}) {
    const fetcher = deps.fetch || root.fetch.bind(root);
    const now = deps.now || Date.now;
    let token = '', expires = 0, generation = 0;
    function clear() { token = ''; expires = 0; generation++; }
    function authorize(response) {
      clear();
      const grants = new Set(String(response.scope || '').split(/\s+/));
      if (response.error || !response.access_token || !SCOPES.every(s => grants.has(s)) ||
          !Number.isFinite(Number(response.expires_in)) || Number(response.expires_in) <= 0) {
        throw new Error('Google не предоставил все необходимые разрешения.');
      }
      token = response.access_token;
      expires = now() + Number(response.expires_in) * 1000;
    }
    function active() { return !!token && now() + 30000 < expires; }
    async function run(method, ...parameters) {
      if (!configured(config)) throw new Error('Подключение Google ещё не настроено.');
      if (!METHODS.has(method)) throw new Error('Недоступная операция.');
      if (!active()) { clear(); throw new Error('Войдите через Google снова.'); }
      const current = generation;
      const response = await fetcher('https://script.googleapis.com/v1/scripts/' + encodeURIComponent(config.deploymentId) + ':run', {
        method: 'POST', headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ function: method, parameters, devMode: false }),
        cache: 'no-store', credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer'
      });
      if (current !== generation) throw new Error('Сеанс завершён.');
      if (response.status === 401) { clear(); throw new Error('Сеанс Google истёк. Войдите снова.'); }
      if (!response.ok) throw new Error('Google API: ' + response.status + '. Проверьте разрешения и настройку.');
      const data = await response.json();
      if (current !== generation || !active()) throw new Error('Сеанс завершён.');
      if (data.error) {
        const detail = data.error.details?.find(x => typeof x.errorMessage === 'string');
        throw new Error(detail?.errorMessage || 'Операцию Google не удалось выполнить.');
      }
      const result = data.response?.result;
      const lists = method === 'getStats' ? ['snapshots'] : ['events', 'tasks', 'review'];
      if (!data.done || !result || typeof result.date !== 'string' || !lists.every(k => Array.isArray(result[k]))) throw new Error('Некорректный ответ Google. Проверьте состояние задачи перед повтором.');
      return result;
    }
    return { authorize, active, clear, run };
  }
  const api = { SCOPES, configured, createSession };
  if (typeof module !== 'undefined') module.exports = api; else root.MyDayAPI = api;
})(typeof window !== 'undefined' ? window : globalThis);
