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
  // Gradient ids must be unique inside one document.
  let gradients = 0;
  function fade(picture, kind, height) {
    const id = 'fade' + (++gradients);
    const defs = svg('defs', {}), g = svg('linearGradient', height ? { id, gradientUnits: 'userSpaceOnUse', x1: 0, y1: 0, x2: 0, y2: height } : { id, x1: 0, y1: 0, x2: 0, y2: 1 });
    g.append(svg('stop', { offset: '0', class: 'from ' + kind }), svg('stop', { offset: '1', class: 'to ' + kind }));
    defs.append(g);
    picture.append(defs);
    return 'url(#' + id + ')';
  }
  // One panel per section, shared scale. Lines join neighbouring days only: gaps stay gaps.
  function chart(name, days, open, done, max) {
    const W = 300, H = 90, pad = 6;
    const x = i => pad + (W - 2 * pad) * (days.length < 2 ? 0.5 : i / (days.length - 1));
    const y = v => H - pad - (H - 2 * pad) * (v / max);
    const picture = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': name + ': открытые и выполненные по дням' });
    for (const part of [0, 0.5, 1]) picture.append(svg('line', { x1: 0, x2: W, y1: y(max * part), y2: y(max * part), class: 'axis' }));
    for (const [values, kind, label] of [[open, 'open', 'открыто'], [done, 'done', 'выполнено']]) {
      const paint = fade(picture, kind, H);
      values.forEach((v, i) => {
        if (v === null) return;
        if (i && values[i - 1] !== null) {
          const area = svg('polygon', { points: [[x(i - 1), H - pad], [x(i - 1), y(values[i - 1])], [x(i), y(v)], [x(i), H - pad]].join(' ') });
          area.setAttribute('fill', paint);
          picture.append(area, svg('line', { x1: x(i - 1), y1: y(values[i - 1]), x2: x(i), y2: y(v), class: 'line ' + kind }));
        }
        const dot = svg('circle', { cx: x(i), cy: y(v), r: days.length > 14 ? 2.5 : 4, class: 'dot ' + kind });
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
  const lastDays = date => Array.from({ length: 7 }, (_, i) => new Date(Date.parse(date) - (6 - i) * 86400000).toISOString().slice(0, 10));
  const WEEKDAYS = ['вс', 'пн', 'вт', 'ср', 'чт', 'пт', 'сб'];
  // Rounded bars by day. A day without data gets a grey stub, never a zero.
  function bars(name, days, values, kind, format) {
    const few = days.length <= 7, W = 300, top = few ? 18 : 4, H = 112, gap = few ? 10 : 2;
    const max = Math.max(1, ...values.filter(v => v !== null));
    const width = Math.min(36, (W - gap * (days.length - 1)) / days.length);
    const left = (W - width * days.length - gap * (days.length - 1)) / 2;
    const picture = svg('svg', { viewBox: '0 0 ' + W + ' ' + (H + 20), role: 'img', class: 'bars ' + kind, 'aria-label': name });
    const paint = fade(picture, kind + ' solid'), bright = fade(picture, kind + ' bright');
    const label = (text, x, y, className) => { const n = svg('text', { x, y, class: className }); n.textContent = text; picture.append(n); };
    days.forEach((day, i) => {
      const x = left + i * (width + gap), v = values[i], last = i === days.length - 1;
      const h = v === null ? 5 : Math.max(3, (H - top) * v / max);
      const bar = svg('rect', { x, y: H - h, width, height: h, rx: Math.min(6, width / 2, h / 2), class: v === null ? 'none' : 'bar' });
      if (v !== null) bar.setAttribute('fill', last ? bright : paint);
      const title = svg('title', {});
      title.textContent = short(day) + ': ' + (v === null ? 'нет данных' : format(v));
      bar.append(title);
      picture.append(bar);
      if (few && v !== null) label(Math.round(v), x + width / 2, H - h - 5, last ? 'value now' : 'value');
      if (few || (days.length - 1 - i) % 5 === 0) label(few ? WEEKDAYS[new Date(day).getUTCDay()] : day.slice(8), x + width / 2, H + 15, last ? 'tick now' : 'tick');
    });
    return picture;
  }
  function spendingBars(days, values) {
    const box = el('div', undefined, 'card panel');
    const known = values.filter(v => v !== null);
    box.append(el('small', known.length ? short(days[0]) + '–' + short(days[days.length - 1]) + ' · больше всего за день ' + euro(Math.max(...known)) : 'За эти дни расходы не записаны.'));
    if (known.length) box.append(bars('Расходы по дням', days, values, 'money', euro));
    return box;
  }
  // Panel on «Сегодня»: money for the personal tab, closed work and replies for the work tab.
  // today comes with the main screen; stats may arrive later or never.
  function renderPanel(box, tab, today, stats) {
    const nodes = [];
    const head = (label, value, note) => {
      const text = el('div');
      text.append(el('small', label), el('b', value));
      const line = el('div', undefined, 'panel-head');
      line.append(text);
      if (note) line.append(el('small', note));
      nodes.push(line);
    };
    const days = lastDays(today.date);
    const draw = (name, values, kind, format) => { if (values.some(v => v !== null)) nodes.push(bars(name, days, values, kind, format)); };
    const number = v => (Number.isFinite(v) ? v : null);
    if (tab !== 'work' && today.spending) {
      const m = today.spending;
      head(m.date === today.date ? 'Потрачено сегодня' : 'Потрачено ' + short(m.date), euro(m.day), 'за месяц ' + euro(m.month));
      if (stats) draw('Расходы за 7 дней', days.map(d => number(stats.spending?.[d])), 'money', euro);
    }
    if (tab !== 'personal' && stats && stats.snapshots.length) {
      const closed = days.map(d => number(stats.snapshots.find(s => s.date === d)?.newTasks));
      const known = closed.filter(v => v !== null);
      if (known.length) head('Закрыто задач за 7 дней', String(known.reduce((a, b) => a + b, 0)), known.length < 7 ? 'данные за ' + known.length + ' из 7 дн.' : 'все разделы');
      draw('Закрыто задач по дням', closed, 'accent', String);
      const v = stats.snapshots[stats.snapshots.length - 1].values;
      for (const [label, part, all] of [['Отклики', v.applied, v.vacancies], ['HANDOFF', v.hDone, v.hTotal]]) {
        if (!Number.isFinite(part) || !Number.isFinite(all) || !all) continue;
        const line = el('div', undefined, 'goal'), track = el('i'), fill = el('i');
        fill.style.width = Math.min(100, part / all * 100) + '%';
        track.append(fill);
        line.append(el('span', label), el('b', part + ' из ' + all), track);
        nodes.push(line);
      }
    }
    box.hidden = !nodes.length;
    box.replaceChildren(...nodes);
  }
  // Horizontal bars share one scale inside a card.
  function meters(list, values) {
    const max = Math.max(1, ...list.map(([, key]) => Number(values[key]) || 0));
    const ul = el('ul', undefined, 'card meters');
    ul.append(...list.map(([label, key]) => {
      const li = el('li'), track = el('i'), fill = el('i');
      fill.style.width = (Number(values[key]) || 0) / max * 100 + '%';
      track.append(fill);
      li.append(el('span', label), el('b', show(values[key])), track);
      return li;
    }));
    return ul;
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
    const days = period === 'day' ? lastDays(data.date) : summary.days;
    const money = tile(period === 'day' ? 'Сегодня' : period === 'week' ? 'Неделя с понедельника' : 'Месяц с 1-го', euro(spend.total), coverage(spend));
    money.classList.add('money');
    const nodes = [el('h2', 'Расходы'), grid([money]),
      spendingBars(days, days.map(d => (Number.isFinite(data.spending?.[d]) ? data.spending[d] : null)))];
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
      el('h2', period === 'day' ? 'Разделы за 7 дней' : 'Разделы'),
      trends(period === 'day' ? { days, series: key => days.map(d => data.snapshots.find(x => x.date === d)?.values[key] ?? null) } : summary),
      el('h2', 'HANDOFF по статусам'), meters(HANDOFF, v),
      el('h2', 'Вакансии'), meters(FUNNEL, v),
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
        link.rel = 'noopener noreferrer';
        // From the Home Screen app iOS opens links in its built-in browser; this prefix hands the trainer to Safari.
        if (key === 'trainer' && root.navigator?.standalone === true) link.href = 'x-safari-' + url;
        else { link.href = url; link.target = '_blank'; }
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
  root.MyDayPortal = { renderStats, renderServices, renderPanel };
})(window);

