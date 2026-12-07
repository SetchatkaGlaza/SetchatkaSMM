/* SetchatkaSMM — ядро интерфейса: API, роутер, уведомления, модалки, утилиты */
'use strict';
const S = window.S = { routes: {}, st: null, P: null, cache: {} };
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
S.$ = $; S.$$ = $$;

const esc = S.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ic = S.ic = (n, cls = '') => `<svg class="ic ${cls}"><use href="#i-${n}"/></svg>`;
S.net = (n, sm) => `<span class="net-ic ${n} ${sm ? 'sm' : ''}" title="${n === 'vk' ? 'ВКонтакте' : 'Telegram'}"><svg><use href="#n-${n}"/></svg></span>`;
S.netName = n => n === 'vk' ? 'ВКонтакте' : 'Telegram';
S.h = html => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

/* ---------- API ---------- */
S.api = async (method, url, body, opts = {}) => {
  const init = { method, headers: {} };
  if (body instanceof Blob || body instanceof ArrayBuffer) { init.body = body; Object.assign(init.headers, opts.headers || {}); }
  else if (body !== undefined) { init.body = JSON.stringify(body); init.headers['Content-Type'] = 'application/json'; }
  let r;
  try { r = await fetch(url, init); } catch (e) { throw Object.assign(new Error('Программа не отвечает. Проверьте, что окно SetchatkaSMM открыто.'), { net: true }); }
  if (r.status === 401) { S.lock(); throw new Error('Программа заблокирована'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `Ошибка ${r.status}`);
  if (method !== 'GET' && /^\/api\/posts/.test(url) && S.refreshProject) { clearTimeout(S._rpT); S._rpT = setTimeout(() => S.refreshProject().catch(() => { }), 400); }
  return j;
};
S._errs = 0;
S.reportErr = (msg) => { if (S._errs++ > 20) return; try { fetch('/api/clientlog', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ msg: String(msg) + ' @ ' + location.hash }) }); } catch (e) { } };
addEventListener('error', e => S.reportErr((e.message || 'error') + (e.filename ? ` (${e.filename.split('/').pop()}:${e.lineno})` : '')));
addEventListener('unhandledrejection', e => { const r = e.reason || {}; if (r.net) return; S.reportErr('Promise: ' + (r.stack || r.message || r).toString().split('\n').slice(0, 2).join(' ')); });
S.get = (u) => S.api('GET', u);
S.post = (u, b) => S.api('POST', u, b ?? {});
S.put = (u, b) => S.api('PUT', u, b);
S.del = (u) => S.api('DELETE', u);
S.try = async (fn, okMsg) => { try { const r = await fn(); if (okMsg) S.toast(okMsg, 'ok'); return r; } catch (e) { S.toast(e.message, 'err'); return null; } };

/* ---------- формат ---------- */
const MONTHS = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
const MONTHS1 = ['Январь', 'Февраль', 'Март', 'Апрель', 'Май', 'Июнь', 'Июль', 'Август', 'Сентябрь', 'Октябрь', 'Ноябрь', 'Декабрь'];
const WD = ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'];
S.MONTHS = MONTHS; S.MONTHS1 = MONTHS1; S.WD = WD;
S.n = v => { v = +v || 0; if (Math.abs(v) >= 1e6) return (v / 1e6).toFixed(v >= 1e7 ? 0 : 1).replace('.0', '') + 'M'; if (Math.abs(v) >= 1e4) return (v / 1e3).toFixed(v >= 1e5 ? 0 : 1).replace('.0', '') + 'K'; return v.toLocaleString('ru-RU'); };
S.nk = v => { v = +v || 0; return Math.abs(v) >= 1000 && Math.abs(v) < 1e4 ? (v / 1e3).toFixed(1).replace('.0', '').replace('.', ',') + 'K' : S.n(v); };
S.nf = v => (+v || 0).toLocaleString('ru-RU');
S.pad = x => String(x).padStart(2, '0');
S.time = ts => { const d = new Date(ts * 1000); return `${S.pad(d.getHours())}:${S.pad(d.getMinutes())}`; };
S.date = (ts, year) => { const d = new Date(ts * 1000); return `${d.getDate()} ${MONTHS[d.getMonth()]}${year || d.getFullYear() !== new Date().getFullYear() ? ' ' + d.getFullYear() : ''}`; };
S.dt = ts => ts ? `${S.date(ts)}, ${S.time(ts)}` : '—';
/* «сегодня, 09:00» / «завтра, 10:00» / «8 декабря, 13:00» — для будущих дат */
S.dtRel = ts => {
  if (!ts) return '—';
  const d = new Date(ts * 1000), n = new Date(), k = x => x.getFullYear() * 400 + x.getMonth() * 32 + x.getDate();
  const t = new Date(n); t.setDate(n.getDate() + 1);
  const day = k(d) === k(n) ? 'сегодня' : k(d) === k(t) ? 'завтра' : S.date(ts);
  return `${day}, ${S.time(ts)}`;
};
S.ago = ts => {
  const s = Date.now() / 1000 - ts;
  if (s < 0) { const f = -s; if (f < 3600) return `через ${Math.max(1, Math.round(f / 60))} мин`; if (f < 86400) return `через ${Math.round(f / 3600)} ч`; return S.dt(ts); }
  if (s < 60) return 'только что'; if (s < 3600) return `${Math.floor(s / 60)} мин назад`;
  if (s < 86400) return `${Math.floor(s / 3600)} ч назад`;
  const d = new Date(ts * 1000), y = new Date(); y.setDate(y.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `вчера, ${S.time(ts)}`;
  return S.dt(ts);
};
S.short = ts => { const d = new Date(ts * 1000), n = new Date(); if (d.toDateString() === n.toDateString()) return S.time(ts); return `${d.getDate()}.${S.pad(d.getMonth() + 1)}`; };
S.plural = (n, a, b, c) => { n = Math.abs(n) % 100; const n1 = n % 10; if (n > 10 && n < 20) return c; if (n1 > 1 && n1 < 5) return b; if (n1 === 1) return a; return c; };
S.dtLocal = ts => { const d = new Date(ts * 1000); return `${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-${S.pad(d.getDate())}T${S.pad(d.getHours())}:${S.pad(d.getMinutes())}`; };
S.fromLocal = v => v ? Math.floor(new Date(v).getTime() / 1000) : null;
S.delta = d => d === null || d === undefined ? '<span class="mu2">—</span>' : `<span class="d ${d >= 0 ? 'up' : 'down'}">${d >= 0 ? '▲' : '▼'} ${Math.abs(d)}%</span>`;
S.KIND = { text: 'Текст', photo: 'Фото', gallery: 'Галерея', video: 'Видео', link: 'Ссылка', poll: 'Опрос', doc: 'Файл', repost: 'Репост' };
S.initials = s => (s || '?').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase() || '?';
S.color = s => { let h = 0; for (const c of String(s || '')) h = (h * 31 + c.charCodeAt(0)) % 360; return `hsl(${h} 55% 45%)`; };
S.linkify = s => esc(s).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
S.plain = s => String(s || '').replace(/\*\*(.+?)\*\*/gs, '$1').replace(/__(.+?)__/gs, '$1').replace(/\|\|(.+?)\|\|/gs, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1');
S.clip = (s, n) => (s = S.plain(s)).length > n ? s.slice(0, n - 1) + '…' : s;
S.debounce = (fn, ms = 300) => {
  let t, args = null;
  const d = (...a) => { args = a; clearTimeout(t); t = setTimeout(() => { args = null; fn(...a); }, ms); };
  d.flush = () => { if (args) { clearTimeout(t); const a = args; args = null; fn(...a); } };  // выполнить отложенное сразу
  return d;
};

/* ---------- тосты, модалки ---------- */
S.toast = (msg, type = 'info', ms = 4200) => {
  const t = S.h(`<div class="toast ${type}">${ic(type === 'ok' ? 'check' : type === 'err' ? 'warn' : 'info')}<div>${esc(msg)}</div></div>`);
  $$('#toasts .toast').forEach(o => { if (o.textContent === t.textContent) o.remove(); });
  while ($('#toasts').children.length >= 4) $('#toasts').firstElementChild.remove();
  $('#toasts').append(t);
  t.onclick = () => t.remove();
  setTimeout(() => { t.style.transition = '.3s'; t.style.opacity = 0; t.style.transform = 'translateX(30px)'; setTimeout(() => t.remove(), 320); }, type === 'err' ? Math.max(ms, 7000) : ms);
};
S.modal = ({ title, body = '', foot = '', wide = false, onClose } = {}) => {
  const bg = S.h(`<div class="modal-bg"><div class="modal ${wide ? 'wide' : ''}"><div class="modal-h"><h2>${title}</h2><button class="btn btn-g btn-i btn-s" data-x title="Закрыть (Esc)">${ic('x')}</button></div><div class="modal-b"></div>${foot ? `<div class="modal-f">${foot}</div>` : ''}</div></div>`);
  const b = $('.modal-b', bg);
  if (typeof body === 'string') b.innerHTML = body; else b.append(body);
  const close = () => { bg.remove(); document.removeEventListener('keydown', key); onClose && onClose(); };
  const key = e => { if (e.key === 'Escape') close(); };
  document.addEventListener('keydown', key);
  bg.addEventListener('mousedown', e => { if (e.target === bg) close(); });
  bg.addEventListener('keydown', e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { const p = $('.modal-f .btn-p, .modal-f .btn-d', bg); if (p) { e.preventDefault(); p.click(); return; } } });
  bg.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing && e.target.matches('input:not([type=checkbox]):not([type=color]):not([type=file])') && !e.defaultPrevented) { const p = $('.modal-f .btn-p, .modal-f .btn-d', bg); if (p) { e.preventDefault(); p.click(); } } });
  $('[data-x]', bg).onclick = close;
  document.body.append(bg);
  // курсор сразу в первое поле — чтобы можно было печатать, не кликая
  setTimeout(() => { const f = $('.modal-b input:not([type=checkbox]):not([type=color]):not([type=file]):not([disabled]), .modal-b textarea, .modal-b select', bg); if (f && !bg.contains(document.activeElement)) f.focus({ preventScroll: true }); }, 40);
  return { el: bg, body: b, close };
};
S.confirm = (text, { ok = 'Да', danger = false, title = 'Подтвердите' } = {}) => new Promise(res => {
  const m = S.modal({ title, body: `<p style="margin:0">${text}</p>`, foot: `<button class="btn btn-g" data-n>Отмена</button><button class="btn ${danger ? 'btn-d' : 'btn-p'}" data-y>${ok}</button>`, onClose: () => res(false) });
  $('[data-n]', m.el).onclick = () => m.close();
  let done = false;
  $('[data-y]', m.el).onclick = () => { if (done) return; done = true; res(true); m.close(); };
  setTimeout(() => $(danger ? '[data-n]' : '[data-y]', m.el).focus({ preventScroll: true }), 30);  // для удаления по умолчанию «Отмена»
});
S.busy = async (btn, fn) => { btn.classList.add('busy'); try { return await fn(); } finally { btn.classList.remove('busy'); } };

/* ---------- состояние ---------- */
S.load = async () => {
  S.st = await S.get('/api/state');
  if (S.st.locked) { S.lock(); return; }
  const ps = S.st.projects;
  S.P = ps.find(p => p.id === S.st.current) || ps[0] || null;
  S.renderSide();
};
S.setProject = async id => {
  await S.post('/api/kv', { current: id });
  S.st.current = id;
  S.P = S.st.projects.find(p => p.id === id);
  S.cache = {};
  S.renderSide();
  S.route();
};
S.refreshProject = async () => { const cur = S.P && S.P.id; await S.load(); if (cur) S.P = S.st.projects.find(p => p.id === cur) || S.P; S.renderSide(); };

S.renderSide = () => {
  const P = S.P;
  const proj = $('#proj');
  if (!P) { proj.innerHTML = `<button class="btn btn-p btn-s" style="width:100%" data-newp>${ic('plus')} Добавить проект</button>`; $('[data-newp]', proj).onclick = S.newProject; $('#conn').innerHTML = ''; return; }
  proj.innerHTML = `<button class="proj-btn" data-open><span class="proj-dot" style="--c:${P.color}">${esc(S.initials(P.name))}</span><span class="t"><b>${esc(P.name)}</b><small>${P.vk_group_name ? S.net('vk', 1) : ''}${P.tg_channel_title ? S.net('tg', 1) : ''}${P.demo ? 'демо' : (!P.vk_group_name && !P.tg_channel_title ? 'не подключён' : '')}</small></span>${ic('menu')}</button>`;
  $('[data-open]', proj).onclick = e => {
    e.stopPropagation();
    if ($('.proj-menu', proj)) { $('.proj-menu', proj).remove(); return; }
    const m = S.h(`<div class="proj-menu">${S.st.projects.map(p => `<button data-p="${p.id}" class="${p.id === P.id ? 'on' : ''}"><span class="proj-dot" style="--c:${p.color}">${esc(S.initials(p.name))}</span><span style="flex:1">${esc(p.name)}</span>${p.unread ? `<b class="badge">${p.unread}</b>` : ''}</button>`).join('')}<hr><button data-new>${ic('plus')} Новый проект / клиент</button></div>`);
    proj.append(m);
    $$('[data-p]', m).forEach(b => b.onclick = () => { m.remove(); S.setProject(+b.dataset.p); });
    $('[data-new]', m).onclick = () => { m.remove(); S.newProject(); };
    setTimeout(() => document.addEventListener('click', function f() { m.remove(); document.removeEventListener('click', f); }), 0);
  };
  const st = (on, live, label, warn) => `<div><i class="dot ${on ? (live || P.demo ? 'on' : 'half') : 'off'}"></i><span style="flex:1">${label}</span>${warn ? `<span class="warn" title="${esc(warn)}">${ic('warn')}</span>` : ''}</div>`;
  $('#conn').innerHTML = P.demo ? `<div><i class="dot half"></i>Демо-режим: данные вымышленные</div><a class="btn btn-g btn-xs" href="#/settings" style="margin-top:4px">Подключить свои группы</a>` :
    st(P.vk_group || P.vk_user, P.live.vk, 'ВКонтакте' + (P.live.vk ? ' · онлайн' : ''), P.vk_group && !P.vk_user ? 'Нет ключа пользователя — публиковать в VK нельзя' : (!P.vk_group && P.vk_user ? 'Нет ключа сообщества — нет лички и мгновенных комментариев' : '')) +
    st(P.tg, P.live.tg, 'Telegram' + (P.live.tg ? ' · онлайн' : ''), P.tg && !P.tg_chat_id ? 'К каналу не привязан чат комментариев' : '') +
    `<div class="mu2" style="font-size:11.5px">${!(P.demo || P.vk_group || P.vk_user || P.tg) ? '<a href="#/settings" style="color:var(--cy)">Подключить группы →</a>' : P.last_sync ? 'Статистика: ' + S.ago(P.last_sync) : 'Статистика ещё не собрана'}</div>`;
  S.badges();
};
S.badges = () => {
  if (!S.P) return;
  const u = S.P.unread || 0, b = $('#b-inbox');
  b.hidden = !u; b.textContent = u > 99 ? '99+' : u;
  const sc = S.P.scheduled || 0, bs = $('#b-sched');
  if (bs) { bs.hidden = !sc; bs.textContent = sc; }
  const total = S.st.projects.reduce((a, p) => a + (p.unread || 0), 0);
  document.title = (total ? `(${total}) ` : '') + 'SetchatkaSMM';
};
S.newProject = () => {
  const m = S.modal({ title: 'Новый проект', body: `<div class="col"><div class="field"><label>Название (свой проект или имя клиента)</label><input class="inp" id="np-name" placeholder="Например: Сетчатка Глаза или Кофейня «Зерно»" maxlength="60"></div><p class="hint" style="margin:0">У каждого проекта свои группы VK и Telegram, посты, статистика и входящие. Удобно вести несколько клиентов.</p></div>`, foot: `<button class="btn btn-g" data-x2>Отмена</button><button class="btn btn-p" data-ok>${ic('plus')} Создать</button>` });
  const inp = $('#np-name', m.el); inp.focus();
  $('[data-x2]', m.el).onclick = m.close;
  const go = async () => { if (!inp.value.trim()) { inp.focus(); return; } const p = await S.try(() => S.post('/api/projects', { name: inp.value })); if (p) { m.close(); await S.load(); await S.setProject(p.id); location.hash = '#/settings'; S.toast('Проект создан. Теперь подключите группы.', 'ok'); } };
  $('[data-ok]', m.el).onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
};

/* ---------- роутер ---------- */
S.route = async () => {
  if (S._routing) { S._routeAgain = true; return S._routing; }
  S._routing = (async () => { do { S._routeAgain = false; await S._route(); } while (S._routeAgain); })();
  try { await S._routing; } finally { S._routing = null; }
};
S._route = async () => {
  const [path, query = ''] = location.hash.replace(/^#\/?/, '').split('?');
  const [name0, ...rest] = (path || 'dash').split('/');
  const name = S.routes[name0] ? name0 : 'dash';
  const r = S.routes[name];
  $$('#nav a').forEach(a => a.classList.toggle('on', a.dataset.r === name));
  const view = $('#view');
  S.onEvent = null;
  $$('.c-pop, .proj-menu').forEach(p => p.remove());
  S.cleanup && S.cleanup(); S.cleanup = null;
  if (!S.P && name !== 'settings') {
    $('#top').innerHTML = `<div><h1>Добро пожаловать</h1></div>`;
    view.innerHTML = `<div class="view-in"><div class="card empty">${ic('users')}<b>Создайте первый проект</b><span>Проект — это пара сообществ VK + Telegram (ваши или клиента).</span><button class="btn btn-p" onclick="S.newProject()">${ic('plus')} Создать проект</button></div></div>`;
    return;
  }
  const params = Object.fromEntries(new URLSearchParams(query));
  view.innerHTML = '<div class="view-in"></div>';
  view.scrollTop = 0;
  try { await r(view.firstElementChild, params, rest); } catch (e) { console.error(e); S.reportErr('route ' + name + ': ' + (e.stack || e.message).split('\n').slice(0, 2).join(' ')); view.firstElementChild.innerHTML = `<div class="card note bad">${esc(e.message)}</div>`; }
};
S.top = (title, sub = '', actions = '') => {
  $('#top').innerHTML = `<div><h1>${title}</h1>${sub ? `<div class="sub">${sub}</div>` : ''}</div><div class="sp"></div><div class="row">${actions}</div>`;
  return $('#top');
};
S.demoBanner = () => S.P && S.P.demo ? `<div class="demo-banner">${ic('info')}<span style="flex:1">Это <b>демо-проект</b> с вымышленными данными: можно нажимать всё, публикации никуда не уходят. Создайте свой проект, когда будете готовы.</span><button class="btn btn-g btn-xs" onclick="S.newProject()">${ic('plus')} Свой проект</button></div>` : '';

/* ---------- уведомления ---------- */
S.beep = () => {
  if (localStorage.smmSound === '0') return;
  try {
    const a = new (window.AudioContext || window.webkitAudioContext)(), o = a.createOscillator(), g = a.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(880, a.currentTime); o.frequency.exponentialRampToValueAtTime(1320, a.currentTime + .12);
    g.gain.setValueAtTime(.0001, a.currentTime); g.gain.exponentialRampToValueAtTime(.12, a.currentTime + .02); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + .35);
    o.connect(g).connect(a.destination); o.start(); o.stop(a.currentTime + .4);
  } catch (e) { }
};
S.events = async () => {
  let since = S.st.events, first = true;
  const seen = new Set();
  for (; ;) {
    try {
      const r = await S.get('/api/events?since=' + (first ? -1 : since));
      const fresh = !first && since !== r.events;
      since = r.events;
      S.st.projects.forEach(p => p.unread = r.unread[p.id] || 0);
      if (S.P) S.P.unread = r.unread[S.P.id] || 0;
      S.badges();
      for (const m of r.last) {
        if (seen.has(m.id)) continue;
        seen.add(m.id);
        if (first || Date.now() / 1000 - m.ts > 300) continue;
        S.beep();
        if ('Notification' in window && Notification.permission === 'granted' && document.hidden) {
          const n = new Notification(`${m.net === 'vk' ? 'VK' : 'Telegram'} · ${m.kind === 'message' ? 'сообщение' : 'комментарий'} — ${m.author_name || ''}`, { body: m.text, icon: 'img/favicon.svg', tag: 'smm' + m.id });
          n.onclick = () => { window.focus(); location.hash = '#/inbox'; };
        }
      }
      first = false;
      if (fresh && S.onEvent) S.onEvent();
    } catch (e) { await new Promise(r => setTimeout(r, 5000)); }
  }
};

S.lock = () => {
  if ($('.lock')) return;
  $('#boot').classList.add('done');
  try { S.sky(); } catch (e) { }
  const l = S.h(`<div class="lock"><div class="card"><svg class="eye" viewBox="0 0 577 316"><use href="#lg-eye"/></svg><h2 style="font-size:19px;margin:0">Setchatka<span class="gt">SMM</span></h2><p>Программа защищена PIN-кодом</p><input class="inp pin-inp" type="password" inputmode="numeric" autocomplete="off" maxlength="8" placeholder="• • • •"><div class="pin-err"></div><button class="btn btn-p" style="width:100%">${ic('lock')} Войти</button></div></div>`);
  document.body.append(l);
  const inp = $('input', l), err = $('.pin-err', l), card = $('.card', l), btn = $('button', l);
  setTimeout(() => inp.focus(), 50);
  inp.oninput = () => { err.textContent = ''; };
  const go = async () => {
    if (!inp.value) { inp.focus(); return; }
    btn.classList.add('busy');
    try { await S.post('/api/login', { pin: inp.value }); location.reload(); }
    catch (e) { btn.classList.remove('busy'); err.textContent = e.message === 'Неверный PIN' ? 'Неверный PIN-код, попробуйте ещё раз' : e.message; card.classList.remove('shake'); void card.offsetWidth; card.classList.add('shake'); inp.value = ''; inp.focus(); }
  };
  btn.onclick = go; inp.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); go(); } };
};

/* ---------- фон: звёзды как на сайте ---------- */
S.sky = () => {
  if (S._skyOn) return; S._skyOn = true;
  const cv = $('#sky'); if (!cv.getContext) return;
  const ctx = cv.getContext('2d'), dpr = Math.min(devicePixelRatio || 1, 1.5);
  let W, H, stars = [], shoot = null, last = 0;
  const calm = matchMedia('(prefers-reduced-motion: reduce)');  // «уменьшить движение» в системе — без падающих звёзд
  const size = () => { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); stars = Array.from({ length: Math.round(Math.min(160, Math.max(60, W * H / 11000))) }, () => ({ x: Math.random() * W, y: Math.random() * H, r: Math.random() * 1.1 + .2, a: Math.random() * 6, s: Math.random() * .012 + .003, h: Math.random() < .15 ? (Math.random() < .5 ? '236,72,153' : '139,92,246') : '255,255,255' })); };
  size(); addEventListener('resize', size);
  const draw = t => {
    requestAnimationFrame(draw);
    if (document.hidden || t - last < 50) return; last = t;
    ctx.clearRect(0, 0, W, H);
    for (const s of stars) { s.a += s.s; ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 6.283); ctx.fillStyle = `rgba(${s.h},${(.25 + Math.abs(Math.sin(s.a)) * .55).toFixed(2)})`; ctx.fill(); }
    if (!shoot && !calm.matches && Math.random() < .002) shoot = { x: Math.random() * W * .8 + W * .1, y: Math.random() * H * .4, vx: -(6 + Math.random() * 4), vy: 2.5 + Math.random() * 2, l: 1 };
    if (shoot) {
      const g = ctx.createLinearGradient(shoot.x, shoot.y, shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14);
      g.addColorStop(0, `rgba(255,255,255,${shoot.l})`); g.addColorStop(1, 'rgba(236,72,153,0)');
      ctx.strokeStyle = g; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(shoot.x, shoot.y); ctx.lineTo(shoot.x - shoot.vx * 14, shoot.y - shoot.vy * 14); ctx.stroke();
      shoot.x += shoot.vx; shoot.y += shoot.vy; shoot.l -= .02; if (shoot.l <= 0) shoot = null;
    }
  };
  requestAnimationFrame(draw);
  const eye = $('.logo .lg-eye');
  const blink = () => { eye.classList.add('is-blink'); setTimeout(() => eye.classList.remove('is-blink'), 200); setTimeout(blink, 3000 + Math.random() * 5000); };
  setTimeout(blink, 2500);
};

/* ---------- общие кусочки ---------- */
S.postStats = t => `<span title="Просмотры">${ic('eye')} ${S.n(t.views)}</span><span title="Лайки / реакции">${ic('heart')} ${S.n(t.likes)}</span>${t.net === 'vk' ? `<span title="Репосты">${ic('share')} ${S.n(t.reposts)}</span>` : ''}<span title="Комментарии">${ic('msg')} ${S.n(t.comments)}</span><span title="Вовлечённость (лайки+репосты+комменты)/просмотры">ER ${t.er ?? 0}%</span>`;
S.rubrics = async (force) => { if (!S.cache.rub || force) S.cache.rub = await S.get('/api/rubrics?project=' + S.P.id); return S.cache.rub; };
S.templates = async (force) => { if (!S.cache.tpl || force) S.cache.tpl = await S.get('/api/templates?project=' + S.P.id); return S.cache.tpl; };
