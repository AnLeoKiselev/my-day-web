const test = require('node:test');
const assert = require('node:assert/strict');
const { periodDays, summarize, serviceUrl } = require('../web/report');
const { SCOPES, createSession } = require('../web/api');

test('periods are the day, the week from Monday and the month', () => {
  assert.deepEqual(periodDays('2027-01-06', 'day'), ['2027-01-06']);
  assert.deepEqual(periodDays('2027-01-06', 'week'), ['2027-01-04', '2027-01-05', '2027-01-06']);
  assert.equal(periodDays('2027-01-03', 'week')[0], '2026-12-28');
  assert.equal(periodDays('2027-01-06', 'month').length, 6);
});

// Synthetic snapshots.
const snap = (date, open, newTasks) => ({ date, values: { open }, newTasks, newHandoffs: null });
const data = { date: '2027-01-06', snapshots: [snap('2027-01-04', 5, null), snap('2027-01-05', 7, 2), snap('2027-01-06', 6, 0)],
  spending: { '2027-01-04': 0.1, '2027-01-05': 0.2 } };

test('states are never added up, only confirmed increments and spending', () => {
  const week = summarize(data, 'week');
  assert.equal(week.latest.values.open, 6);
  assert.deepEqual(week.series('open'), [5, 7, 6]);
  assert.deepEqual(week.newTasks, { total: 2, known: 2, days: 3 });
  assert.deepEqual(week.spending, { total: 0.3, known: 2, days: 3 });
});

test('unknown is null, not zero', () => {
  const day = summarize(data, 'day');
  assert.equal(day.spending.total, null);
  assert.equal(day.newHandoffs.total, null);
  assert.equal(day.newTasks.total, 0, 'a confirmed zero stays zero');
  assert.equal(summarize({ date: '2027-01-06', snapshots: [], spending: null }, 'month').latest, null);
});

test('service links open only for verified plain HTTPS addresses', () => {
  const ok = { url: 'https://service.example/app', verified: true };
  assert.equal(serviceUrl(ok), ok.url);
  for (const bad of [undefined, {}, { ...ok, verified: false }, { ...ok, verified: 'yes' }, { ...ok, url: 'http://service.example' },
    { ...ok, url: 'javascript:alert(1)' }, { ...ok, url: 'https://u:p@service.example' }, { ...ok, url: 'https://service.example/?key=1' }, { ...ok, url: '' }]) {
    assert.equal(serviceUrl(bad), '');
  }
});

test('the statistics call is allowed and its shape is checked', async () => {
  let result = { date: '2027-01-06', snapshots: [], spending: null };
  const session = createSession({ clientId: 'x.apps.googleusercontent.com', deploymentId: '12345678901234567890' },
    { fetch: async () => ({ status: 200, ok: true, json: async () => ({ done: true, response: { result } }) }) });
  session.authorize({ access_token: 'synthetic', expires_in: 3600, scope: SCOPES.join(' ') });
  assert.deepEqual(await session.run('getStats'), result);
  await assert.rejects(session.run('getToday'), /Некорректный/);
  result = { date: '2027-01-06' };
  await assert.rejects(session.run('getStats'), /Некорректный/);
});
