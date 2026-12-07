/* Идеи и черновики · Автоматизация · Шаблоны и рубрики */
'use strict';
(() => {
  const { esc, ic } = S;

  /* ===== Идеи и черновики ===== */
  S.routes.ideas = async (v) => {
    const P = S.P;
    S.top('Идеи и черновики', 'Банк идей, незаконченные посты и посты с ошибками', `<a class="btn btn-p btn-s" href="#/compose">${ic('pen')} Новый пост</a>`);
    const draw = async () => {
      const posts = await S.get(`/api/posts?project=${P.id}&status=idea,draft,error,partial&order=desc`);
      const col = (st, title, icon, color, hint) => {
        const items = posts.filter(p => st.includes(p.status));
        return `<div class="card col" style="gap:10px;align-self:start"><div class="row"><h3 style="color:${color}">${ic(icon)} ${title}</h3><span class="badge mu">${items.length}</span></div>${st.includes('idea') ? `<div class="row" style="flex-wrap:nowrap"><input class="inp" id="id-new" placeholder="Быстрая идея… (Enter)"><button class="btn btn-g btn-i btn-s" id="id-add" title="Добавить идею">${ic('plus')}</button></div>` : ''}
        ${items.map(p => `<div class="card" style="padding:12px 14px;background:rgba(255,255,255,.03)"><div style="white-space:pre-wrap;font-size:13.5px;max-height:120px;overflow:hidden">${esc(S.clip(p.text, 300)) || '<span class="mu2">без текста</span>'}</div>${p.media_info.length ? `<div class="mu2" style="font-size:12px;margin-top:6px">${ic('img')} ${p.media_info.length} медиа</div>` : ''}${p.error ? `<div class="note bad" style="margin-top:8px;padding:8px 10px;font-size:12px">${esc(p.error)}</div>` : ''}<div class="row" style="margin-top:10px;gap:6px">${p.rubric ? `<span class="pill">${esc(p.rubric)}</span>` : ''}${p.poll && p.poll.question ? `<span class="pill" title="Опрос">${ic('poll')} опрос</span>` : ''}${(p.buttons || []).length ? `<span class="pill" title="Кнопки">${ic('btn')} ${p.buttons.length}</span>` : ''}<span class="mu2" style="font-size:11.5px">${S.ago(p.updated)}</span><span class="sp"></span><span class="row" style="gap:6px;flex-wrap:nowrap">
          ${p.status === 'idea' ? `<button class="btn btn-g btn-xs" data-st="${p.id}:draft" title="В черновики">→ черновик</button>` : ''}${['error', 'partial'].includes(p.status) ? `<button class="btn btn-g btn-xs" data-retry="${p.id}">${ic('refresh')} Повторить</button>` : ''}
          <a class="btn btn-g btn-xs" href="#/compose?id=${p.id}" title="Редактировать">${ic('pen')}</a><button class="btn btn-g btn-xs" data-del="${p.id}" title="Удалить">${ic('trash')}</button></div></div>`).join('') || `<div class="mu2" style="font-size:13px;padding:8px 2px">${hint}</div>`}</div>`;
      };
      v.innerHTML = `${S.demoBanner()}<div class="grid g3">${col(['idea'], 'Идеи', 'idea', 'var(--gd)', 'Записывайте сюда идеи постов, чтобы не забыть')}${col(['draft'], 'Черновики', 'file', 'var(--cy)', 'Нет черновиков')}${col(['error', 'partial'], 'Требуют внимания', 'warn', '#ff8fa3', 'Ошибок публикации нет 👌')}</div>`;
      const add = async () => { const i = $('#id-new'); if (!i.value.trim()) return; await S.try(() => S.post('/api/posts', { project: P.id, text: i.value.trim(), targets: ['vk', 'tg'], action: 'idea' })); await draw(); const ni = $('#id-new'); if (ni) ni.focus(); };
      $('#id-add').onclick = add; $('#id-new').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); add(); } };
      $$('[data-st]').forEach(b => b.onclick = async () => { const [id, st] = b.dataset.st.split(':'); await S.try(() => S.put('/api/posts/' + id, { action: st })); draw(); });
      $$('[data-del]').forEach(b => b.onclick = async () => { if (await S.confirm('Удалить этот пост без возможности восстановления?', { ok: 'Удалить', danger: true, title: 'Удалить?' })) { await S.del('/api/posts/' + b.dataset.del); draw(); } });
      $$('[data-retry]').forEach(b => b.onclick = () => S.busy(b, async () => { const r = await S.try(() => S.post(`/api/posts/${b.dataset.retry}/retry`)); if (r) { S.toast(r.ok ? 'Опубликовано' : 'Снова ошибка: ' + Object.values(r.errors).join('; '), r.ok ? 'ok' : 'err'); draw(); } }));
    };
    await draw();
  };

  /* ===== Автоматизация ===== */
  S.routes.auto = async (v) => {
    const P = S.P, s = JSON.parse(JSON.stringify(P.settings));
    s.autoreply = s.autoreply || []; s.offhours = s.offhours || { on: false, from: '21:00', to: '09:00', text: '' }; s.slots = s.slots || ['10:00', '19:00'];
    S.top('Автоматизация', 'Автоответы, фильтр спама, очередь публикаций — работают, пока программа запущена', `<button class="btn btn-p btn-s" id="au-save">${ic('check')} Сохранить</button>`);
    const best = await S.get('/api/next_slot?project=' + P.id);
    v.innerHTML = `${S.demoBanner()}<div class="grid g2" style="align-items:start">
      <div class="col" style="gap:16px">
        <div class="card col" style="gap:14px"><h3>${ic('bot')} Автоответы по ключевым словам</h3><div class="hint" style="margin-top:-8px">Если в сообщении или комментарии есть слово из списка — программа сразу ответит. Удобно для частых вопросов: цены, адрес, часы работы.</div><div id="au-rules" class="col" style="gap:10px"></div><button class="btn btn-g btn-s" id="au-add" style="justify-self:start">${ic('plus')} Добавить правило</button></div>
        <div class="card col" style="gap:12px"><h3>${ic('msg')} Приветствие в личке</h3><div class="hint" style="margin-top:-6px">Отправляется на первое сообщение нового собеседника (VK и бот Telegram).</div><textarea class="inp ta" id="au-welcome" placeholder="Здравствуйте! Спасибо, что написали. Ответим в течение часа 🙌" style="min-height:70px">${esc(s.welcome || '')}</textarea></div>
        <div class="card col" style="gap:12px"><div class="row"><h3>${ic('moon')} Нерабочее время</h3><span class="sp"></span><label class="chk"><input type="checkbox" id="au-oh-on" ${s.offhours.on ? 'checked' : ''}><span class="sw"></span></label></div><div class="row"><span class="mu">с</span><input type="time" class="inp" id="au-oh-from" value="${s.offhours.from}" style="width:auto"><span class="mu">до</span><input type="time" class="inp" id="au-oh-to" value="${s.offhours.to}" style="width:auto"></div><textarea class="inp ta" id="au-oh-text" placeholder="Мы сейчас отдыхаем 🌙 Ответим утром!" style="min-height:60px">${esc(s.offhours.text || '')}</textarea><div class="hint">Не чаще раза в 6 часов одному человеку.</div></div>
      </div>
      <div class="col" style="gap:16px">
        <div class="card col" style="gap:12px"><h3>${ic('queue')} Слоты очереди</h3><div class="hint" style="margin-top:-6px">Кнопка «В очередь» ставит пост в ближайший свободный слот. Как в SMMplanner, только бесплатно.</div><div class="chips" id="au-slots"></div><div class="row"><input type="time" class="inp" id="au-slot" value="12:00" style="width:auto"><button class="btn btn-g btn-s" id="au-slot-add">${ic('plus')} Добавить</button></div>${best.best.length ? `<div class="hint">${ic('spark')} По статистике лучшее время: ${best.best.map(b => `<b style="color:var(--tx)">${b.label}</b>`).join(', ')}. <button class="gt" id="au-slot-best" style="font-weight:700">Поставить слоты по статистике</button></div>` : ''}</div>
        <div class="card col" style="gap:12px"><h3>${ic('shield')} Стоп-слова и спам</h3><div class="hint" style="margin-top:-6px">Комментарии с этими словами помечаются ⚠ во «Входящих». Можно удалять автоматически.</div><textarea class="inp ta" id="au-stop" placeholder="казино, заработок, ставки, порно" style="min-height:70px">${esc((s.stopwords || []).join(', '))}</textarea><label class="chk"><input type="checkbox" id="au-stop-del" ${s.stop_autodelete ? 'checked' : ''}><span class="sw"></span>Удалять такие комментарии автоматически</label></div>
        <div class="card col" style="gap:12px"><h3>${ic('send')} Публикация</h3>
          <div class="field"><label>Подпись проекта (добавляется в конец каждого поста)</label><textarea class="inp ta" id="au-sig" style="min-height:60px" placeholder="📍 Вологда · setchatkaglaza.site">${esc(P.signature || '')}</textarea></div>
          <div class="row"><label class="chk"><input type="checkbox" id="au-sig-vk" ${s.signature_vk !== false ? 'checked' : ''}><span class="sw"></span>в VK</label><label class="chk"><input type="checkbox" id="au-sig-tg" ${s.signature_tg !== false ? 'checked' : ''}><span class="sw"></span>в Telegram</label></div>
          <label class="chk"><input type="checkbox" id="au-native" ${s.vk_native_schedule !== false ? 'checked' : ''}><span class="sw"></span><span>Отложенные посты VK отправлять в «отложенные записи» VK <span class="hint" style="display:block">Тогда VK-пост выйдет, даже если компьютер выключен</span></span></label>
          <label class="chk"><input type="checkbox" id="au-utm" ${s.utm ? 'checked' : ''}><span class="sw"></span><span>Добавлять UTM-метки к ссылкам <span class="hint" style="display:block">Чтобы в Яндекс Метрике было видно, сколько людей пришло из VK и из Telegram</span></span></label>
        </div>
      </div></div>`;
    const rules = () => {
      $('#au-rules').innerHTML = s.autoreply.map((r, i) => `<div class="card" style="padding:14px;background:rgba(255,255,255,.03)"><div class="row" style="margin-bottom:10px"><input class="inp" data-r="${i}" data-k="title" value="${esc(r.title || '')}" placeholder="Название правила" style="flex:1;padding:8px 12px"><label class="chk"><input type="checkbox" data-r="${i}" data-k="on" ${r.on !== false ? 'checked' : ''}><span class="sw"></span></label><button class="btn btn-g btn-i btn-s" data-rm="${i}" title="Удалить">${ic('trash')}</button></div>
        <div class="field"><label>Ключевые слова через запятую (часть слова тоже подходит: «доставк» найдёт «доставка», «доставку»)</label><input class="inp" data-r="${i}" data-k="words" value="${esc(r.words || '')}" placeholder="цена, сколько стоит, прайс"></div>
        <div class="field" style="margin-top:8px"><label>Ответ</label><textarea class="inp ta" data-r="${i}" data-k="reply" style="min-height:60px">${esc(r.reply || '')}</textarea></div>
        <div class="row" style="margin-top:10px;gap:8px 18px"><div class="row" style="gap:12px"><span class="hint" style="min-width:62px">Где:</span>${[['message', 'личка'], ['comment', 'комментарии']].map(([k, l]) => `<label class="chk"><input type="checkbox" data-r="${i}" data-kind="${k}" ${(r.kinds || ['message']).includes(k) ? 'checked' : ''}><span class="sw"></span>${l}</label>`).join('')}</div><div class="row" style="gap:12px"><span class="hint" style="min-width:62px">Сети:</span>${[['vk', 'VK'], ['tg', 'Telegram']].map(([k, l]) => `<label class="chk"><input type="checkbox" data-r="${i}" data-net="${k}" ${(r.nets || ['vk', 'tg']).includes(k) ? 'checked' : ''}><span class="sw"></span>${l}</label>`).join('')}</div></div></div>`).join('') || '<div class="mu2" style="font-size:13px">Правил пока нет</div>';
      $$('#au-rules input[data-k=title], #au-rules input[data-k=words]').forEach(x => x.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing) return;
        e.preventDefault();
        const nx = $(`#au-rules [data-r="${x.dataset.r}"][data-k="${x.dataset.k === 'title' ? 'words' : 'reply'}"]`);
        if (nx) nx.focus({ preventScroll: true });
      }));
      $$('#au-rules [data-k]').forEach(x => x.oninput = x.onchange = () => { const r = s.autoreply[+x.dataset.r]; r[x.dataset.k] = x.type === 'checkbox' ? x.checked : x.value; });
      $$('#au-rules [data-kind]').forEach(x => x.onchange = () => { const r = s.autoreply[+x.dataset.r]; r.kinds = $$(`#au-rules [data-r="${x.dataset.r}"][data-kind]`).filter(c => c.checked).map(c => c.dataset.kind); });
      $$('#au-rules [data-net]').forEach(x => x.onchange = () => { const r = s.autoreply[+x.dataset.r]; r.nets = $$(`#au-rules [data-r="${x.dataset.r}"][data-net]`).filter(c => c.checked).map(c => c.dataset.net); });
      $$('#au-rules [data-rm]').forEach(b => b.onclick = () => { s.autoreply.splice(+b.dataset.rm, 1); rules(); S.autoHook && S.autoHook(); });
    };
    const slots = () => {
      s.slots = [...new Set(s.slots)].sort();
      $('#au-slots').innerHTML = s.slots.map(x => `<span class="chip on">${ic('clock')} ${x} <button data-sl="${x}" style="margin-left:4px;opacity:.7">✕</button></span>`).join('') || '<span class="mu2">Слотов нет</span>';
      $$('[data-sl]').forEach(b => b.onclick = () => { s.slots = s.slots.filter(x => x !== b.dataset.sl); slots(); S.autoHook && S.autoHook(); });
    };
    $('#au-add').onclick = () => { s.autoreply.push({ on: true, title: '', words: '', reply: '', kinds: ['message', 'comment'], nets: ['vk', 'tg'] }); rules(); const t = $$('#au-rules [data-k=title]').pop(); if (t) { t.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); t.focus({ preventScroll: true }); } };
    $('#au-slot-add').onclick = () => { const t = $('#au-slot').value; if (!t) return S.toast('Укажите время', 'err'); if (s.slots.includes(t)) return S.toast('Такой слот уже есть'); s.slots.push(t); slots(); S.autoHook && S.autoHook(); };
    $('#au-slot').onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $('#au-slot-add').click(); } };
    if ($('#au-slot-best')) $('#au-slot-best').onclick = () => { s.slots = [...new Set(best.best.map(b => S.pad(b.hour) + ':00'))]; slots(); S.autoHook && S.autoHook(); S.toast('Слоты поставлены по лучшим часам. Не забудьте сохранить.', 'info'); };
    rules(); slots();
    const collect = () => {
      s.welcome = $('#au-welcome').value;
      s.offhours = { on: $('#au-oh-on').checked, from: $('#au-oh-from').value, to: $('#au-oh-to').value, text: $('#au-oh-text').value };
      s.stopwords = $('#au-stop').value.split(/[,\n]/).map(x => x.trim()).filter(Boolean);
      s.stop_autodelete = $('#au-stop-del').checked;
      s.signature_vk = $('#au-sig-vk').checked; s.signature_tg = $('#au-sig-tg').checked;
      s.vk_native_schedule = $('#au-native').checked; s.utm = $('#au-utm').checked;
    };
    // незаполненные правила не отправляем, но и не удаляем с экрана, пока человек их пишет
    const payload = () => ({ settings: { ...s, autoreply: s.autoreply.filter(r => (r.words || '').trim() && (r.reply || '').trim()) }, signature: $('#au-sig').value });
    let saveQ = Promise.resolve(), tmr = 0;
    const saveAuto = (silent) => (saveQ = saveQ.then(async () => {
      if (!$('#au-save')) return;  // ушли со страницы
      collect();
      const r = silent ? await S.put('/api/projects/' + P.id, payload()).catch(e => { S.toast(e.message, 'err'); return null; })
                       : await S.try(() => S.put('/api/projects/' + P.id, payload()), 'Сохранено');
      if (r) {
        Object.assign(S.P, r);
        const b = $('#au-save');
        if (b && silent) { b.innerHTML = `${ic('check')} Сохранено`; clearTimeout(b._t); b._t = setTimeout(() => { b.innerHTML = `${ic('check')} Сохранить`; }, 1600); }
      }
    }));
    const autosave = () => { clearTimeout(tmr); tmr = setTimeout(() => saveAuto(true), 600); };
    v.addEventListener('change', autosave);
    v.addEventListener('input', e => { if (e.target.matches('textarea, input[type=text], input:not([type])')) autosave(); });
    S.autoHook = autosave;
    $('#au-save').onclick = e => { clearTimeout(tmr); S.busy(e.currentTarget, () => saveAuto(false)); };
  };

  /* ===== Шаблоны и рубрики ===== */
  S.routes.templates = async (v) => {
    const P = S.P;
    S.top('Шаблоны и рубрики', 'Быстрые ответы, заготовки постов и темы для аналитики');
    const draw = async () => {
      const [tpls, rubs] = await Promise.all([S.templates(true), S.rubrics(true)]);
      const block = (kind, title, icon, hint) => `<div class="card col" style="gap:12px"><div class="row"><h3>${ic(icon)} ${title}</h3><span class="sp"></span><button class="btn btn-g btn-s" data-new="${kind}">${ic('plus')} Добавить</button></div><div class="hint" style="margin-top:-6px">${hint}</div>${tpls.filter(t => t.kind === kind).map(t => `<div class="card" style="padding:12px 14px;background:rgba(255,255,255,.03)"><div class="row" style="flex-wrap:nowrap"><b style="font-size:13.5px;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(t.title)}">${esc(t.title)}</b><button class="btn btn-g btn-xs" data-ed="${t.id}" title="Редактировать">${ic('pen')}</button><button class="btn btn-g btn-xs" data-dl="${t.id}" title="Удалить">${ic('trash')}</button></div><div class="mu" style="font-size:13px;white-space:pre-wrap;margin-top:6px">${esc(S.clip(t.text, 260))}</div></div>`).join('') || '<div class="mu2" style="font-size:13px">Пока пусто</div>'}</div>`;
      v.innerHTML = `${S.demoBanner()}<div class="grid g3" style="align-items:start">${block('reply', 'Быстрые ответы', 'msg', 'Кнопки над полем ответа во «Входящих». <span class="code">{имя}</span> заменится на имя собеседника.')}${block('post', 'Шаблоны постов', 'file', 'Заготовки для рубрик: акция, анонс, отзыв. Вставляются кнопкой «Шаблон» в редакторе.')}
      <div class="card col" style="gap:12px"><div class="row"><h3>${ic('hash')} Рубрики</h3><span class="sp"></span><button class="btn btn-p btn-s" id="rb-save">${ic('check')} Сохранить</button></div><div class="hint" style="margin-top:-6px">Отмечайте пост рубрикой — в аналитике будет видно, какие темы заходят лучше.</div><div id="rb-list" class="col" style="gap:8px"></div><button class="btn btn-g btn-s" id="rb-add" style="justify-self:start">${ic('plus')} Рубрика</button></div></div>`;
      let items = rubs.map(r => ({ ...r }));
      const COLORS = ['#22d3ee', '#8b5cf6', '#ec4899', '#34d399', '#ffd479', '#f43f5e', '#0077ff', '#a6a1bd'];
      const rl = () => {
        $('#rb-list').innerHTML = items.map((r, i) => `<div class="row" style="flex-wrap:nowrap"><input type="color" value="${r.color}" data-c="${i}" style="width:38px;height:38px;border:0;background:none;padding:0;cursor:pointer"><input class="inp" value="${esc(r.name)}" data-n="${i}" placeholder="Название" style="padding:8px 12px"><button class="btn btn-g btn-i btn-s" data-x="${i}" title="Убрать">${ic('x')}</button></div>`).join('');
        $$('#rb-list [data-c]').forEach(x => { x.oninput = () => { items[+x.dataset.c].color = x.value; }; x.onchange = () => { saveRub(true); }; });
        $$('#rb-list [data-n]').forEach(x => {
          x.oninput = () => { items[+x.dataset.n].name = x.value; };
          x.onchange = () => { saveRub(true); };
          x.onkeydown = e => {
            if (e.key !== 'Enter' || e.isComposing) return;
            e.preventDefault();
            if (!x.value.trim()) return;
            saveRub(false).then(() => $('#rb-add').click());
          };
        });
        $$('#rb-list [data-x]').forEach(x => x.onclick = () => { items.splice(+x.dataset.x, 1); rl(); saveRub(true); });
      };
      rl();
      $('#rb-add').onclick = () => { items.push({ name: '', color: COLORS[items.length % COLORS.length] }); rl(); $$('#rb-list [data-n]').pop().focus(); };
      let saving = Promise.resolve();
      const saveRub = (silent) => (saving = saving.then(async () => {
        const res = await S.try(() => S.post('/api/rubrics', { project: P.id, items }), silent ? '' : 'Рубрики сохранены');
        if (Array.isArray(res)) {  // сервер выдал новые id — привязываем, чтобы переименования работали
          const named = items.filter(r => (r.name || '').trim());
          named.forEach((r, i) => { if (res[i]) r.id = res[i].id; });
        }
        S.cache.rub = null;
      }));
      $('#rb-save').onclick = () => saveRub(false);
      const edit = (t) => {
        const m = S.modal({ title: t.id ? 'Изменить шаблон' : 'Новый шаблон', body: `<div class="col"><div class="field"><label>Название</label><input class="inp" id="tp-t" value="${esc(t.title || '')}" placeholder="${t.kind === 'reply' ? 'Например: Цены' : 'Например: Акция недели'}"></div><div class="field"><label>Текст</label><textarea class="inp ta" id="tp-x" style="min-height:160px">${esc(t.text || '')}</textarea></div><label class="chk"><input type="checkbox" id="tp-g" ${t.id && !t.project_id ? 'checked' : ''}><span class="sw"></span>Показывать во всех проектах <span class="mu2" style="font-weight:400">— иначе только в «${esc(P.name)}»</span></label></div>`, foot: `<button class="btn btn-g" data-c>Отмена</button><button class="btn btn-p" data-s>${ic('check')} Сохранить</button>` });
        $('[data-c]', m.el).onclick = m.close;
        $('[data-s]', m.el).onclick = async () => { const title = $('#tp-t', m.el).value.trim(), text = $('#tp-x', m.el).value.trim(); if (!title || !text) return S.toast('Заполните название и текст', 'err'); await S.try(() => S.post('/api/templates', { id: t.id, kind: t.kind, title, text, project_id: $('#tp-g', m.el).checked ? null : P.id })); m.close(); S.cache.tpl = null; draw(); };
      };
      $$('[data-new]').forEach(b => b.onclick = () => edit({ kind: b.dataset.new }));
      $$('[data-ed]').forEach(b => b.onclick = () => edit(tpls.find(t => t.id == b.dataset.ed)));
      $$('[data-dl]').forEach(b => b.onclick = async () => { if (await S.confirm('Удалить шаблон?', { ok: 'Удалить', danger: true })) { await S.del('/api/templates/' + b.dataset.dl); S.cache.tpl = null; draw(); } });
    };
    await draw();
  };
})();
