/* Аналитика */
'use strict';
S.routes.analytics = async (v) => {
  const { esc, ic } = S, P = S.P;
  const st = S.cache.anF || (S.cache.anF = { days: 30, net: 'all' });
  S.top('Аналитика', 'Что заходит, что нет, и когда лучше публиковать', `<a class="btn btn-g btn-s" id="an-csv" download>${ic('down')} CSV</a><a class="btn btn-p btn-s" id="an-rep" target="_blank">${ic('report')} Отчёт для клиента</a>`);
  v.innerHTML = `${S.demoBanner()}<div class="row" style="margin-bottom:16px">
    <div class="seg" id="an-days">${[[7, '7 дней'], [30, '30 дней'], [90, '3 месяца'], [180, 'Полгода'], [365, 'Год']].map(([d, l]) => `<button data-d="${d}" class="${st.days === d ? 'on' : ''}">${l}</button>`).join('')}</div>
    <div class="seg" id="an-net">${[['all', 'Обе сети'], ['vk', 'VK'], ['tg', 'Telegram']].map(([n, l]) => `<button data-n="${n}" class="${st.net === n ? 'on' : ''}">${l}</button>`).join('')}</div>
    <span class="sp"></span><span class="hint" id="an-cmp"></span></div><div id="an-body"></div>`;
  const draw = async () => {
    $('#an-csv').href = `/api/export.csv?project=${P.id}&days=${st.days}`;
    $('#an-rep').href = `/report?project=${P.id}&days=${st.days}`;
    $('#an-cmp').textContent = `Стрелки — сравнение с предыдущими ${st.days} днями`;
    const a = await S.get(`/api/analytics?project=${P.id}&days=${st.days}&net=${st.net}`);
    const k = a.kpi, body = $('#an-body');
    const kpi = (label, icon, val, d, color, sub = '') => `<div class="card kpi" style="--c:${color}"><div class="l">${ic(icon)} ${label}</div><div class="v">${val}</div><div class="row" style="justify-content:space-between">${S.delta(d)}<span class="mu2" style="font-size:12px">${sub}</span></div></div>`;
    const mini = (t, i, cls) => `<div class="post-mini" data-t="${t.id}"><div class="rank ${cls}">${i + 1}</div><div class="tx"><div>${esc(S.clip(t.text, 120)) || `<span class="mu2">${S.KIND[t.kind]}</span>`}</div><div class="st">${S.net(t.net, 1)}<span>${S.date(t.published_at)}, ${S.time(t.published_at)}</span><span class="pill">${S.KIND[t.kind]}</span></div><div class="st"><span>${ic('eye')} ${S.n(t.views)}</span><span>${ic('heart')} ${S.n(t.likes)}</span><span>${ic('msg')} ${t.comments}</span><span>ER ${t.er}%</span><b class="num" style="margin-left:auto;font-size:15px;color:${cls === 'g' ? 'var(--ok)' : 'var(--rd)'}">${t.index}</b></div></div></div>`;
    if (!k.posts.v) {
      body.innerHTML = `<div class="card empty">${ic('chart')}<b>За этот период постов нет</b><span>${P.demo || P.vk_group || P.vk_user || P.tg ? 'Выберите период побольше. Если группы подключены недавно — нажмите «Обновить статистику» на главной.' : 'Подключите группы в разделе «Подключения» — программа загрузит историю и посчитает статистику.'}</span>${P.demo || P.vk_group || P.vk_user || P.tg ? '' : `<a class="btn btn-p btn-s" href="#/settings">${ic('link')} Подключить группы</a>`}</div>`;
      return;
    }
    body.innerHTML = `
    <div class="grid g6" style="margin-bottom:16px">
      ${kpi('Постов', 'list', k.posts.v, k.posts.d, '#8b5cf6', `${a.freq.per_week} в неделю`)}
      ${kpi('Просмотры', 'eye', S.n(k.views.v), k.views.d, '#22d3ee')}
      ${kpi('Средний охват', 'users', S.n(k.avg_views.v), k.avg_views.d, '#0077ff', 'на пост')}
      ${kpi('Лайки и реакции', 'heart', S.n(k.likes.v), k.likes.d, '#ec4899')}
      ${kpi('Комментарии', 'msg', S.n(k.comments.v), k.comments.d, '#ffd479', `${S.n(k.reposts.v)} репостов`)}
      ${kpi('ER', 'zap', k.er.v + '%', k.er.d, '#34d399', 'вовлечённость')}
    </div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="card-h"><h3>${ic('eye')} Просмотры по дню публикации</h3><span class="sp"></span><div class="legend">${st.net !== 'tg' ? '<span><i style="background:#0077ff"></i>VK</span>' : ''}${st.net !== 'vk' ? '<span><i style="background:#22d3ee"></i>Telegram</span>' : ''}</div></div><div id="an-views"></div></div>
      <div class="card"><div class="card-h"><h3>${ic('users')} Подписчики</h3><span class="sp"></span><div class="legend">${Object.entries(a.followers).map(([n, f]) => `<span><i style="background:${n === 'vk' ? '#0077ff' : '#22d3ee'}"></i>${n === 'vk' ? 'VK' : 'TG'}: <b class="${f.delta >= 0 ? 'ok' : 'bad'}">${f.delta >= 0 ? '+' : ''}${f.delta}</b></span>`).join('')}</div></div><div id="an-fol"></div></div>
    </div>
    <div class="card" style="margin-bottom:16px"><div class="card-h"><h3>${ic('bulb')} Выводы и рекомендации</h3><span class="mu2" style="font-size:12px">считаются автоматически по вашим данным, без платных сервисов</span></div><div class="grid g2" style="gap:10px">${a.tips.map(t => `<div class="tip ${t.t}">${ic({ good: 'trophy', warn: 'warn', time: 'clock', tag: 'hash', text: 'pen', info: 'info' }[t.t] || 'bulb')}<div>${esc(t.m)}</div></div>`).join('')}</div></div>
    <div class="grid g2" style="margin-bottom:16px">
      <div class="card"><div class="card-h"><h3 style="color:var(--ok)">${ic('trophy')} Лучшие посты</h3></div>${a.top.map((t, i) => mini(t, i, 'g')).join('') || '<div class="mu2">Недостаточно данных</div>'}</div>
      <div class="card"><div class="card-h"><h3 style="color:#ff8fa3">${ic('warn')} Худшие посты</h3><span class="sp"></span><span class="hint">посты моложе суток не учитываются</span></div>${a.bottom.map((t, i) => mini(t, i, 'b')).join('') || '<div class="mu2">Нужно больше 5 постов за период</div>'}</div>
    </div>
    <div class="grid g-main" style="margin-bottom:16px">
      <div class="card"><div class="card-h"><h3>${ic('clock')} Когда публиковать: день × час</h3><span class="sp"></span>${a.best_slots.length ? `<span class="pill best">лучшее: ${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][a.best_slots[0].day]} ${S.pad(a.best_slots[0].hour)}:00</span>` : ''}</div><div id="an-heat"></div></div>
      <div class="card"><div class="card-h"><h3>${ic('cal')} По дням недели</h3></div><div id="an-wd"></div><div class="card-h" style="margin:18px 0 8px"><h3>${ic('clock')} По часам</h3></div><div id="an-hr"></div></div>
    </div>
    <div class="grid g3" style="margin-bottom:16px">
      <div class="card"><div class="card-h"><h3>${ic('img')} Типы контента</h3><span class="sp"></span><span class="hint">индекс</span></div>${S.hbars(a.by_kind)}<div class="hint" style="margin-top:12px">${a.by_kind.map(x => `${esc(x.label)}: ср. ${S.n(x.views)} просм., ER ${x.er}%`).join(' · ')}</div></div>
      <div class="card"><div class="card-h"><h3>${ic('pen')} Длина текста</h3><span class="sp"></span><span class="hint">индекс</span></div>${S.hbars(a.by_len, { color: 'linear-gradient(90deg,#22d3ee,#34d399)' })}</div>
      <div class="card"><div class="card-h"><h3>${ic('hash')} Рубрики и хештеги</h3><span class="sp"></span><span class="hint">индекс</span></div>${a.by_rubric.length ? S.hbars(a.by_rubric, { color: 'linear-gradient(90deg,#8b5cf6,#ec4899)' }) : ''}${a.by_tag.length ? `<div style="margin-top:${a.by_rubric.length ? 16 : 0}px">${S.hbars(a.by_tag.slice(0, 8).map(x => ({ ...x, label: '#' + x.label })), { color: 'linear-gradient(90deg,#ec4899,#ffd479)' })}</div>` : ''}${!a.by_rubric.length && !a.by_tag.length ? '<div class="mu2" style="font-size:13px">Назначайте рубрики постам или используйте хештеги — здесь появится сравнение тем.</div>' : ''}</div>
    </div>
    ${st.net === 'all' && a.by_net.vk.posts && a.by_net.tg.posts ? `<div class="grid g2"><div class="card"><div class="card-h"><h3>${ic('share')} VK против Telegram</h3></div><table class="tbl"><thead><tr><th></th><th class="r">${S.net('vk', 1)}</th><th class="r">${S.net('tg', 1)}</th></tr></thead><tbody>${[['Постов', 'posts'], ['Просмотры', 'views'], ['Средний охват', 'avg_views'], ['Лайки/реакции', 'likes'], ['Комментарии', 'comments'], ['ER, %', 'er']].map(([l, kk]) => { const x = a.by_net.vk[kk], y = a.by_net.tg[kk]; return `<tr><td class="mu">${l}</td><td class="r num" style="${x > y ? 'color:var(--ok)' : ''}">${kk === 'er' ? x : S.nf(x)}</td><td class="r num" style="${y > x ? 'color:var(--ok)' : ''}">${kk === 'er' ? y : S.nf(y)}</td></tr>`; }).join('')}</tbody></table></div>
      <div class="card"><div class="card-h"><h3>${ic('copy')} Кросспосты: один пост — две сети</h3></div>${a.cross.length ? a.cross.slice(0, 6).map(c => `<div class="post-mini" data-t="${c.vk.id}"><div class="tx"><div>${esc(S.clip(c.text, 90))}</div><div class="st">${S.net('vk', 1)}<span>${S.n(c.vk.views)} · ER ${c.vk.er}%</span>${S.net('tg', 1)}<span>${S.n(c.tg.views)} · ER ${c.tg.er}%</span></div></div></div>`).join('') : '<div class="mu2" style="font-size:13px">Публикуйте через программу в обе сети — здесь появится сравнение.</div>'}</div></div>` : ''}`;
    const days = a.daily, lab = days.map(d => { const x = new Date(d.day); return `${x.getDate()}.${S.pad(x.getMonth() + 1)}`; });
    const ser = [];
    if (st.net !== 'tg') ser.push({ name: 'VK', color: '#0077ff', values: days.map(d => d.vk) });
    if (st.net !== 'vk') ser.push({ name: 'Telegram', color: '#22d3ee', values: days.map(d => d.tg) });
    S.lineChart($('#an-views'), { labels: lab, series: ser, height: 240, tipLabel: (l, i) => `${S.date(new Date(days[i].day).getTime() / 1000)} · ${days[i].posts} ${S.plural(days[i].posts, 'пост', 'поста', 'постов')}` });
    const fs = Object.entries(a.followers);
    if (fs.length) {
      const allDays = [...new Set(fs.flatMap(([, f]) => f.series.map(s => s.day)))].sort();
      S.lineChart($('#an-fol'), { labels: allDays.map(d => { const x = new Date(d); return `${x.getDate()}.${S.pad(x.getMonth() + 1)}`; }), series: fs.map(([n, f]) => { const m = Object.fromEntries(f.series.map(s => [s.day, s.count])); let last = f.series[0] ? f.series[0].count : 0; const base = last; return { name: (n === 'vk' ? 'VK' : 'Telegram') + ' (прирост)', color: n === 'vk' ? '#0077ff' : '#22d3ee', fill: false, values: allDays.map(d => (last = m[d] ?? last) - base) }; }), height: 240 });
    } else $('#an-fol').innerHTML = '<div class="empty" style="padding:30px">Данные о подписчиках собираются раз в день</div>';
    S.heatmap($('#an-heat'), a.heat);
    S.barChart($('#an-wd'), { labels: a.wdays.map(d => d.day), values: a.wdays.map(d => d.idx), height: 150, fmt: v => Math.round(v), tips: a.wdays.map(d => `${d.day}: индекс ${d.idx}, ${d.n} ${S.plural(d.n, 'пост', 'поста', 'постов')}`), colors: a.wdays.map(d => d.idx >= 100 ? '#ec4899' : '#8b5cf6') });
    S.barChart($('#an-hr'), { labels: a.hours.map(h => h.hour), values: a.hours.map(h => h.idx), height: 150, fmt: v => Math.round(v), tips: a.hours.map(h => `${S.pad(h.hour)}:00 — индекс ${h.idx}, ${h.n} ${S.plural(h.n, 'пост', 'поста', 'постов')}`), colors: a.hours.map(h => h.idx >= 100 ? '#ec4899' : '#8b5cf6') });
    $$('#an-body [data-t]').forEach(x => x.onclick = () => S.openTarget(+x.dataset.t));
  };
  $$('#an-days button').forEach(b => b.onclick = () => { st.days = +b.dataset.d; $$('#an-days button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  $$('#an-net button').forEach(b => b.onclick = () => { st.net = b.dataset.n; $$('#an-net button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
  await draw();
};
