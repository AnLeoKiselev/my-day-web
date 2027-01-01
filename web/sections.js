(function (root) {
  'use strict';
  const WORK = new Set(['работа', 'поиск', 'проекты', 'работа и поиск']);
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
  function urgency(task, today) {
    // The owner's own choice wins over the date.
    if (task.urgent === 'Нет') return '';
    if (task.urgent === 'Да') return task.due && task.due < today ? 'Просрочено' : 'Вручную';
    if (task.due && task.due <= today) {
      return task.due < today ? 'Просрочено' : 'Срок сегодня';
    }
    return /^(?:срочно\s*:|\[срочно\])/iu.test(task.title.trim()) ? 'Вручную' : '';
  }
  function splitUrgent(tasks, review, today) {
    const urgent = [...tasks, ...review].filter(task => urgency(task, today));
    const urgentSet = new Set(urgent);
    urgent.sort((a, b) => (a.order || 1e9) - (b.order || 1e9) || (a.due || '9999').localeCompare(b.due || '9999'));
    return {
      urgent,
      tasks: tasks.filter(task => !urgentSet.has(task)),
      review: review.filter(task => !urgentSet.has(task))
    };
  }
  function forTab(data, tab) {
    if (tab === 'all') return { tasks: data.tasks, review: data.review, events: data.events };
    const activeTab = tab === 'work' ? 'work' : 'personal';
    return {
      tasks: data.tasks.filter(task => taskTab(task) === activeTab),
      review: data.review.filter(task => taskTab(task) === activeTab),
      events: data.events.filter(event => eventTab(event) === activeTab)
    };
  }
  // Where a card lands decides its urgency. zone: true among red cards, false among the others,
  // null for the very top, where it turns red only if the card below it is red.
  function arrangement(cards, id, zone) {
    const at = cards.findIndex(card => card.id === id);
    const urgent = zone === null ? cards[at].urgent || !!cards[at + 1]?.urgent : zone;
    const next = cards.map(card => (card.id === id ? { id, urgent } : card));
    return {
      urgent: next.filter(card => card.urgent).map(card => card.id),
      other: next.filter(card => !card.urgent).map(card => card.id)
    };
  }
  // Ring: for every section, closed today against closed today plus what is still urgent.
  const AREAS = ['Личное', 'Работа', 'Поиск', 'Проекты'];
  const legacyArea = task => normalize(task.section) === 'работа и поиск' ? 'Работа' : AREAS.find(name => normalize(name) === normalize(task.section)) || 'Личное';
  const area = task => ['Работа', 'Поиск'].includes(legacyArea(task)) ? 'Работа и поиск' : legacyArea(task);
  // An empty name means no section filter.
  const inArea = (list, name) => (name ? list.filter(task => name === 'Работа и поиск' ? area(task) === name : legacyArea(task) === name) : list);
  function progress(data) {
    const urgent = [...data.tasks, ...data.review].filter(task => urgency(task, data.date));
    const count = (list, name) => list.filter(task => legacyArea(task) === name).length;
    const share = (closed, total) => ({ closed, total, percent: total ? Math.round(closed / total * 100) : 100 });
    const areas = AREAS.map(name => {
      const closed = count(data.done, name);
      return { name, ...share(closed, closed + count(urgent, name)) };
    });
    return { areas, ...share(data.done.length, data.done.length + urgent.length) };
  }
  function displayProgress(data) {
    const p=progress(data), work=p.areas[1], search=p.areas[2], total=work.total+search.total,closed=work.closed+search.closed;
    return {...p,areas:[p.areas[0],{name:'Работа и поиск',closed,total,percent:total?Math.round(closed/total*100):100},p.areas[3]]};
  }
  function daysLeft(due, today) {
    return due ? Math.round((Date.parse(due) - Date.parse(today)) / 86400000) : NaN;
  }
  function dueText(due, today) {
    const n = daysLeft(due, today);
    if (n === 0) return 'срок сегодня';
    if (n === 1) return 'срок завтра';
    if (n === 2 || n === 3) return 'срок через ' + n + ' дня';
    return due ? 'срок ' + due.split('-').reverse().join('.') : '';
  }
  // Events carry only a start time (HH:mm, Rome) and a "past" flag.
  function nextEvent(events, minutesNow) {
    const timed = events.filter(e => !e.past && /^\d\d:\d\d$/.test(e.time))
      .map(e => ({ ...e, wait: Number(e.time.slice(0, 2)) * 60 + Number(e.time.slice(3)) - minutesNow }))
      .sort((a, b) => a.wait - b.wait);
    const e = timed[0];
    if (!e) return null;
    const when = e.wait <= 0 ? 'Сейчас' : e.wait < 60 ? 'Через ' + e.wait + ' мин'
      : 'Через ' + Math.floor(e.wait / 60) + ' ч ' + (e.wait % 60) + ' мин';
    return { when, time: e.time, title: e.title };
  }
  const api = { taskTab, eventTab, forTab, urgency, splitUrgent, arrangement, progress, displayProgress, dueText, nextEvent, inArea, area };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MyDaySections = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
