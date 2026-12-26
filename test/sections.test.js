const test = require('node:test');
const assert = require('node:assert/strict');
const {taskTab, eventTab, forTab} = require('../web/sections');

test('tasks use the section in the source spreadsheet, including projects', () => {
  for (const section of ['Работа', 'Поиск', 'Проекты', ' ПРОЕКТЫ ']) {
    assert.equal(taskTab({section}), 'work');
  }
  assert.equal(taskTab({section:'Личное',title:'Работа'}), 'personal');
  assert.equal(taskTab({section:'',title:'Неизвестный раздел'}), 'personal');
});

test('calendar titles are assigned to precisely one tab', () => {
  for (const title of ['Собеседование с командой', 'Interview', 'Звонок рекрутеру', 'Проверить резюме', 'Рабочая встреча', 'Job search']) {
    assert.equal(eventTab({title}), 'work', title);
  }
  for (const title of ['Прогулка', 'Врач', 'Семейная встреча', 'Тренировка', 'Без названия']) {
    assert.equal(eventTab({title}), 'personal', title);
  }
});

test('explicit calendar labels override automatic rules', () => {
  assert.equal(eventTab({title:'[Личное] Интервью'}), 'personal');
  assert.equal(eventTab({title:'[Работа] Встреча'}), 'work');
  assert.equal(eventTab({title:'Работа: созвон'}), 'work');
  assert.equal(eventTab({title:'[personal] job'}), 'personal');
  assert.equal(eventTab({title:'[Проекты] Проверка'}), 'work');
});

test('switching tabs partitions main, next, review and time blocks without overlap or loss', () => {
  const data = {
    tasks: [{id:'p1', section:'Личное'}, {id:'w1',section:'Работа'}, {id:'w2',section:'Проекты'}],
    review: [{id:'p2',section:'Личное'}, {id:'w3',section:'Поиск'}],
    events: [{title:'Прогулка',time:'08:00'}, {title:'Interview',time:'10:00'}, {title:'[Работа] Встреча',time:'11:00'}]
  };
  const personal = forTab(data, 'personal'), work = forTab(data, 'work');
  assert.deepEqual(personal.tasks.map(t=>t.id), ['p1']);
  assert.deepEqual(work.tasks.map(t=>t.id), ['w1','w2']);
  assert.deepEqual(personal.review.map(t=>t.id), ['p2']);
  assert.deepEqual(work.review.map(t=>t.id), ['w3']);
  assert.deepEqual(personal.events.map(e=>e.time), ['08:00']);
  assert.deepEqual(work.events.map(e=>e.time), ['10:00','11:00']);
  for (const key of ['tasks','review','events']) {
    assert.equal(personal[key].length + work[key].length, data[key].length);
    assert.ok(personal[key].every(item => !work[key].includes(item)));
  }
  work.tasks.shift();
  assert.equal(data.tasks.length, 3);
  assert.deepEqual(forTab(data, 'work').tasks.map(t=>t.id), ['w1','w2']);
});
