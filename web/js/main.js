/* Запуск */
'use strict';
(async () => {
  const { ic } = S;
  const t0 = Date.now();
  try { await S.load(); } catch (e) {
    $('#boot .boot-in').insertAdjacentHTML('beforeend', `<div class="note bad" style="max-width:360px;text-align:center">${S.esc(e.message)}</div>`);
    return;
  }
  if (!S.st || S.st.locked) return;
  await new Promise(r => setTimeout(r, Math.max(0, 900 - (Date.now() - t0))));
  $('#app').hidden = false;
  $('#boot').classList.add('done');
  S.sky();
  addEventListener('hashchange', S.route);
  await S.route();
  S.events();
  setInterval(() => S.refreshProject().catch(() => { }), 60000);
  document.addEventListener('keydown', e => {
    // Alt+N — новый пост (работает и из полей ввода; одиночные буквы не перехватываем)
    if (e.altKey && !e.ctrlKey && !e.metaKey && (e.code === 'KeyN')) { e.preventDefault(); location.hash = '#/compose'; }
  });
  if (!S.st.onboarded) {
    const m = S.modal({
      title: 'Добро пожаловать в Setchatka<span class="gt">SMM</span>', body: `<div class="col" style="gap:14px">
      <p style="margin:0">Это ваш бесплатный менеджер сообществ VK и Telegram. Он работает на вашем компьютере: без подписок, серверов и передачи данных третьим лицам.</p>
      <div class="grid g2" style="gap:10px">
        <div class="tip">${ic('send')}<div><b>Один пост — две сети.</b> Публикуйте сразу, по времени или в очередь.</div></div>
        <div class="tip">${ic('chart')}<div><b>Аналитика.</b> Лучшие и худшие посты, лучшее время, типы контента.</div></div>
        <div class="tip">${ic('inbox')}<div><b>Входящие.</b> Личка и комментарии VK и Telegram в одном окне.</div></div>
        <div class="tip">${ic('bot')}<div><b>Автоответы и антиспам.</b> Работают, пока программа запущена.</div></div>
      </div>
      <div class="note info">Сейчас открыт <b>демо-проект</b> кофейни с вымышленными данными: потыкайте всё. Когда будете готовы — создайте свой проект и подключите группы (раздел «Подключения»).</div></div>`,
      foot: `<button class="btn btn-g" data-demo>Посмотреть демо</button><button class="btn btn-p" data-new>${ic('plus')} Создать свой проект</button>`,
      onClose: () => S.post('/api/kv', { onboarded: true }),
    });
    $('[data-demo]', m.el).onclick = () => m.close();
    $('[data-new]', m.el).onclick = () => { m.close(); S.newProject(); };
  }
})();
