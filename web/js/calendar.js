/* Контент-календарь */
'use strict';
S.routes.calendar = async (v, params) => {
  const { esc, ic } = S, P = S.P;
  let base = S.cache.calBase || new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  let mode = S.cache.calMode || (innerWidth < 600 ? 'list' : 'month');  // на телефоне месяц не читается — сразу список
  const top = () => S.top('Календарь', 'Перетаскивайте запланированные посты между днями', `<div class="seg" id="cl-mode"><button data-m="month" class="${mode === 'month' ? 'on' : ''}">Месяц</button><button data-m="list" class="${mode === 'list' ? 'on' : ''}">Список</button></div><button class="btn btn-g btn-i btn-s" id="cl-prev" title="Предыдущий период">‹</button><button class="btn btn-g btn-s" id="cl-today" style="min-width:150px">${S.MONTHS1[base.getMonth()]} ${base.getFullYear()}</button><button class="btn btn-g btn-i btn-s" id="cl-next" title="Следующий период">›</button><a class="btn btn-p btn-s" href="#/compose">${ic('plus')} Пост</a>`);

  const draw = async () => {
    top();
    $('#cl-prev').onclick = () => { base = new Date(base.getFullYear(), base.getMonth() - 1, 1); S.cache.calBase = base; draw(); };
    $('#cl-next').onclick = () => { base = new Date(base.getFullYear(), base.getMonth() + 1, 1); S.cache.calBase = base; draw(); };
    $('#cl-today').onclick = () => { base = new Date(new Date().getFullYear(), new Date().getMonth(), 1); S.cache.calBase = base; draw(); };
    $$('#cl-mode button').forEach(b => b.onclick = () => { mode = S.cache.calMode = b.dataset.m; draw(); });
    const start = new Date(base); start.setDate(1 - ((base.getDay() + 6) % 7));
    const end = new Date(start); end.setDate(start.getDate() + 42);
    const from = mode === 'list' ? Math.floor(Date.now() / 1000) - 86400 : start.getTime() / 1000, to = mode === 'list' ? from + 86400 * 120 : end.getTime() / 1000;
    const data = await S.get(`/api/calendar?project=${P.id}&from=${from}&to=${to}`);
    const rcol = Object.fromEntries(data.rubrics.map(r => [r.name, r.color]));
    // объединяем VK+TG одного поста
    const pub = [], byPost = {};
    for (const t of data.published) {
      if (t.post_id && byPost[t.post_id]) { byPost[t.post_id].nets.push(t.net); byPost[t.post_id].views += t.views; continue; }
      const e = { ...t, nets: [t.net] }; pub.push(e); if (t.post_id) byPost[t.post_id] = e;
    }
    const evs = [
      ...data.scheduled.map(p => ({ kind: p.status === 'scheduled' ? 'sch' : 'err', ts: p.publish_at, text: p.text, nets: p.targets, id: p.id, rubric: p.rubric, vkq: p.published.some(t => t.scheduled), err: p.error })),
      ...pub.map(t => ({ kind: 'pub', ts: t.published_at, text: t.text, nets: t.nets, tid: t.id, rubric: t.rubric, views: t.views })),
    ].sort((a, b) => a.ts - b.ts);
    const evHtml = e => `<div class="ev ${e.kind === 'pub' ? '' : e.kind}" style="--c:${rcol[e.rubric] || (e.kind === 'pub' ? '#77728f' : '#ec4899')}" ${e.kind === 'sch' ? `draggable="true" data-id="${e.id}"` : e.kind === 'err' ? `data-id="${e.id}"` : `data-tid="${e.tid}"`} title="${esc(S.clip(e.text, 300))}${e.err ? '\n⚠ ' + esc(e.err) : ''}"><div class="h"><span class="t">${S.time(e.ts)}</span>${e.nets.map(n => S.net(n, 1)).join('')}<span class="sp"></span>${e.kind === 'pub' ? `<span class="v">${ic('eye')}${S.nk(e.views)}</span>` : e.kind === 'err' ? ic('warn', 'bad') : e.kind === 'sch' ? `<span class="v">${ic('clock')}</span>` : ''}</div><span class="s">${esc(S.clip(e.text, 80)) || '…'}</span></div>`;
    const v2 = v;
    if (mode === 'list') {
      const sch = evs.filter(e => e.kind !== 'pub');
      const groups = {};
      sch.forEach(e => { const d = new Date(e.ts * 1000).toDateString(); (groups[d] = groups[d] || []).push(e); });
      v2.innerHTML = `${S.demoBanner()}<div class="card">${Object.keys(groups).length ? Object.entries(groups).map(([d, es]) => `<div style="margin-bottom:18px"><div class="lbl" style="margin-bottom:8px">${(x => x.charAt(0).toUpperCase() + x.slice(1))(new Date(d).toLocaleDateString('ru-RU', { weekday: 'long', day: 'numeric', month: 'long' }))}${new Date(d).toDateString() === new Date().toDateString() ? ' · сегодня' : new Date(d).toDateString() === new Date(Date.now() + 864e5).toDateString() ? ' · завтра' : ''}</div>${es.map(e => `<div class="post-mini" data-id="${e.id}"><div class="rank" style="width:auto;padding:0 10px;font:500 15px var(--fn);background:rgba(236,72,153,.12);color:#f9a8d4">${S.time(e.ts)}</div><div class="tx"><div>${esc(S.clip(e.text, 220))}</div><div class="st">${e.nets.map(n => S.net(n, 1)).join('')}${e.rubric ? `<span class="pill" style="color:${rcol[e.rubric] || ''}">${esc(e.rubric)}</span>` : ''}${e.vkq ? '<span class="pill vk">в отложке VK</span>' : ''}${e.kind === 'err' ? `<span class="pill bad">${esc(S.clip(e.err, 80))}</span>` : ''}</div></div><button class="btn btn-g btn-xs" data-now="${e.id}">${ic('send')} Сейчас</button></div>`).join('')}</div>`).join('') : `<div class="empty">${ic('cal')}<b>Очередь пуста</b><span>Запланируйте посты — они появятся здесь</span><a class="btn btn-p btn-s" href="#/compose">${ic('plus')} Создать пост</a></div>`}</div>`;
      $$('.post-mini[data-id]', v2).forEach(x => x.onclick = e => { if (e.target.closest('[data-now]')) return; location.hash = '#/compose?id=' + x.dataset.id; });
      $$('[data-now]', v2).forEach(b => b.onclick = e => S.busy(b, async () => { if (!(await S.confirm('Опубликовать этот пост прямо сейчас?', { ok: 'Опубликовать' }))) return; const r = await S.try(() => S.put('/api/posts/' + b.dataset.now, { action: 'now' })); if (r) { S.toast(r.result && r.result.ok ? 'Опубликовано' : 'Ошибка: ' + Object.values((r.result || {}).errors || {}).join('; '), r.result && r.result.ok ? 'ok' : 'err'); draw(); } }));
      return;
    }
    const today = new Date().toDateString();
    let cells = '';
    for (let i = 0; i < 42; i++) {
      const d = new Date(start); d.setDate(start.getDate() + i);
      const de = evs.filter(e => new Date(e.ts * 1000).toDateString() === d.toDateString());
      const iso = `${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-${S.pad(d.getDate())}`;
      cells += `<div class="day ${d.getMonth() !== base.getMonth() ? 'out' : ''} ${d.toDateString() === today ? 'today' : ''}" data-day="${iso}"><div class="dn"><b>${d.getDate()}</b>${d >= new Date(new Date().toDateString()) ? `<a class="add" href="#/compose?date=${iso}" title="Пост на этот день">${ic('plus')}</a>` : ''}</div>${de.slice(0, 3).map(evHtml).join('')}${de.length > 3 ? `<div class="ev more" data-more="${iso}">ещё ${de.length - 3}</div>` : ''}</div>`;
    }
    const nSch = data.scheduled.filter(p => p.status === 'scheduled').length;
    v2.innerHTML = `${S.demoBanner()}<div class="cal-h">${['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map(d => `<div>${d}</div>`).join('')}</div><div class="cal">${cells}</div>
    <div class="row" style="margin-top:14px"><div class="legend"><span><i style="background:rgba(236,72,153,.6)"></i>запланировано (${nSch})</span><span><i style="background:rgba(255,255,255,.2)"></i>опубликовано · справа просмотры</span><span><i style="background:rgba(244,63,94,.7)"></i>ошибка</span>${data.rubrics.map(r => `<span><i style="background:${r.color}"></i>${esc(r.name)}</span>`).join('')}</div></div>`;
    $$('.ev[data-id]', v2).forEach(x => x.onclick = () => location.hash = '#/compose?id=' + x.dataset.id);
    $$('.ev[data-tid]', v2).forEach(x => x.onclick = () => S.openTarget(+x.dataset.tid));
    $$('[data-more]', v2).forEach(x => x.onclick = () => {
      const de = evs.filter(e => { const d = new Date(e.ts * 1000); return `${d.getFullYear()}-${S.pad(d.getMonth() + 1)}-${S.pad(d.getDate())}` === x.dataset.more; });
      const m = S.modal({ title: new Date(x.dataset.more).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }), body: `<div class="col" style="gap:6px">${de.map(evHtml).join('')}</div>` });
      $$('.ev[data-id]', m.el).forEach(y => y.onclick = () => { m.close(); location.hash = '#/compose?id=' + y.dataset.id; });
      $$('.ev[data-tid]', m.el).forEach(y => y.onclick = () => { m.close(); S.openTarget(+y.dataset.tid); });
    });
    // перетаскивание
    let drag = null;
    $$('.ev[draggable]', v2).forEach(x => { x.ondragstart = e => { drag = +x.dataset.id; e.dataTransfer.effectAllowed = 'move'; x.style.opacity = .4; }; x.ondragend = () => { x.style.opacity = ''; }; });
    $$('.day', v2).forEach(d => {
      d.ondragover = e => { if (drag) { e.preventDefault(); d.classList.add('over'); } };
      d.ondragleave = () => d.classList.remove('over');
      d.ondrop = async e => {
        e.preventDefault(); d.classList.remove('over'); if (!drag) return;
        const p = data.scheduled.find(x => x.id === drag); drag = null;
        const old = new Date(p.publish_at * 1000), [y, mo, da] = d.dataset.day.split('-').map(Number);
        const nt = new Date(y, mo - 1, da, old.getHours(), old.getMinutes()).getTime() / 1000;
        if (nt < Date.now() / 1000) return S.toast('Нельзя перенести в прошлое', 'err');
        const r = await S.try(() => S.put('/api/posts/' + p.id, { publish_at: nt, action: 'schedule' }));
        if (r) { S.toast(`Перенесено на ${S.dt(nt)}`, 'ok'); draw(); }
      };
    });
  };
  await draw();
  S.onEvent = S.debounce(() => draw(), 4000);
};
