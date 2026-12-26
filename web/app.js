
  const state = document.getElementById('state');
  function el(tag, text) { const n = document.createElement(tag); if (text) n.textContent = text; return n; }
  function list(id, items, build) {
    const box = document.getElementById(id);
    box.replaceChildren(...items.map(build));
    if (!items.length) box.append(el('li', 'Пусто'));
  }
  function details(t) { return el('small', [t.section, t.due && 'срок ' + t.due.split('-').reverse().join('.'), t.next].filter(Boolean).join(' · ')); }
  function urgentLabel(task, today) {
    const reason = MyDaySections.urgency(task, today);
    const label = el('small', reason === 'Вручную' ? 'Срочно' : 'Срочно · ' + reason);
    label.className = 'urgent-label';
    return label;
  }
  function doneButton(t) {
    const button = el('button', 'Сделано');
    button.onclick = () => {
      if (busy || !session.active()) return;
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
  function checkButton(task) {
    const button = doneButton(task);
    button.textContent = '';
    button.className = 'check';
    button.setAttribute('aria-label', 'Сделано: ' + task.title);
    return button;
  }
  function row(t, today) {
    const li = el('li'); li.className = 'row';
    const text = el('div'); text.className = 'task-text';
    if (today) {
      li.classList.add('urgent-card');
      text.append(urgentLabel(t, today));
      if (t.status === 'Требует сверки') text.append(el('small', 'Требует сверки'));
    }
    text.append(el('div', t.title), details(t));
    li.append(checkButton(t), text, chatLink(t));
    return li;
  }
  function event(e) {
    const li = el('li'); li.className = e.past ? 'past' : '';
    li.append(el('b', e.time), el('span', e.title));
    return li;
  }
  let tab = 'personal', latest = null;
  try { tab = localStorage.getItem('tab') === 'work' ? 'work' : 'personal'; } catch (e) {}
  function mark() {
    document.querySelectorAll('nav button[data-tab]').forEach(b => b.setAttribute('aria-pressed', b.dataset.tab === tab));
    document.getElementById('title').textContent = tab === 'work' ? 'Работа' : 'Личное';
  }
  document.querySelectorAll('nav button[data-tab]').forEach(b => b.onclick = () => {
    tab = b.dataset.tab;
    try { localStorage.setItem('tab', tab); } catch (e) {}
    mark();
    if (latest) render(latest);
  });
  mark();
  function render(data) {
    if (!session.active()) return;
    latest = data;
    state.textContent = new Date(data.date + 'T12:00:00').toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' });
    // Until tasks are reconciled, the first one to check stands in as the main one.
    const visible = MyDaySections.forTab(data, tab);
    const {urgent, tasks, review} = MyDaySections.splitUrgent(visible.tasks, visible.review, data.date);
    const main = document.getElementById('main');
    const urgentFirst = urgent.shift();
    const first = urgentFirst || tasks.shift() || review.shift();
    main.hidden = !first;
    main.classList.toggle('urgent-card', !!urgentFirst);
    if (first) {
      const heading = urgentFirst ? urgentLabel(first, data.date) : el('small', 'Главное дело');
      main.replaceChildren(heading);
      if (first.status === 'Требует сверки') main.append(el('small', 'Требует сверки'));
      main.append(el('strong', first.title), details(first), taskActions(first));
    }
    const urgentList = document.getElementById('urgent');
    urgentList.hidden = urgent.length === 0;
    urgentList.replaceChildren(...urgent.map(task => row(task, data.date)));
    list('events', visible.events, event);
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
    addSection.value = tab === 'work' ? 'Работа' : 'Личное';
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
    if (saving || busy || !session.active() || !addTitle.value.trim()) return;
    const task = { id: requestId, title: addTitle.value, section: addSection.value, priority: addPriority.value, due: addDue.value };
    setSaving(true);
    addMessage.textContent = 'Сохраняем…';
    mutate("addTask", task).then(data => {
      setSaving(false);
      tab = MyDaySections.taskTab(task);
      try { localStorage.setItem('tab', tab); } catch (e) {}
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
    flow++;
    latest = null;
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
    ['main', 'urgent', 'events', 'tasks', 'review'].forEach(id => document.getElementById(id).replaceChildren());
    state.textContent = 'Загрузка…';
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
      dashboard.hidden = false;
      welcome.hidden = true;
      sessionMessage.textContent = '';
    } catch (e) { fail(e); if (session.active() && dashboard.hidden) sessionMessage.textContent = e.message; }
  }
  logout.onclick = () => { if (!busy) clearScreen('Вы вышли.'); };
  refresh.onclick = load;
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
      try { client.requestAccessToken({ prompt: 'select_account' }); }
      catch (e) { clearScreen('Вход недоступен. Попробуйте ещё раз.'); }
    };
  }
  window.addEventListener('load', initialize, { once: true });
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && login.hidden && !session.active() && !busy) clearScreen('Войдите через Google снова.');
  });
  setInterval(() => {
    if (login.hidden && !session.active() && !busy) clearScreen('Войдите через Google снова.');
  }, 10000);
