/* Графики на SVG без библиотек */
'use strict';
(() => {
  const { esc } = S;
  const nice = max => { if (max <= 0) return 1; const p = Math.pow(10, Math.floor(Math.log10(max))); const f = max / p; return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * p; };

  /* series: [{name, color, values:[..], fill?:bool}], labels: [...] */
  S.lineChart = (el, { labels, series, height = 240, fmt = S.n, tipLabel = l => l }) => {
    const W = Math.max(el.clientWidth || 600, 320), H = height, pl = 46, pr = 12, pt = 14, pb = 28;
    const iw = W - pl - pr, ih = H - pt - pb, n = labels.length;
    const max = nice(Math.max(1, ...series.flatMap(s => s.values)));
    const x = i => pl + (n <= 1 ? iw / 2 : i * iw / (n - 1)), y = v => pt + ih - v / max * ih;
    let g = '';
    for (let i = 0; i <= 4; i++) { const v = max * i / 4, yy = y(v); g += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${yy}" y2="${yy}"/><text class="ax" x="${pl - 8}" y="${yy + 3}" text-anchor="end">${fmt(v)}</text>`; }
    const step = Math.ceil(n / Math.max(2, Math.floor(iw / 70)));
    labels.forEach((l, i) => { if (i % step === 0 || i === n - 1) g += `<text class="ax" x="${x(i)}" y="${H - 8}" text-anchor="middle">${esc(l)}</text>`; });
    const uid = 'g' + Math.random().toString(36).slice(2, 8);
    series.forEach((s, si) => {
      const pts = s.values.map((v, i) => [x(i), y(v)]);
      const path = pts.map((p, i) => {
        if (!i) return `M${p[0]},${p[1]}`;
        const q = pts[i - 1], cx = (q[0] + p[0]) / 2;
        return `C${cx},${q[1]} ${cx},${p[1]} ${p[0]},${p[1]}`;
      }).join('');
      if (s.fill !== false) g += `<defs><linearGradient id="${uid}${si}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${s.color}" stop-opacity=".35"/><stop offset="1" stop-color="${s.color}" stop-opacity="0"/></linearGradient></defs><path d="${path}L${x(n - 1)},${pt + ih}L${x(0)},${pt + ih}Z" fill="url(#${uid}${si})"/>`;
      g += `<path d="${path}" fill="none" stroke="${s.color}" stroke-width="2.2" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="4 4"' : ''}/>`;
    });
    g += `<line class="cur" x1="0" x2="0" y1="${pt}" y2="${pt + ih}" stroke="rgba(255,255,255,.25)" stroke-dasharray="3 3" style="display:none"/>`;
    series.forEach((s, si) => g += `<circle class="pt${si}" r="4.5" fill="${s.color}" stroke="#0c0a17" stroke-width="2" style="display:none"/>`);
    el.innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="height:${H}px">${g}<rect x="${pl}" y="${pt}" width="${iw}" height="${ih}" fill="transparent" class="hit"/></svg></div>`;
    const svg = el.querySelector('svg'), wrap = el.querySelector('.chart');
    const tt = document.createElement('div'); tt.className = 'chart-tt'; tt.hidden = true; wrap.append(tt);
    svg.querySelector('.hit').addEventListener('mousemove', e => {
      const r = svg.getBoundingClientRect(), mx = (e.clientX - r.left) * W / r.width;
      const i = Math.max(0, Math.min(n - 1, Math.round((mx - pl) / (iw / Math.max(1, n - 1)))));
      const cl = svg.querySelector('.cur'); cl.style.display = ''; cl.setAttribute('x1', x(i)); cl.setAttribute('x2', x(i));
      series.forEach((s, si) => { const c = svg.querySelector('.pt' + si); c.style.display = ''; c.setAttribute('cx', x(i)); c.setAttribute('cy', y(s.values[i])); });
      tt.hidden = false;
      tt.innerHTML = `<div class="mu" style="margin-bottom:4px">${esc(tipLabel(labels[i], i))}</div>` + series.map(s => `<div><i style="display:inline-block;width:8px;height:8px;border-radius:2px;background:${s.color};margin-right:6px"></i>${esc(s.name)}: <b>${S.nf(s.values[i])}</b></div>`).join('');
      tt.style.left = (x(i) / W * r.width) + 'px'; tt.style.top = (Math.min(...series.map(s => y(s.values[i]))) / H * r.height) + 'px';
    });
    svg.querySelector('.hit').addEventListener('mouseleave', () => { tt.hidden = true; svg.querySelectorAll('[class^=pt],.cur').forEach(c => c.style.display = 'none'); });
  };

  /* вертикальные столбики */
  S.barChart = (el, { labels, values, colors, height = 200, fmt = S.n, tips }) => {
    const W = Math.max(el.clientWidth || 500, 280), H = height, pl = 40, pr = 8, pt = 12, pb = 26;
    const iw = W - pl - pr, ih = H - pt - pb, n = values.length, max = nice(Math.max(1, ...values));
    const bw = iw / n, y = v => pt + ih - v / max * ih;
    let g = '';
    for (let i = 0; i <= 3; i++) { const v = max * i / 3; g += `<line class="gl" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text class="ax" x="${pl - 6}" y="${y(v) + 3}" text-anchor="end">${fmt(v)}</text>`; }
    values.forEach((v, i) => {
      const bx = pl + i * bw + bw * .18, w = bw * .64, hh = Math.max(v ? 2 : 0, ih - (y(v) - pt));
      g += `<rect x="${bx}" y="${pt + ih - hh}" width="${w}" height="${hh}" rx="${Math.min(5, w / 3)}" fill="${Array.isArray(colors) ? colors[i] : colors || 'url(#bg1)'}" data-i="${i}" style="cursor:default"><title>${esc(tips ? tips[i] : labels[i] + ': ' + S.nf(v))}</title></rect>`;
      if (n <= 31 && (n <= 12 || i % 2 === 0)) g += `<text class="ax" x="${bx + w / 2}" y="${H - 8}" text-anchor="middle">${esc(labels[i])}</text>`;
    });
    el.innerHTML = `<div class="chart"><svg viewBox="0 0 ${W} ${H}" style="height:${H}px"><defs><linearGradient id="bg1" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ec4899"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>${g}</svg></div>`;
  };

  /* кольцо */
  S.donut = (el, { items, size = 150, label = '' }) => {
    const total = items.reduce((a, b) => a + b.value, 0) || 1, r = 52, c = 2 * Math.PI * r;
    let off = 0, g = '';
    items.forEach(it => { const l = it.value / total * c; g += `<circle r="${r}" cx="70" cy="70" fill="none" stroke="${it.color}" stroke-width="16" stroke-dasharray="${l} ${c - l}" stroke-dashoffset="${-off}" transform="rotate(-90 70 70)"><title>${esc(it.name)}: ${S.nf(it.value)}</title></circle>`; off += l; });
    el.innerHTML = `<div class="row" style="gap:18px;flex-wrap:nowrap"><svg viewBox="0 0 140 140" style="width:${size}px;flex:none"><circle r="${r}" cx="70" cy="70" fill="none" stroke="rgba(255,255,255,.05)" stroke-width="16"/>${g}<text x="70" y="68" text-anchor="middle" fill="#fff" style="font:500 22px Oswald">${S.n(total)}</text><text x="70" y="86" text-anchor="middle" fill="#77728f" style="font:600 10px Manrope">${esc(label)}</text></svg><div class="col" style="gap:8px;flex:1">${items.map(it => `<div class="row" style="gap:8px;font-size:13px"><i style="width:10px;height:10px;border-radius:3px;background:${it.color}"></i><span style="flex:1">${esc(it.name)}</span><b class="num">${Math.round(it.value / total * 100)}%</b></div>`).join('')}</div></div>`;
  };

  S.spark = (values, color = '#8b5cf6', w = 120, h = 34) => {
    if (!values.length) return '';
    const max = Math.max(...values), min = Math.min(...values);
    const pts = values.map((v, i) => `${(i / Math.max(1, values.length - 1) * w).toFixed(1)},${(h - 2 - (v - min) / (max - min || 1) * (h - 4)).toFixed(1)}`).join(' ');
    return `<svg viewBox="0 0 ${w} ${h}" style="width:${w}px;height:${h}px"><polyline points="${pts}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  };

  /* тепловая карта день × час */
  S.heatmap = (el, heat) => {
    const days = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'];
    const max = Math.max(1, ...heat.flat().map(c => c.idx));
    let h = '<div class="heat"><div></div>';
    for (let i = 0; i < 24; i++) h += `<div class="h">${i % 3 === 0 ? i : ''}</div>`;
    heat.forEach((row, d) => {
      h += `<div style="align-self:center">${days[d]}</div>`;
      row.forEach((c, hr) => {
        const a = c.n ? .15 + .85 * c.idx / max : 0;
        const col = c.n ? (c.idx >= 100 ? `rgba(236,72,153,${a.toFixed(2)})` : `rgba(139,92,246,${a.toFixed(2)})`) : '';
        h += `<div class="c" ${c.n ? `data-n="${c.n}"` : ''} style="${col ? 'background:' + col : ''}" title="${days[d]} ${S.pad(hr)}:00 — ${c.n ? `${c.n} ${S.plural(c.n, 'пост', 'поста', 'постов')}, ср. ${S.nf(c.views)} просмотров, индекс ${c.idx}` : 'нет постов'}"></div>`;
      });
    });
    el.innerHTML = h + '</div><div class="legend" style="margin-top:10px"><span><i style="background:rgba(139,92,246,.6)"></i>ниже среднего</span><span><i style="background:rgba(236,72,153,.9)"></i>выше среднего</span><span class="mu2">Индекс 100 = средний пост. Наведите на клетку.</span></div>';
  };

  S.hbars = (items, { valueKey = 'idx', fmt = v => v, color } = {}) => {
    const max = Math.max(1, ...items.map(i => i[valueKey]));
    return `<div class="hbars">${items.map(i => `<div class="hbar"><span title="${esc(i.label)}" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(i.label)} <span class="mu2">· ${i.n}</span></span><div class="bar"><i style="width:${(i[valueKey] / max * 100).toFixed(1)}%;${color ? 'background:' + color : ''}"></i></div><span class="v">${fmt(i[valueKey], i)}</span></div>`).join('')}</div>`;
  };
})();
