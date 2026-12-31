const test = require('node:test');
const assert = require('node:assert/strict');
const { progress, dueText, nextEvent } = require('../web/sections');
test('ring counts only the open tab', () => {
  const done = [{ section: 'Личное' }, { section: 'Работа' }];
  assert.deepEqual(progress(done, 3, 'personal'), { closed: 1, total: 4, percent: 25 });
  assert.equal(progress([], 0, 'work').percent, 100);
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
