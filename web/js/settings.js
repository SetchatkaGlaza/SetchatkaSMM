/* Подключения и настройки программы */
'use strict';
S.routes.settings = async (v) => {
  const { esc, ic } = S;
  const P = S.P;
  S.top('Подключения и настройки', P ? esc(P.name) : '');
  if (!P) { v.innerHTML = `<div class="card empty">${ic('users')}<b>Сначала создайте проект</b><button class="btn btn-p" onclick="S.newProject()">${ic('plus')} Создать проект</button></div>`; return; }
  const auth = await S.get('/api/vk/auth_url');
  const ok = (b, t) => `<span class="pill ${b ? 'ok' : ''}">${b ? ic('check') : ''}${t}</span>`;
  v.innerHTML = `${P.demo ? `<div class="demo-banner">${ic('info')}<span style="flex:1">Демо-проект нельзя подключить к реальным группам. <b>Создайте свой проект</b> — для себя или для клиента — и подключите группы в нём.</span><button class="btn btn-p btn-s" onclick="S.newProject()">${ic('plus')} Создать проект</button></div>` : ''}
  <div class="grid g2" style="align-items:start">
    <div class="col" style="gap:16px">
      <div class="card col" style="gap:14px" id="st-vk">
        <div class="row">${S.net('vk')}<h3 style="font-size:16px">ВКонтакте</h3><span class="sp"></span>${P.vk_group_name ? `<b>${esc(P.vk_group_name)}</b>` : '<span class="mu2">не подключено</span>'}</div>
        <div class="row">${ok(P.vk_group, 'Ключ сообщества' + (P.vk_group_mask ? ' · ' + P.vk_group_mask : ''))}${ok(P.vk_user, 'Ключ пользователя' + (P.vk_user_mask ? ' · ' + P.vk_user_mask : ''))}${P.live.vk ? ok(true, 'Long Poll онлайн') : ''}</div>
        ${P.live.vk_err && !P.live.vk ? `<div class="note bad">${esc(P.live.vk_err)}</div>` : ''}
        <div class="note info"><b>Зачем два ключа.</b> VK разрешает публиковать на стене <b>только</b> по ключу пользователя-администратора, а ключ сообщества даёт личку, ответы на комментарии и мгновенные уведомления. С обоими ключами работает всё.</div>

        <details class="more" ${P.vk_group ? '' : 'open'}><summary>Шаг 1. Ключ сообщества — личка, комментарии, уведомления</summary>
          <ol class="steps" style="margin-top:14px">
            <li>Откройте свою группу → <b>Управление</b> → <b>Дополнительно</b> → <b>Работа с API</b>.</li>
            <li>Нажмите <b>«Создать ключ»</b> и отметьте всё: <i>управление сообществом, сообщения сообщества, фотографии, документы, истории, виджеты</i>. Подтвердите по SMS.</li>
            <li>Скопируйте ключ (длинная строка, начинается с <span class="code">vk1.a.</span>) и вставьте ниже.</li>
            <li>В <b>Управление → Сообщения</b> включите «Сообщения сообщества», иначе личка не придёт. Long Poll программа включит сама.</li>
          </ol>
          <div class="field" style="margin-top:12px"><input class="inp" id="vk-gt" placeholder="Ключ сообщества: vk1.a.…" autocomplete="off"></div>
        </details>

        <details class="more" ${P.vk_user ? '' : 'open'}><summary>Шаг 2. Ключ пользователя — публикация постов и статистика</summary>
          <ol class="steps" style="margin-top:14px">
            <li>Нажмите <b>«Способ 1»</b>. Откроется официальная страница входа VK. Разрешите доступ.</li>
            <li>Появится страница с текстом «Пожалуйста, не копируйте данные из адресной строки…». Это нормально: <b>скопируйте адрес этой страницы целиком</b> (в нём есть <span class="code">access_token=</span>) и вставьте в поле ниже.</li>
            <li>Нажмите «Проверить и сохранить»: программа проверит, какие права дал VK.</li>
          </ol>
          <div class="vk-ways">${(auth.apps || [{ url: auth.url, name: 'VK', note: '' }]).map((a, i) => `<a class="btn ${i ? 'btn-g' : 'btn-p'} btn-s" href="${esc(a.url)}" target="_blank" rel="noopener" title="${esc(a.name)} — ${esc(a.note)}">${ic('ext')} Способ ${i + 1} · ${esc(a.name)}</a>`).join('')}</div>
          <div class="hint" style="margin-top:8px">Если VK пишет <b>«Сервис заблокирован»</b> или программа скажет, что прав не хватает, попробуйте следующий способ. Kate Mobile, через который это работало раньше, VK отключил в сентябре 2026.</div>
          <div class="note" style="margin-top:12px">${ic('warn')} <b>Честно о безопасности.</b> Вход идёт через приложения самого VK: ключ возвращается на страницу VK (oauth.vk.com/blank.html), посторонние его не получают. Он хранится <b>только на этом компьютере</b>, в файле <span class="code">data/smm.db</span>, и отправляется только в VK. Никому не передавайте ни ключ, ни этот файл. Отозвать ключ: VK → Настройки → Безопасность → «Завершить все сеансы». Формально правила VK не разрешают входить в сторонние программы через чужие приложения; это распространённая практика, но решение за вами.</div>
          <details class="more" style="margin-top:12px"><summary>Если ни один способ не сработал</summary>
            <div class="hint" style="margin-top:10px;line-height:1.6">
              <b>Официальный путь.</b> Создать своё приложение в кабинете VK ID для бизнеса (id.vk.com), подтвердить аккаунт (нужен статус ИП, юрлица или самозанятого) и попросить у поддержки VK право «стена» по адресу <span class="code">devsupport@corp.vk.com</span>. VK выдаёт его не всем и не сразу. Полученный ключ вставляется в это же поле.<br><br>
              <b>Пока ключа нет</b>, программа всё равно работает: публикует в Telegram, собирает личку и комментарии VK по ключу сообщества (шаг 1), а пост для VK можно скопировать кнопкой в редакторе и опубликовать вручную.
            </div>
          </details>
          <div class="field" style="margin-top:12px"><input class="inp" id="vk-ut" placeholder="Вставьте адрес страницы или сам ключ" autocomplete="off"></div>
          <div class="field"><label>Группа (ссылка или короткое имя)</label><input class="inp" id="vk-ref" placeholder="https://vk.com/setchatka_glaza" value="${esc(P.vk_screen ? 'https://vk.com/' + P.vk_screen : '')}"></div>
        </details>
        <div class="row"><button class="btn btn-p" id="vk-save" ${P.demo ? 'disabled' : ''}>${ic('check')} Проверить и сохранить</button><span class="sp"></span>${P.vk_user ? `<button class="btn btn-g btn-s" data-vclear="user">Убрать ключ пользователя</button>` : ''}${P.vk_group || P.vk_user ? `<button class="btn btn-d btn-s" data-vclear="all">Отключить VK</button>` : ''}</div>
      </div>

      <div class="card col" style="gap:14px" id="st-tg">
        <div class="row">${S.net('tg')}<h3 style="font-size:16px">Telegram</h3><span class="sp"></span>${P.tg_channel_title ? `<b>${esc(P.tg_channel_title)}</b>` : '<span class="mu2">не подключено</span>'}</div>
        <div class="row">${ok(P.tg, 'Бот' + (P.tg_bot_name ? ' @' + esc(P.tg_bot_name) : ''))}${ok(P.tg_username, P.tg_username ? 'Публичный канал — просмотры доступны' : 'Просмотры: нужен @username канала')}${ok(P.tg_chat_id, P.tg_chat_id ? 'Чат комментариев найден' : 'Чат комментариев не привязан')}${P.live.tg ? ok(true, 'онлайн') : ''}</div>
        ${P.live.tg_err && !P.live.tg ? `<div class="note bad">${esc(P.live.tg_err)}</div>` : ''}
        <details class="more" ${P.tg ? '' : 'open'}><summary>Как подключить (3 минуты)</summary>
          <ol class="steps" style="margin-top:14px">
            <li>Напишите <a class="gt" href="https://t.me/BotFather" target="_blank">@BotFather</a> → <span class="code">/newbot</span> → придумайте имя. Он пришлёт <b>токен</b> вида <span class="code">123456:AAH…</span>.</li>
            <li>Канал → Управление → <b>Администраторы</b> → добавьте бота с правами «Публикация», «Редактирование» и «Удаление сообщений».</li>
            <li>Для комментариев: Канал → Управление → <b>Обсуждение</b> → выберите или создайте группу. Затем добавьте бота <b>администратором этой группы</b> и ещё раз нажмите «Проверить и сохранить»: программа запоминает группу в момент сохранения.</li>
            <li>Вставьте токен и @username канала ниже. Если у канала нет @username, вставьте его числовой ID (-100…): публиковать можно, но просмотры собрать не получится.</li>
            <li>Личные сообщения боту тоже придут во «Входящие»: можно указать бота в описании канала как «связь с админом».</li>
          </ol>
        </details>
        <div class="grid g2"><div class="field"><label>Токен бота</label><input class="inp" id="tg-tok" placeholder="${P.tg ? 'сохранён: ' + esc(P.tg_mask) : '123456789:AAH…'}" autocomplete="off"></div><div class="field"><label>Канал</label><input class="inp" id="tg-ch" placeholder="@setchatka_glaza" value="${esc(P.tg_channel || '')}"></div></div>
        <div class="row"><button class="btn btn-p" id="tg-save" ${P.demo ? 'disabled' : ''}>${ic('check')} Проверить и сохранить</button><span class="sp"></span>${P.tg ? `<button class="btn btn-d btn-s" id="tg-clear">Отключить Telegram</button>` : ''}</div>
      </div>
    </div>

    <div class="col" style="gap:16px">
      <div class="card col" style="gap:12px"><h3>${ic('users')} Проект</h3>
        <div class="row" style="flex-wrap:nowrap"><input type="color" id="pr-color" value="${P.color}" style="width:44px;height:44px;border:0;background:none;padding:0;cursor:pointer"><input class="inp" id="pr-name" value="${esc(P.name)}" maxlength="60"><button class="btn btn-g btn-s" id="pr-save">${ic('check')}</button></div>
        <div class="row"><button class="btn btn-g btn-s" id="pr-sync" ${P.demo ? 'disabled' : ''}>${ic('refresh')} Загрузить всю историю заново</button><span class="sp"></span><button class="btn btn-d btn-s" id="pr-del">${ic('trash')} Удалить проект</button></div>
        <div class="hint">Удаление стирает проект только из программы — в VK и Telegram ничего не удаляется.</div>
      </div>
      <div class="card col" style="gap:12px"><h3>${ic('gear')} Программа</h3>
        <div class="row"><span style="flex:1">Обновлять статистику каждые</span><select class="inp" id="ap-sync" style="width:auto">${[5, 15, 30, 60, 180].map(m => `<option value="${m}" ${S.st.sync_minutes == m ? 'selected' : ''}>${m < 60 ? m + ' мин' : m / 60 + ' ч'}</option>`).join('')}</select></div>
        <label class="chk"><input type="checkbox" id="ap-auto" ${S.st.autostart.on ? 'checked' : ''} ${S.st.autostart.supported ? '' : 'disabled'}><span class="sw"></span><span>Запускать вместе с Windows <span class="hint" style="display:block">${S.st.autostart.supported ? 'Программа будет тихо работать в фоне — отложенные посты и автоответы не пропустятся' : 'Доступно в Windows'}</span></span></label>
        <label class="chk"><input type="checkbox" id="ap-sound" ${localStorage.smmSound !== '0' ? 'checked' : ''}><span class="sw"></span>Звук при новом сообщении</label>
        <div class="row"><span style="flex:1">PIN-код на вход <span class="hint" style="display:block">Если компьютером пользуются другие люди</span></span>${S.st.pin ? `<button class="btn btn-g btn-s" id="ap-lock">${ic('lock')} Заблокировать</button><button class="btn btn-g btn-s" id="ap-pin-off">Снять PIN</button>` : `<input class="inp" id="ap-pin" placeholder="4–8 цифр" maxlength="8" inputmode="numeric" style="width:120px"><button class="btn btn-g btn-s" id="ap-pin-set" title="Установить PIN">${ic('lock')}</button>`}</div>
      </div>
      <div class="card col" style="gap:12px"><h3>${ic('shield')} Резервная копия</h3><div class="hint" style="margin-top:-6px">Все проекты, посты, статистика и ключи — в одном файле. Храните копию в надёжном месте: в ней ваши ключи доступа.</div>
        <div class="row"><a class="btn btn-g btn-s" href="/api/backup" download>${ic('down')} Скачать копию</a><label class="btn btn-g btn-s">${ic('up')} Восстановить<input type="file" id="ap-restore" accept=".zip" hidden></label></div></div>
      <div class="card col" style="gap:10px"><div class="row"><h3>${ic('list')} Журнал событий</h3><span class="sp"></span><button class="btn btn-g btn-xs" id="lg-ref" title="Повторить">${ic('refresh')}</button></div><div id="lg" style="max-height:340px;overflow:auto;font-size:12.5px"></div></div>
      <div class="card row" style="gap:14px"><svg viewBox="0 0 577 316" style="width:54px;fill:#fff;flex:none"><use href="#lg-eye"/></svg><div style="flex:1"><b>SetchatkaSMM ${S.st.version}</b><div class="mu2" style="font-size:12.5px">Бесплатно, без подписок. Работает на вашем компьютере.<br>Сделано в <a class="gt" href="https://setchatkaglaza.site" target="_blank">SetchatkaGlaza Studio</a></div></div></div>
    </div>
  </div>`;

  const after = async (msg) => { S.toast(msg, 'ok', 6000); await S.refreshProject(); S.route(); };
  $('#vk-save').onclick = e => S.busy(e.currentTarget, async () => {
    const body = { group_token: $('#vk-gt').value.trim(), user_token: $('#vk-ut').value.trim(), group_ref: $('#vk-ref').value.trim() };
    if (!body.group_token && !body.user_token) return S.toast('Вставьте хотя бы один ключ', 'err');
    if (body.user_token && !body.group_token && !P.vk_group_id && !body.group_ref) return S.toast('Укажите ссылку на группу', 'err');
    const r = await S.try(() => S.post(`/api/projects/${P.id}/vk`, body)); if (!r) return;
    if (r.info.warn) S.toast(r.info.warn, 'err');
    after(`VK подключён${r.info.group ? ': ' + r.info.group : ''}${r.info.user ? ' · пользователь ' + r.info.user : ''}. Загружаю историю постов…`);
    S.post(`/api/projects/${P.id}/sync`, { deep: true }).then(() => S.refreshProject());
  });
  $$('[data-vclear]').forEach(b => b.onclick = async () => { if (await S.confirm(b.dataset.vclear === 'all' ? 'Отключить VK от проекта? Ключи удалятся из программы.' : 'Удалить ключ пользователя? Публикация в VK станет недоступна.', { danger: true, ok: 'Отключить' })) { await S.try(() => S.post(`/api/projects/${P.id}/vk`, { clear: b.dataset.vclear })); after('Готово'); } });
  $('#tg-save').onclick = e => S.busy(e.currentTarget, async () => {
    const body = { bot_token: $('#tg-tok').value.trim(), channel: $('#tg-ch').value.trim() };
    if (!body.channel) return S.toast('Укажите канал', 'err');
    const r = await S.try(() => S.post(`/api/projects/${P.id}/tg`, body)); if (!r) return;
    if (r.info.chat_warn) S.toast(r.info.chat_warn, 'err', 12000);
    after(`Telegram подключён: ${r.info.title}${r.info.linked && !r.info.chat_warn ? ' · комментарии подключены' : ' · комментарии пока не подключены'}`);
    S.post(`/api/projects/${P.id}/sync`, { deep: true }).then(() => S.refreshProject());
  });
  if ($('#tg-clear')) $('#tg-clear').onclick = async () => { if (await S.confirm('Отключить Telegram от проекта?', { danger: true, ok: 'Отключить' })) { await S.try(() => S.post(`/api/projects/${P.id}/tg`, { clear: true })); after('Telegram отключён'); } };
  $('#pr-save').onclick = async () => { await S.try(() => S.put('/api/projects/' + P.id, { name: $('#pr-name').value, color: $('#pr-color').value }), 'Сохранено'); await S.refreshProject(); const sub = $('#top .sub'); if (sub && S.P) sub.textContent = S.P.name; };
  $('#pr-del').onclick = async () => { if (await S.confirm(`Удалить проект «${esc(P.name)}» со всей статистикой из программы?`, { danger: true, ok: 'Удалить' })) { await S.try(() => S.del('/api/projects/' + P.id), 'Проект удалён'); await S.load(); if (S.P) await S.setProject(S.P.id); else S.route(); } };
  $('#pr-sync').onclick = e => S.busy(e.currentTarget, async () => { const r = await S.try(() => S.post(`/api/projects/${P.id}/sync`, { deep: true })); if (r) S.toast(r.ok ? 'История загружена' : r.errors.join('; '), r.ok ? 'ok' : 'err'); });
  $('#ap-sync').onchange = e => S.post('/api/kv', { sync_minutes: +e.target.value }).then(() => S.toast('Сохранено', 'ok'));
  $('#ap-auto').onchange = async e => { const r = await S.try(() => S.post('/api/autostart', { on: e.target.checked })); if (r) { S.st.autostart = r; S.toast(r.on ? 'Программа будет запускаться вместе с Windows' : 'Автозапуск выключен', 'ok'); } };
  $('#ap-sound').onchange = e => { localStorage.smmSound = e.target.checked ? '1' : '0'; if (e.target.checked) S.beep(); };
  if ($('#ap-pin-set')) $('#ap-pin-set').onclick = async () => { const pin = $('#ap-pin').value; if (await S.try(() => S.post('/api/pin', { pin }))) { await S.post('/api/login', { pin }); S.st.pin = true; S.toast('PIN установлен. Запомните его!', 'ok'); S.route(); } };
  if ($('#ap-lock')) $('#ap-lock').onclick = async () => { await S.post('/api/logout', {}); location.reload(); };
  if ($('#ap-pin-off')) $('#ap-pin-off').onclick = async () => { await S.try(() => S.post('/api/pin', { pin: '' }), 'PIN снят'); S.st.pin = false; S.route(); };
  $('#ap-restore').onchange = async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!(await S.confirm('Заменить все текущие данные данными из копии? Текущая база сохранится рядом как smm.db.before_restore.', { danger: true, ok: 'Восстановить' }))) return;
    if (await S.try(() => S.api('POST', '/api/restore', f, { headers: { 'Content-Type': 'application/zip' } }))) { S.toast('Восстановлено', 'ok'); setTimeout(() => location.reload(), 800); }
  };
  const log = async () => { const l = await S.get('/api/log?project=' + P.id); if (!$('#lg')) return; $('#lg').innerHTML = l.map(x => `<div class="row" style="gap:8px;padding:6px 0;border-bottom:1px dashed var(--line);flex-wrap:nowrap;align-items:flex-start"><span class="mu2" style="flex:none;font-family:var(--fn)">${S.short(x.ts)} ${S.time(x.ts)}</span><span class="${x.level === 'error' ? 'bad' : x.level === 'warn' ? 'warn' : x.level === 'ok' ? 'ok' : 'mu'}" style="word-break:break-word">${esc(x.msg)}</span></div>`).join('') || '<div class="mu2">Пусто</div>'; };
  $('#lg-ref').onclick = log; log();
  // Enter = сохранить
  const enter = (sel, btn) => $$(sel, v).forEach(i => i.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); const b = typeof btn === 'string' ? $(btn) : btn(); b && !b.disabled && b.click(); } }));
  enter('#vk-gt, #vk-ut, #vk-ref, [id^="vk-"].inp', '#vk-save');
  enter('#tg-tok, #tg-ch, [id^="tg-"].inp', '#tg-save');
  enter('#pr-name', '#pr-save');
  enter('#ap-pin', () => $('#ap-pin-set'));
};
