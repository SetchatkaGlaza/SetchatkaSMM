/* Входящие: личка + комментарии VK и Telegram */
'use strict';
S.routes.inbox = async (v, params) => {
  const { esc, ic } = S, P = S.P;
  const st = S.cache.ibF || (S.cache.ibF = { kind: '', net: '', filter: '', q: '' });
  let current = params.t ? decodeURIComponent(params.t) : null, replyTo = null, threads = []; let curSig = '';
  S.top('Входящие', 'Личные сообщения и комментарии из VK и Telegram в одном окне', `<button class="btn btn-g btn-s" id="ib-all">${ic('check')} Прочитать все</button>${'Notification' in window && Notification.permission !== 'granted' ? `<button class="btn btn-g btn-s" id="ib-notif">${ic('info')} Включить уведомления</button>` : ''}`);
  $('#ib-all').onclick = async () => { await S.try(() => S.post('/api/inbox/read_all', { project: P.id }), 'Все отмечены прочитанными'); list(); };
  if ($('#ib-notif')) $('#ib-notif').onclick = async () => { const r = await Notification.requestPermission(); if (r === 'granted') { S.toast('Уведомления включены: будут приходить, даже когда вкладка свёрнута', 'ok'); $('#ib-notif').remove(); } };
  const tpls = (await S.templates()).filter(t => t.kind === 'reply');
  v.innerHTML = `${S.demoBanner()}<div class="inbox">
    <div class="ib-list">
      <div class="ib-f">
        <div class="row" style="flex-wrap:wrap;gap:8px"><div class="seg" id="ib-kind" style="flex:1 1 100%">${[['', 'Все'], ['message', 'Личка'], ['comment', 'Комментарии']].map(([k, l]) => `<button data-k="${k}" class="${st.kind === k ? 'on' : ''}" style="flex:1">${l}</button>`).join('')}</div>
        <div class="seg" id="ib-net" style="flex:1 1 100%">${[['', 'Все'], ['vk', 'VK'], ['tg', 'TG']].map(([k, l]) => `<button data-n="${k}" class="${st.net === k ? 'on' : ''}" style="flex:1">${l}</button>`).join('')}</div></div>
        <div class="chips" id="ib-flt">${[['', 'Все'], ['unread', 'Непрочитанные'], ['unanswered', 'Без ответа'], ['flagged', '⚠ Спам'], ['starred', '★ Важные']].map(([k, l]) => `<button class="chip ${st.filter === k ? 'on' : ''}" data-f="${k}">${l}</button>`).join('')}</div>
        <div style="position:relative"><input class="inp" id="ib-q" placeholder="Поиск по имени и тексту" value="${esc(st.q)}" style="padding-left:38px"><span style="position:absolute;left:13px;top:12px;color:var(--mu2)">${ic('search')}</span></div>
      </div>
      <div class="ib-items" id="ib-items"></div>
    </div>
    <div class="ib-conv" id="ib-conv"></div>
  </div>`;
  const fit = () => { const el = $('.inbox', v); if (!el || !el.isConnected) return removeEventListener('resize', fit); const sc = $('#view'); el.style.height = Math.max(480, innerHeight - (el.getBoundingClientRect().top + (sc ? sc.scrollTop : 0)) - 24) + 'px'; };
  fit(); addEventListener('resize', fit);

  const avatar = (name, photo, net) => `<div class="av" style="--c:${S.color(name)}">${photo ? `<img src="${esc(photo)}" alt="" referrerpolicy="no-referrer">` : esc(S.initials(name))}${net ? S.net(net, 1) : ''}</div>`;

  const list = async () => {
    const r = await S.get(`/api/inbox?project=${P.id}&kind=${st.kind}&net=${st.net}&filter=${st.filter}&q=${encodeURIComponent(st.q)}`);
    if (!$('#ib-items')) return;  // пока ждали ответ, пользователь ушёл на другой экран
    threads = r.threads;
    $('#ib-items').innerHTML = threads.length ? threads.map(t => {
      const who = t.who || {}, name = who.author_name || (t.kind === 'comment' ? 'Комментарии' : 'Диалог');
      return `<div class="th ${t.unread ? 'unread' : ''} ${t.thread === current ? 'on' : ''}" data-th="${esc(t.thread)}">${avatar(name, who.author_photo, t.net)}<div class="b"><div class="n"><b>${esc(name)}</b>${t.unread ? `<b class="badge">${t.unread}</b>` : ''}<time>${S.short(t.ts)}</time></div><div class="m">${t.last.out ? '<span class="mu2">Вы: </span>' : ''}${esc(t.last.text)}</div><div class="k"><span class="pill ${t.kind === 'message' ? 'vi' : ''}">${t.kind === 'message' ? 'личка' : 'комментарий'}</span>${t.post ? `<span class="mu2" style="font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">к посту «${esc(S.clip(t.post.text, 34))}»</span>` : ''}${t.flagged ? '<span class="pill bad">⚠ стоп-слово</span>' : ''}${t.starred ? '<span class="warn">★</span>' : ''}${!t.answered && t.n_in && !t.unread ? '<span class="pill warn">без ответа</span>' : ''}</div></div></div>`;
    }).join('') : `<div class="empty">${ic('inbox')}<b>Пусто</b><span>${st.filter || st.q ? 'Ничего не найдено по фильтру' : (P.demo || P.vk_group || P.tg ? 'Новые сообщения и комментарии появятся здесь автоматически' : 'Подключите группы, чтобы видеть сообщения')}</span></div>`;
    $$('#ib-items .th').forEach(x => x.onclick = () => open(x.dataset.th));
    if (current && !threads.some(t => t.thread === current) && !params.t) current = null;
    if (!current) $('#ib-conv').innerHTML = `<div class="empty" style="margin:auto">${ic('msg')}<b>Выберите диалог</b><span>Ответы уходят от имени сообщества.<br>Горячие клавиши: <span class="kbd">Ctrl</span> + <span class="kbd">Enter</span> — отправить.</span></div>`;
  };

  const open = async (thread, keepScroll) => {
    current = thread; replyTo = null;
    $$('#ib-items .th').forEach(x => { x.classList.toggle('on', x.dataset.th === thread); if (x.dataset.th === thread) { x.classList.remove('unread'); const b = $('.badge', x); b && b.remove(); } });
    const conv = $('#ib-conv');
    const prevScroll = $('.ib-msgs', conv) ? $('.ib-msgs', conv).scrollTop : null;
    const draft = $('#ib-text', conv) && conv.dataset.th === thread ? $('#ib-text', conv).value : '';
    const r = await S.get(`/api/inbox/thread?project=${P.id}&thread=${encodeURIComponent(thread)}${keepScroll ? '' : '&fetch=1'}`);
    if (!conv.isConnected) return;
    const items = r.items, first = items.find(i => !i.out) || items[0];
    const hadFocus = document.activeElement && document.activeElement.id === 'ib-text', selPos = hadFocus ? document.activeElement.selectionStart : 0;
    curSig = sigOf(items);
    if (!first) { conv.innerHTML = '<div class="empty" style="margin:auto">Диалог пуст</div>'; return; }
    const isDM = first.kind === 'message', net = first.net;
    const peerLink = isDM ? (net === 'vk' ? `https://vk.com/gim${P.vk_group_id}?sel=${thread.split(':')[1]}` : null) : (r.post && r.post.url);
    let lastDay = '';
    conv.innerHTML = `<div class="ib-head">${avatar(isDM ? first.author_name : '', isDM ? first.author_photo : null, net)}<div style="flex:1;min-width:0"><b>${isDM ? esc(first.author_name || 'Собеседник') : 'Комментарии к посту'}</b><div class="mu2" style="font-size:12px">${S.netName(net)} · ${isDM ? 'личные сообщения сообществу' + (net === 'tg' ? ' (бот)' : '') : esc(S.clip((r.post && r.post.text) || '', 80))}</div></div>${peerLink && !P.demo ? `<a class="btn btn-g btn-xs" href="${esc(peerLink)}" target="_blank">${ic('ext')} Открыть в ${net === 'vk' ? 'VK' : 'TG'}</a>` : ''}${r.post ? `<button class="btn btn-g btn-xs" id="ib-post">${ic('eye')} Пост</button>` : ''}<button class="btn btn-g btn-xs" id="ib-unread" title="Отметить непрочитанным">${ic('inbox')}</button></div>
    <div class="ib-msgs">${r.post ? `<div class="ib-post">${ic('pen')} <b style="color:var(--tx)">Пост от ${S.dt(r.post.published_at)}</b><div style="margin-top:6px;white-space:pre-wrap">${esc(S.clip(r.post.text, 300))}</div></div>` : ''}
    ${items.map(m => {
      const d = new Date(m.ts * 1000).toDateString(); const sep = d !== lastDay ? `<div class="day-sep">${S.date(m.ts)}</div>` : ''; lastDay = d;
      const parent = m.reply_to && !m.out ? items.find(x => x.ext_id === m.reply_to) : null;
      return sep + `<div class="bub ${m.out ? 'out' : ''} ${m.flagged ? 'flag' : ''}" data-id="${m.id}">${!isDM || m.out ? `<span class="who">${esc(m.author_name || '')}</span>` : ''}${parent ? `<div class="mu2" style="font-size:12px;border-left:2px solid var(--vi);padding-left:8px;margin-bottom:4px">↪ ${esc(S.clip(parent.text, 60))}</div>` : ''}<span class="btx">${S.linkify(m.text)}</span>${m.att && m.text.indexOf('[') !== 0 ? `<div class="mu2" style="font-size:12px;margin-top:4px">📎 ${esc(m.att)}</div>` : ''}<span class="tm">${m.flagged ? '<span class="bad">⚠ стоп-слово</span>' : ''}${m.starred ? '<span class="warn">★</span>' : ''}${S.time(m.ts)}${m.out ? ' ✓' : ''}</span>
      <div class="acts">${!m.out && !isDM ? `<button data-re="${m.id}" title="Ответить на этот комментарий">↩</button>` : ''}<button data-star="${m.id}" title="Важное">★</button>${!isDM ? `<button data-flag="${m.id}" title="Пометить как спам">⚠</button><button data-del="${m.id}" title="Удалить комментарий">${ic('trash')}</button>` : ''}<button data-copy="${m.id}" title="Копировать">${ic('copy')}</button></div></div>`;
    }).join('')}</div>
    <div class="ib-reply">
      ${tpls.length ? `<div class="tpl-chips">${tpls.map(t => `<button data-tpl="${t.id}" title="${esc(t.text)}">${esc(t.title)}</button>`).join('')}<a href="#/templates" class="mu2" style="flex:none;font-size:12px;align-self:center;padding:0 6px">+ шаблон</a></div>` : ''}
      <div id="ib-reto" hidden class="hint"></div>
      <div class="row"><textarea class="inp" id="ib-text" rows="1" placeholder="${isDM ? 'Написать сообщение…' : 'Ответить от имени сообщества…'}"></textarea><button class="btn btn-p btn-i" id="ib-send" style="--bh:44px" title="Отправить (Ctrl+Enter)">${ic('send')}</button></div>
    </div>`;
    const msgs = $('.ib-msgs', conv);
    msgs.scrollTop = keepScroll && prevScroll !== null ? prevScroll : msgs.scrollHeight;
    const ta = $('#ib-text', conv); ta.value = draft; conv.dataset.th = thread;
    const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(180, ta.scrollHeight) + 'px'; };
    ta.oninput = grow; grow();
    if (!keepScroll) ta.focus({ preventScroll: true }); else if (hadFocus) { ta.focus({ preventScroll: true }); ta.setSelectionRange(selPos, selPos); }
    const lastIn = [...items].reverse().find(i => !i.out) || items[items.length - 1];
    const send = () => S.busy($('#ib-send', conv), async () => {
      const text = ta.value.trim(); if (!text) return;
      const target = replyTo ? items.find(i => i.id === replyTo) : lastIn;
      const res = await S.try(() => S.post('/api/inbox/reply', { id: target.id, text }));
      if (res) { ta.value = ''; replyTo = null; open(thread, false); list(); }
    });
    $('#ib-send', conv).onclick = send;
    ta.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } };
    $$('[data-tpl]', conv).forEach(b => b.onclick = () => { const t = tpls.find(x => x.id == b.dataset.tpl); const nm = (lastIn.author_name || '').split(' ')[0]; ta.value = (ta.value ? ta.value + ' ' : '') + t.text.replace(/\{имя\}/g, nm); grow(); ta.focus(); });
    $$('[data-re]', conv).forEach(b => b.onclick = () => { replyTo = +b.dataset.re; const m = items.find(i => i.id === replyTo); const x = $('#ib-reto', conv); x.hidden = false; x.innerHTML = `↩ Ответ на: «${esc(S.clip(m.text, 60))}» — ${esc(m.author_name)} <button class="gt" style="margin-left:6px">отменить</button>`; $('button', x).onclick = () => { replyTo = null; x.hidden = true; }; ta.focus(); });
    $$('[data-star]', conv).forEach(b => b.onclick = async () => { await S.post(`/api/inbox/${b.dataset.star}/star`); open(thread, true); list(); });
    $$('[data-flag]', conv).forEach(b => b.onclick = async () => { await S.post(`/api/inbox/${b.dataset.flag}/flag`); open(thread, true); list(); });
    $$('[data-copy]', conv).forEach(b => b.onclick = () => { navigator.clipboard.writeText(items.find(i => i.id == b.dataset.copy).text); S.toast('Скопировано', 'ok', 1500); });
    $$('[data-del]', conv).forEach(b => b.onclick = async () => { if (await S.confirm('Удалить комментарий из сети?', { ok: 'Удалить', danger: true })) { if (await S.try(() => S.post(`/api/inbox/${b.dataset.del}/delete`), 'Комментарий удалён')) { open(thread, true); list(); } } });
    $('#ib-unread', conv).onclick = async () => { await S.post(`/api/inbox/${items[0].id}/unread`); current = null; list(); };
    if ($('#ib-post', conv)) $('#ib-post', conv).onclick = () => S.openTarget(r.post.id);
  };

  $$('#ib-kind button').forEach(b => b.onclick = () => { st.kind = b.dataset.k; $$('#ib-kind button').forEach(x => x.classList.toggle('on', x === b)); list(); });
  $$('#ib-net button').forEach(b => b.onclick = () => { st.net = b.dataset.n; $$('#ib-net button').forEach(x => x.classList.toggle('on', x === b)); list(); });
  $$('#ib-flt .chip').forEach(b => b.onclick = () => { st.filter = b.dataset.f; $$('#ib-flt .chip').forEach(x => x.classList.toggle('on', x === b)); list(); });
  $('#ib-q').oninput = S.debounce(e => { st.q = e.target.value; list(); }, 300);
  await list();
  if (current) open(current);
  const sigOf = items => items.length + ':' + (items.length ? items[items.length - 1].id : 0) + ':' + items.filter(i => i.deleted).length;
  S.onEvent = async () => {
    await list();
    if (!current) return;
    try { const r = await S.get(`/api/inbox/thread?project=${P.id}&thread=${encodeURIComponent(current)}`); if (sigOf(r.items) !== curSig) open(current, true); } catch (e) { }
  };
};
