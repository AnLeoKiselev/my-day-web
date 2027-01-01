
  const state = document.getElementById('state');
  function el(tag, text) { const n = document.createElement(tag); if (text) n.textContent = text; return n; }
  function list(id, items, build) {
    const box = document.getElementById(id);
    box.replaceChildren(...items.map(build));
    if (!items.length) box.append(el('li', 'Пусто'));
  }
  function details(t) { return el('small', [!areaFilter && t.section, t.due && MyDaySections.dueText(t.due, latest.date), t.next].filter(Boolean).join(' · ')); }
  function urgentLabel(task, today) {
    const reason = MyDaySections.urgency(task, today);
    const label = el('small', reason === 'Вручную' ? 'Срочно' : 'Срочно · ' + reason);
    label.className = 'urgent-label';
    return label;
  }
  function doneButton(t) {
    const button = el('button', 'Сделано');
    button.disabled=!!latest?.h742Collisions?.length;
    button.onclick = () => {
      if (busy || !session.active() || latest?.h742Collisions?.length) return;
      button.disabled = true;
      mutate("markDone", t.id).then(render).catch(e => { button.disabled = false; fail(e); });
    };
    return button;
  }
  function chatLink(task) {
    const chat = el('a', 'ChatGPT');
    chat.className = 'chat-link';
    chat.target = '_blank';
    chat.rel = 'noopener noreferrer';
    chat.setAttribute('aria-label', 'Спросить ChatGPT о задаче (новая вкладка)');
    const url = new URL('https://chatgpt.com/');
    url.searchParams.set('q', 'Помоги разобраться с задачей и предложи конкретный следующий шаг. Если не хватает деталей, задай уточняющий вопрос.\n\nЗадача: ' + task.title);
    chat.href = url.href;
    return chat;
  }
  function taskActions(task) {
    const actions = el('div');
    actions.className = 'task-actions';
    actions.append(doneButton(task), chatLink(task));
    return actions;
  }
  let canArrange = false, cards = [];
  function save(order) {
    if (busy || !session.active()) { if (latest) render(latest); return; }
    mutate('arrange', order).then(render).catch(e => { if (latest) render(latest); fail(e); });
  }
  function toggleUrgent(id) {
    const urgent = cards.filter(c => c.urgent && c.id !== id).map(c => c.id);
    const other = cards.filter(c => !c.urgent && c.id !== id).map(c => c.id);
    const wasUrgent = cards.some(c => c.id === id && c.urgent);
    (wasUrgent ? other : urgent).unshift(id);
    save({ urgent, other });
  }
  function urgentButton(task, isUrgent, text) {
    const button = el('button', text ? (isUrgent ? 'Не срочно' : 'Срочно') : '!');
    button.type = 'button';
    button.className = 'urgent-toggle';
    button.setAttribute('aria-pressed', String(isUrgent));
    button.setAttribute('aria-label', (isUrgent ? 'Убрать срочность: ' : 'Сделать срочной: ') + task.title);
    button.onclick = () => toggleUrgent(task.id);
    return button;
  }
  function handle(task) {
    const grip = el('button', '≡');
    grip.type = 'button';
    grip.className = 'grip';
    grip.setAttribute('aria-label', 'Перетащить: ' + task.title);
    grip.onpointerdown = e => startDrag(e, grip.closest('[data-id]'));
    return grip;
  }
  // The card follows the finger by moving through the lists; the order is saved on release.
  function startDrag(start, item) {
    if (busy || !session.active()) return;
    start.preventDefault();
    const id = item.dataset.id;
    const main = document.getElementById('main');
    // The top card stays where it is; a small stand-in row is dragged instead of it.
    if (item === main) {
      item = el('li', main.querySelector('strong').textContent);
      item.className = 'row';
      item.dataset.id = id;
      document.getElementById('urgent').prepend(item);
      document.getElementById('urgent').hidden = false;
    }
    item.classList.add('dragging');
    let y = start.clientY, moved = false;
    const others = () => [...document.querySelectorAll('#main[data-id], #urgent [data-id], #tasks [data-id]')]
      .filter(n => n !== item && n.dataset.id !== id);
    const place = () => {
      const all = others();
      const tasks = document.getElementById('tasks');
      const next = all.find(n => { const r = n.getBoundingClientRect(); return y < r.top + r.height / 2; });
      let list, ref;
      if (next === main) { list = document.getElementById('urgent'); ref = list.firstChild; }
      // Anything at the level of the ordinary list is ordinary, even when that list is empty.
      else if (y >= tasks.getBoundingClientRect().top) { list = tasks; ref = next && next.parentNode === tasks ? next : null; }
      else if (next && next.parentNode !== tasks) { list = next.parentNode; ref = next; }
      else { list = document.getElementById('urgent'); ref = null; }
      list.hidden = false;
      if (ref !== item && !(item.parentNode === list && item.nextSibling === ref)) { list.insertBefore(item, ref); moved = true; }
      item.dataset.top = next === main ? '1' : '';
    };
    const move = e => { y = e.clientY; place(); };
    const scroll = setInterval(() => {
      if (y < 80) { window.scrollBy(0, -12); place(); }
      else if (y > window.innerHeight - 130) { window.scrollBy(0, 12); place(); }
    }, 16);
    const end = e => {
      clearInterval(scroll);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      item.classList.remove('dragging');
      if (e.type === 'pointercancel' || !moved) { if (latest) render(latest); return; }
      const top = item.dataset.top === '1';
      const ids = cards.map(c => c.id).filter(x => x !== id);
      const rows = [...document.querySelectorAll('#urgent [data-id], #tasks [data-id]')].filter(n => n === item || n.dataset.id !== id);
      const after = rows[rows.indexOf(item) + 1];
      // With no row below, the card goes to the end of its own group.
      const zone = top ? null : item.parentNode.id === 'urgent';
      let at = top ? 0 : after ? ids.indexOf(after.dataset.id) : ids.length;
      if (at < 0) at = ids.length;
      ids.splice(at, 0, id);
      save(MyDaySections.arrangement(ids.map(x => cards.find(c => c.id === x)), id, zone));
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }
  function checkButton(task) {
    const button = doneButton(task);
    button.textContent = '';
    button.className = 'check';
    button.setAttribute('aria-label', 'Сделано: ' + task.title);
    return button;
  }
  function row(t, today) {
    const li = el('li'); li.className = 'row';
    li.dataset.cardId=t.id;
    const text = el('div'); text.className = 'task-text';
    if (today) {
      li.classList.add('urgent-card');
      text.append(urgentLabel(t, today));
      if (t.status === 'Требует сверки') text.append(el('small', 'Требует сверки'));
    }
    text.append(el('div', t.title), details(t));
    if(MyDayH742.decisions({tasks:[t]}).items.length)text.append(el('small','Моё решение'));
    li.append(checkButton(t), text);
    if (canArrange) {
      text.append(chatLink(t));
      li.append(urgentButton(t, !!today, false));
      if (t.status !== 'Требует сверки') { li.dataset.id = t.id; li.append(handle(t)); }
    } else li.append(chatLink(t));
    return li;
  }
  function event(e) {
    const li = el('li'); li.className = e.past ? 'past' : '';
    li.append(el('b', e.time), el('span', e.title));
    return li;
  }
  let latest = null;
  let view = 'today', period = 'day', statsData = null, areaFilter = 'Личное';
  const statsBox = document.getElementById('stats');
  function romeMinutes() {
    const [h, m] = new Date().toLocaleTimeString('en-GB', { timeZone: 'Europe/Rome', hour: '2-digit', minute: '2-digit' }).split(':');
    return Number(h) * 60 + Number(m);
  }
  const euro = value => value.toLocaleString('ru-RU', { style: 'currency', currency: 'EUR' });
  const AREA_ICONS = { 'Личное': 'M4 11 12 4l8 7M6 10v10h12V10', 'Проекты': 'M3 6h7l2 3h9v10H3Z', 'Работа и поиск': 'M4 8h16v11H4ZM9 8V5h6v3', 'AI Radar': 'M12 2v20M2 12h20M12 5a7 7 0 1 0 0 14 7 7 0 0 0 0-14Z' };
  function vector(tag, attributes) {
    const n = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [k, v] of Object.entries(attributes)) n.setAttribute(k, v);
    return n;
  }
  // Four arcs, one per section, each filled by that section's own progress for the day.
  function ring(data) {
    const box = document.getElementById('ring');
    // An older server sends no list of closed tasks: show nothing rather than a wrong number.
    box.hidden = false;
    if (box.hidden) return;
    const known = Array.isArray(data.done) && !data.h742Collisions?.length;
    const p = MyDaySections.displayProgress({...data, done: Array.isArray(data.done)?data.done:[]});
    const sectors=[...p.areas,{name:'AI Radar',total:null,closed:null,percent:null}];
    const SPAN = 72;
    const arc = (i, length, className) => vector('circle', { cx: 60, cy: 60, r: 50, pathLength: 360, class: className,
      'stroke-dasharray': length + ' 360', transform: 'rotate(' + (i * 90 - 90 - SPAN / 2) + ' 60 60)' });
    document.getElementById('arcs').replaceChildren(...sectors.flatMap((area, i) => [arc(i, SPAN, 'track'),
      ...(known && area.closed ? [arc(i, SPAN * area.closed / area.total, 'arc')] : [])]));
    const value = document.getElementById('ring-value');
    value.textContent = !known ? '—' : p.total ? p.percent : '✓';
    if (known && p.total) value.append(el('i', '%'));
    document.getElementById('ring-note').textContent = !known ? 'Данные не проверены' : 'Сегодня: '+p.closed+' из '+p.total+' срочных/закрытых';
    document.getElementById('ring-note').append(el('small','Открыто: '+(data.h742Collisions?.length?'—':data.tasks.length+data.review.length)));
    document.getElementById('areas').replaceChildren(...sectors.map(area => {
      const chip = el('button'), icon = vector('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
      chip.type = 'button';
      chip.className = area.total ? 'area' : 'area idle';
      icon.append(vector('path', { d: AREA_ICONS[area.name] }));
      chip.append(icon);
      if (area.name === 'AI Radar' || !known) chip.append(el('b', '—'));
      else if (area.total) chip.append(el('b', area.percent + '%'));
      const label = area.name === 'Работа и поиск' ? 'Работа' : area.name;
      chip.append(el('span', label));
      chip.setAttribute('aria-label', area.name + ': ' + (area.name === 'AI Radar' || !known ? 'неизвестно' : area.total ? 'сделано ' + area.closed + ' из ' + area.total : 'срочного нет') + '. Показать только этот раздел');
      chip.setAttribute('aria-pressed', String(areaFilter === area.name));
      chip.dataset.area = area.name;
      // A second tap shows the whole tab again.
      chip.onclick = () => selectArea(areaFilter === area.name ? '' : area.name);
      return chip;
    }));
  }
  let weekData = null;
  function panel() {
    if (latest && areaFilter !== 'AI Radar') MyDayPortal.renderPanel(document.getElementById('week'), areaFilter ? MyDaySections.taskTab({ section: areaFilter }) : 'all', latest, weekData);
  }
  function doneList(data) {
    const items = MyDaySections.inArea(Array.isArray(data.done) ? data.done : [], areaFilter);
    const box = document.getElementById('done');
    const named = items.filter(t => t.title);
    box.hidden = !named.length;
    document.getElementById('day-count').textContent = items.length ? 'сделано: ' + items.length : '';
    box.replaceChildren(...named.map(t => { const li = el('li'); li.append(el('span', t.title)); return li; }));
  }
  // A marker between what has passed and what is ahead.
  function nowLine(events) {
    if (!events.length) return;
    const box = document.getElementById('events');
    const li = el('li'), minutes = romeMinutes();
    li.className = 'now';
    const next = MyDaySections.nextEvent(events, minutes);
    li.append(el('span', next && next.when !== 'Сейчас' ? next.when.toLowerCase() : 'сейчас'), el('i'), el('span', String(Math.floor(minutes / 60)).padStart(2, '0') + ':' + String(minutes % 60).padStart(2, '0')));
    box.insertBefore(li, box.children[events.filter(e => e.past).length] || null);
  }
  // Loaded beside the main screen and never blocks it; an older server simply shows no chart.
  async function week() {
    try {
      const data = await session.run('getStats');
      if (!session.active()) return;
      weekData = data;
      panel();
    } catch (e) {}
  }
  // Public forecast for Trento; only the city's coordinates are sent.
  async function weather() {
    const box = document.getElementById('weather');
    try {
      const r = await fetch('https://api.open-meteo.com/v1/forecast?latitude=46.07&longitude=11.12&current=temperature_2m,weather_code', { credentials: 'omit', referrerPolicy: 'no-referrer' });
      const now = (await r.json()).current;
      const c = now.weather_code;
      const sky = c === 0 ? 'ясно' : c <= 3 ? 'облачно' : c <= 48 ? 'туман' : c <= 67 ? 'дождь' : c <= 77 ? 'снег' : c <= 82 ? 'ливень' : c <= 86 ? 'снег' : 'гроза';
      box.replaceChildren(el('b', Math.round(now.temperature_2m) + '°'), el('small', 'Тренто, ' + sky));
    } catch (e) { box.replaceChildren(); }
  }
  function mark() {
    // Each section has its own colour; blue when none is chosen.
    document.body.dataset.tab = { 'Личное': 'personal', 'Проекты': 'projects', 'Поиск': 'search' }[areaFilter] || 'work';
    const hour = romeMinutes() / 60;
    const names = { stats: 'Статистика', bus: 'Автобусы', calls: 'Звонки', approval: 'На подтверждение' };
    document.getElementById('title').textContent = names[view] || (hour < 5 ? 'Доброй ночи' : hour < 12 ? 'Доброе утро' : hour < 18 ? 'Добрый день' : 'Добрый вечер');
  }
  // Portal views. «Сегодня» is the previous screen; its bottom bar belongs only to it.
  function showView(name) {
    view = name;
    document.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
    ['today', 'stats', 'bus', 'calls', 'approval'].forEach(v => { document.getElementById('view-' + v).hidden = v !== view; });
    mark();
    showBusMap();
    if (view === 'stats') loadStats();
  }
  // The map lives in its own page and exists only while its tab is open, so it does not poll in the background.
  function showBusMap() {
    const box = document.getElementById('view-bus');
    if (view !== 'bus') return box.replaceChildren();
    if (box.firstChild) return;
    const frame = document.createElement('iframe');
    frame.src = 'bus.html?v=v4.8.5';
    frame.title = 'Карта автобусов';
    frame.allow = 'geolocation';
    box.append(frame);
  }
  // Shown only while the server reports letters waiting for a decision.
  function showMail(list) {
    // The existing endpoint supplies unverified subjects, not stable approval request IDs.
    // Do not display unverified subjects or enable a production approval operation.
    document.getElementById('mail-approval').hidden = false;
    document.getElementById('approval-status').textContent = 'Количество неизвестно · очередь не проверена';
  }
  const decisionToggle=document.getElementById('decision-toggle'), decisionList=document.getElementById('decision-list');
  decisionToggle.onclick=()=>{
    if(!session.active())return;
    decisionList.hidden=!decisionList.hidden;
    decisionToggle.setAttribute('aria-expanded',String(!decisionList.hidden));
  };
  function showDecisions(data){
    const d=MyDayH742.decisions(data);
    document.getElementById('decision-status').textContent=d.count===null||data.h742Collisions?.length?'Количество неизвестно':String(d.count)+' ждут решения';
    decisionList.replaceChildren();
    if(!d.known)decisionList.append(el('p','Полный список запросов не подтверждён.'));
    if(d.known&&!d.items.length)decisionList.append(el('p','Нет подтверждённых запросов.'));
    for(const req of d.items){
      const row=el('div');row.className='decision-item';
      row.append(el('strong',req.prompt),el('small',req.requestId));
      const b=el('button','К задаче');b.type='button';
      b.onclick=()=>{selectArea(MyDaySections.area({section:req.section}));decisionList.hidden=true;decisionToggle.setAttribute('aria-expanded','false');
        const task=[...document.querySelectorAll('[data-card-id]')].find(n=>n.dataset.cardId===req.taskId);
        if(task)task.scrollIntoView({block:'center'});
      };
      row.append(b);decisionList.append(row);
    }
  }
  function renderStats() {
    document.querySelectorAll('[data-period]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.period === period)));
    if (statsData) MyDayPortal.renderStats(statsBox, statsData, period);
  }
  async function loadStats() {
    if (busy || !session.active()) return;
    if (statsData) return renderStats();
    statsBox.replaceChildren(el('p', 'Загрузка…'));
    try {
      const data = await mutate('getStats');
      if (!session.active()) return;
      statsData = data;
      renderStats();
    } catch (e) {
      // An older server has no statistics yet; the rest of the app keeps working.
      if (session.active()) statsBox.replaceChildren(el('p', 'Статистика пока недоступна. Возможно, сервер ещё не обновлён. ' + e.message));
    }
  }
  document.querySelectorAll('[data-view]').forEach(b => b.onclick = () => showView(b.dataset.view));
  document.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { period = b.dataset.period; renderStats(); });
  document.getElementById('all-areas').onclick=()=>selectArea('');
  function selectArea(name) {
    areaFilter = name;
    document.getElementById('all-areas').setAttribute('aria-pressed',String(!name));
    mark();
    if (latest) render(latest);
  }
  mark();
  MyDayPortal.renderServices({ calls: document.getElementById('view-calls'), approval: document.getElementById('view-approval') }, window.MY_DAY_CONFIG?.services);
  const mailTest=el('section');mailTest.className='service';
  mailTest.append(el('h2','Тест согласования почты'),el('p','Проверочный режим H64, не реальная очередь и не отправка писем.'));
  const mailLink=el('a','Открыть тест');mailLink.className='action';mailLink.target='_blank';mailLink.rel='noopener noreferrer';mailTest.append(mailLink);
  document.getElementById('view-approval').append(mailTest);
  function render(data) {
    if (!session.active()) return;
    const projected=MyDayH742.unique(data);
    projected.collisions=[...new Set([...(data.h742Collisions||[]),...projected.collisions])];
    data={...projected.data,h742Collisions:projected.collisions};
    showMail(data.mail);
    showDecisions(data);
    document.getElementById('radar-link').href=MyDayH742.RADAR_URL;
    mailLink.href=MyDayH742.MAIL_TEST_URL;
    document.getElementById('radar-panel').hidden=areaFilter!=='AI Radar';
    document.getElementById('task-content').hidden=areaFilter==='AI Radar';
    document.getElementById('add-toggle').disabled=!!data.h742Collisions?.length;
    latest = data;
    state.textContent = new Date(data.date + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    // Until tasks are reconciled, the first one to check stands in as the main one.
    const visible = MyDaySections.forTab(data, 'all');
    if(projected.collisions.length)state.textContent+=' · Есть конфликт ID; изменения заблокированы';
    const {urgent, tasks, review} = MyDaySections.splitUrgent(MyDaySections.inArea(visible.tasks, areaFilter), MyDaySections.inArea(visible.review, areaFilter), data.date);
    const main = document.getElementById('main');
    const urgentFirst = urgent.shift();
    canArrange = data.canArrange === true && !projected.collisions.length;
    // Every card that can change places, in the order it is shown.
    cards = [...(urgentFirst ? [urgentFirst] : []), ...urgent, ...tasks]
      .map(t => ({ id: t.id, urgent: !!MyDaySections.urgency(t, data.date) }));
    const first = urgentFirst || tasks.shift() || review.shift();
    main.hidden = !first;
    main.classList.toggle('urgent-card', !!urgentFirst);
    delete main.dataset.id;delete main.dataset.cardId;
    if (first) {
      const heading = urgentFirst ? urgentLabel(first, data.date) : el('small', 'Главное дело');
      main.replaceChildren(heading);main.dataset.cardId=first.id;
      if (first.status === 'Требует сверки') main.append(el('small', 'Требует сверки'));
      main.append(el('strong', first.title), details(first), taskActions(first));
      if(MyDayH742.decisions({tasks:[first]}).items.length)main.append(el('small','Моё решение'));
      if (canArrange) {
        const tools = el('div');
        tools.className = 'card-tools';
        tools.append(urgentButton(first, !!urgentFirst, true));
        if (first.status !== 'Требует сверки') { main.dataset.id = first.id; tools.append(handle(first)); }
        main.append(tools);
      }
    }
    const urgentList = document.getElementById('urgent');
    urgentList.hidden = urgent.length === 0;
    urgentList.replaceChildren(...urgent.map(task => row(task, data.date)));
    ring(data);
    doneList(data);
    panel();
    list('events', visible.events, event);
    nowLine(visible.events);
    if (!visible.events.length) { const none = el('li', 'Событий на сегодня нет'); none.className = 'none'; document.getElementById('events').replaceChildren(none); }
    list('tasks', tasks, task => row(task));
    list('review', review, task => row(task));
  }
  const addPanel = document.getElementById('add-panel');
  const addToggle = document.getElementById('add-toggle');
  const addTitle = document.getElementById('add-title');
  const addSection = document.getElementById('add-section');
  const addPriority = document.getElementById('add-priority');
  const addDue = document.getElementById('add-due');
  const addSave = document.getElementById('add-save');
  const addCancel = document.getElementById('add-cancel');
  const addMessage = document.getElementById('add-message');
  let requestId = '', saving = false;
  function showAdd() {
    // Random request key avoids collision with agent-generated numbered T-IDs.
    requestId = 'T-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), x => x.toString(16).padStart(2, '0')).join('');
    addPanel.reset();
    addSection.value = areaFilter === 'Работа и поиск' ? 'Работа' : areaFilter || 'Личное';
    addMessage.textContent = '';
    addPanel.hidden = false;
    addToggle.setAttribute('aria-expanded', 'true');
    addTitle.focus();
    addPanel.scrollIntoView({ block: 'nearest' });
  }
  function hideAdd() {
    if (saving) return;
    addPanel.hidden = true;
    addToggle.setAttribute('aria-expanded', 'false');
    addToggle.focus();
  }
  addToggle.onclick = () => addPanel.hidden ? showAdd() : hideAdd();
  addCancel.onclick = hideAdd;

  function setSaving(value) {
    saving = value;
    [addSave, addCancel, addToggle, addTitle, addSection, addPriority, addDue].forEach(n => n.disabled = value);
  }
  addPanel.onsubmit = e => {
    e.preventDefault();
    if (saving || busy || !session.active() || latest?.h742Collisions?.length || !addTitle.value.trim()) return;
    const task = { id: requestId, title: addTitle.value, section: addSection.value, priority: addPriority.value, due: addDue.value };
    setSaving(true);
    addMessage.textContent = 'Сохраняем…';
    mutate("addTask", task).then(data => {
      setSaving(false);
      areaFilter = '';
      mark();
      hideAdd();
      render(data);
      state.textContent += ' · Задача добавлена';
    }).catch(e => {
      setSaving(false);
      addMessage.textContent = (e && e.message) || 'Не удалось сохранить. Попробуйте ещё раз.';
    });
  };

  // Tokens live only in memory. Data and tokens are never cached on disk.
  const session = MyDayAPI.createSession(window.MY_DAY_CONFIG);
  const dashboard = document.getElementById('dashboard');
  const welcome = document.getElementById('welcome');
  const login = document.getElementById('login');
  const logout = document.getElementById('logout');
  const refresh = document.getElementById('refresh');
  const sessionMessage = document.getElementById('session-message');
  let busy = false, client, flow = 0;
  function clearScreen(message) {
    session.clear();
    decisionList.replaceChildren();decisionList.hidden=true;
    decisionToggle.setAttribute('aria-expanded','false');
    document.getElementById('decision-status').textContent='Не проверено';
    document.getElementById('approval-status').textContent='Не проверено';
    document.getElementById('radar-link').removeAttribute('href');mailLink.removeAttribute('href');
    flow++;
    latest = null;
    statsData = weekData = null;
    statsBox.replaceChildren();
    showView('today');
    dashboard.hidden = true;
    welcome.hidden = false;
    logout.hidden = refresh.hidden = true;
    login.hidden = false;
    login.disabled = !client;
    addPanel.reset();
    addPanel.hidden = true;
    addToggle.setAttribute('aria-expanded', 'false');
    addMessage.textContent = '';
    requestId = '';
    ['main', 'urgent', 'events', 'tasks', 'review', 'areas', 'arcs', 'done', 'week', 'weather'].forEach(id => document.getElementById(id).replaceChildren());
    state.textContent = 'Загрузка…';
    document.getElementById('day-count').textContent = '';
    ['week', 'done'].forEach(id => { document.getElementById(id).hidden = true; });
    sessionMessage.textContent = message;
  }
  function fail(e) {
    if (!session.active()) clearScreen('Войдите через Google снова.');
    else state.textContent = 'Ошибка: ' + e.message;
  }
  async function mutate(method, ...args) {
    if (busy) throw new Error('Дождитесь окончания операции.');
    busy = true;
    refresh.disabled = logout.disabled = true;
    try { return await session.run(method, ...args); }
    finally { busy = false; refresh.disabled = logout.disabled = false; if (!session.active()) clearScreen('Войдите через Google снова.'); }
  }
  async function load() {
    try {
      const data = await mutate('getToday');
      if (!session.active()) return;
      render(data);
      weather();
      week();
      dashboard.hidden = false;
      welcome.hidden = true;
      sessionMessage.textContent = '';
      statsData = null;
      if (view === 'stats') await loadStats();
    } catch (e) { fail(e); if (session.active() && dashboard.hidden) sessionMessage.textContent = e.message; }
  }
  logout.onclick = () => { if (!busy) clearScreen('Вы вышли.'); };
  // The button also picks up a new release: the phone may keep an old copy of the page for a while.
  async function newerRelease() {
    try {
      const page = await (await fetch(location.pathname, { cache: 'reload', signal: AbortSignal.timeout(5000) })).text();
      const found = /id="version">([^<]+)</.exec(page);
      return !!found && found[1] !== document.getElementById('version').textContent;
    } catch (e) { return false; }
  }
  refresh.onclick = async () => {
    if (await newerRelease()) return location.reload();
    load();
  };
  async function initialize() {
    // Do not request sensitive scopes from an embedded page or a service-worker-controlled origin.
    if (window.self !== window.top) {
      sessionMessage.textContent = "Откройте приложение в отдельной вкладке.";
      return;
    }
    try { window.opener = null; } catch (_) {}
    if (window.location.origin !== "https://anleokiselev.github.io") {
      sessionMessage.textContent = "Откройте официальный адрес приложения.";
      return;
    }
    try {
      if (navigator.serviceWorker && (navigator.serviceWorker.controller || await navigator.serviceWorker.getRegistration(location.href))) {
        sessionMessage.textContent = "Обнаружен сторонний обработчик сайта. Вход заблокирован для защиты данных.";
        return;
      }
    } catch (_) {
      sessionMessage.textContent = "Не удалось проверить безопасность страницы.";
      return;
    }
    if (!MyDayAPI.configured(window.MY_DAY_CONFIG)) {
      sessionMessage.textContent = 'Подключение Google ещё не настроено. Используйте действующую версию приложения.';
      return;
    }
    if (!window.google?.accounts?.oauth2) {
      sessionMessage.textContent = 'Не удалось загрузить вход Google. Обновите страницу.';
      return;
    }
    client = google.accounts.oauth2.initTokenClient({
      client_id: window.MY_DAY_CONFIG.clientId,
      scope: MyDayAPI.SCOPES.join(' '),
      include_granted_scopes: false,
      callback: () => {},
      error_callback: () => { login.disabled = false; sessionMessage.textContent = 'Вход отменён или не удался.'; }
    });
    login.disabled = false;
    sessionMessage.textContent = 'Войдите со своим аккаунтом Google.';
    login.onclick = () => {
      const thisFlow = ++flow;
      login.disabled = true;
      client.callback = response => {
        if (thisFlow !== flow) return;
        try {
          session.authorize(response);
          login.hidden = true;
          logout.hidden = refresh.hidden = false;
          sessionMessage.textContent = 'Загрузка задач…';
          load();
        } catch (e) { clearScreen(e.message); }
      };
      try { client.requestAccessToken({ prompt: '' }); }
      catch (e) { clearScreen('Вход недоступен. Попробуйте ещё раз.'); }
    };
  }
  window.addEventListener('load', initialize, { once: true });
  document.addEventListener('visibilitychange', () => {
    // The app always comes back on «Личное».
    if (document.hidden && areaFilter !== 'Личное') selectArea('Личное');
    if (!document.hidden && login.hidden && !session.active() && !busy) clearScreen('Войдите через Google снова.');
  });
  setInterval(() => {
    if (login.hidden && !session.active() && !busy) clearScreen('Войдите через Google снова.');
  }, 10000);
