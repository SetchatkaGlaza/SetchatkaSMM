"""Аналитика: KPI, лучшие/худшие посты, лучшее время, типы контента, длина, рубрики, рекомендации."""
import datetime
import re
import statistics
import time

from . import db

DAYS = ['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']
KIND = {'text': 'Текст', 'photo': 'Фото', 'gallery': 'Галерея', 'video': 'Видео', 'link': 'Ссылка', 'poll': 'Опрос',
        'doc': 'Файл', 'repost': 'Репост'}


def eng(t):
    return (t['likes'] or 0) + (t['reposts'] or 0) + (t['comments'] or 0)


def er(t):
    return round(eng(t) / t['views'] * 100, 2) if t['views'] else 0.0


def _targets(pid, start, end, net):
    sql = 'SELECT * FROM targets WHERE project_id=? AND deleted=0 AND scheduled=0 AND published_at>=? AND published_at<?'
    args = [pid, start, end]
    if net in ('vk', 'tg'):
        sql += ' AND net=?'
        args.append(net)
    return db.q(sql + ' ORDER BY published_at', args)


def _sum(ts):
    v = sum(t['views'] for t in ts)
    e = sum(eng(t) for t in ts)
    return {'posts': len(ts), 'views': v, 'avg_views': round(v / len(ts)) if ts else 0,
            'likes': sum(t['likes'] for t in ts), 'reposts': sum(t['reposts'] for t in ts),
            'comments': sum(t['comments'] for t in ts), 'er': round(e / v * 100, 2) if v else 0}


def delta(a, b):
    return None if not b else round((a - b) / b * 100, 1)


def followers(pid, start):
    out = {}
    for net in ('vk', 'tg'):
        rows = db.q('SELECT day, count FROM followers WHERE project_id=? AND net=? ORDER BY day', (pid, net))
        if not rows:
            continue
        sday = datetime.date.fromtimestamp(start).isoformat()
        before = [r for r in rows if r['day'] <= sday]
        base = before[-1]['count'] if before else rows[0]['count']
        out[net] = {'now': rows[-1]['count'], 'delta': rows[-1]['count'] - base,
                    'series': [r for r in rows if r['day'] >= sday] or rows[-1:]}
    return out


def tag_list(text):
    return [t.lower() for t in re.findall(r'#([\wа-яА-ЯёЁ]+)', text or '')]


def report(pid, days=30, net='all'):
    now = int(time.time())
    start, pstart = now - days * 86400, now - 2 * days * 86400
    ts = _targets(pid, start, now, net)
    prev = _targets(pid, pstart, start, net)
    cur, old = _sum(ts), _sum(prev)
    kpi = {k: {'v': cur[k], 'd': delta(cur[k], old[k])} for k in cur}
    fol = followers(pid, start) if net == 'all' else {k: v for k, v in followers(pid, start).items() if k == net}

    # рейтинг постов: индекс относительно медианы своей сети (VK и TG нельзя сравнивать в лоб)
    med = {}
    for n in ('vk', 'tg'):
        vs = [t['views'] for t in ts if t['net'] == n and t['views']]
        es = [er(t) for t in ts if t['net'] == n and t['views']]
        med[n] = (statistics.median(vs) if vs else 1, statistics.median(es) if es else 1)
    rows = []
    for t in ts:
        mv, me = med.get(t['net'], (1, 1))
        idx = round((0.6 * (t['views'] / mv if mv else 0) + 0.4 * (er(t) / me if me else 0)) * 100)
        rows.append({**{k: t[k] for k in ('id', 'net', 'ext_id', 'url', 'published_at', 'kind', 'views', 'likes', 'reposts', 'comments', 'post_id')},
                     'text': (t['text'] or '')[:220], 'er': er(t), 'index': idx, 'fresh': now - (t['published_at'] or now) < 86400})
    ranked = sorted([r for r in rows if not r['fresh']], key=lambda r: -r['index'])
    top, bottom = ranked[:5], list(reversed(ranked[-5:])) if len(ranked) > 5 else []

    # по дням
    daily = {}
    for i in range(days):
        d = datetime.date.fromtimestamp(start + (i + 1) * 86400).isoformat()
        daily[d] = {'day': d, 'views': 0, 'eng': 0, 'posts': 0, 'vk': 0, 'tg': 0}
    for t in ts:
        d = datetime.date.fromtimestamp(t['published_at']).isoformat()
        if d in daily:
            daily[d]['views'] += t['views']
            daily[d]['eng'] += eng(t)
            daily[d]['posts'] += 1
            daily[d][t['net']] += t['views']

    # тепловая карта день × час (средний индекс)
    heat = [[{'n': 0, 'idx': 0, 'views': 0} for _ in range(24)] for _ in range(7)]
    for r in rows:
        if r['fresh']:
            continue
        lt = time.localtime(r['published_at'])
        c = heat[lt.tm_wday][lt.tm_hour]
        c['n'] += 1
        c['idx'] += r['index']
        c['views'] += r['views']
    slots = []
    for d in range(7):
        for h in range(24):
            c = heat[d][h]
            if c['n']:
                c['idx'] = round(c['idx'] / c['n'])
                c['views'] = round(c['views'] / c['n'])
                slots.append({'day': d, 'hour': h, 'idx': c['idx'], 'n': c['n']})
    best_slots = sorted([s for s in slots if s['n'] >= 2] or slots, key=lambda s: -s['idx'])[:3]
    hours = []
    for h in range(24):
        cs = [heat[d][h] for d in range(7) if heat[d][h]['n']]
        n = sum(c['n'] for c in cs)
        hours.append({'hour': h, 'n': n, 'idx': round(sum(c['idx'] * c['n'] for c in cs) / n) if n else 0})
    wdays = []
    for d in range(7):
        cs = [c for c in heat[d] if c['n']]
        n = sum(c['n'] for c in cs)
        wdays.append({'day': DAYS[d], 'n': n, 'idx': round(sum(c['idx'] * c['n'] for c in cs) / n) if n else 0})

    def group(keyf, labels=None):
        g = {}
        for r in rows:
            if r['fresh']:
                continue
            for k in keyf(r):
                g.setdefault(k, []).append(r)
        out = [{'key': k, 'label': (labels or {}).get(k, k), 'n': len(v), 'views': round(sum(x['views'] for x in v) / len(v)),
                'er': round(sum(x['er'] for x in v) / len(v), 2), 'idx': round(sum(x['index'] for x in v) / len(v))} for k, v in g.items()]
        return sorted(out, key=lambda x: -x['idx'])

    by_kind = group(lambda r: [r['kind']], KIND)

    full_text = {t['id']: t['text'] or '' for t in ts}

    LEN_B = ['до 100', '100–300', '300–800', '800–1500', '1500+']

    def lb(r):
        n = len(full_text.get(r['id'], ''))
        return [LEN_B[0] if n < 100 else LEN_B[1] if n < 300 else LEN_B[2] if n < 800 else LEN_B[3] if n < 1500 else LEN_B[4]]
    by_len = sorted(group(lb), key=lambda x: LEN_B.index(x['key']))  # от коротких к длинным
    by_tag = [x for x in group(lambda r: tag_list(full_text.get(r['id']))) if x['n'] >= 2][:12]
    rub = {p['id']: p['rubric'] for p in db.q("SELECT id, rubric FROM posts WHERE project_id=? AND rubric!=''", (pid,))}
    by_rubric = group(lambda r: [rub[r['post_id']]] if r.get('post_id') in rub else [])
    by_net = {n: _sum([t for t in ts if t['net'] == n]) for n in ('vk', 'tg')}

    # кросспосты: один и тот же пост в VK и TG
    cross = []
    pids = {}
    for r in rows:
        if r.get('post_id'):
            pids.setdefault(r['post_id'], {})[r['net']] = r
    for k, v in pids.items():
        if 'vk' in v and 'tg' in v:
            cross.append({'text': v['vk']['text'][:120], 'vk': v['vk'], 'tg': v['tg']})

    # частота
    pts = sorted(t['published_at'] for t in ts)
    gaps = [(b - a) / 3600 for a, b in zip(pts, pts[1:])]
    freq = {'per_week': round(len(ts) / max(days, 1) * 7, 1), 'avg_gap_h': round(sum(gaps) / len(gaps), 1) if gaps else None}

    return {'days': days, 'net': net, 'kpi': kpi, 'followers': fol, 'daily': list(daily.values()), 'top': top, 'bottom': bottom,
            'heat': heat, 'best_slots': best_slots, 'hours': hours, 'wdays': wdays, 'by_kind': by_kind, 'by_len': by_len,
            'by_tag': by_tag, 'by_rubric': by_rubric, 'by_net': by_net, 'cross': cross[:10], 'freq': freq,
            'tips': tips(cur, old, by_kind, by_len, best_slots, by_tag, freq, fol, by_net, len(ranked)), 'all': rows}


def tips(cur, old, by_kind, by_len, best_slots, by_tag, freq, fol, by_net, n):
    out = []
    if n < 6:
        out.append({'t': 'info', 'm': 'Пока мало данных: советы станут точнее, когда наберётся хотя бы 10–15 постов за период.'})
        if n == 0:
            return out
    if len(by_kind) >= 2:
        b, w = by_kind[0], by_kind[-1]
        if b['views'] and w['views'] and b['idx'] > w['idx'] * 1.15:
            out.append({'t': 'good', 'm': f'Лучше всего заходят посты типа «{b["label"]}»: в среднем {b["views"]} просмотров и ER {b["er"]}%. '
                                          f'Хуже всего — «{w["label"]}» ({w["views"]} просмотров). Делайте больше «{b["label"].lower()}».'})
    if best_slots:
        s = best_slots[0]
        out.append({'t': 'time', 'm': f'Лучшее время публикации: {DAYS[s["day"]]} около {s["hour"]:02d}:00 '
                                      f'(индекс {s["idx"]} при среднем 100). Настройте слоты очереди на это время.'})
    solid = [x for x in by_len if x['n'] >= 3]
    if len(solid) >= 2:
        b = max(solid, key=lambda x: x['idx'])
        out.append({'t': 'text', 'm': f'Оптимальная длина текста — {b["label"]} символов: такие посты набирают индекс {b["idx"]}.'})
    if by_tag:
        out.append({'t': 'tag', 'm': 'Самые сильные хештеги/рубрики: ' + ', '.join(f'#{x["key"]} ({x["idx"]})' for x in by_tag[:3]) + '.'})
    if freq['per_week'] and freq['per_week'] < 3:
        out.append({'t': 'warn', 'm': f'Вы публикуете {freq["per_week"]} поста в неделю. Для роста держите ритм 4–7 постов в неделю — используйте очередь.'})
    elif freq['per_week'] > 21:
        out.append({'t': 'warn', 'm': f'{freq["per_week"]} постов в неделю — много: охват каждого поста может падать. Проверьте, не снижается ли средний охват.'})
    d = delta(cur['avg_views'], old['avg_views'])
    if d is not None:
        out.append({'t': 'good' if d >= 0 else 'warn', 'm': f'Средний охват поста {"вырос" if d >= 0 else "упал"} на {abs(d)}% к прошлому периоду.'})
    if cur['er'] and cur['er'] < 1:
        out.append({'t': 'warn', 'm': f'ER {cur["er"]}% — ниже 1%. Добавляйте вопросы и опросы в конце постов, отвечайте на комментарии быстрее.'})
    elif cur['er'] >= 5:
        out.append({'t': 'good', 'm': f'ER {cur["er"]}% — это отличная вовлечённость (норма для сообществ 1–3%).'})
    for net, f in (fol or {}).items():
        if f['delta'] < 0:
            out.append({'t': 'warn', 'm': f'{"VK" if net == "vk" else "Telegram"}: за период минус {abs(f["delta"])} подписчиков. Посмотрите худшие посты — после каких были отписки.'})
    if by_net.get('vk', {}).get('posts') and by_net.get('tg', {}).get('posts'):
        v, t = by_net['vk'], by_net['tg']
        if v['er'] and t['er']:
            better = 'VK' if v['er'] > t['er'] else 'Telegram'
            out.append({'t': 'info', 'm': f'Вовлечённость выше в {better}: VK {v["er"]}% против Telegram {t["er"]}%.'})
    return out


def best_times(pid, n=3):
    r = report(pid, 90)
    return [{'day': s['day'], 'hour': s['hour'], 'label': f'{DAYS[s["day"]]} {s["hour"]:02d}:00', 'idx': s['idx']} for s in r['best_slots'][:n]]


def csv(pid, days):
    r = report(pid, days)
    lines = ['Сеть;Дата;Тип;Просмотры;Лайки/реакции;Репосты;Комментарии;ER %;Индекс;Ссылка;Текст']
    for x in sorted(r['all'], key=lambda x: -x['published_at']):
        txt = (x['text'] or '').replace('\n', ' ').replace(';', ',')[:200]
        lines.append(';'.join(map(str, ['VK' if x['net'] == 'vk' else 'Telegram', time.strftime('%d.%m.%Y %H:%M', time.localtime(x['published_at'])),
                                        KIND.get(x['kind'], x['kind']), x['views'], x['likes'], x['reposts'], x['comments'],
                                        str(x['er']).replace('.', ','), x['index'], x['url'] or '', txt])))
    return '\ufeff' + '\r\n'.join(lines)
