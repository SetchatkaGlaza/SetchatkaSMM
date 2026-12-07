/* Обзор */
'use strict';
S.routes.dash = async (v) => {
  const { esc, ic } = S, P = S.P;
  S.top(`Обзор`, esc(P.name), `<button class="btn btn-g btn-s" id="d-sync">${ic('refresh')} Обновить статистику</button><a class="btn btn-p btn-s" href="#/compose">${ic('pen')} Создать пост</a>`);
  $('#d-sync').onclick = e => S.busy(e.currentTarget, async () => { const r = await S.try(() => S.post(`/api/projects/${P.id}/sync`, {})); if (r) { S.toast(r.ok ? 'Статистика обновлена' : 'Обновлено с ошибками: ' + r.errors.join('; '), r.ok ? 'ok' : 'err'); await S.refreshProject(); S.route(); } });
  const [a, sched, inbox] = await Promise.all([
    S.get(`/api/analytics?project=${P.id}&days=30&lite=1`),
    S.get(`/api/posts?project=${P.id}&status=scheduled,error,partial&from=${Math.floor(Date.now() / 1000) - 86400 * 2}&limit=6`),
    S.get(`/api/inbox?project=${P.id}`),
  ]);
  const k = a.kpi, f = a.followers;
  const notConnected = !P.demo && !P.vk_group && !P.vk_user && !P.tg;
  const fol = (net, label, color) => {
    const x = f[net];
    return `<div class="card kpi" style="--c:${color}"><div class="l">${S.net(net, 1)} ${label}</div><div class="v">${x ? S.nf(x.now) : '—'}</div>${x ? `<div class="row" style="justify-content:space-between"><span class="d ${x.delta >= 0 ? 'up' : 'down'}">${x.delta >= 0 ? '+' : ''}${S.nf(x.delta)} за 30 дней</span>${S.spark(x.series.map(s => s.count), color, 90, 26)}</div>` : `<div class="d mu2">${net === 'vk' ? 'подключите группу' : 'подключите канал'}</div>`}</div>`;
  };
  v.innerHTML = `${S.demoBanner()}
  ${notConnected ? `<div class="card" style="margin-bottom:18px;display:flex;gap:18px;align-items:center;background:linear-gradient(100deg,rgba(34,211,238,.08),rgba(139,92,246,.1),rgba(236,72,153,.08))"><svg viewBox="0 0 577 316" style="width:70px;fill:#fff;flex:none"><use href="#lg-eye"/></svg><div style="flex:1"><h3 style="font-size:16px;margin-bottom:4px">Подключите группы — это 5 минут</h3><div class="mu">Пошаговая инструкция для VK и Telegram. После подключения программа сама соберёт историю постов и статистику.</div></div><a class="btn btn-p" href="#/settings">${ic('key')} Подключить</a></div>` : ''}
  <div class="grid g4" style="margin-bottom:16px">
    ${fol('vk', 'Подписчики VK', '#0077ff')}
    ${fol('tg', 'Подписчики Telegram', '#22d3ee')}
    <div class="card kpi" style="--c:#8b5cf6"><div class="l">${ic('eye')} Просмотры за 30 дней</div><div class="v">${S.n(k.views.v)}</div><div class="row" style="justify-content:space-between">${S.delta(k.views.d)}<span class="mu2" style="font-size:12px">${k.posts.v} ${S.plural(k.posts.v, 'пост', 'поста', 'постов')} · ср. ${S.n(k.avg_views.v)}</span></div></div>
    <div class="card kpi" style="--c:#ec4899"><div class="l">${ic('heart')} Вовлечённость (ER)</div><div class="v">${k.er.v}%</div><div class="row" style="justify-content:space-between">${S.delta(k.er.d)}<span class="mu2" style="font-size:12px">${S.n(k.likes.v)} ♥ · ${S.n(k.comments.v)} комм.</span></div></div>
  </div>
  <div class="grid g-main" style="margin-bottom:16px">
    <div class="card"><div class="card-h"><h3>${ic('chart')} Просмотры постов по дням</h3><div class="sp"></div><div class="legend"><span><i style="background:#0077ff"></i>VK</span><span><i style="background:#22d3ee"></i>Telegram</span></div><a class="btn btn-g btn-xs" href="#/analytics">Подробнее</a></div><div id="d-chart"></div></div>
    <div class="card"><div class="card-h"><h3>${ic('clock')} Ближайшие посты</h3><div class="sp"></div><a class="btn btn-g btn-xs" href="#/calendar">Календарь</a></div><div id="d-sched"></div></div>
  </div>
  <div class="grid g3">
    <div class="card"><div class="card-h"><h3>${ic('trophy')} Лучшие посты</h3><div class="sp"></div><a class="btn btn-g btn-xs" href="#/posts?sort=index">Все</a></div><div id="d-top"></div></div>
    <div class="card"><div class="card-h"><h3>${ic('inbox')} Входящие</h3>${inbox.counts.unread ? `<b class="badge">${inbox.counts.unread}</b>` : ''}<div class="sp"></div><a class="btn btn-g btn-xs" href="#/inbox">Открыть</a></div><div id="d-inbox"></div></div>
    <div class="card"><div class="card-h"><h3>${ic('bulb')} Советы по данным</h3></div><div class="col" id="d-tips"></div></div>
  </div>`;
  const days = a.daily;
  if (!days.some(d => d.vk || d.tg)) $('#d-chart').innerHTML = `<div class="empty" style="height:100%;min-height:260px;align-content:center">${ic('chart')}<b>Здесь появится график просмотров</b><span>${P.demo ? '' : (P.vk_group || P.tg ? 'Опубликуйте пост или нажмите «Обновить статистику».' : 'Подключите группы, и программа соберёт историю постов.')}</span></div>`;
  else S.lineChart($('#d-chart'), { labels: days.map(d => { const x = new Date(d.day); return `${x.getDate()}.${S.pad(x.getMonth() + 1)}`; }), series: [{ name: 'VK', color: '#0077ff', values: days.map(d => d.vk) }, { name: 'Telegram', color: '#22d3ee', values: days.map(d => d.tg) }], height: 320, tipLabel: (l, i) => S.date(new Date(days[i].day).getTime() / 1000) + ` · ${days[i].posts} ${S.plural(days[i].posts, 'пост', 'поста', 'постов')}` });

  $('#d-sched').innerHTML = sched.length ? sched.map(p => `<a class="post-mini" href="#/compose?id=${p.id}"><div class="rank" style="background:rgba(236,72,153,.14);color:#f9a8d4;width:auto;padding:0 8px;font-family:var(--fn);font-weight:500">${S.short(p.publish_at)}<br></div><div class="tx"><div>${esc(S.clip(p.text, 140)) || '<span class="mu2">без текста</span>'}</div><div class="st">${p.targets.map(n => S.net(n, 1)).join('')}<span>${S.ago(p.publish_at)}</span>${p.status === 'error' ? '<span class="pill bad">ошибка</span>' : ''}${p.published.some(t => t.scheduled) ? '<span class="pill vk" title="Уже лежит в отложенных записях VK — выйдет даже при выключенном компьютере">в отложке VK</span>' : ''}</div></div></a>`).join('')
    : `<div class="empty" style="padding:28px 10px">${ic('cal')}<span>Ничего не запланировано</span><a class="btn btn-g btn-s" href="#/compose">${ic('plus')} Запланировать пост</a></div>`;

  $('#d-top').innerHTML = a.top.length ? a.top.slice(0, 4).map((t, i) => `<div class="post-mini" data-t="${t.id}"><div class="rank g">${i + 1}</div><div class="tx"><div>${esc(S.clip(t.text, 110)) || '<span class="mu2">' + S.KIND[t.kind] + '</span>'}</div><div class="st">${S.net(t.net, 1)}<span>${ic('eye')} ${S.n(t.views)}</span><span>ER ${t.er}%</span><span class="pill best">индекс ${t.index}</span></div></div></div>`).join('')
    : `<div class="empty" style="padding:28px 10px">${ic('chart')}<span>Пока нет данных за 30 дней</span></div>`;
  $$('#d-top [data-t]').forEach(x => x.onclick = () => S.openTarget(+x.dataset.t));

  const th = inbox.threads.slice(0, 5);
  $('#d-inbox').innerHTML = th.length ? th.map(t => `<a class="post-mini" href="#/inbox?t=${encodeURIComponent(t.thread)}"><div class="av" style="--c:${S.color(t.who && t.who.author_name)};width:34px;height:34px;font-size:12px">${t.who && t.who.author_photo ? `<img src="${esc(t.who.author_photo)}" alt="">` : esc(S.initials(t.who && t.who.author_name))}</div><div class="tx"><div class="row" style="gap:6px;flex-wrap:nowrap"><b style="font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc((t.who && t.who.author_name) || 'Аноним')}</b>${t.unread ? `<b class="badge">${t.unread}</b>` : ''}<span class="mu2" style="margin-left:auto;font-size:11.5px;flex:none">${S.short(t.ts)}</span></div><div class="mu" style="font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${t.last.out ? 'Вы: ' : ''}${esc(t.last.text)}</div><div class="st">${S.net(t.net, 1)}<span>${t.kind === 'message' ? 'личка' : 'комментарий'}</span>${t.flagged ? '<span class="pill bad">стоп-слово</span>' : ''}</div></div></a>`).join('')
    : `<div class="empty" style="padding:28px 10px">${ic('inbox')}<span>Новых сообщений нет</span></div>`;

  $('#d-tips').innerHTML = a.tips.slice(0, 4).map(t => `<div class="tip ${t.t}">${ic({ good: 'trophy', warn: 'warn', time: 'clock', tag: 'hash', text: 'pen', info: 'info' }[t.t] || 'bulb')}<div>${esc(t.m)}</div></div>`).join('') || '<div class="mu">Советы появятся, когда соберётся статистика.</div>';

  S.onEvent = S.debounce(() => { if (location.hash.startsWith('#/dash') || location.hash === '') S.route(); }, 3000);
};
