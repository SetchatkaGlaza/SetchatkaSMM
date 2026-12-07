"""Публикация постов в VK и Telegram + планировщик."""
import datetime
import os
import random
import re
import threading
import time
import traceback

from . import db, tg, vk
from .db import jl

_pub_lock = threading.Lock()


def project_settings(p):
    s = {'vk_native_schedule': True, 'signature_vk': True, 'signature_tg': True,
         'slots': ['10:00', '19:00'], 'autoreply': [], 'welcome': '', 'offhours': {'on': False, 'from': '21:00', 'to': '09:00', 'text': ''},
         'stopwords': [], 'stop_autodelete': False, 'utm': False}
    s.update(jl(p.get('settings'), {}) or {})
    return s


def media_files(post):
    out = []
    for mid in jl(post['media'], []) or []:
        m = db.one('SELECT * FROM media WHERE id=?', (mid,))
        if m and os.path.exists(m['path']):
            out.append(m)
    return out


def add_utm(text, net, campaign='smm'):
    def rep(m):
        u = m.group(0)
        if 'utm_' in u or 't.me/' in u or 'vk.com/' in u or 'vk.ru/' in u:
            return u
        return u + ('&' if '?' in u else '?') + f'utm_source={net}&utm_medium=social&utm_campaign={campaign}'
    return re.sub(r'https?://[^\s)]+', rep, text or '')


def compose_text(p, post, net):
    s = project_settings(p)
    text = post['text'] or ''
    if net == 'tg' and (post.get('text_tg') or '').strip():
        text = post['text_tg']
    sig = (p.get('signature') or '').strip()
    if sig and s.get('signature_' + net, True) and not jl(post['opts'], {}).get('no_signature'):
        text = text.rstrip() + '\n\n' + sig
    if s.get('utm'):
        text = add_utm(text, net, (post.get('rubric') or 'smm').replace(' ', '_'))
    if post.get('link') and net == 'tg' and post['link'] not in text:
        text = text.rstrip() + '\n\n' + post['link']
    return tg.strip_marks(text) if net == 'vk' else text


def kind_of(post, media):
    if post.get('poll') and jl(post['poll'], {}).get('question'):
        return 'poll'
    if any((m['mime'] or '').startswith('video/') for m in media):
        return 'video'
    if len(media) > 1:
        return 'gallery'
    if media:
        return 'photo'
    if post.get('link') or re.search(r'https?://', post.get('text') or ''):
        return 'link'
    return 'text'


def _save_target(p, post, net, ext_id, ext_ids, url, scheduled, text, kind, n_media, published_at):
    db.ex('''INSERT INTO targets(project_id,post_id,net,ext_id,ext_ids,url,published_at,scheduled,text,kind,n_media,updated)
             VALUES(?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(project_id,net,ext_id) DO UPDATE SET post_id=excluded.post_id,
             scheduled=excluded.scheduled, published_at=excluded.published_at, url=excluded.url''',
          (p['id'], post['id'], net, ext_id, db.json.dumps(ext_ids), url, published_at, int(scheduled), text[:4000], kind, n_media, int(time.time())))


def publish_vk(p, post, media, when=None):
    if p.get('demo'):
        time.sleep(0.4)
        pid = random.randint(5000, 99999)
        return pid, [pid], f'https://vk.com/wall-{p["vk_group_id"] or 1}_{pid}'
    if not p.get('vk_group_id'):
        raise RuntimeError('VK: группа не подключена')
    ut = p.get('vk_user_token')
    if not ut:
        raise RuntimeError('VK: для публикации на стене нужен ключ пользователя (Настройки проекта → VK). '
                           'Ключ сообщества VK для wall.post не принимает.')
    gid = p['vk_group_id']
    opts = jl(post['opts'], {}) or {}
    att = []
    for m in media:
        mime = m['mime'] or ''
        if mime.startswith('image/'):
            att.append(vk.upload_wall_photo(ut, gid, m['path']))
        elif mime.startswith('video/'):
            att.append(vk.upload_video(ut, gid, m['path'], (post['text'] or '')[:60]))
        else:
            att.append(vk.upload_doc(ut, gid, m['path']))
    poll = jl(post.get('poll'), {}) or {}
    if poll.get('question') and len(poll.get('answers') or []) >= 2:
        att.append(vk.create_poll(ut, gid, poll['question'], poll['answers'][:10], poll.get('anonymous', True), poll.get('multiple', False)))
    if post.get('link'):
        att.append(post['link'])
    text = compose_text(p, post, 'vk')
    pid = vk.wall_post(ut, gid, text, att[:10], publish_date=when, signed=opts.get('signed', False),
                       close_comments=opts.get('close_comments', False), mute=opts.get('silent', False),
                       copyright=opts.get('copyright'))
    return pid, [pid], vk.post_url(gid, pid)


def publish_tg(p, post, media):
    if p.get('demo'):
        time.sleep(0.3)
        mid = random.randint(100, 9999)
        return mid, [mid], f'https://t.me/{p.get("tg_username") or "demo"}/{mid}'
    if not (p.get('tg_bot_token') and p.get('tg_channel_id')):
        raise RuntimeError('Telegram: канал не подключён')
    opts = jl(post['opts'], {}) or {}
    ids = tg.publish(p['tg_bot_token'], p['tg_channel_id'], compose_text(p, post, 'tg'),
                     [{'path': m['path'], 'mime': m['mime']} for m in media], jl(post['buttons'], []),
                     silent=opts.get('silent', False), no_preview=opts.get('no_preview', False),
                     protect=opts.get('protect', False), poll=jl(post.get('poll'), {}))
    if opts.get('pin'):
        try:
            tg.pin(p['tg_bot_token'], p['tg_channel_id'], ids[0])
        except Exception as e:
            db.log(p['id'], 'warn', f'Не удалось закрепить: {e}')
    un = p.get('tg_username')
    url = f'https://t.me/{un}/{ids[0]}' if un else f'https://t.me/c/{str(p["tg_channel_id"]).replace("-100", "")}/{ids[0]}'
    return ids[0], ids, url


def publish(post_id, vk_native_future=False):
    """Публикует пост во все отмеченные сети, которые ещё не получили его.
    vk_native_future=True — отправить в VK как «отложенную запись» VK (выйдет даже при выключенном ПК)."""
    with _pub_lock:
        post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
        if not post:
            return {'ok': False, 'error': 'пост не найден'}
        p = db.project(post['project_id'])
        media = media_files(post)
        kind = kind_of(post, media)
        done = {t['net'] for t in db.q('SELECT net FROM targets WHERE post_id=? AND deleted=0', (post_id,))}
        targets = [n for n in jl(post['targets'], []) if n not in done]
        errors, now = {}, int(time.time())
        db.update('posts', post_id, {'status': 'publishing', 'updated': now})
        for net in targets:
            try:
                if net == 'vk':
                    when = post['publish_at'] if vk_native_future and (post['publish_at'] or 0) > now + 60 else None
                    ext, ids, url = publish_vk(p, post, media, when)
                    _save_target(p, post, 'vk', ext, ids, url, bool(when), compose_text(p, post, 'vk'), kind, len(media), when or now)
                    db.log(p['id'], 'ok', f'VK: {"отложенная запись создана" if when else "опубликовано"} — {url}')
                elif net == 'tg':
                    if vk_native_future:
                        continue  # Telegram не умеет отложку через бота — выйдет по расписанию программы
                    ext, ids, url = publish_tg(p, post, media)
                    _save_target(p, post, 'tg', ext, ids, url, False, compose_text(p, post, 'tg'), kind, len(media), now)
                    db.log(p['id'], 'ok', f'Telegram: опубликовано — {url}')
            except Exception as e:
                errors[net] = str(e)
                db.log(p['id'], 'error', f'{net.upper()}: {e}')
                if not isinstance(e, (RuntimeError, vk.VKError, tg.TGError)):
                    db.log(p['id'], 'error', traceback.format_exc()[-800:])
        done = {t['net'] for t in db.q('SELECT net FROM targets WHERE post_id=? AND deleted=0', (post_id,))}
        want = set(jl(post['targets'], []))
        if vk_native_future:
            status = 'scheduled'
        elif want <= done:
            status = 'published'
        elif done:
            status = 'partial'
        else:
            status = 'error'
        db.update('posts', post_id, {'status': status, 'error': '; '.join(f'{k.upper()}: {v}' for k, v in errors.items()),
                                     'updated': int(time.time())})
        return {'ok': not errors, 'status': status, 'errors': errors}


def schedule(post_id):
    """Ставит пост в расписание. VK-часть сразу уходит в отложенные записи VK (если включено)."""
    post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
    p = db.project(post['project_id'])
    db.update('posts', post_id, {'status': 'scheduled', 'error': ''})
    s = project_settings(p)
    if 'vk' in jl(post['targets'], []) and s.get('vk_native_schedule') and (p.get('vk_user_token') or p.get('demo')):
        return publish(post_id, vk_native_future=True)
    return {'ok': True, 'status': 'scheduled'}


def unschedule(post_id):
    """Снимает с расписания; отложенную запись в VK тоже удаляем."""
    post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
    p = db.project(post['project_id'])
    for t in db.q('SELECT * FROM targets WHERE post_id=? AND scheduled=1 AND deleted=0', (post_id,)):
        try:
            if t['net'] == 'vk' and not p.get('demo'):
                vk.wall_delete(p['vk_user_token'], p['vk_group_id'], t['ext_id'])
        except Exception as e:
            db.log(p['id'], 'warn', f'Не удалось удалить отложенную запись VK: {e}')
        db.ex('DELETE FROM targets WHERE id=?', (t['id'],))
    db.update('posts', post_id, {'status': 'draft'})


def next_slot(p, after=None):
    """Ближайший свободный слот очереди (например 10:00 и 19:00 каждый день)."""
    s = project_settings(p)
    slots = sorted(s.get('slots') or ['10:00', '19:00'])
    taken = {r['publish_at'] for r in db.q("SELECT publish_at FROM posts WHERE project_id=? AND status='scheduled'", (p['id'],))}
    start = after or time.time() + 300
    d0 = datetime.date.fromtimestamp(start)
    for d in range(0, 120):
        day = d0 + datetime.timedelta(days=d)
        for sl in slots:
            hh, mm = map(int, sl.split(':'))
            ts = int(datetime.datetime(day.year, day.month, day.day, hh, mm).timestamp())
            if ts > start and ts not in taken:
                return ts
    return int(time.time() + 3600)


def tick():
    """Вызывается планировщиком: публикует то, чему пришло время."""
    now = int(time.time())
    for post in db.q("SELECT id FROM posts WHERE status='scheduled' AND publish_at IS NOT NULL AND publish_at<=?", (now,)):
        try:
            res = publish(post['id'])
            # VK-часть была отложенной записью VK — помечаем как вышедшую
            db.ex('UPDATE targets SET scheduled=0 WHERE post_id=? AND scheduled=1 AND published_at<=?', (post['id'], now))
            if res.get('status') == 'scheduled':
                db.update('posts', post['id'], {'status': 'published'})
        except Exception as e:
            db.log(None, 'error', f'Планировщик: {e}')
    # «опубликованные» с только VK-целью: когда время отложки прошло — помечаем вышедшими
    db.ex('UPDATE targets SET scheduled=0 WHERE scheduled=1 AND published_at<=?', (now,))
