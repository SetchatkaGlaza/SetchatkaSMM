/* Создание / редактирование поста */
'use strict';
(() => {
  const EMOJI = '😀 😂 😍 🥰 😎 🤩 🤔 😉 🙌 👏 👍 🔥 ✨ ⭐ 🎉 🎁 ❤️ 💜 💙 💚 💛 🧡 ⚡ ✅ ❌ ❗ ❓ 💡 📌 📍 📢 📣 🗓️ ⏰ 🕒 💬 👇 👉 👆 ➡️ 🚀 💪 🙏 🤝 🏆 🎯 📈 📊 💰 🛒 🎂 ☕ 🍰 🍕 🌿 🌸 🌞 🌙 ❄️ 🎄 🎃 💻 📱 📷 🎬 🎵 ✍️ 📚 🔗 🆕 🆓 💯'.split(' ');
  const { esc, ic } = S;

  S.routes.compose = async (v, params) => {
    const P = S.P;
    // ищем сначала внутри экрана: так отложенное автосохранение работает и после ухода с него
    const $ = (s, r) => r ? r.querySelector(s) : (v.querySelector(s) || document.querySelector(s));
    let post = { text: '', text_tg: '', media: [], media_info: [], link: '', poll: null, buttons: [], targets: [], rubric: '', opts: {}, publish_at: null, status: 'draft' };
    const canVK = !!(P.demo || P.vk_user), canTG = !!(P.demo || P.tg), noNets = !canVK && !canTG;
    post.targets = [canVK && 'vk', canTG && 'tg'].filter(Boolean);
    if (!post.targets.length) post.targets = ['vk', 'tg'];
    if (params.id) post = await S.get('/api/posts/' + params.id);
    else if (localStorage['smmDraft' + P.id] && !params.date && !params.tpl) {
      try { const d = JSON.parse(localStorage['smmDraft' + P.id]); if (d.text || d.media.length) { Object.assign(post, d); setTimeout(() => S.toast('Восстановлен несохранённый черновик', 'info'), 300); } } catch (e) { }
    }
    if (params.date) { const [y, m, d] = params.date.split('-').map(Number); post.publish_at = Math.floor(new Date(y, m - 1, d, 19, 0).getTime() / 1000); }
    if (params.text) post.text = params.text;
    const live = ['published', 'partial'].includes(post.status) && post.published.length;
    let when = post.status === 'scheduled' || params.date ? 'time' : (live ? 'live' : (noNets ? 'draft' : 'now'));
    let tab = 'main';
    const [rubrics, tpls, best] = await Promise.all([S.rubrics(), S.templates(), S.get('/api/next_slot?project=' + P.id)]);

    S.top(params.id ? (live ? 'Редактирование опубликованного поста' : 'Редактирование поста') : 'Создать пост', live ? 'Изменится текст в VK и Telegram. Медиа после публикации поменять нельзя — это ограничение соцсетей.' : 'Один пост — сразу в VK и Telegram',
      params.id ? `<button class="btn btn-g btn-s" id="c-dup">${ic('copy')} Дублировать</button>` : `<button class="btn btn-g btn-s" id="c-clear" title="Начать пост заново">${ic('x')} Очистить</button>`);
    if (!params.id) $('#c-clear').onclick = async () => {
      if ((post.text || post.media) && !(await S.confirm('Очистить редактор и начать новый пост?', { ok: 'Очистить', danger: true }))) return;
      S._cInst = (S._cInst || 0) + 1; delete localStorage['smmDraft' + P.id];
      if (location.hash === '#/compose') S.route(); else location.hash = '#/compose';
    };
    if (params.id) $('#c-dup').onclick = async () => { const d = await S.try(() => S.post(`/api/posts/${post.id}/duplicate`)); if (d) { location.hash = '#/compose?id=' + d.id; S.toast('Создана копия-черновик', 'ok'); } };

    v.innerHTML = `${S.demoBanner()}
    <div class="composer">
      <div class="col" style="gap:16px">
        <div class="card cmp-box">
          <div class="cmp-tabs"><button data-tab="main" class="on">Текст поста</button><button data-tab="tg">Отдельно для Telegram <span class="mu2" id="c-tgmark"></span></button><div class="sp"></div></div>
          <div class="tools">
            <button data-w="**" title="Жирный (Telegram). В VK звёздочки уберутся автоматически">${ic('bold')}</button>
            <button data-w="__" title="Курсив (Telegram)">${ic('italic')}</button>
            <button data-w="||" title="Скрытый текст-спойлер (Telegram)">${ic('spoiler')}</button>
            <button data-a="link" title="Ссылка с текстом">${ic('link')}</button>
            <span class="sep"></span>
            <button data-a="emoji" title="Эмодзи">${ic('smile')}</button>
            <button data-a="tags" title="Хештеги">${ic('hash')}</button>
            <button data-a="tpl" title="Вставить шаблон">${ic('file')} <span style="font-weight:700">Шаблон</span></button>
            <span class="sp"></span>
            <button data-a="case" title="Типографика: кавычки «ёлочки», тире, лишние пробелы">Аа</button>
          </div>
          <textarea class="cmp-ta" id="c-text" placeholder="О чём расскажем подписчикам? ✨\n\nПодсказка: **жирный**, __курсив__, ||спойлер|| работают в Telegram, а в VK превращаются в обычный текст."></textarea>
          <div class="cmp-foot"><span class="cnt" id="c-cnt-vk">${S.net('vk', 1)}</span><span class="cnt" id="c-cnt-tg">${S.net('tg', 1)}</span><span class="sp"></span><span id="c-sig" class="mu2"></span></div>
        </div>

        <div class="card col" style="gap:14px">
          <div class="row"><h3>${ic('img')} Медиа</h3><span class="mu2" style="font-size:12px">до 10 файлов · фото, видео, GIF, документы · перетаскивайте, чтобы поменять порядок</span></div>
          <div class="thumbs" id="c-thumbs"></div>
          <label class="drop" id="c-drop"><input type="file" multiple hidden id="c-file" accept="image/*,video/*,.gif,.pdf,.doc,.docx,.xls,.xlsx,.zip">${ic('up')}<span><b>Перетащите файлы сюда</b> или нажмите, чтобы выбрать. Можно вставить картинку через Ctrl+V</span></label>
          ${live ? '<div class="note info">Медиа опубликованного поста изменить нельзя.</div>' : ''}
          <details class="more" ${post.link || post.poll || (post.buttons || []).length ? 'open' : ''}><summary>Ссылка, опрос, кнопки</summary>
            <div class="col" style="margin-top:12px;gap:14px">
              <div class="field"><label>${ic('link')} Ссылка-карточка</label><input class="inp" id="c-link" placeholder="https://setchatkaglaza.site — в VK станет карточкой, в Telegram добавится в конец"></div>
              <div class="field"><label>${ic('poll')} Опрос</label><input class="inp" id="c-pq" placeholder="Вопрос опроса (оставьте пустым, если не нужен)"><div id="c-pa" class="col" style="gap:6px"></div><div class="row"><button class="btn btn-g btn-xs" id="c-pa-add">${ic('plus')} Вариант</button><label class="chk"><input type="checkbox" id="c-pm"><span class="sw"></span>Несколько ответов</label></div></div>
              <div class="field"><label>${ic('btn')} Кнопки-ссылки под постом <span class="pill tg">только Telegram</span></label><div id="c-btns" class="col" style="gap:6px"></div><button class="btn btn-g btn-xs" id="c-btn-add" style="justify-self:start">${ic('plus')} Кнопка</button></div>
            </div>
          </details>
        </div>

        <div class="card col" style="gap:14px">
          <h3>${ic('send')} Куда публикуем</h3>
          <div class="row" id="c-tgts"></div>
          <div class="field"><label>Рубрика <span class="mu2">— для аналитики «какие темы заходят»</span></label><div class="chips" id="c-rub"></div></div>
          <details class="more"><summary>Дополнительные настройки</summary>
            <div class="grid g2" style="margin-top:12px;gap:10px">
              <label class="chk"><input type="checkbox" data-o="silent"><span class="sw"></span>Без звука уведомления</label>
              <label class="chk"><input type="checkbox" data-o="no_signature"><span class="sw"></span>Без подписи проекта</label>
              <label class="chk"><input type="checkbox" data-o="pin"><span class="sw"></span>Закрепить в Telegram</label>
              <label class="chk"><input type="checkbox" data-o="no_preview"><span class="sw"></span>Без превью ссылки (TG)</label>
              <label class="chk"><input type="checkbox" data-o="protect"><span class="sw"></span>Запретить пересылку (TG)</label>
              <label class="chk"><input type="checkbox" data-o="close_comments"><span class="sw"></span>Закрыть комментарии (VK)</label>
              <label class="chk"><input type="checkbox" data-o="signed"><span class="sw"></span>Подпись автора (VK)</label>
            </div>
            <div class="field" style="margin-top:10px"><label>Источник (VK, «copyright»)</label><input class="inp" id="c-copy" placeholder="https://… — необязательно"></div>
            <div class="field" style="margin-top:10px"><label>Заметка для себя</label><input class="inp" id="c-note" placeholder="Видна только в программе"></div>
          </details>
        </div>

        <div class="card col" style="gap:14px" id="c-whenbox">
          <h3>${ic('clock')} Когда</h3>
          <div class="when" id="c-when">
            ${live ? `<button data-w="live" class="on">${ic('check')}Сохранить в сетях</button>` : `
            <button data-w="now">${ic('send')}Сейчас</button>
            <button data-w="time">${ic('cal')}Ко времени</button>
            <button data-w="queue">${ic('queue')}В очередь</button>
            <button data-w="draft">${ic('file')}Черновик</button>`}
          </div>
          <div id="c-whenx"></div>
          <div class="row"><span class="sp"></span>${params.id && !live ? `<button class="btn btn-d btn-s" id="c-del">${ic('trash')} Удалить</button>` : ''}<button class="btn btn-p" id="c-go" style="--bh:50px;padding:0 30px">${ic('send')} Опубликовать</button></div>
        </div>
      </div>

      <div class="pv-sw col" style="gap:14px">
        <div class="row"><h3 style="font-size:14px">Предпросмотр</h3><span class="sp"></span><div class="seg" id="c-pvsw"><button data-pv="both" class="on">Оба</button><button data-pv="vk">VK</button><button data-pv="tg">Telegram</button></div></div>
        <div id="c-pv" class="col" style="gap:14px"></div>
      </div>
    </div>`;

    const ta = $('#c-text');
    const cur = () => tab === 'tg' ? 'text_tg' : 'text';
    ta.value = post.text || '';
    $('#c-link').value = post.link || '';
    $('#c-copy').value = (post.opts || {}).copyright || '';
    $('#c-note').value = post.note || '';
    $$('[data-o]').forEach(c => c.checked = !!(post.opts || {})[c.dataset.o]);
    if (post.poll) { $('#c-pq').value = post.poll.question || ''; $('#c-pm').checked = !!post.poll.multiple; }
    let answers = post.poll ? [...(post.poll.answers || [])] : ['', ''];
    let buttons = [...(post.buttons || [])];
    let media = [...(post.media_info || [])];
    let pvMode = 'both';

    const inst = S._cInst = (S._cInst || 0) + 1;
    const save = S.debounce(() => {
      if (params.id || inst !== S._cInst) return;
      const d = collect(), key = 'smmDraft' + P.id;
      if (d.text.trim() || (d.text_tg || '').trim() || d.media.length || d.poll || d.link) localStorage[key] = JSON.stringify({ ...d, media_info: media });
      else delete localStorage[key];  // пустой черновик не храним
    }, 600);
    const collect = () => ({
      text: post.text, text_tg: post.text_tg, media: media.map(m => m.id), link: $('#c-link').value.trim(),
      poll: $('#c-pq').value.trim() ? { question: $('#c-pq').value.trim(), answers: answers.map(a => a.trim()).filter(Boolean), multiple: $('#c-pm').checked } : null,
      buttons: buttons.filter(b => b.text && b.url), targets: post.targets, rubric: post.rubric, note: $('#c-note').value,
      opts: { ...Object.fromEntries($$('[data-o]').map(c => [c.dataset.o, c.checked])), copyright: $('#c-copy').value.trim() || undefined },
    });

    /* табы */
    $$('[data-tab]').forEach(b => b.onclick = () => {
      post[cur()] = ta.value; tab = b.dataset.tab;
      $$('[data-tab]').forEach(x => x.classList.toggle('on', x === b));
      ta.value = post[cur()] || '';
      ta.placeholder = tab === 'tg' ? 'Оставьте пустым — в Telegram уйдёт основной текст. Заполните, если для Telegram нужен свой вариант.' : 'О чём расскажем подписчикам? ✨';
      update();
      ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length);  // сразу можно печатать
    });
    /* панель инструментов */
    const wrap = (l, r = l) => { const a = ta.selectionStart, b = ta.selectionEnd, s = ta.value; ta.setRangeText(l + (s.slice(a, b) || 'текст') + r, a, b, 'select'); ta.focus(); update(); };
    const insert = t => { ta.setRangeText(t, ta.selectionStart, ta.selectionEnd, 'end'); ta.focus(); update(); };
    const insertWord = t => { const before = ta.value.slice(0, ta.selectionStart), after = ta.value.slice(ta.selectionEnd); insert((before && !/\s$/.test(before) ? ' ' : '') + t + (/^\s/.test(after) ? '' : ' ')); };
    $$('.tools [data-w]').forEach(b => b.onclick = () => wrap(b.dataset.w));
    const pop = (btn, html) => {
      $$('.c-pop').forEach(p => p.remove());
      const r = btn.getBoundingClientRect();
      const p = S.h(`<div class="c-pop card" style="position:fixed;z-index:120;left:${Math.min(r.left, innerWidth - 340)}px;top:${r.bottom + 6}px;width:330px;padding:12px;background:var(--card2);box-shadow:0 20px 50px -10px #000">${html}</div>`);
      document.body.append(p);
      const close = () => { p.remove(); document.removeEventListener('mousedown', out); $('#view').removeEventListener('scroll', close); };
      const out = e => { if (!p.contains(e.target) && !btn.contains(e.target)) close(); };
      setTimeout(() => { document.addEventListener('mousedown', out); $('#view').addEventListener('scroll', close, { passive: true }); }, 0);
      p.addEventListener('keydown', e => {
        if (e.key === 'Escape') { e.preventDefault(); close(); ta.focus(); }
        else if (e.key === 'Enter' && e.target.matches('input') && !e.isComposing) { const b = $('.btn-p', p); if (b) { e.preventDefault(); b.click(); } }
      });
      setTimeout(() => { const i = $('input', p); if (i) i.focus(); }, 30);
      return p;
    };
    $('[data-a=emoji]').onclick = e => { const p = pop(e.currentTarget, `<div style="display:grid;grid-template-columns:repeat(10,1fr);gap:2px;font-size:20px">${EMOJI.map(x => `<button title="Вставить" style="padding:4px;border-radius:6px" onmouseover="this.style.background='rgba(255,255,255,.1)'" onmouseout="this.style.background=''">${x}</button>`).join('')}</div>`); $$('button', p).forEach(b => b.onclick = () => insertWord(b.textContent)); };
    $('[data-a=link]').onclick = e => { const p = pop(e.currentTarget, `<div class="col"><input class="inp" id="lk-t" placeholder="Текст ссылки"><input class="inp" id="lk-u" placeholder="https://…"><button class="btn btn-p btn-s">Вставить</button><div class="hint">В Telegram будет текстом-ссылкой, в VK — «текст (ссылка)».</div></div>`); $('#lk-t', p).value = ta.value.slice(ta.selectionStart, ta.selectionEnd); $('button', p).onclick = () => { let u = $('#lk-u', p).value.trim(); if (u && !/^https?:\/\//i.test(u) && /^[\w.-]+\.[a-zа-яё]{2,}(\/|$)/i.test(u)) u = 'https://' + u; if (!/^https?:\/\/\S+\.\S+/i.test(u)) { $('#lk-u', p).focus(); return S.toast('Введите адрес ссылки, например https://setchatkaglaza.site', 'err'); } insert(`[${$('#lk-t', p).value || u}](${u})`); p.remove(); }; };
    $('[data-a=tags]').onclick = async e => {
      const a = S.cache.tags || (S.cache.tags = await S.get(`/api/analytics?project=${P.id}&days=90&lite=1`));
      const tags = a.by_tag.map(t => t.key);
      const p = pop(e.currentTarget, `<div class="lbl" style="margin-bottom:8px">Ваши лучшие хештеги (по индексу)</div><div class="chips">${a.by_tag.map(t => `<button class="chip" data-t="${esc(t.key)}">#${esc(t.key)} <span class="mu2">${t.idx}</span></button>`).join('') || '<span class="mu2">Пока нет статистики по хештегам</span>'}</div>${post.rubric ? `<div class="lbl" style="margin:12px 0 8px">Из рубрики</div><button class="chip" data-t="${esc(post.rubric.toLowerCase().replace(/\s+/g, '_'))}">#${esc(post.rubric.toLowerCase().replace(/\s+/g, '_'))}</button>` : ''}`);
      $$('[data-t]', p).forEach(b => b.onclick = () => insert((/\s$|^$/.test(ta.value.slice(0, ta.selectionStart)) ? '' : ' ') + '#' + b.dataset.t + ' '));
      void tags;
    };
    $('[data-a=tpl]').onclick = e => { const pt = tpls.filter(t => t.kind === 'post'); const p = pop(e.currentTarget, pt.length ? `<div class="col" style="gap:6px">${pt.map(t => `<button class="btn btn-g btn-s" style="justify-content:flex-start" data-id="${t.id}">${ic('file')} ${esc(t.title)}</button>`).join('')}</div>` : `<div class="mu" style="font-size:13px">Шаблонов постов пока нет. <a href="#/templates" class="gt">Создать</a></div>`); $$('[data-id]', p).forEach(b => b.onclick = () => { insert(pt.find(t => t.id == b.dataset.id).text); p.remove(); }); };
    $('[data-a=case]').onclick = () => {
      ta.value = ta.value.replace(/(^|[\s(])"(?=\S)/g, '$1«').replace(/"/g, '»').replace(/ - /g, ' — ').replace(/ {2,}/g, ' ').replace(/\n{3,}/g, '\n\n').replace(/ +\n/g, '\n');
      update(); S.toast('Типографика применена: «ёлочки», тире, лишние пробелы', 'ok');
    };

    /* медиа */
    const renderThumbs = () => {
      $('#c-thumbs').innerHTML = media.map((m, i) => {
        const im = (m.mime || '').startsWith('image/'), vd = (m.mime || '').startsWith('video/');
        return `<div class="thumb ${im || vd ? '' : 'doc'}" draggable="${!live}" data-i="${i}">${im ? `<img src="/api/media/${m.id}" alt="">` : vd ? `<video src="/api/media/${m.id}" muted></video>` : `${ic('file')}<span>${esc(S.clip(m.name, 28))}</span>`}${live ? '' : `<button class="x" data-rm="${i}" title="Убрать">${ic('x')}</button>`}<span class="n">${i + 1}</span></div>`;
      }).join('');
      $('#c-drop').hidden = live || media.length >= 10;
      $$('[data-rm]').forEach(b => b.onclick = e => { e.stopPropagation(); media.splice(+b.dataset.rm, 1); renderThumbs(); update(); });
      let from = null;
      $$('.thumb').forEach(t => {
        t.ondragstart = () => { from = +t.dataset.i; t.style.opacity = .4; };
        t.ondragend = () => { t.style.opacity = ''; };
        t.ondragover = e => e.preventDefault();
        t.ondrop = e => { e.preventDefault(); e.stopPropagation(); const to = +t.dataset.i; if (from === null || from === to) return; const [x] = media.splice(from, 1); media.splice(to, 0, x); from = null; renderThumbs(); update(); };
      });
    };
    const upload = async files => {
      for (const f of [...files].slice(0, 10 - media.length)) {
        if (f.size > 200 * 1024 * 1024) { S.toast(`${f.name}: больше 200 МБ`, 'err'); continue; }
        const ph = S.h(`<div class="thumb doc"><span class="btn busy btn-i" style="background:none"></span></div>`); $('#c-thumbs').append(ph);
        try {
          const m = await S.api('POST', '/api/upload?project=' + P.id, f, { headers: { 'X-Filename': encodeURIComponent(f.name || 'image.png'), 'Content-Type': f.type || 'application/octet-stream' } });
          media.push(m);
        } catch (e) { S.toast(e.message, 'err'); }
        ph.remove();
      }
      renderThumbs(); update();
    };
    $('#c-file').onchange = e => { upload(e.target.files); e.target.value = ''; };
    const drop = $('#c-drop');
    ['dragenter', 'dragover'].forEach(t => v.addEventListener(t, e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('over'); } }));
    v.addEventListener('dragleave', e => { if (!v.contains(e.relatedTarget)) drop.classList.remove('over'); });
    v.addEventListener('drop', e => { if (e.dataTransfer && e.dataTransfer.files.length) { e.preventDefault(); drop.classList.remove('over'); if (!live) upload(e.dataTransfer.files); } });
    ta.addEventListener('paste', e => { const fs = [...(e.clipboardData || {}).files || []]; if (fs.length && !live) { e.preventDefault(); upload(fs); } });

    /* опрос, кнопки */
    const renderPoll = () => {
      $('#c-pa').innerHTML = answers.map((a, i) => `<div class="row" style="flex-wrap:nowrap"><input class="inp" data-pa="${i}" placeholder="Вариант ${i + 1}" value="${esc(a)}" maxlength="100">${answers.length > 2 ? `<button class="btn btn-g btn-i btn-s" data-parm="${i}" title="Убрать вариант">${ic('x')}</button>` : ''}</div>`).join('');
      $$('[data-pa]').forEach(x => { x.oninput = () => { answers[+x.dataset.pa] = x.value; update(); }; x.onkeydown = e => { if (e.key !== 'Enter' || e.isComposing) return; e.preventDefault(); const i = +x.dataset.pa; if (i === answers.length - 1) addAnswer(); else $(`[data-pa="${i + 1}"]`).focus(); }; });
      $('#c-pa-add').disabled = answers.length >= 10;
      $$('[data-parm]').forEach(x => x.onclick = () => { answers.splice(+x.dataset.parm, 1); renderPoll(); update(); });
    };
    const addAnswer = () => { if (answers.length >= 10) return S.toast('Максимум 10 вариантов', 'err'); answers.push(''); renderPoll(); $(`[data-pa="${answers.length - 1}"]`).focus(); };
    $('#c-pa-add').onclick = addAnswer;
    $('#c-pq').addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); $('[data-pa="0"]').focus(); } });
    const renderBtns = () => {
      $('#c-btns').innerHTML = buttons.map((b, i) => `<div class="row" style="flex-wrap:nowrap"><input class="inp" data-bt="${i}" placeholder="Текст кнопки" value="${esc(b.text)}" style="flex:1"><input class="inp" data-bu="${i}" placeholder="https://…" value="${esc(b.url)}" style="flex:1.4"><button class="btn btn-g btn-i btn-s" data-brm="${i}" title="Убрать кнопку">${ic('x')}</button></div>`).join('');
      $$('[data-bt]').forEach(x => x.oninput = () => { buttons[+x.dataset.bt].text = x.value; update(); });
      $$('[data-bu]').forEach(x => x.oninput = () => { buttons[+x.dataset.bu].url = x.value; update(); });
      $$('[data-brm]').forEach(x => x.onclick = () => { buttons.splice(+x.dataset.brm, 1); renderBtns(); update(); });
      $$('[data-bt]').forEach(x => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); $(`[data-bu="${x.dataset.bt}"]`).focus(); } });
      $$('[data-bu]').forEach(x => x.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); x.blur(); } });
      $('#c-btn-add').disabled = buttons.length >= 8;
    };
    $('#c-btn-add').onclick = () => { if (buttons.length < 8) { buttons.push({ text: '', url: '' }); renderBtns(); $(`[data-bt="${buttons.length - 1}"]`).focus(); } };

    /* цели */
    const renderTargets = () => {
      const t = (n, ok, title, sub) => `<label class="tgt ${ok && post.targets.includes(n) ? 'on' : ''} ${ok ? '' : 'dis'}" data-n="${n}">${S.net(n)}<div><b>${esc(title)}</b><small>${esc(sub)}</small></div><span class="ck"></span></label>`;
      $('#c-tgts').innerHTML = t('vk', canVK, P.vk_group_name || 'ВКонтакте', canVK ? 'стена сообщества' : (P.vk_group || P.vk_group_id ? 'нужен ключ пользователя' : 'не подключено')) + t('tg', canTG, P.tg_channel_title || 'Telegram', canTG ? (P.tg_username ? '@' + P.tg_username : 'канал') : 'не подключено');
      if (!canVK && (P.vk_group || P.vk_group_id)) $('#c-tgts').insertAdjacentHTML('beforeend', `<div class="note" style="flex:1 1 100%;display:flex;gap:10px;align-items:center;flex-wrap:wrap">${ic('info')}<span style="flex:1;min-width:200px">Для публикации в VK нужен ключ пользователя. Пока его нет, текст можно скопировать и вставить в группу вручную.</span><button class="btn btn-g btn-s" id="c-vkcopy">Скопировать для VK</button><a class="btn btn-g btn-s" href="#/settings">Получить ключ</a></div>`);
      const vc = $('#c-vkcopy');
      if (vc) vc.onclick = async () => {
        const t = fullText('vk').replace(/\*\*(.+?)\*\*/gs, '$1').replace(/__(.+?)__/gs, '$1').replace(/\|\|(.+?)\|\|/gs, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)');
        if (!t.trim()) return S.toast('Сначала напишите текст', 'err');
        let ok = false;
        try { await navigator.clipboard.writeText(t); ok = true; } catch (e) {
          const tmp = document.createElement('textarea'); tmp.value = t; tmp.setAttribute('readonly', ''); tmp.style.cssText = 'position:fixed;left:-9999px;top:0';
          document.body.appendChild(tmp); tmp.select();
          try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
          tmp.remove();
        }
        S.toast(ok ? 'Текст для VK скопирован — вставьте его в группу' : 'Не удалось скопировать — выделите текст в предпросмотре VK вручную', ok ? 'info' : 'err');
      };
      if (noNets && !vc) $('#c-tgts').insertAdjacentHTML('beforeend', `<div class="note warn" style="flex:1 1 100%;display:flex;gap:10px;align-items:center">${ic('info')}<span style="flex:1">Группы ещё не подключены. Пост можно написать и сохранить черновиком, а опубликовать — после подключения.</span><a class="btn btn-g btn-xs" href="#/settings">Подключить</a></div>`);
      $$('.tgt').forEach(l => l.onclick = e => {
        e.preventDefault();
        if (l.classList.contains('dis')) { S.toast(l.dataset.n === 'vk' ? 'VK не готов к публикации — откройте «Подключения»' : 'Telegram не подключён — откройте «Подключения»', 'err'); return; }
        if (live) return;
        const n = l.dataset.n; post.targets = post.targets.includes(n) ? post.targets.filter(x => x !== n) : [...post.targets, n];
        renderTargets(); update();
      });
    };
    const renderRub = () => {
      $('#c-rub').innerHTML = rubrics.map(r => `<button class="chip ${post.rubric === r.name ? 'on' : ''}" style="--c:${r.color}" data-r="${esc(r.name)}"><i></i>${esc(r.name)}</button>`).join('') + `<a class="chip" href="#/templates">${ic('plus')} рубрики</a>`;
      $$('#c-rub [data-r]').forEach(b => b.onclick = () => { post.rubric = post.rubric === b.dataset.r ? '' : b.dataset.r; renderRub(); save(); });
    };

    /* когда */
    const renderWhen = () => {
      $$('#c-when button').forEach(b => b.classList.toggle('on', b.dataset.w === when));
      const x = $('#c-whenx'), go = $('#c-go');
      const label = { now: `${ic('send')} Опубликовать сейчас`, time: `${ic('clock')} Запланировать`, queue: `${ic('queue')} Поставить в очередь`, draft: `${ic('file')} Сохранить черновик`, live: `${ic('check')} Сохранить изменения` }[when];
      go.innerHTML = label;
      if (when === 'time') {
        const ts = post.publish_at && post.publish_at > Date.now() / 1000 ? post.publish_at : best.ts;
        x.innerHTML = `<div class="row"><input type="datetime-local" class="inp" id="c-dt" style="max-width:250px" value="${S.dtLocal(ts)}"><button class="btn btn-g btn-xs" data-q="3600">+1 час</button><button class="btn btn-g btn-xs" data-q="tomorrow">Завтра 10:00</button></div>
        ${best.best.length ? `<div class="row" style="margin-top:10px"><span class="hint">${ic('spark')} Лучшее время по вашей статистике:</span>${best.best.map(b => `<button class="chip" data-best="${b.day},${b.hour}">${b.label} <span class="mu2">${b.idx}</span></button>`).join('')}</div>` : ''}
        ${post.targets.includes('vk') && P.settings.vk_native_schedule ? `<div class="note info" style="margin-top:10px">${ic('info')} VK-часть сразу попадёт в <b>отложенные записи VK</b> и выйдет даже при выключенном компьютере. Telegram-часть отправит программа — компьютер в это время должен быть включён.</div>` : (post.targets.length ? `<div class="hint" style="margin-top:8px">Программа опубликует пост в указанное время — компьютер должен быть включён.</div>` : '')}`;
        $$('[data-q]', x).forEach(b => b.onclick = () => { const cur = S.fromLocal($('#c-dt').value) || Date.now() / 1000; let t; if (b.dataset.q === 'tomorrow') { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); t = d.getTime() / 1000; } else t = cur + 3600; $('#c-dt').value = S.dtLocal(t); });
        $$('[data-best]', x).forEach(b => b.onclick = () => { const [wd, hr] = b.dataset.best.split(',').map(Number); const d = new Date(); d.setHours(hr, 0, 0, 0); const curWd = (d.getDay() + 6) % 7; let add = (wd - curWd + 7) % 7; if (add === 0 && d.getTime() < Date.now() + 300000) add = 7; d.setDate(d.getDate() + add); $('#c-dt').value = S.dtLocal(d.getTime() / 1000); });
      } else if (when === 'queue') {
        x.innerHTML = `<div class="hint">Пост встанет в ближайший свободный слот очереди: <b style="color:var(--tx)">${S.dtRel(best.ts)}</b>. Слоты (${(P.settings.slots || []).join(', ')}) настраиваются в «Автоматизации».</div>`;
      } else if (when === 'now') {
        { const tg = post.targets.filter(n => n === 'vk' ? canVK : canTG); x.innerHTML = tg.length ? `<div class="hint">Пост уйдёт сразу: ${tg.map(S.netName).join(' + ')}.</div>` : ''; }
      } else if (when === 'live') {
        x.innerHTML = `<div class="hint">Опубликовано: ${post.published.map(t => `<a href="${esc(t.url)}" target="_blank" class="gt">${S.netName(t.net)}</a>`).join(', ')}. Изменения текста применятся в обеих сетях.</div>`;
      } else x.innerHTML = `<div class="hint">Черновик сохранится в «Идеях и черновиках».</div>`;
    };
    $$('#c-when button').forEach(b => { if (noNets && b.dataset.w !== 'draft') b.classList.add('dis'); b.onclick = () => { if (b.classList.contains('dis')) return S.toast('Сначала подключите VK или Telegram в разделе «Подключения»', 'err'); when = b.dataset.w; renderWhen(); }; });

    /* предпросмотр */
    const render = (text, net) => {
      let t = esc(text);
      if (net === 'tg') {
        t = t.replace(/\*\*(.+?)\*\*/gs, '<b>$1</b>').replace(/__(.+?)__/gs, '<i>$1</i>').replace(/\|\|(.+?)\|\|/gs, '<span style="background:#4a5a6a;color:transparent;border-radius:3px" title="спойлер">$1</span>').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a>$1</a>');
      } else {
        t = t.replace(/\*\*(.+?)\*\*/gs, '$1').replace(/__(.+?)__/gs, '$1').replace(/\|\|(.+?)\|\|/gs, '$1').replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '$1 ($2)');
      }
      return t.replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a>$2</a>').replace(/(^|\s)(#[\wа-яё]+)/gi, '$1<a>$2</a>');
    };
    const mediaHtml = () => {
      if (!media.length) return '';
      const n = media.length, cls = n === 1 ? 'n1' : n === 2 ? 'n2' : n === 3 ? 'n3' : n === 4 ? 'n4' : 'nm';
      return `<div class="pv-media ${cls}">${media.slice(0, 6).map(m => (m.mime || '').startsWith('image/') ? `<img src="/api/media/${m.id}" alt="">` : (m.mime || '').startsWith('video/') ? `<video src="/api/media/${m.id}" muted></video>` : `<div class="ph" style="display:grid;place-items:center;font-size:12px;color:#aaa;aspect-ratio:3">📎 ${esc(m.name)}</div>`).join('')}</div>`;
    };
    const fullText = net => {
      let t = (net === 'tg' && (post.text_tg || '').trim()) ? post.text_tg : post.text || '';
      const sig = (P.signature || '').trim();
      if (sig && !$('[data-o=no_signature]').checked && P.settings['signature_' + net] !== false) t = t.replace(/\s+$/, '') + '\n\n' + sig;
      const link = $('#c-link').value.trim();
      if (link && net === 'tg' && !t.includes(link)) t = t.replace(/\s+$/, '') + '\n\n' + link;
      return t;
    };
    const update = () => {
      post[cur()] = ta.value;
      $('#c-tgmark').textContent = (post.text_tg || '').trim() ? '● свой текст' : '';
      const vkT = fullText('vk'), tgT = fullText('tg');
      const tgPlain = tgT.replace(/\*\*|__|\|\|/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
      const tgLim = media.length ? 1024 : 4096;
      $('#c-cnt-vk').innerHTML = `${S.net('vk', 1)} <b>${vkT.length}</b>/16 384`;
      $('#c-cnt-vk').className = 'cnt' + (vkT.length > 16384 ? ' over' : '');
      $('#c-cnt-tg').innerHTML = `${S.net('tg', 1)} <b>${tgPlain.length}</b>/${tgLim === 1024 ? '1 024' : '4 096'}${media.length && tgPlain.length > 1024 ? ' <span class="warn" title="Подпись к медиа в Telegram — до 1024 символов. Программа отправит медиа, а текст — следующим сообщением.">· уйдёт двумя сообщениями</span>' : ''}`;
      $('#c-cnt-tg').className = 'cnt' + (tgPlain.length > 4096 ? ' over' : '');
      $('#c-sig').textContent = P.signature && !$('[data-o=no_signature]').checked ? '+ подпись проекта' : '';
      const poll = $('#c-pq').value.trim() ? `<div class="pv-poll"><b>${esc($('#c-pq').value)}</b>${answers.filter(a => a.trim()).map(a => `<div>${esc(a)}</div>`).join('')}</div>` : '';
      const link = $('#c-link').value.trim();
      const nm = P.vk_group_name || P.name, tn = P.tg_channel_title || P.name;
      const now = new Date(), tt = `${S.pad(now.getHours())}:${S.pad(now.getMinutes())}`;
      const vkCard = `<div><div class="lbl" style="margin-bottom:6px">${S.net('vk', 1)} ВКонтакте</div><div class="pv pv-vk"><div class="hd"><div class="pv-av">${P.vk_group_photo ? `<img src="${esc(P.vk_group_photo)}" alt="">` : esc(S.initials(nm))}</div><div><b>${esc(nm)}</b><small>только что</small></div></div><div class="tx">${render(vkT, 'vk') || '<span style="color:#666">Текст поста…</span>'}</div>${mediaHtml()}${link ? `<div style="margin-top:10px;border:1px solid #333;border-radius:10px;padding:10px 12px;color:#aaa;font-size:12.5px">🔗 ${esc(link.replace(/^https?:\/\//, '').split('/')[0])}</div>` : ''}${poll}<div class="act"><span>♡ 0</span><span>💬 0</span><span>↗ 0</span><span style="margin-left:auto;background:none">👁 0</span></div></div></div>`;
      const tgCard = `<div><div class="lbl" style="margin-bottom:6px">${S.net('tg', 1)} Telegram</div><div class="pv pv-tg"><div class="msg">${media.length ? mediaHtml() : ''}<div class="ch">${esc(tn)}</div><div class="tx">${render(media.length && tgPlain.length > 1024 ? '' : tgT, 'tg') || (media.length && tgPlain.length > 1024 ? '' : '<span style="color:#567">Текст поста…</span>')}</div><div class="meta">👁 1 · ${tt}</div>${P.tg_chat_id || P.demo ? '<div class="com">💬 Оставить комментарий</div>' : ''}</div>${media.length && tgPlain.length > 1024 ? `<div class="msg" style="margin-top:6px"><div class="tx">${render(tgT, 'tg')}</div><div class="meta">${tt}</div></div>` : ''}${buttons.filter(b => b.text).length ? `<div class="kb">${buttons.filter(b => b.text).map(b => `<span>${esc(b.text)} ↗</span>`).join('')}</div>` : ''}${poll ? `<div class="msg" style="margin-top:6px;padding:4px 0">${poll.replace('pv-poll', 'pv-poll" style="margin:0 8px;background:none')}</div>` : ''}</div></div>`;
      $('#c-pv').innerHTML = (pvMode !== 'tg' && post.targets.includes('vk') ? vkCard : '') + (pvMode !== 'vk' && post.targets.includes('tg') ? tgCard : '') || '<div class="card empty">Выберите, куда публиковать</div>';
      renderWhen();
      save();
    };
    $$('#c-pvsw button').forEach(b => b.onclick = () => { pvMode = b.dataset.pv; $$('#c-pvsw button').forEach(x => x.classList.toggle('on', x === b)); update(); });
    ta.oninput = update;
    ['#c-link', '#c-pq', '#c-copy', '#c-note'].forEach(s => $(s).oninput = update);
    $$('[data-o]').forEach(c => c.onchange = update);
    ta.onkeydown = e => { if ((e.ctrlKey || e.metaKey) && e.key === 'b') { e.preventDefault(); wrap('**'); } if ((e.ctrlKey || e.metaKey) && e.key === 'i') { e.preventDefault(); wrap('__'); } if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') $('#c-go').click(); };

    /* отправка */
    $('#c-go').onclick = e => S.busy(e.currentTarget, async () => {
      post[cur()] = ta.value;
      const body = collect();
      if (!body.text.trim() && !body.media.length && !body.poll) return S.toast('Пост пустой: добавьте текст или медиа', 'err');
      if (body.poll && body.poll.answers.length < 2) return S.toast('В опросе нужно минимум 2 варианта', 'err');
      if (when !== 'draft') body.targets = body.targets.filter(n => n === 'vk' ? canVK : canTG);
      if (when !== 'draft' && !body.targets.length) return S.toast(noNets ? 'Сначала подключите VK или Telegram в разделе «Подключения»' : 'Отметьте, куда публиковать', 'err');
      let action = when;
      if (when === 'time') { body.publish_at = S.fromLocal($('#c-dt').value); if (!body.publish_at || body.publish_at < Date.now() / 1000) return S.toast('Время публикации уже прошло', 'err'); action = 'schedule'; }
      if (when === 'live') action = 'edit_live';
      if (when === 'now' && !P.demo && !(await S.confirm(`Опубликовать сейчас в ${body.targets.map(S.netName).join(' и ')}?`, { ok: 'Опубликовать' }))) return;
      const r = params.id ? await S.try(() => S.put('/api/posts/' + post.id, { ...body, action })) : await S.try(() => S.post('/api/posts', { ...body, project: P.id, action }));
      if (!r) return;
      S._cInst++; delete localStorage['smmDraft' + P.id];
      const res = r.result || {};
      if (res.errors && Object.keys(res.errors).length) {
        S.toast('Не всё получилось: ' + Object.entries(res.errors).map(([k, v]) => `${k.toUpperCase()}: ${v}`).join(' · '), 'err');
        location.hash = '#/compose?id=' + r.post.id; return;
      }
      const msg = { now: 'Опубликовано! 🎉', schedule: `Запланировано: ${S.dtRel(r.post.publish_at)}`, queue: `В очереди: ${S.dtRel(r.post.publish_at)}`, draft: 'Черновик сохранён', edit_live: 'Изменения сохранены в сетях' }[action];
      S.toast(msg, 'ok');
      location.hash = action === 'now' || action === 'edit_live' ? '#/posts' : action === 'draft' ? '#/ideas' : '#/calendar';
    });
    if ($('#c-del')) $('#c-del').onclick = async () => { if (await S.confirm(post.status === 'scheduled' ? 'Удалить запланированный пост? Отложенная запись в VK тоже удалится.' : 'Удалить пост?', { ok: 'Удалить', danger: true })) { await S.try(() => S.del('/api/posts/' + post.id), 'Удалено'); history.back(); } };

    if (live) { $('#c-drop').hidden = true; $$('#c-tgts .tgt').forEach(t => t.style.pointerEvents = 'none'); }
    renderThumbs(); renderPoll(); renderBtns(); renderTargets(); renderRub(); update();
    ta.focus();
    S.cleanup = () => { $$('.c-pop').forEach(p => p.remove()); save.flush(); };
  };
})();
