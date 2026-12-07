"""Отчёт для клиента: красивая страница для печати / сохранения в PDF."""
import datetime
import html
import time

from . import analytics, db

E = lambda s: html.escape(str(s or ''))  # noqa: E731


def _n(v):
    return f'{int(v):,}'.replace(',', ' ')


def _delta(d):
    if d is None:
        return '<span class="d">—</span>'
    return f'<span class="d {"up" if d >= 0 else "down"}">{"▲" if d >= 0 else "▼"} {abs(d)}%</span>'


def _chart(daily, w=700, h=180):
    vals = [d['views'] for d in daily]
    mx = max(vals + [1])
    n = len(vals)
    bw = w / max(n, 1)
    bars = ''.join(f'<rect x="{i * bw + bw * .15:.1f}" y="{h - 20 - v / mx * (h - 30):.1f}" width="{bw * .7:.1f}" height="{max(v / mx * (h - 30), 1 if v else 0):.1f}" rx="2" fill="url(#g)"/>'
                   for i, v in enumerate(vals))
    labels = ''.join(f'<text x="{i * bw + bw / 2:.1f}" y="{h - 4}" text-anchor="middle">{datetime.date.fromisoformat(d["day"]).strftime("%d.%m")}</text>'
                     for i, d in enumerate(daily) if i % max(1, n // 10) == 0)
    return f'<svg viewBox="0 0 {w} {h}" class="ch"><defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ec4899"/><stop offset="1" stop-color="#8b5cf6"/></linearGradient></defs>{bars}{labels}</svg>'


def html_report(pid, days):
    p = db.project(pid)
    r = analytics.report(pid, days)
    k = r['kpi']
    end = datetime.date.today()
    start = end - datetime.timedelta(days=days)
    fol = ''.join(f'<div class="kpi"><div class="l">Подписчики {"VK" if n == "vk" else "Telegram"}</div><div class="v">{_n(f["now"])}</div><span class="d {"up" if f["delta"] >= 0 else "down"}">{"+" if f["delta"] >= 0 else ""}{f["delta"]} за период</span></div>'
                  for n, f in r['followers'].items())

    def rows(items):
        return ''.join(f'<tr><td>{"VK" if t["net"] == "vk" else "TG"}</td><td>{time.strftime("%d.%m %H:%M", time.localtime(t["published_at"]))}</td>'
                       f'<td class="tx">{E(t["text"][:140])}</td><td>{analytics.KIND.get(t["kind"], t["kind"])}</td><td class="r">{_n(t["views"])}</td><td class="r">{t["er"]}%</td><td class="r"><b>{t["index"]}</b></td></tr>' for t in items)
    kinds = ''.join(f'<tr><td>{E(x["label"])}</td><td class="r">{x["n"]}</td><td class="r">{_n(x["views"])}</td><td class="r">{x["er"]}%</td><td class="r"><b>{x["idx"]}</b></td></tr>' for x in r['by_kind'])
    tips = ''.join(f'<li>{E(t["m"])}</li>' for t in r['tips'])
    slots = ', '.join(f'{analytics.DAYS[s["day"]]} {s["hour"]:02d}:00' for s in r['best_slots']) or '—'
    def qn(n):  # «Кофейня «Зерно»» → без лишних кавычек, если в названии они уже есть
        return E(n) if '«' in n or '"' in n else '«' + E(n) + '»'
    nets = ' + '.join(x for x in [p.get('vk_group_name') and 'VK ' + qn(p['vk_group_name']), p.get('tg_channel_title') and 'Telegram ' + qn(p['tg_channel_title'])] if x)
    bottom_html = f'<h2>Публикации, которые сработали слабее</h2><table><tr><th>Сеть</th><th>Дата</th><th>Пост</th><th>Тип</th><th class="r">Просм.</th><th class="r">ER</th><th class="r">Индекс</th></tr>{rows(r["bottom"])}</table>' if r["bottom"] else ''
    return f'''<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Отчёт — {E(p["name"])}</title>
<style>
@font-face{{font-family:Manrope;src:url(/fonts/manrope-cyrillic.woff2);unicode-range:U+0400-045F}}@font-face{{font-family:Manrope;src:url(/fonts/manrope-latin.woff2);unicode-range:U+0000-00FF}}
@font-face{{font-family:Unbounded;src:url(/fonts/unbounded-cyrillic.woff2);unicode-range:U+0400-045F}}@font-face{{font-family:Unbounded;src:url(/fonts/unbounded-latin.woff2);unicode-range:U+0000-00FF}}
@font-face{{font-family:Oswald;src:url(/fonts/oswald-cyrillic.woff2);unicode-range:U+0400-045F}}@font-face{{font-family:Oswald;src:url(/fonts/oswald-latin.woff2);unicode-range:U+0000-00FF}}
*{{box-sizing:border-box}}body{{margin:0;font:500 13px/1.55 Manrope,system-ui,sans-serif;color:#1d1830;background:#f4f2fa}}
.page{{max-width:860px;margin:0 auto;background:#fff;min-height:100vh}}
.hd{{background:#07060d;color:#fff;padding:34px 40px;position:relative;overflow:hidden}}
.hd::after{{content:"";position:absolute;right:-80px;top:-120px;width:340px;height:340px;border-radius:50%;background:radial-gradient(closest-side,rgba(236,72,153,.45),transparent)}}
.hd h1{{font:700 26px Unbounded,sans-serif;margin:0 0 6px;letter-spacing:-.02em}}.hd .s{{color:#a6a1bd}}
.gt{{background:linear-gradient(100deg,#22d3ee,#8b5cf6 48%,#ec4899);-webkit-background-clip:text;background-clip:text;color:transparent}}
.bd{{padding:28px 40px 40px}}h2{{font:700 15px Unbounded,sans-serif;margin:28px 0 12px}}
.kpis{{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}}
.kpi{{border:1px solid #e7e3f3;border-radius:14px;padding:12px 14px}}.kpi .l{{color:#77728f;font-size:11.5px;font-weight:700}}
.kpi .v{{font:500 24px Oswald,sans-serif;margin:4px 0 2px}}.d{{font-size:11.5px;font-weight:700;color:#77728f}}.d.up{{color:#059669}}.d.down{{color:#e11d48}}
table{{width:100%;border-collapse:collapse;font-size:12px}}th{{text-align:left;color:#77728f;font-size:10.5px;text-transform:uppercase;letter-spacing:.06em;padding:6px 8px;border-bottom:1px solid #e7e3f3}}
td{{padding:7px 8px;border-bottom:1px solid #f0edf8;vertical-align:top}}.r{{text-align:right}}.tx{{max-width:330px}}
.ch{{width:100%;height:auto}}.ch text{{font:600 9px Manrope;fill:#77728f}}
ul{{margin:0;padding-left:18px}}li{{margin-bottom:6px}}
.ft{{margin-top:34px;padding-top:14px;border-top:1px solid #e7e3f3;color:#77728f;font-size:11.5px;display:flex;justify-content:space-between}}
.pr{{position:fixed;right:20px;bottom:20px;padding:12px 22px;border-radius:99px;border:0;background:linear-gradient(135deg,#8b5cf6,#ec4899);color:#fff;font:700 14px Manrope;cursor:pointer;box-shadow:0 10px 30px -10px #ec4899}}
@media print{{body{{background:#fff}}.pr{{display:none}}.page{{max-width:none}}h2{{break-after:avoid}}table,.kpis{{break-inside:avoid}}@page{{margin:10mm}}}}
</style></head><body><div class="page">
<div class="hd"><div class="s">Отчёт по сообществам · {start.strftime("%d.%m.%Y")} — {end.strftime("%d.%m.%Y")}</div><h1>{E(p["name"])}</h1><div class="s">{nets or "—"}</div></div>
<div class="bd">
<h2>Главное за {days} дней</h2>
<div class="kpis">
<div class="kpi"><div class="l">Публикаций</div><div class="v">{k["posts"]["v"]}</div>{_delta(k["posts"]["d"])}</div>
<div class="kpi"><div class="l">Просмотры</div><div class="v">{_n(k["views"]["v"])}</div>{_delta(k["views"]["d"])}</div>
<div class="kpi"><div class="l">Средний охват поста</div><div class="v">{_n(k["avg_views"]["v"])}</div>{_delta(k["avg_views"]["d"])}</div>
<div class="kpi"><div class="l">Вовлечённость (ER)</div><div class="v">{k["er"]["v"]}%</div>{_delta(k["er"]["d"])}</div>
<div class="kpi"><div class="l">Лайки и реакции</div><div class="v">{_n(k["likes"]["v"])}</div>{_delta(k["likes"]["d"])}</div>
<div class="kpi"><div class="l">Комментарии</div><div class="v">{_n(k["comments"]["v"])}</div>{_delta(k["comments"]["d"])}</div>
{fol}
</div>
<p class="d" style="margin-top:8px">Стрелки — изменение к предыдущим {days} дням.</p>
<h2>Просмотры по дням</h2>{_chart(r["daily"])}
<h2>Выводы и рекомендации</h2><ul>{tips}<li>Лучшее время для публикаций: <b>{slots}</b>.</li></ul>
<h2>Лучшие публикации</h2><table><tr><th>Сеть</th><th>Дата</th><th>Пост</th><th>Тип</th><th class="r">Просм.</th><th class="r">ER</th><th class="r">Индекс</th></tr>{rows(r["top"])}</table>
{bottom_html}
<h2>Форматы контента</h2><table><tr><th>Формат</th><th class="r">Постов</th><th class="r">Ср. просмотры</th><th class="r">ER</th><th class="r">Индекс</th></tr>{kinds}</table>
<p class="d">Индекс 100 — типичный пост сообщества. Учитывает просмотры (60%) и вовлечённость (40%).</p>
<div class="ft"><span>Подготовлено в Setchatka<b class="gt">SMM</b> · SetchatkaGlaza Studio</span><span>{datetime.datetime.now().strftime("%d.%m.%Y %H:%M")}</span></div>
</div></div><button class="pr" onclick="print()">Сохранить в PDF / Печать</button></body></html>'''

