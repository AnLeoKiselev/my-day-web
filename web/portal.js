// Views around the «Сегодня» screen: statistics, calls and approval. No data is kept on disk.
(function (root) {
  'use strict';
  const SECTIONS = [['Личное', 'personal'], ['Поиск', 'search'], ['Проекты', 'projects'], ['Работа', 'work']];
  const HANDOFF = [['Всего', 'hTotal'], ['Выполнено', 'hDone'], ['В работе', 'hActive'], ['Проверка', 'hReview'],
    ['Блокировано', 'hBlocked'], ['Предложено', 'hProposed'], ['Постоянно', 'hStanding'], ['Принято', 'hAccepted']];
  const FUNNEL = [['Вакансии всего', 'vacancies'], ['Отклики отмечены', 'applied'],
    ['Собеседования отмечены', 'interviews'], ['Отказы отмечены', 'rejected']];
  const SERVICES = [
    ['calls', 'trainer', 'Тренажёр', 'Ролевой разговор на русском прямо в браузере, без оператора и без обычного телефонного звонка.', 'Открыть тренажёр'],
    ['calls', 'call', 'Позвонить', 'Обычный телефонный звонок через Pronto. Отключено, пока не готов оператор.', 'Открыть звонки'],
    ['calls', 'translator', 'Переводчик', 'Разговор с переводом русский ↔ итальянский. Отдельный режим, пока не подключён.', 'Открыть переводчик'],
    ['approval', 'approval', 'На подтверждение', 'Письма ждут вашего решения в отдельной закрытой странице. Здесь ничего не отправляется.', 'Открыть согласование']
  ];
  function el(tag, text, className) {
    const n = document.createElement(tag);
    if (text !== undefined) n.textContent = text;
    if (className) n.className = className;
    return n;
  }
  function svg(tag, attributes) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attributes)) n.setAttribute(k, v);
    return n;
  }
  const show = v => (v === null || v === undefined ? '—' : String(v));
  const short = day => day.slice(8) + '.' + day.slice(5, 7);
  const euro = v => (v === null ? '—' : v.toLocaleString('ru-RU', { style: 'currency', currency: 'EUR' }));
  const coverage = s => (!s.known ? 'нет данных' : s.known < s.days ? 'неполно: ' + s.known + ' из ' + s.days + ' дн.' : 'за ' + s.days + ' дн.');

  function tile(label, value, note) {
    const box = el('div', undefined, 'tile');
    box.append(el('small', label), el('b', value));
    if (note) box.append(el('small', note));
    return box;
  }
  function grid(items) {
    const box = el('div', undefined, 'grid');
    box.append(...items);
    return box;
  }
  function pairs(list, values) {
    const ul = el('ul', undefined, 'card');
    ul.append(...list.map(([label, key]) => {
      const li = el('li');
      li.append(el('span', label), el('b', show(values[key])));
      return li;
    }));
    return ul;
  }
  // One panel per section, shared scale. Lines join neighbouring days only: gaps stay gaps.
  function chart(name, days, open, done, max) {
    const W = 300, H = 90, pad = 6;
    const x = i => pad + (W - 2 * pad) * (days.length < 2 ? 0.5 : i / (days.length - 1));
    const y = v => H - pad - (H - 2 * pad) * (v / max);
    const picture = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': name + ': открытые и выполненные по дням' });
    picture.append(svg('line', { x1: 0, x2: W, y1: H - pad, y2: H - pad, class: 'axis' }));
    for (const [values, kind, label] of [[open, 'open', 'открыто'], [done, 'done', 'выполнено']]) {
      values.forEach((v, i) => {
        if (v === null) return;
        if (i && values[i - 1] !== null) picture.append(svg('line', { x1: x(i - 1), y1: y(values[i - 1]), x2: x(i), y2: y(v), class: 'line ' + kind }));
        const dot = svg('circle', { cx: x(i), cy: y(v), r: 4, class: 'dot ' + kind });
        const title = svg('title', {});
        title.textContent = short(days[i]) + ': ' + label + ' ' + v;
        dot.append(title);
        picture.append(dot);
      });
    }
    const box = el('div', undefined, 'chart');
    const last = values => show(values.filter(v => v !== null).pop());
    box.append(el('b', name), el('small', 'открыто ' + last(open) + ' · выполнено всего ' + last(done)), picture);
    return box;
  }
  function trends(summary) {
    const all = SECTIONS.map(([name, key]) => [name, summary.series(key + 'Open'), summary.series(key + 'Done')]);
    const max = Math.max(1, ...all.flatMap(([, a, b]) => [...a, ...b]).filter(v => v !== null));
    const box = el('div', undefined, 'card trends');
    const measured = summary.days.filter((_, i) => all.some(([, a, b]) => a[i] !== null || b[i] !== null)).length;
    const legend = el('p', undefined, 'legend');
    legend.append(el('span', 'открыто', 'key open'), el('span', 'выполнено всего', 'key done'));
    box.append(legend, el('small', measured
      ? short(summary.days[0]) + '–' + short(summary.days[summary.days.length - 1]) + ', измерено дней: ' + measured + ' из ' + summary.days.length +
        (measured < 2 ? '. Тренд появится со вторым снимком.' : '.')
      : 'За этот период снимков нет.'));
    box.append(...all.map(([name, open, done]) => chart(name, summary.days, open, done, max)));
    const details = el('details');
    const table = el('table');
    const line = (cells, tag) => { const tr = el('tr'); tr.append(...cells.map(c => el(tag || 'td', c))); return tr; };
    table.append(line(['Дата', ...SECTIONS.map(s => s[0])], 'th'), ...summary.days.map((day, i) =>
      line([short(day), ...all.map(([, a, b]) => show(a[i]) + ' / ' + show(b[i]))])));
    details.append(el('summary', 'Таблица: открыто / выполнено'), table);
    box.append(details);
    return box;
  }
  function renderStats(box, data, period) {
    const summary = root.MyDayReport.summarize(data, period);
    const spend = summary.spending;
    const nodes = [el('h2', 'Расходы'), grid([tile(period === 'day' ? 'Сегодня' : period === 'week' ? 'Неделя с понедельника' : 'Месяц с 1-го', euro(spend.total), coverage(spend))])];
    const latest = summary.latest;
    if (!latest) {
      box.replaceChildren(el('p', 'Снимков статистики пока нет.', 'notice'), ...nodes);
      return;
    }
    const v = latest.values;
    const updated = latest.updated ? new Date(latest.updated).toLocaleString('ru-RU', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }) : 'время неизвестно';
    const head = el('p', 'Состояние на ' + short(latest.date) + ' (обновлено ' + updated + ')' +
      (latest.date === data.date ? '' : ' — за сегодня снимка нет'), 'notice');
    box.replaceChildren(head, ...nodes,
      el('h2', 'Впервые закрыто за период'),
      grid([tile('Задачи (T-ID)', show(summary.newTasks.total), coverage(summary.newTasks)),
        tile('HANDOFF (H-ID)', show(summary.newHandoffs.total), coverage(summary.newHandoffs))]),
      el('h2', 'Подтверждённое накопительно'),
      grid([tile('Задачи (T-ID)', show(latest.cumulativeTasks), 'С первого снимка, включая исходные закрытые'),
        tile('HANDOFF (H-ID)', show(latest.cumulativeHandoffs), 'С первого снимка, включая исходные закрытые')]),
      el('small', 'Списки могут пересекаться, поэтому не складываются.'),
      el('h2', 'Задачи сейчас'),
      grid([tile('Открыто (backlog)', show(v.open)), tile('Просрочено', show(v.overdue)),
        tile('Выполнено всего', show(v.done), 'из ' + show(v.total)), tile('Требуют сверки', show(v.review))]),
      el('h2', 'Разделы'), trends(summary),
      el('h2', 'HANDOFF по статусам'), pairs(HANDOFF, v),
      el('h2', 'Вакансии'), pairs(FUNNEL, v),
      el('small', 'Это отметки статусов в реестре: «собеседование отмечено» не значит, что интервью состоялось.'),
      el('h2', 'Автоматизации'), grid([tile('Активны', show(v.automations))]));
    if (latest.quality) box.append(el('p', 'О качестве данных: ' + latest.quality, 'notice'));
  }
  function renderServices(boxes, config) {
    for (const box of Object.values(boxes)) box.replaceChildren();
    for (const [view, key, title, about, action] of SERVICES) {
      const url = root.MyDayReport.serviceUrl(config?.[key]);
      const card = el('section', undefined, 'service');
      card.append(el('h2', title), el('p', about), el('small', url ? 'Подключено. Откроется отдельная страница со своим входом.' : 'Ещё не подключено.'));
      if (url) {
        const link = el('a', action, 'action');
        link.href = url;
        link.target = '_blank';
        link.rel = 'noopener noreferrer';
        card.append(link);
      } else {
        const button = el('button', action, 'action');
        button.type = 'button';
        button.disabled = true;
        card.append(button);
      }
      boxes[view].append(card);
    }
  }
  root.MyDayPortal = { renderStats, renderServices };
})(window);

