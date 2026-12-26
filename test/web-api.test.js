const test = require('node:test');
const assert = require('node:assert/strict');
const { SCOPES, configured, createSession } = require('../web/api');
const config = { clientId:'example.apps.googleusercontent.com', deploymentId:'12345678901234567890' };
const response = { access_token:'synthetic-test-token', expires_in:3600, scope:SCOPES.join(' ') };
const result = { date:'2026-12-26', events:[], tasks:[], review:[] };
const ok = () => ({ status:200, ok:true, json:async () => ({ done:true, response:{result} }) });
test('unconfigured or unauthenticated fails before network', async () => {
  let calls = 0;
  const fetch = async () => { calls++; return ok(); };
  await assert.rejects(createSession({}, {fetch}).run('getToday'), /не настроено/);
  await assert.rejects(createSession(config, {fetch}).run('getToday'), /Войдите/);
  assert.equal(calls, 0);
});
test('all required Google permissions required', () => {
  const s = createSession(config);
  assert.throws(() => s.authorize({...response, scope:SCOPES[0]}), /разрешения/);
  assert.equal(s.active(), false);
});
test('authenticated calls only the private deployed API, no caching or cookies', async () => {
  const calls = [];
  const s = createSession(config, {fetch:async (...args) => { calls.push(args); return ok(); }});
  s.authorize(response);
  for (const [method, ...params] of [['getToday'], ['markDone','T-1'], ['addTask',{id:'T-2'}]]) {
    assert.deepEqual(await s.run(method, ...params), result);
    const [url, options] = calls.at(-1);
    assert.equal(url, 'https://script.googleapis.com/v1/scripts/' + config.deploymentId + ':run');
    assert.equal(options.headers.Authorization, 'Bearer synthetic-test-token');
    assert.equal(options.cache, 'no-store');
    assert.equal(options.credentials, 'omit');
    assert.deepEqual(JSON.parse(options.body), { function:method,parameters:params,devMode:false });
  }
  await assert.rejects(s.run('readTasks_'), /Недоступная/);
  assert.equal(calls.length, 3);
});
test('expiration and 401 require a new login', async () => {
  let now = 0;
  const s = createSession(config, {now:()=>now,fetch:async()=>({ok:false,status:401})});
  s.authorize(response);
  now = 3600000;
  await assert.rejects(s.run('getToday'), /Войдите/);
  assert.equal(s.active(),false);
  s.authorize(response);
  await assert.rejects(s.run('getToday'), /истёк/);
  assert.equal(s.active(),false);
});
test('logout discards results from any in-flight call', async () => {
  let resolve;
  const s = createSession(config, {fetch:()=>new Promise(r=>resolve=r)});
  s.authorize(response);
  const pending = s.run('getToday');
  s.clear();
  resolve(ok());
  await assert.rejects(pending,/Сеанс завершён/);
});
test('server errors and malformed success do not pretend a task was saved', async () => {
  let body = { done:true,error:{details:[{errorMessage:'Задача уже есть'}]} };
  const s = createSession(config,{fetch:async()=>({ok:true,status:200,json:async()=>body})});
  s.authorize(response);
  await assert.rejects(s.run('addTask',{}),/Задача уже есть/);
  body = {done:true,response:{result:{}}};
  await assert.rejects(s.run('addTask',{}),/Некорректный/);
});
