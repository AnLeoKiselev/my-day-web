(function (root) {
  'use strict';
  const WORK = new Set(['работа', 'поиск', 'проекты']);
  const normalize = value => String(value || '').trim().toLowerCase();
  function taskTab(task) {
    return WORK.has(normalize(task.section)) ? 'work' : 'personal';
  }
  function eventTab(event) {
    const title = normalize(event.title);
    // Explicit calendar labels override automatic classification.
    const tag = title.match(/^(?:\[\s*(личное|работа|поиск|проекты|personal|work)\s*\]|(личное|работа|поиск|проекты|personal|work)\s*[:—–])/u);
    if (tag) return ['личное', 'personal'].includes(tag[1] || tag[2]) ? 'personal' : 'work';
    // Calendar API supplies no task section; use only clear professional vocabulary.
    const words = title.match(/[\p{L}\p{N}]+/gu) || [];
    const workWord = /^(?:собеседован\p{L}*|интервью|рекрутер\p{L}*|рекрутинг\p{L}*|ваканси\p{L}*|работодатель\p{L}*|рабоч(?:ая|ее|ий|ие|ую)|резюме|портфолио|нетворкинг\p{L}*|interview\p{L}*|recruit\p{L}*|hiring|job|work|business|standup|sprint|cv|linkedin)$/u;
    return words.some(word => workWord.test(word)) ? 'work' : 'personal';
  }
  function forTab(data, tab) {
    const activeTab = tab === 'work' ? 'work' : 'personal';
    return {
      tasks: data.tasks.filter(task => taskTab(task) === activeTab),
      review: data.review.filter(task => taskTab(task) === activeTab),
      events: data.events.filter(event => eventTab(event) === activeTab)
    };
  }
  const api = { taskTab, eventTab, forTab };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MyDaySections = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
