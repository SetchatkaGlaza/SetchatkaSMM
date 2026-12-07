/* Публикации: таблица с метриками + карточка поста */
'use strict';
(() => {
  const { esc, ic } = S;

  S.openTarget = async (tid) => {
    const t = await S.get('/api/targets/' + tid);
    const P = S.P;
    const both = [t, t.twin].filter(Boolean).sort((a, b) => a.net < b.net ? 1 : -1);
    const m = S.modal({
      wide: true, title: `${S.net(t.net, 1)} Пост от ${S.dt(t.published_at)}`,
      body: `<div class="grid" style="grid-template-columns:minmax(0,1.1fr) minmax(0,1fr);gap:20px">
        <div class="col" style="gap:14px">
          <div class="card" style="padding:16px;white-space:pre-wrap;font-size:14px;max-height:300px;overflow:auto">${S.linkify(t.text) || `<span class="mu2">${S.KIND[t.kind] || 'Без текста'}</span>`}</div>
          <div class="grid g${both.length}">${both.map(x => `<div class="card" style="padding:14px"><div class="row" style="margin-bottom:8px">${S.net(x.net)}<b>${S.netName(x.net)}</b><span class="sp"></span>${x.url ? `<a class="btn btn-g btn-xs" href="${esc(x.url)}" target="_blank">${ic('ext')} Открыть</a>` : ''}</div>
            <div class="stat-l"><span class="mu">Просмотры</span><span>${S.nf(x.views)}</span></div>
            <div class="stat-l"><span class="mu">${x.net === 'tg' ? 'Реакции' : 'Лайки'}</span><span>${S.nf(x.likes)}</span></div>
            ${x.net === 'vk' ? `<div class="stat-l"><span class="mu">Репосты</span><span>${S.nf(x.reposts)}</span></div>` : ''}
            <div class="stat-l"><span class="mu">Комментарии</span><span>${S.nf(x.comments)}</span></div>
            <div class="stat-l"><span class="mu">ER</span><span>${x.er}%</span></div></div>`).join('')}</div>
          ${both.length === 2 ? `<div class="tip info">${ic('info')}<div>Кросспост: в ${t.twin.views > t.views ? S.netName(t.twin.net) : S.netName(t.net)} просмотров больше на ${Math.abs(Math.round((Math.max(t.views, t.twin.views) / Math.max(1, Math.min(t.views, t.twin.views)) - 1) * 100))}%, вовлечённость выше в ${t.twin.er > t.er ? S.netName(t.twin.net) : S.netName(t.net)}.</div></div>` : ''}
          <div id="pt-reach"></div>
        </div>
        <div class="col" style="gap:14px">
          <div class="card" style="padding:14px"><div class="lbl" style="margin-bottom:8px">Рост просмотров (${S.netName(t.net)})</div><div id="pt-chart">${t.metrics.length < 2 ? '<div class="mu2" style="font-size:13px;padding:20px 0;text-align:center">История появится после нескольких обновлений статистики</div>' : ''}</div></div>
          <div class="card" style="padding:14px"><div class="row" style="margin-bottom:8px"><div class="lbl">Комментарии (${t.comments_list.length})</div><span class="sp"></span>${t.comments_list.length ? `<a class="btn btn-g btn-xs" href="#/inbox?t=${encodeURIComponent(t.net + 'post:' + t.ext_id)}" data-go>${ic('inbox')} Ответить</a>` : ''}</div>
            <div class="col" style="gap:8px;max-height:260px;overflow:auto">${t.comments_list.map(c => `<div class="bub ${c.out ? 'out' : ''} ${c.flagged ? 'flag' : ''}" style="max-width:100%"><span class="who">${esc(c.author_name || '')}</span>${esc(c.text)}<span class="tm">${S.ago(c.ts)}</span></div>`).join('') || '<div class="mu2" style="font-size:13px">Комментариев пока нет</div>'}</div></div>
        </div></div>`,
      foot: `${t.url ? '' : ''}<button class="btn btn-d btn-s" data-del>${ic('trash')} Удалить из ${S.netName(t.net)}</button><span class="sp"></span>${t.net === 'vk' && P.vk_user && !P.demo ? `<button class="btn btn-g btn-s" data-reach>${ic('users')} Охват</button>` : ''}${t.post ? `<a class="btn btn-g btn-s" href="#/compose?id=${t.post.id}" data-go>${ic('pen')} Изменить текст</a>` : ''}<button class="btn btn-p btn-s" data-rep>${ic('refresh')} Повторить пост</button>`,
    });
    if (t.metrics.length >= 2) S.lineChart($('#pt-chart', m.el), { labels: t.metrics.map(x => S.short(x.ts)), series: [{ name: 'Просмотры', color: t.net === 'vk' ? '#0077ff' : '#22d3ee', values: t.metrics.map(x => x.views) }, { name: 'Лайки', color: '#ec4899', values: t.metrics.map(x => x.likes), fill: false }], height: 170, tipLabel: (l, i) => S.dt(t.metrics[i].ts) });
    $$('[data-go]', m.el).forEach(a => a.addEventListener('click', () => m.close()));
    $('[data-rep]', m.el).onclick = async () => {
      if (t.post) { const d = await S.try(() => S.post(`/api/posts/${t.post.id}/duplicate`)); if (d) { m.close(); location.hash = '#/compose?id=' + d.id; S.toast('Копия поста создана — выберите время', 'ok'); } }
      else { m.close(); location.hash = '#/compose?text=' + encodeURIComponent(t.text || ''); }
    };
    $('[data-del]', m.el).onclick = async () => { if (await S.confirm(`Удалить пост из ${S.netName(t.net)}? Это действие нельзя отменить.`, { ok: 'Удалить', danger: true })) { if (await S.try(() => S.del('/api/targets/' + t.id), 'Пост удалён')) { m.close(); S.route(); } } };
    const rb = $('[data-reach]', m.el);
    if (rb) rb.onclick = () => S.busy(rb, async () => {
      const r = await S.get(`/api/targets/${t.id}?reach=1`);
      if (r.reach_err) return S.toast('Охват недоступен: ' + r.reach_err, 'err');
      const x = (r.reach || [])[0] || {};
      $('#pt-reach', m.el).innerHTML = `<div class="card" style="padding:14px"><div class="lbl" style="margin-bottom:8px">Охват VK</div><div class="stat-l"><span class="mu">Всего</span><span>${S.nf(x.reach_total)}</span></div><div class="stat-l"><span class="mu">Подписчики</span><span>${S.nf(x.reach_subscribers)}</span></div><div class="stat-l"><span class="mu">Виральный</span><span>${S.nf(x.reach_viral)}</span></div><div class="stat-l"><span class="mu">Переходы по ссылке</span><span>${S.nf(x.links)}</span></div><div class="stat-l"><span class="mu">Скрыли / жалобы</span><span>${S.nf(x.hide)} / ${S.nf(x.report)}</span></div><div class="stat-l"><span class="mu">Отписались</span><span>${S.nf(x.unsubscribe)}</span></div></div>`;
    });
  };

  S.routes.posts = async (v, params) => {
    const P = S.P;
    const st = S.cache.postsF || (S.cache.postsF = { days: 30, net: 'all', sort: params.sort || 'date', kind: '', q: '' });
    if (params.sort) st.sort = params.sort;
    S.top('Публикации', 'Все посты с метриками — что зашло, а что нет', `<a class="btn btn-g btn-s" href="/api/export.csv?project=${P.id}&days=${st.days}" download>${ic('down')} Excel / CSV</a><button class="btn btn-g btn-s" id="ps-sync">${ic('refresh')} Обновить</button>`);
    $('#ps-sync').onclick = e => S.busy(e.currentTarget, async () => { await S.try(() => S.post(`/api/projects/${P.id}/sync`, {}), 'Статистика обновлена'); draw(); });
    v.innerHTML = `${S.demoBanner()}<div class="card" style="padding:14px 16px;margin-bottom:14px"><div class="row">
      <div class="seg" id="ps-days">${[[7, '7 дней'], [30, '30 дней'], [90, '3 месяца'], [365, 'Год']].map(([d, l]) => `<button data-d="${d}" class="${st.days === d ? 'on' : ''}">${l}</button>`).join('')}</div>
      <div class="seg" id="ps-net">${[['all', 'Все'], ['vk', 'VK'], ['tg', 'Telegram']].map(([n, l]) => `<button data-n="${n}" class="${st.net === n ? 'on' : ''}">${l}</button>`).join('')}</div>
      <select class="inp" id="ps-kind" style="width:auto;padding:8px 34px 8px 12px"><option value="">Все типы</option>${Object.entries(S.KIND).map(([k, l]) => `<option value="${k}" ${st.kind === k ? 'selected' : ''}>${l}</option>`).join('')}</select>
      <div style="position:relative;flex:1;min-width:180px"><input class="inp" id="ps-q" placeholder="Поиск по тексту" value="${esc(st.q)}" style="padding-left:38px"><span style="position:absolute;left:13px;top:12px;color:var(--mu2)">${ic('search')}</span></div>
      <div class="seg" id="ps-quick"><button data-s="index" class="${st.sort === 'index' ? 'on' : ''}">🏆 Лучшие</button><button data-s="worst" class="${st.sort === 'worst' ? 'on' : ''}">📉 Худшие</button><button data-s="date" class="${st.sort === 'date' ? 'on' : ''}">Новые</button></div>
    </div></div><div class="card" style="padding:6px 8px" id="ps-list"></div>`;
    const draw = async () => {
      const r = await S.get(`/api/feed?project=${P.id}&days=${st.days}&net=${st.net}&sort=${st.sort}&kind=${st.kind}&q=${encodeURIComponent(st.q)}`);
      const tops = new Set(r.top_ids), lows = new Set(r.bottom_ids);
      const th = (k, l, cls = '') => `<th data-s="${k}" class="${st.sort === k ? 'on' : ''} ${cls}">${l}${st.sort === k ? ' ↓' : ''}</th>`;
      $('#ps-list').innerHTML = r.items.length ? `<div style="overflow-x:auto"><table class="tbl"><thead><tr>${th('date', 'Дата')}<th>Пост</th><th>Тип</th>${th('views', 'Просмотры', 'r')}${th('likes', '♥', 'r')}${th('comments', 'Комм.', 'r')}${th('er', 'ER', 'r')}${th('index', 'Индекс', 'r')}</tr></thead><tbody>
        ${r.items.map(x => `<tr class="click" data-t="${x.id}"><td style="white-space:nowrap"><div class="row" style="gap:8px;flex-wrap:nowrap">${S.net(x.net, 1)}<div><div style="font-size:13px">${S.date(x.published_at)}</div><div class="mu2" style="font-size:12px">${S.time(x.published_at)}</div></div></div></td>
        <td class="txt"><div>${esc(S.clip(x.text, 200)) || `<span class="mu2">${S.KIND[x.kind]}</span>`}</div>${tops.has(x.id) ? '<span class="pill best" style="margin-top:4px">🏆 топ</span>' : ''}${lows.has(x.id) ? '<span class="pill low" style="margin-top:4px">📉 слабый</span>' : ''}${x.fresh ? '<span class="pill" style="margin-top:4px">свежий — данные собираются</span>' : ''}</td>
        <td><span class="pill">${S.KIND[x.kind] || x.kind}</span></td><td class="r num">${S.nf(x.views)}</td><td class="r num">${S.nf(x.likes)}${x.reposts ? `<div class="mu2" style="font-size:11px;white-space:nowrap">↗ ${x.reposts}</div>` : ''}</td><td class="r num">${S.nf(x.comments)}</td><td class="r num">${x.fresh && !x.views ? '<span class="mu2">—</span>' : x.er + '%'}</td>
        ${x.fresh && !x.views ? '<td class="r"><span class="mu2" title="Индекс посчитается, когда пост наберёт просмотры">—</span></td></tr>' : `<td class="r"><span class="num" style="font-size:16px;color:${x.index >= 120 ? 'var(--ok)' : x.index < 80 ? 'var(--rd)' : 'var(--tx)'}">${x.index}</span><div class="bar" style="width:70px;margin-left:auto;margin-top:4px"><i style="width:${Math.min(100, x.index / 2)}%;${x.index < 80 ? 'background:var(--rd)' : ''}"></i></div></td></tr>`}`).join('')}
        </tbody></table></div><div class="hint" style="padding:10px 12px">Индекс — сравнение с типичным постом вашей сети: 100 = как обычно, 150 = в полтора раза лучше. Учитывает просмотры (60%) и вовлечённость (40%), поэтому VK и Telegram можно сравнивать между собой.</div>`
        : (st.q || st.kind) ? `<div class="empty">${ic('search')}<b>Ничего не найдено</b><span>${st.q ? `По запросу «${esc(st.q)}» постов нет` : 'Постов такого типа нет'} за выбранный период.</span><button class="btn btn-g btn-s" id="ps-reset">${ic('x')} Сбросить фильтры</button></div>`
        : `<div class="empty">${ic('list')}<b>Нет постов за период</b><span>${P.demo || P.vk_group || P.tg ? 'Попробуйте выбрать период побольше или обновить статистику' : 'Подключите группы — программа загрузит историю постов'}</span></div>`;
      $$('#ps-list [data-t]').forEach(x => x.onclick = () => S.openTarget(+x.dataset.t));
      if ($('#ps-reset')) $('#ps-reset').onclick = () => { st.q = ''; st.kind = ''; $('#ps-q').value = ''; $('#ps-kind').value = ''; draw(); };
      $$('#ps-list th[data-s]').forEach(x => x.onclick = () => { st.sort = x.dataset.s; $$('#ps-quick button').forEach(b => b.classList.toggle('on', b.dataset.s === st.sort)); draw(); });
    };
    $$('#ps-days button').forEach(b => b.onclick = () => { st.days = +b.dataset.d; $$('#ps-days button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $$('#ps-net button').forEach(b => b.onclick = () => { st.net = b.dataset.n; $$('#ps-net button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $$('#ps-quick button').forEach(b => b.onclick = () => { st.sort = b.dataset.s; $$('#ps-quick button').forEach(x => x.classList.toggle('on', x === b)); draw(); });
    $('#ps-kind').onchange = e => { st.kind = e.target.value; draw(); };
    $('#ps-q').oninput = S.debounce(e => { st.q = e.target.value; draw(); }, 300);
    await draw();
  };
})();
