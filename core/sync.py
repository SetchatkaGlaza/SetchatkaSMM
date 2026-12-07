"""Фоновая работа: сбор статистики, комментарии и личка (VK Long Poll, Telegram getUpdates),
автоответы и стоп-слова, планировщик публикаций."""
import datetime
import json
import re
import threading
import time
import traceback

from . import db, publisher, tg, vk
from .db import jl

STATE = {'started': int(time.time()), 'workers': {}, 'last_sync': {}, 'events': 0}
_stop = threading.Event()


def bump():
    STATE['events'] += 1


def _token_read(p):
    s = publisher.project_settings(p)
    return p.get('vk_user_token') or s.get('vk_service_token') or p.get('vk_group_token')


def today():
    return datetime.date.today().isoformat()


def save_followers(pid, net, count):
    if count:
        db.ex('INSERT INTO followers(project_id,net,day,count) VALUES(?,?,?,?) ON CONFLICT(project_id,net,day) DO UPDATE SET count=excluded.count',
              (pid, net, today(), int(count)))


def upsert_target(pid, net, ext_id, url, published_at, text, kind, n_media, views, likes, reposts, comments, imported=1):
    old = db.one('SELECT * FROM targets WHERE project_id=? AND net=? AND ext_id=?', (pid, net, ext_id))
    now = int(time.time())
    if old:
        db.ex('UPDATE targets SET views=?,likes=?,reposts=?,comments=?,updated=?,scheduled=0,published_at=COALESCE(?,published_at) WHERE id=?',
              (max(views, old['views']), likes, reposts, comments, now, published_at, old['id']))
        tid = old['id']
        changed = (views, likes, reposts, comments) != (old['views'], old['likes'], old['reposts'], old['comments'])
    else:
        tid = db.ex('''INSERT INTO targets(project_id,net,ext_id,url,published_at,text,kind,n_media,views,likes,reposts,comments,updated,imported)
                       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                    (pid, net, ext_id, url, published_at, (text or '')[:4000], kind, n_media, views, likes, reposts, comments, now, imported))
        changed = True
    last = db.one('SELECT ts FROM metrics WHERE target_id=? ORDER BY ts DESC LIMIT 1', (tid,))
    if changed or not last or now - last['ts'] > 6 * 3600:
        db.ex('INSERT INTO metrics VALUES(?,?,?,?,?,?)', (tid, now, views, likes, reposts, comments))
    return tid


# ======================= VK =======================
def vk_sync(p, deep=False):
    tok, gid = _token_read(p), p.get('vk_group_id')
    if not (tok and gid):
        return
    try:
        save_followers(p['id'], 'vk', vk.members(p.get('vk_group_token') or tok, gid))
    except Exception as e:
        db.log(p['id'], 'warn', f'VK подписчики: {e}')
    pages = 3 if deep else 1
    for page in range(pages):
        try:
            r = vk.wall_get(tok, gid, 100, page * 100)
        except vk.VKError as e:
            if e.code == 27:
                db.log(p['id'], 'warn', 'VK статистика: ключ сообщества не даёт читать стену — добавьте ключ пользователя')
                return
            raise
        for it in r.get('items', []):
            if it.get('post_type') == 'postpone':
                continue
            upsert_target(p['id'], 'vk', it['id'], vk.post_url(gid, it['id']), it['date'], it.get('text', ''),
                          vk.post_kind(it), len(it.get('attachments') or []), (it.get('views') or {}).get('count', 0),
                          (it.get('likes') or {}).get('count', 0), (it.get('reposts') or {}).get('count', 0),
                          (it.get('comments') or {}).get('count', 0))
        if len(r.get('items', [])) < 100:
            break
    vk_comments(p)
    if p.get('vk_group_token') and not STATE['workers'].get(f'vklp:{p["id"]}', {}).get('alive'):
        vk_conversations(p)


def vk_comments(p, days=21):
    tok, gid = _token_read(p), p['vk_group_id']
    since = int(time.time()) - days * 86400
    for t in db.q("SELECT * FROM targets WHERE project_id=? AND net='vk' AND deleted=0 AND published_at>? AND comments>0", (p['id'], since)):
        have = db.one("SELECT COUNT(*) c FROM inbox WHERE project_id=? AND net='vk' AND kind='comment' AND post_ref=?", (p['id'], str(t['ext_id'])))['c']
        if have >= t['comments']:
            continue
        try:
            r = vk.get_comments(tok, gid, t['ext_id'])
        except vk.VKError as e:
            db.log(p['id'], 'warn', f'VK комментарии к посту {t["ext_id"]}: {e}')
            return
        names = {u['id']: (f"{u.get('first_name', '')} {u.get('last_name', '')}".strip(), u.get('photo_50')) for u in r.get('profiles', [])}
        names.update({-g['id']: (g.get('name'), g.get('photo_50')) for g in r.get('groups', [])})
        items = []
        for c in r.get('items', []):
            items.append(c)
            items += (c.get('thread') or {}).get('items', [])
        for c in items:
            nm, ph = names.get(c.get('from_id'), (f'id{c.get("from_id")}', None))
            _store_vk_comment(p, c, t['ext_id'], nm, ph, silent=True)


def _store_vk_comment(p, c, post_id, name=None, photo=None, silent=False):
    gid = p['vk_group_id']
    if not c.get('text') and not c.get('attachments'):
        return None
    out = int(c.get('from_id') == -gid)
    att = ', '.join(a.get('type', '') for a in c.get('attachments') or [])
    try:
        rid = db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,post_ref,reply_to,author_id,author_name,author_photo,text,att,ts,out,read)
                       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                    (p['id'], 'vk', 'comment', str(c['id']), f'vkpost:{post_id}', str(post_id), str(c.get('reply_to_comment') or ''),
                     str(c.get('from_id')), name, photo, c.get('text', ''), att, c.get('date'), out, out))
    except Exception:
        return None  # уже есть
    row = db.one('SELECT * FROM inbox WHERE id=?', (rid,))
    if not out:
        on_incoming(p, row)
    bump()
    return row


def vk_conversations(p):
    tok, gid = p.get('vk_group_token'), p['vk_group_id']
    try:
        r = vk.conversations(tok, gid, 100)
    except vk.VKError as e:
        db.log(p['id'], 'warn', f'VK сообщения: {e}')
        return
    names = {u['id']: (f"{u.get('first_name', '')} {u.get('last_name', '')}".strip(), u.get('photo_50')) for u in r.get('profiles', [])}
    for it in r.get('items', []):
        m = it.get('last_message') or {}
        if m:
            _store_vk_message(p, m, names, unread=it.get('conversation', {}).get('unread_count', 0) > 0)


def vk_history(p, peer_id):
    r = vk.history(p['vk_group_token'], p['vk_group_id'], peer_id, 60)
    names = {u['id']: (f"{u.get('first_name', '')} {u.get('last_name', '')}".strip(), u.get('photo_50')) for u in r.get('profiles', [])}
    for m in r.get('items', []):
        _store_vk_message(p, m, names, unread=False, silent=True)


def _store_vk_message(p, m, names=None, unread=True, silent=False):
    peer = m.get('peer_id')
    if not m.get('text') and not m.get('attachments'):
        m['text'] = '[вложение]'
    nm, ph = (names or {}).get(peer, (None, None))
    if not nm:
        old = db.one("SELECT author_name, author_photo FROM inbox WHERE project_id=? AND thread=? AND author_name IS NOT NULL AND out=0 LIMIT 1",
                     (p['id'], f'vkdm:{peer}'))
        if old:
            nm, ph = old['author_name'], old['author_photo']
        else:
            try:
                u = vk.users(p['vk_group_token'], [peer]).get(peer, {})
                nm, ph = f"{u.get('first_name', '')} {u.get('last_name', '')}".strip(), u.get('photo_50')
            except Exception:
                nm = f'id{peer}'
    out = int(m.get('out', 0))
    att = ', '.join(a.get('type', '') for a in m.get('attachments') or [])
    try:
        rid = db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,author_id,author_name,author_photo,text,att,ts,out,read)
                       VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                    (p['id'], 'vk', 'message', str(m.get('id') or m.get('conversation_message_id')), f'vkdm:{peer}', str(peer),
                     nm, ph, m.get('text', ''), att, m.get('date'), out, int(out or not unread)))
    except Exception:
        return None
    row = db.one('SELECT * FROM inbox WHERE id=?', (rid,))
    if not out and not silent:
        on_incoming(p, row)
    bump()
    return row


def vk_longpoll(pid, token):
    key = f'vklp:{pid}'
    w = STATE['workers'][key]
    p = db.project(pid)
    gid = p['vk_group_id']
    vk.enable_longpoll(token, gid)
    srv = None
    while not _stop.is_set() and w['token'] == token:
        try:
            if not srv:
                srv = vk.longpoll_server(token, gid)
                ts = srv['ts']
                w['alive'] = True
            r = vk.longpoll_wait(srv, ts)
            if 'failed' in r:
                if r['failed'] == 1:
                    ts = r['ts']
                else:
                    srv = None
                continue
            ts = r['ts']
            p = db.project(pid)
            if not p:
                break
            for u in r.get('updates', []):
                handle_vk_event(p, u)
        except Exception as e:
            w['alive'] = False
            w['error'] = str(e)
            srv = None
            if isinstance(e, vk.VKError) and e.code in (5, 15, 100):
                db.log(pid, 'error', f'VK Long Poll остановлен: {e}')
                break
            time.sleep(10)
    w['alive'] = False


def handle_vk_event(p, u):
    t, o = u.get('type'), u.get('object', {})
    if t in ('message_new', 'message_reply'):
        m = o.get('message', o)
        _store_vk_message(p, m)
    elif t in ('wall_reply_new', 'wall_reply_edit'):
        nm, ph = None, None
        if o.get('from_id', 0) > 0:
            try:
                usr = vk.users(p['vk_group_token'], [o['from_id']]).get(o['from_id'], {})
                nm, ph = f"{usr.get('first_name', '')} {usr.get('last_name', '')}".strip(), usr.get('photo_50')
            except Exception:
                pass
        elif o.get('from_id') == -p['vk_group_id']:
            nm, ph = p.get('vk_group_name'), p.get('vk_group_photo')
        _store_vk_comment(p, o, o.get('post_id'), nm, ph)
        db.ex("UPDATE targets SET comments=comments+1 WHERE project_id=? AND net='vk' AND ext_id=?", (p['id'], o.get('post_id')))
    elif t == 'wall_reply_delete':
        db.ex("UPDATE inbox SET deleted=1 WHERE project_id=? AND net='vk' AND kind='comment' AND ext_id=?", (p['id'], str(o.get('id'))))
        bump()
    elif t == 'wall_post_new':
        upsert_target(p['id'], 'vk', o['id'], vk.post_url(p['vk_group_id'], o['id']), o.get('date'), o.get('text', ''),
                      vk.post_kind(o), len(o.get('attachments') or []), 0, 0, 0, 0)
    elif t in ('group_join', 'group_leave'):
        db.log(p['id'], 'info', f'VK: {"новый подписчик" if t == "group_join" else "отписка"} id{o.get("user_id")}')


# ======================= Telegram =======================
def tg_sync(p, deep=False):
    if not p.get('tg_bot_token'):
        return
    try:
        save_followers(p['id'], 'tg', tg.members(p['tg_bot_token'], p['tg_channel_id']))
    except Exception as e:
        db.log(p['id'], 'warn', f'Telegram подписчики: {e}')
    un = p.get('tg_username')
    if not un:
        return  # у приватного канала нет публичной страницы — просмотры недоступны
    before = None
    for page in range(6 if deep else 2):
        r = tg.scrape(un, before)
        for it in r['posts']:
            ts = int(datetime.datetime.fromisoformat(it['date']).timestamp()) if it['date'] else None
            com = db.one("SELECT COUNT(*) c FROM inbox WHERE project_id=? AND net='tg' AND kind='comment' AND post_ref=?", (p['id'], str(it['id'])))['c']
            upsert_target(p['id'], 'tg', it['id'], f'https://t.me/{un}/{it["id"]}', ts, it['text'], it['kind'],
                          it['n_media'], it['views'], it['reactions'], 0, com)
        if not r['posts']:
            break
        before = min(x['id'] for x in r['posts'])
        if before <= 1:
            break
        time.sleep(1)


def tg_poll(pid, token):
    key = f'tg:{pid}'
    w = STATE['workers'][key]
    offset = db.kv_get(f'tg_offset:{pid}', 0)
    try:
        tg.call(token, 'deleteWebhook')
    except Exception:
        pass
    while not _stop.is_set() and w['token'] == token:
        try:
            ups = tg.updates(token, offset)
            w['alive'] = True
            p = db.project(pid)
            if not p:
                break
            for u in ups:
                offset = u['update_id'] + 1
                try:
                    handle_tg_update(p, u)
                except Exception as e:
                    db.log(pid, 'error', f'TG обработка: {e}')
            db.kv_set(f'tg_offset:{pid}', offset)
        except Exception as e:
            w['alive'] = False
            w['error'] = str(e)
            if 'Unauthorized' in str(e) or 'неверный' in str(e):
                db.log(pid, 'error', f'Telegram остановлен: {e}')
                break
            if 'другая программа' in str(e) or 'Conflict' in str(e):
                if time.time() - w.get('conflict_logged', 0) > 3600:
                    w['conflict_logged'] = time.time()
                    db.log(pid, 'warn', 'Telegram: ' + tg.CONFLICT)
                time.sleep(20)
                continue
            time.sleep(10)
    w['alive'] = False


def _tg_name(u):
    return (f"{u.get('first_name', '')} {u.get('last_name', '')}".strip() or u.get('title') or u.get('username') or 'Аноним')


def handle_tg_update(p, u):
    m = u.get('message') or u.get('edited_message')
    cp = u.get('channel_post')
    if cp and cp['chat']['id'] == p.get('tg_channel_id'):
        txt = cp.get('text') or cp.get('caption') or ''
        kind = 'photo' if cp.get('photo') else 'video' if cp.get('video') else 'poll' if cp.get('poll') else 'text'
        un = p.get('tg_username')
        upsert_target(p['id'], 'tg', cp['message_id'], f'https://t.me/{un}/{cp["message_id"]}' if un else None,
                      cp['date'], txt, kind, 1 if kind in ('photo', 'video') else 0, 0, 0, 0, 0)
        return
    if not m:
        return
    chat = m['chat']
    text = m.get('text') or m.get('caption') or ''
    att = 'photo' if m.get('photo') else 'video' if m.get('video') else 'voice' if m.get('voice') else 'sticker' if m.get('sticker') else 'doc' if m.get('document') else ''
    if not text and att:
        text = f'[{att}]'
    if p.get('tg_chat_id') and chat['id'] == p['tg_chat_id']:
        if m.get('is_automatic_forward'):
            origin = (m.get('forward_origin') or {}).get('message_id') or m.get('forward_from_message_id')
            db.kv_set(f'tgmap:{p["id"]}:{m["message_id"]}', origin)
            return
        thread = m.get('message_thread_id') or (m.get('reply_to_message') or {}).get('message_id')
        post = db.kv_get(f'tgmap:{p["id"]}:{thread}', None) if thread else None
        frm = m.get('from') or m.get('sender_chat') or {}
        try:
            rid = db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,post_ref,reply_to,author_id,author_name,text,att,ts,out,read)
                           VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                        (p['id'], 'tg', 'comment', str(m['message_id']), f'tgpost:{post or thread or 0}', str(post or ''),
                         str((m.get('reply_to_message') or {}).get('message_id') or ''), str(frm.get('id')), _tg_name(frm),
                         text, att, m['date'], int(bool(frm.get('is_bot'))), 0))
        except Exception:
            return
        if post:
            db.ex("UPDATE targets SET comments=comments+1 WHERE project_id=? AND net='tg' AND ext_id=?", (p['id'], post))
        on_incoming(p, db.one('SELECT * FROM inbox WHERE id=?', (rid,)))
        bump()
    elif chat.get('type') == 'private':
        if text.startswith('/start') and len(text) < 8:
            text = '👋 /start — пользователь запустил бота'
        try:
            rid = db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,author_id,author_name,text,att,ts,out,read)
                           VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''',
                        (p['id'], 'tg', 'message', str(m['message_id']), f'tgdm:{chat["id"]}', str(chat['id']),
                         _tg_name(m.get('from', {})) + (f" @{m['from']['username']}" if m.get('from', {}).get('username') else ''),
                         text, att, m['date'], 0, 0))
        except Exception:
            return
        on_incoming(p, db.one('SELECT * FROM inbox WHERE id=?', (rid,)))
        bump()


# ======================= ответы =======================
def reply(p, row, text, auto=False):
    """Ответ на сообщение/комментарий из входящих. Возвращает сохранённую строку ответа."""
    now = int(time.time())
    ext = None
    if p.get('demo'):
        ext = f'demo{now}{len(text)}'
    elif row['net'] == 'vk' and row['kind'] == 'message':
        ext = vk.send_message(p['vk_group_token'], p['vk_group_id'], int(row['thread'].split(':')[1]), text)
    elif row['net'] == 'vk' and row['kind'] == 'comment':
        tok = p.get('vk_group_token') or p.get('vk_user_token')
        ext = vk.create_comment(tok, p['vk_group_id'], int(row['post_ref']), text,
                                reply_to=int(row['ext_id']) if not row['out'] else None)
    elif row['net'] == 'tg' and row['kind'] == 'comment':
        ext = tg.send(p['tg_bot_token'], p['tg_chat_id'], text, reply_to=row['ext_id'])['message_id']
    elif row['net'] == 'tg' and row['kind'] == 'message':
        ext = tg.send(p['tg_bot_token'], int(row['thread'].split(':')[1]), text)['message_id']
    rid = db.ex('''INSERT OR IGNORE INTO inbox(project_id,net,kind,ext_id,thread,post_ref,reply_to,author_id,author_name,author_photo,text,ts,out,read,answered)
                   VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                (p['id'], row['net'], row['kind'], str(ext), row['thread'], row['post_ref'], row['ext_id'], 'me',
                 ('🤖 ' if auto else '') + ((p.get('vk_group_name') if row['net'] == 'vk' else p.get('tg_channel_title')) or p.get('name') or 'Вы'),
                 p.get('vk_group_photo') if row['net'] == 'vk' else None, text, now, 1, 1, 1))
    db.ex('UPDATE inbox SET answered=1, read=1 WHERE project_id=? AND thread=? AND out=0', (p['id'], row['thread']))
    bump()
    return db.one('SELECT * FROM inbox WHERE id=?', (rid,))


def delete_item(p, row):
    if not p.get('demo'):
        if row['net'] == 'vk' and row['kind'] == 'comment':
            vk.delete_comment(p.get('vk_group_token') or p.get('vk_user_token'), p['vk_group_id'], int(row['ext_id']))
        elif row['net'] == 'tg' and row['kind'] == 'comment':
            tg.delete(p['tg_bot_token'], p['tg_chat_id'], int(row['ext_id']))
        else:
            raise RuntimeError('Личные сообщения удалять нельзя — только комментарии')
    db.ex('UPDATE inbox SET deleted=1 WHERE id=?', (row['id'],))
    bump()


def _in_offhours(oh):
    try:
        now = datetime.datetime.now().strftime('%H:%M')
        a, b = oh.get('from', '21:00'), oh.get('to', '09:00')
        return (a <= now or now < b) if a > b else (a <= now < b)
    except Exception:
        return False


def on_incoming(p, row):
    """Стоп-слова, автоответы, приветствие, нерабочее время."""
    if not row or row['out']:
        return
    s = publisher.project_settings(p)
    low = (row['text'] or '').lower()
    # стоп-слова
    sw = [w.strip().lower() for w in s.get('stopwords') or [] if w.strip()]
    if row['kind'] == 'comment' and sw and any(w in low for w in sw):
        db.ex('UPDATE inbox SET flagged=1 WHERE id=?', (row['id'],))
        if s.get('stop_autodelete'):
            try:
                delete_item(p, row)
                db.log(p['id'], 'info', f'Удалён комментарий со стоп-словом: «{row["text"][:60]}»')
            except Exception as e:
                db.log(p['id'], 'warn', f'Не удалось удалить комментарий: {e}')
        return
    if time.time() - (row['ts'] or 0) > 600:
        return  # не отвечаем автоматически на старое (при первой загрузке)
    try:
        for rule in s.get('autoreply') or []:
            if not rule.get('on', True) or row['kind'] not in (rule.get('kinds') or ['message']):
                continue
            if row['net'] not in (rule.get('nets') or ['vk', 'tg']):
                continue
            words = [w.strip().lower() for w in re.split(r'[,\n]', rule.get('words', '')) if w.strip()]
            if words and any(w in low for w in words):
                reply(p, row, rule['reply'], auto=True)
                db.log(p['id'], 'info', f'Автоответ «{rule.get("title") or words[0]}» → {row["author_name"]}')
                return
        if row['kind'] == 'message':
            first = db.one('SELECT COUNT(*) c FROM inbox WHERE project_id=? AND thread=?', (p['id'], row['thread']))['c'] == 1
            if first and (s.get('welcome') or '').strip():
                reply(p, row, s['welcome'], auto=True)
                return
            oh = s.get('offhours') or {}
            if oh.get('on') and oh.get('text') and _in_offhours(oh):
                last_auto = db.one("SELECT ts FROM inbox WHERE project_id=? AND thread=? AND out=1 AND author_name LIKE '🤖%' ORDER BY ts DESC LIMIT 1",
                                   (p['id'], row['thread']))
                if not last_auto or time.time() - last_auto['ts'] > 6 * 3600:
                    reply(p, row, oh['text'], auto=True)
    except Exception as e:
        db.log(p['id'], 'warn', f'Автоответ не отправлен: {e}')


# ======================= менеджер потоков =======================
def sync_project(pid, deep=False):
    p = db.project(pid)
    if not p or p.get('demo'):
        return {'ok': True}
    errs = []
    for fn in (vk_sync, tg_sync):
        try:
            fn(p, deep)
        except Exception as e:
            errs.append(str(e))
            db.log(pid, 'error', f'Синхронизация: {e}')
    STATE['last_sync'][pid] = int(time.time())
    bump()
    return {'ok': not errs, 'errors': errs}


def _ensure_workers():
    alive_keys, polled = set(), set()
    for p in db.q('SELECT * FROM projects WHERE demo=0'):
        if p.get('vk_group_token') and p.get('vk_group_id'):
            key = f'vklp:{p["id"]}'
            alive_keys.add(key)
            w = STATE['workers'].get(key)
            if not w or w['token'] != p['vk_group_token'] or not w['thread'].is_alive():
                w = {'token': p['vk_group_token'], 'alive': False, 'error': ''}
                STATE['workers'][key] = w
                w['thread'] = threading.Thread(target=vk_longpoll, args=(p['id'], p['vk_group_token']), daemon=True)
                w['thread'].start()
        if p.get('tg_bot_token'):
            if p['tg_bot_token'] in polled:
                continue  # один бот в двух проектах: опрашиваем один раз, иначе Telegram выдаёт Conflict
            polled.add(p['tg_bot_token'])
            key = f'tg:{p["id"]}'
            alive_keys.add(key)
            w = STATE['workers'].get(key)
            if not w or w['token'] != p['tg_bot_token'] or not w['thread'].is_alive():
                w = {'token': p['tg_bot_token'], 'alive': False, 'error': ''}
                STATE['workers'][key] = w
                w['thread'] = threading.Thread(target=tg_poll, args=(p['id'], p['tg_bot_token']), daemon=True)
                w['thread'].start()
    for k in list(STATE['workers']):
        if k not in alive_keys:
            STATE['workers'][k]['token'] = None  # поток завершится сам
            del STATE['workers'][k]


def loop():
    last_ws = 0
    while not _stop.is_set():
        try:
            publisher.tick()
            if time.time() - last_ws > 30:
                _ensure_workers()
                last_ws = time.time()
            every = (db.kv_get('sync_minutes', 15) or 15) * 60
            for p in db.q('SELECT id FROM projects WHERE demo=0'):
                if time.time() - STATE['last_sync'].get(p['id'], 0) > every:
                    deep = not db.kv_get(f'deep_done:{p["id"]}', False)
                    sync_project(p['id'], deep)
                    if deep:
                        db.kv_set(f'deep_done:{p["id"]}', True)
        except Exception:
            db.log(None, 'error', 'Фоновый цикл: ' + traceback.format_exc()[-600:])
        _stop.wait(15)


def start():
    threading.Thread(target=loop, daemon=True).start()
