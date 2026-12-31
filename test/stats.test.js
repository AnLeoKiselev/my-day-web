const test = require('node:test');
const assert = require('node:assert/strict');
const { progress, dueText, nextEvent } = require('../web/sections');
test('ring counts each section and the whole day', () => {
  const date = '2026-12-31';
  const p = progress({ date, review: [], done: [{ section: 'Личное' }, { section: 'Работа' }],
    tasks: [{ title: 'a', section: 'Личное', due: date }, { title: 'b', section: 'Поиск', due: '2026-12-30' }, { title: 'not today', section: 'Проекты' }] });
  assert.deepEqual([p.closed, p.total, p.percent], [2, 4, 50]);
  assert.deepEqual(p.areas.map(a => [a.name, a.closed, a.total]), [['Личное', 1, 2], ['Работа', 1, 1], ['Поиск', 0, 1], ['Проекты', 0, 0]]);
});
test('a task without a known section still counts, and an empty day is complete', () => {
  assert.equal(progress({ date: '2026-12-31', tasks: [], review: [], done: [{ section: '' }] }).areas[0].closed, 1);
  assert.equal(progress({ date: '2026-12-31', tasks: [], review: [], done: [] }).percent, 100);
});
test('due dates read as days left', () => {
  assert.equal(dueText('2027-01-01', '2026-12-31'), 'срок завтра');
  assert.equal(dueText('2027-01-03', '2026-12-31'), 'срок через 3 дня');
  assert.equal(dueText('2027-01-09', '2026-12-31'), 'срок 09.01.2027');
});
test('nearest event skips past and all-day ones', () => {
  const events = [{ time: 'весь день', title: 'a' }, { time: '09:00', title: 'b', past: true }, { time: '17:30', title: 'c' }];
  assert.equal(nextEvent(events, 16 * 60 + 50).when, 'Через 40 мин');
  assert.equal(nextEvent([], 0), null);
});
test('a section chip narrows the lists', () => {
  const { inArea } = require('../web/sections');
  const list = [{ section: 'Поиск' }, { section: 'Работа' }, { section: '' }];
  assert.equal(inArea(list, 'Поиск').length, 1);
  assert.equal(inArea(list, 'Личное').length, 1);
  assert.equal(inArea(list, '').length, 3);
});
