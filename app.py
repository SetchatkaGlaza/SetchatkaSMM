#!/usr/bin/env python3
"""SetchatkaSMM — менеджер сообществ VK и Telegram. Запуск: python app.py → откроется браузер.
Работает локально, без интернета наружу кроме api.vk.ru (api.vk.com) / api.telegram.org / t.me. Без сторонних библиотек."""
import hashlib
import io
import json
import mimetypes
import os
import re
import secrets
import shutil
import sys
import threading
import time
import traceback
import urllib.parse
import webbrowser
import zipfile
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from core import analytics, db, demo, publisher, sync, tg, vk  # noqa: E402
from core.db import jl  # noqa: E402

VERSION = '1.0.0'
WEB = os.path.join(db.ROOT, 'web')
HOST = os.environ.get('SMM_HOST', '127.0.0.1')
PORT = int(os.environ.get('SMM_PORT', '8765'))
SESS = set()
ROUTES = []


def route(method, pattern):
    def deco(fn):
        ROUTES.append((method, re.compile('^' + pattern + '$'), fn))
        return fn
    return deco


class HTTPErr(Exception):
    def __init__(self, code, msg):
        self.code, self.msg = code, msg


def mask(t):
    return (t[:6] + '…' + t[-4:]) if t and len(t) > 14 else ('••••' if t else '')


def pub_project(p):
    if not p:
        return None
    s = publisher.project_settings(p)
    out = {k: p[k] for k in ('id', 'name', 'color', 'vk_group_id', 'vk_group_name', 'vk_group_photo', 'vk_screen', 'tg_channel',
                             'tg_channel_id', 'tg_channel_title', 'tg_username', 'tg_chat_id', 'tg_bot_name', 'signature', 'demo', 'created')}
    out.update(vk_user=bool(p['vk_user_token']), vk_group=bool(p['vk_group_token']), tg=bool(p['tg_bot_token']),
               vk_user_mask=mask(p['vk_user_token']), vk_group_mask=mask(p['vk_group_token']), tg_mask=mask(p['tg_bot_token']),
               vk_service=bool(s.get('vk_service_token')))
    s = dict(s)
    s.pop('vk_service_token', None)
    out['settings'] = s
    w = sync.STATE['workers']
    out['live'] = {'vk': (w.get(f'vklp:{p["id"]}') or {}).get('alive', False), 'tg': (w.get(f'tg:{p["id"]}') or {}).get('alive', False),
                   'vk_err': (w.get(f'vklp:{p["id"]}') or {}).get('error', ''), 'tg_err': (w.get(f'tg:{p["id"]}') or {}).get('error', '')}
    out['last_sync'] = sync.STATE['last_sync'].get(p['id'])
    return out


def get_p(pid):
    p = db.project(int(pid))
    if not p:
        raise HTTPErr(404, 'Проект не найден')
    return p


def post_out(x):
    x = dict(x)
    for k, d in (('media', []), ('buttons', []), ('targets', []), ('opts', {}), ('poll', None)):
        x[k] = jl(x[k], d)
    x['media_info'] = [db.one('SELECT id,name,mime,size FROM media WHERE id=?', (m,)) for m in x['media']]
    x['media_info'] = [m for m in x['media_info'] if m]
    x['published'] = db.q('SELECT id,net,url,ext_id,views,likes,reposts,comments,scheduled,published_at FROM targets WHERE post_id=? AND deleted=0', (x['id'],))
    return x


# ================= общее =================
@route('GET', '/api/state')
def api_state(h, q, b):
    projects = [pub_project(p) for p in db.q('SELECT * FROM projects ORDER BY demo, id')]
    unread = {r['project_id']: r['c'] for r in db.q('SELECT project_id, COUNT(*) c FROM inbox WHERE read=0 AND out=0 AND deleted=0 GROUP BY project_id')}
    sched = {r['project_id']: r['c'] for r in db.q("SELECT project_id, COUNT(*) c FROM posts WHERE status='scheduled' GROUP BY project_id")}
    errs = {r['project_id']: r['c'] for r in db.q("SELECT project_id, COUNT(*) c FROM posts WHERE status IN ('error','partial') GROUP BY project_id")}
    for p in projects:
        p['unread'] = unread.get(p['id'], 0)
        p['scheduled'] = sched.get(p['id'], 0)
        p['errors'] = errs.get(p['id'], 0)
    return {'version': VERSION, 'projects': projects, 'current': db.kv_get('current'), 'events': sync.STATE['events'],
            'pin': bool(db.kv_get('pin')), 'sync_minutes': db.kv_get('sync_minutes', 15), 'onboarded': db.kv_get('onboarded', False),
            'autostart': autostart_status(), 'now': int(time.time()), 'os': sys.platform, 'host': HOST}


@route('GET', '/api/events')
def api_events(h, q, b):
    """Длинный опрос для уведомлений: ждём изменения счётчика событий до 25 с."""
    since = int(q.get('since', 0))
    for _ in range(50):
        if sync.STATE['events'] != since:
            break
        time.sleep(0.5)
    unread = db.q('SELECT project_id, COUNT(*) c FROM inbox WHERE read=0 AND out=0 AND deleted=0 GROUP BY project_id')
    last = db.q('SELECT i.*, p.name pname FROM inbox i JOIN projects p ON p.id=i.project_id WHERE i.out=0 AND i.deleted=0 AND i.read=0 ORDER BY i.id DESC LIMIT 5')
    return {'events': sync.STATE['events'], 'unread': {r['project_id']: r['c'] for r in unread}, 'last': last}


@route('POST', '/api/kv')
def api_kv(h, q, b):
    for k in ('current', 'onboarded', 'sync_minutes'):
        if k in b:
            db.kv_set(k, b[k])
    return {'ok': True}


# ================= проекты =================
@route('POST', '/api/projects')
def api_project_new(h, q, b):
    colors = ['#8b5cf6', '#22d3ee', '#ec4899', '#34d399', '#f59e0b', '#f43f5e']
    n = db.one('SELECT COUNT(*) c FROM projects')['c']
    pid = db.insert('projects', {'name': (b.get('name') or 'Новый проект').strip()[:60], 'color': b.get('color') or colors[n % 6],
                                 'created': int(time.time()), 'settings': '{}'})
    db.kv_set('current', pid)
    return pub_project(db.project(pid))


@route('PUT', r'/api/projects/(\d+)')
def api_project_upd(h, q, b, pid):
    p = get_p(pid)
    upd = {k: b[k] for k in ('name', 'color', 'signature') if k in b}
    if 'settings' in b:
        s = jl(p['settings'], {}) or {}
        s.update(b['settings'])
        upd['settings'] = json.dumps(s, ensure_ascii=False)
    db.update('projects', p['id'], upd)
    return pub_project(db.project(p['id']))


@route('DELETE', r'/api/projects/(\d+)')
def api_project_del(h, q, b, pid):
    p = get_p(pid)
    for t in ('posts', 'targets', 'inbox', 'followers', 'rubrics', 'templates', 'log'):
        db.ex(f'DELETE FROM {t} WHERE project_id=?', (p['id'],))
    db.ex('DELETE FROM metrics WHERE target_id NOT IN (SELECT id FROM targets)')
    db.ex('DELETE FROM projects WHERE id=?', (p['id'],))
    return {'ok': True}


@route('POST', r'/api/projects/(\d+)/vk')
def api_vk_connect(h, q, b, pid):
    p = get_p(pid)
    upd, info = {}, {}
    gt = vk.parse_token(b.get('group_token', ''))
    ut = vk.parse_token(b.get('user_token', ''))
    st = vk.parse_token(b.get('service_token', ''))
    try:
        if gt:
            g = vk.check_group_token(gt)
            upd.update(vk_group_token=gt, vk_group_id=g['id'], vk_group_name=g['name'], vk_group_photo=g.get('photo_100'),
                       vk_screen=g.get('screen_name'))
            sync.save_followers(p['id'], 'vk', g.get('members_count'))
            info['group'] = g['name']
            info['longpoll'] = vk.enable_longpoll(gt, g['id'])
        if ut:
            u = vk.check_user(ut)
            miss = u['missing']
            if 'wall' in miss:
                raise HTTPErr(400, 'Ключ получен, но VK не дал через это приложение право публиковать на стене. '
                                   'Попробуйте следующий способ входа в шаге 2.')
            warns = []
            soft = [vk.RIGHTS_RU[k] for k in ('photos', 'groups', 'video', 'docs', 'stats') if k in miss]
            if soft:
                warns.append('Ключ подключён, но без прав: ' + ', '.join(soft) + '. Это работать не будет — '
                             'можно попробовать другой способ входа в шаге 2.')
            exp = vk.token_expires(b.get('user_token', ''))
            if (exp or 0) > 0 or 'offline' in miss:
                hours = round(exp / 3600) if exp else None
                warns.append('Ключ временный' + (f' (примерно на {hours} ч.)' if hours else '') +
                             ': потом его придётся получить заново. Попробуйте другой способ входа, чтобы получить бессрочный.')
            info['user'] = u['name']
            info['rights_checked'] = u['rights'] is not None
            upd['vk_user_token'] = ut
            ref = b.get('group_ref') or upd.get('vk_group_id') or p.get('vk_group_id')
            if ref:
                g = vk.resolve_group(ut, str(ref))
                if not g.get('is_admin') and not upd.get('vk_group_id'):
                    warns.append('VK не подтвердил, что вы администратор этой группы — публикация может не пройти')
                upd.setdefault('vk_group_id', g['id'])
                upd.setdefault('vk_group_name', g['name'])
                upd.setdefault('vk_group_photo', g.get('photo_100'))
                upd.setdefault('vk_screen', g.get('screen_name'))
            if warns:
                info['warn'] = ' '.join(warns)
        if st:
            s = jl(p['settings'], {}) or {}
            s['vk_service_token'] = st
            upd['settings'] = json.dumps(s, ensure_ascii=False)
    except vk.VKError as e:
        raise HTTPErr(400, str(e))
    if b.get('clear') == 'user':
        upd['vk_user_token'] = None
    if b.get('clear') == 'group':
        upd.update(vk_group_token=None)
    if b.get('clear') == 'all':
        upd.update(vk_group_token=None, vk_user_token=None, vk_group_id=None, vk_group_name=None, vk_group_photo=None)
    db.update('projects', p['id'], upd)
    db.kv_set(f'deep_done:{p["id"]}', False)
    sync.STATE['last_sync'].pop(p['id'], None)
    return {'project': pub_project(db.project(p['id'])), 'info': info}


@route('GET', '/api/vk/auth_url')
def api_vk_auth(h, q, b):
    apps = [dict(a, url=vk.auth_url(a['id'])) for a in vk.LOGIN_APPS]
    return {'url': apps[0]['url'], 'apps': apps}


@route('POST', r'/api/projects/(\d+)/tg')
def api_tg_connect(h, q, b, pid):
    p = get_p(pid)
    if b.get('clear'):
        db.update('projects', p['id'], {'tg_bot_token': None, 'tg_channel_id': None, 'tg_chat_id': None})
        return {'project': pub_project(db.project(p['id']))}
    token = (b.get('bot_token') or p['tg_bot_token'] or '').strip()
    if not re.fullmatch(r'\d+:[\w-]{30,}', token):
        raise HTTPErr(400, 'Токен бота выглядит неверно. Он выглядит так: 123456789:AAH…')
    other = db.one('SELECT name FROM projects WHERE demo=0 AND id<>? AND tg_bot_token=?', (p['id'], token))
    if other:
        raise HTTPErr(400, f'Этот бот уже подключён к проекту «{other["name"]}». Telegram разрешает одному боту получать '
                           'сообщения только в одном месте, поэтому для каждого проекта создайте отдельного бота в @BotFather.')
    try:
        r = tg.setup(token, b.get('channel') or p['tg_channel'])
    except (tg.TGError, Exception) as e:
        raise HTTPErr(400, str(e))
    db.update('projects', p['id'], {'tg_bot_token': token, 'tg_channel': b.get('channel') or p['tg_channel'], 'tg_channel_id': r['id'],
                                    'tg_channel_title': r['title'], 'tg_username': r['username'], 'tg_chat_id': r['linked'],
                                    'tg_bot_name': r['bot']})
    sync.save_followers(p['id'], 'tg', r['members'])
    db.kv_set(f'deep_done:{p["id"]}', False)
    sync.STATE['last_sync'].pop(p['id'], None)
    return {'project': pub_project(db.project(p['id'])), 'info': r}


@route('POST', r'/api/projects/(\d+)/sync')
def api_sync(h, q, b, pid):
    p = get_p(pid)
    if p['demo']:
        time.sleep(0.6)
        return {'ok': True, 'demo': True}
    return sync.sync_project(p['id'], deep=bool(b.get('deep')))


# ================= посты =================
@route('GET', '/api/posts')
def api_posts(h, q, b):
    sql, args = 'SELECT * FROM posts WHERE project_id=?', [int(q['project'])]
    if q.get('status'):
        sts = q['status'].split(',')
        sql += f' AND status IN ({",".join("?" * len(sts))})'
        args += sts
    if q.get('from'):
        sql += ' AND publish_at>=?'
        args.append(int(q['from']))
    if q.get('to'):
        sql += ' AND publish_at<?'
        args.append(int(q['to']))
    sql += ' ORDER BY COALESCE(publish_at, updated) ' + ('DESC' if q.get('order') == 'desc' else 'ASC') + ' LIMIT ' + str(int(q.get('limit', 500)))
    return [post_out(x) for x in db.q(sql, args)]


@route('GET', r'/api/posts/(\d+)')
def api_post_get(h, q, b, id_):
    x = db.one('SELECT * FROM posts WHERE id=?', (int(id_),))
    if not x:
        raise HTTPErr(404, 'Пост не найден')
    return post_out(x)


def _post_fields(b):
    d = {}
    for k in ('text', 'text_tg', 'link', 'rubric', 'note'):
        if k in b:
            d[k] = b[k] or ''
    for k in ('media', 'buttons', 'targets', 'opts', 'poll'):
        if k in b:
            d[k] = json.dumps(b[k], ensure_ascii=False) if b[k] is not None else None
    if 'publish_at' in b:
        d['publish_at'] = int(b['publish_at']) if b['publish_at'] else None
    return d


def _post_action(post_id, action):
    """action: draft | idea | schedule | queue | now"""
    post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
    p = db.project(post['project_id'])
    if not (post['text'] or '').strip() and not jl(post['media'], []) and not jl(post['poll'], None):
        raise HTTPErr(400, 'Пост пустой — добавьте текст или медиа')
    if action in ('schedule', 'queue', 'now') and not jl(post['targets'], []):
        raise HTTPErr(400, 'Не выбрано, куда публиковать')
    if action == 'queue':
        db.update('posts', post_id, {'publish_at': publisher.next_slot(p)})
        action = 'schedule'
    if action == 'schedule':
        post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
        if not post['publish_at'] or post['publish_at'] < time.time() - 60:
            raise HTTPErr(400, 'Укажите время в будущем')
        return publisher.schedule(post_id)
    if action == 'now':
        # если VK-часть уже лежит в «отложенных записях» VK — снимаем её, иначе VK выйдет только в старое время
        if db.one('SELECT id FROM targets WHERE post_id=? AND scheduled=1 AND deleted=0', (post_id,)):
            publisher.unschedule(post_id)
        db.update('posts', post_id, {'publish_at': int(time.time())})
        return publisher.publish(post_id)
    db.update('posts', post_id, {'status': action})
    return {'ok': True, 'status': action}


@route('POST', '/api/posts')
def api_post_new(h, q, b):
    p = get_p(b.get('project') or b.get('project_id') or 0)
    now = int(time.time())
    d = _post_fields(b)
    d.update(project_id=p['id'], created=now, updated=now, status='draft')
    pid = db.insert('posts', d)
    res = _post_action(pid, b.get('action', 'draft'))
    return {'post': post_out(db.one('SELECT * FROM posts WHERE id=?', (pid,))), 'result': res}


@route('PUT', r'/api/posts/(\d+)')
def api_post_upd(h, q, b, id_):
    post = db.one('SELECT * FROM posts WHERE id=?', (int(id_),))
    if not post:
        raise HTTPErr(404, 'Пост не найден')
    if post['status'] in ('published', 'partial') and b.get('action') not in (None, 'edit_live'):
        pass
    if post['status'] == 'scheduled' and ('publish_at' in b or 'text' in b or 'media' in b or 'targets' in b):
        publisher.unschedule(post['id'])  # снимем старую отложку VK, затем поставим заново
        if not b.get('action'):
            b['action'] = 'schedule'
    d = _post_fields(b)
    d['updated'] = int(time.time())
    db.update('posts', post['id'], d)
    res = None
    if b.get('action') == 'edit_live':
        res = edit_live(post['id'])
    elif b.get('action'):
        res = _post_action(post['id'], b['action'])
    return {'post': post_out(db.one('SELECT * FROM posts WHERE id=?', (post['id'],))), 'result': res}


def edit_live(post_id):
    """Изменение текста уже опубликованного поста в обеих сетях."""
    post = db.one('SELECT * FROM posts WHERE id=?', (post_id,))
    p = db.project(post['project_id'])
    errs = {}
    for t in db.q('SELECT * FROM targets WHERE post_id=? AND deleted=0', (post_id,)):
        try:
            if p['demo']:
                pass
            elif t['net'] == 'vk':
                vk.wall_edit(p['vk_user_token'], p['vk_group_id'], t['ext_id'], publisher.compose_text(p, post, 'vk'))
            else:
                ids = jl(t['ext_ids'], [t['ext_id']])
                has_media = bool(jl(post['media'], []))
                mid = ids[-1] if has_media and len(ids) > 1 and len(post['text'] or '') > 1024 else ids[0]
                tg.edit(p['tg_bot_token'], p['tg_channel_id'], mid, publisher.compose_text(p, post, 'tg'), has_media and mid == ids[0])
            db.ex('UPDATE targets SET text=? WHERE id=?', (publisher.compose_text(p, post, t['net']), t['id']))
        except Exception as e:
            errs[t['net']] = str(e)
    return {'ok': not errs, 'errors': errs}


@route('DELETE', r'/api/posts/(\d+)')
def api_post_del(h, q, b, id_):
    post = db.one('SELECT * FROM posts WHERE id=?', (int(id_),))
    if post and post['status'] == 'scheduled':
        publisher.unschedule(post['id'])
    db.ex('DELETE FROM posts WHERE id=?', (int(id_),))
    db.ex('UPDATE targets SET post_id=NULL WHERE post_id=?', (int(id_),))
    return {'ok': True}


@route('POST', r'/api/posts/(\d+)/(duplicate|unschedule|retry)')
def api_post_act(h, q, b, id_, act):
    post = db.one('SELECT * FROM posts WHERE id=?', (int(id_),))
    if act == 'unschedule':
        publisher.unschedule(post['id'])
        return {'ok': True}
    if act == 'retry':
        return publisher.publish(post['id'])
    d = {k: post[k] for k in ('project_id', 'text', 'text_tg', 'media', 'link', 'poll', 'buttons', 'targets', 'rubric', 'opts')}
    d.update(status='draft', created=int(time.time()), updated=int(time.time()))
    return post_out(db.one('SELECT * FROM posts WHERE id=?', (db.insert('posts', d),)))


@route('GET', '/api/next_slot')
def api_next_slot(h, q, b):
    p = get_p(q['project'])
    return {'ts': publisher.next_slot(p), 'best': analytics.best_times(p['id'])}


# ================= медиа =================
@route('POST', '/api/upload')
def api_upload(h, q, b):
    name = urllib.parse.unquote(h.headers.get('X-Filename', 'file'))
    data = h.raw_body
    if len(data) > 200 * 1024 * 1024:
        raise HTTPErr(400, 'Файл больше 200 МБ')
    ext = os.path.splitext(name)[1].lower()[:6] or '.bin'
    fn = f'{int(time.time())}_{secrets.token_hex(4)}{ext}'
    path = os.path.join(db.MEDIA, fn)
    with open(path, 'wb') as f:
        f.write(data)
    mime = h.headers.get('Content-Type') or mimetypes.guess_type(name)[0] or 'application/octet-stream'
    mid = db.insert('media', {'project_id': q.get('project'), 'name': name[:120], 'mime': mime, 'path': path, 'size': len(data), 'created': int(time.time())})
    return db.one('SELECT id,name,mime,size FROM media WHERE id=?', (mid,))


@route('GET', r'/api/media/(\d+)')
def api_media(h, q, b, mid):
    m = db.one('SELECT * FROM media WHERE id=?', (int(mid),))
    if not m or not os.path.exists(m['path']):
        raise HTTPErr(404, 'нет файла')
    # id в SQLite могут повторяться (удаление, восстановление копии) — кэшируем по уникальному имени файла
    tag = '"%s-%d"' % (os.path.basename(m['path']), os.path.getsize(m['path']))
    if h.headers.get('If-None-Match') == tag:
        h.send_response(304)
        h.send_header('ETag', tag)
        h.send_header('Cache-Control', 'no-cache')
        h.end_headers()
        return None
    with open(m['path'], 'rb') as f:
        data = f.read()
    h.send_bytes(data, m['mime'] or 'application/octet-stream', {'ETag': tag, 'Cache-Control': 'no-cache'})
    return None


@route('GET', '/api/media')
def api_media_list(h, q, b):
    return db.q('SELECT id,name,mime,size,created FROM media WHERE project_id=? ORDER BY id DESC LIMIT 200', (q.get('project'),))


# ================= публикации и аналитика =================
@route('GET', '/api/analytics')
def api_analytics(h, q, b):
    r = analytics.report(int(q['project']), int(q.get('days', 30)), q.get('net', 'all'))
    if q.get('lite'):
        r.pop('all', None)
    return r


@route('GET', '/api/feed')
def api_feed(h, q, b):
    r = analytics.report(int(q['project']), int(q.get('days', 30)), q.get('net', 'all'))
    rows = r['all']
    key = q.get('sort', 'date')
    keyf = {'date': lambda x: -x['published_at'], 'views': lambda x: -x['views'], 'er': lambda x: -x['er'],
            'index': lambda x: -x['index'], 'comments': lambda x: -x['comments'], 'likes': lambda x: -x['likes'],
            'worst': lambda x: x['index'] if not x['fresh'] else 10 ** 9}[key]
    if q.get('q'):
        s = q['q'].lower()
        rows = [x for x in rows if s in (x['text'] or '').lower()]
    if q.get('kind'):
        rows = [x for x in rows if x['kind'] == q['kind']]
    return {'items': sorted(rows, key=keyf)[:500], 'top_ids': [x['id'] for x in r['top']], 'bottom_ids': [x['id'] for x in r['bottom']]}


@route('GET', r'/api/targets/(\d+)')
def api_target(h, q, b, tid):
    t = db.one('SELECT * FROM targets WHERE id=?', (int(tid),))
    if not t:
        raise HTTPErr(404, 'нет поста')
    t['er'] = analytics.er(t)
    t['metrics'] = db.q('SELECT ts,views,likes,reposts,comments FROM metrics WHERE target_id=? ORDER BY ts', (t['id'],))
    t['twin'] = db.one('SELECT * FROM targets WHERE post_id=? AND id!=? AND deleted=0', (t['post_id'], t['id'])) if t['post_id'] else None
    if t['twin']:
        t['twin']['er'] = analytics.er(t['twin'])
    ref = f"{t['net']}post:{t['ext_id']}"
    t['comments_list'] = db.q('SELECT * FROM inbox WHERE project_id=? AND thread=? AND deleted=0 ORDER BY ts', (t['project_id'], ref))
    t['post'] = post_out(db.one('SELECT * FROM posts WHERE id=?', (t['post_id'],))) if t['post_id'] and db.one('SELECT id FROM posts WHERE id=?', (t['post_id'],)) else None
    p = db.project(t['project_id'])
    if t['net'] == 'vk' and p.get('vk_user_token') and not p['demo'] and q.get('reach'):
        try:
            t['reach'] = vk.post_reach(p['vk_user_token'], p['vk_group_id'], [t['ext_id']])
        except Exception as e:
            t['reach_err'] = str(e)
    return t


@route('DELETE', r'/api/targets/(\d+)')
def api_target_del(h, q, b, tid):
    t = db.one('SELECT * FROM targets WHERE id=?', (int(tid),))
    p = db.project(t['project_id'])
    try:
        if not p['demo']:
            if t['net'] == 'vk':
                vk.wall_delete(p['vk_user_token'], p['vk_group_id'], t['ext_id'])
            else:
                for mid in jl(t['ext_ids'], [t['ext_id']]) or [t['ext_id']]:
                    tg.delete(p['tg_bot_token'], p['tg_channel_id'], mid)
    except Exception as e:
        raise HTTPErr(400, f'Не удалось удалить: {e}')
    db.ex('UPDATE targets SET deleted=1 WHERE id=?', (t['id'],))
    db.log(p['id'], 'info', f'Удалён пост {t["url"]}')
    return {'ok': True}


@route('GET', '/api/calendar')
def api_calendar(h, q, b):
    pid, a, z = int(q['project']), int(q['from']), int(q['to'])
    posts = [post_out(x) for x in db.q("SELECT * FROM posts WHERE project_id=? AND status IN ('scheduled','error','partial') AND publish_at>=? AND publish_at<?", (pid, a, z))]
    pub = db.q('''SELECT t.*, p.rubric FROM targets t LEFT JOIN posts p ON p.id=t.post_id
                  WHERE t.project_id=? AND t.deleted=0 AND t.scheduled=0 AND t.published_at>=? AND t.published_at<? ORDER BY t.published_at''', (pid, a, z))
    for t in pub:
        t['er'] = analytics.er(t)
        t['text'] = (t['text'] or '')[:160]
    return {'scheduled': posts, 'published': pub, 'rubrics': db.q('SELECT * FROM rubrics WHERE project_id=?', (pid,))}


@route('GET', '/api/export.csv')
def api_csv(h, q, b):
    data = analytics.csv(int(q['project']), int(q.get('days', 90))).encode('utf-8')
    h.send_bytes(data, 'text/csv; charset=utf-8', {'Content-Disposition': 'attachment; filename="posts_stats.csv"'})


# ================= входящие =================
def _threads(pid, net=None, kind=None, flt=None, search=None):
    sql = '''SELECT thread, net, kind, MAX(ts) ts, SUM(CASE WHEN read=0 AND out=0 THEN 1 ELSE 0 END) unread,
             SUM(CASE WHEN out=0 THEN 1 ELSE 0 END) n_in, MAX(answered) answered, MAX(flagged) flagged, MAX(starred) starred, COUNT(*) n
             FROM inbox WHERE project_id=? AND deleted=0'''
    args = [pid]
    if net:
        sql += ' AND net=?'
        args.append(net)
    if kind:
        sql += ' AND kind=?'
        args.append(kind)
    if search:
        sql += ' AND (text LIKE ? OR author_name LIKE ?)'
        args += [f'%{search}%'] * 2
    sql += ' GROUP BY thread'
    rows = db.q(sql, args)
    out = []
    for r in rows:
        if flt == 'unread' and not r['unread']:
            continue
        if flt == 'unanswered' and r['answered']:
            continue
        if flt == 'flagged' and not r['flagged']:
            continue
        if flt == 'starred' and not r['starred']:
            continue
        last = db.one('SELECT * FROM inbox WHERE project_id=? AND thread=? AND deleted=0 ORDER BY ts DESC, id DESC LIMIT 1', (pid, r['thread']))
        who = db.one('SELECT author_name, author_photo, author_id FROM inbox WHERE project_id=? AND thread=? AND out=0 ORDER BY ts DESC LIMIT 1', (pid, r['thread']))
        r['last'] = last
        r['who'] = who
        if r['kind'] == 'comment':
            ref = r['thread'].split(':')[1]
            t = db.one('SELECT id,text,url,published_at FROM targets WHERE project_id=? AND net=? AND ext_id=?', (pid, r['net'], ref)) if ref.isdigit() else None
            r['post'] = t and {**t, 'text': (t['text'] or '')[:90]}
        out.append(r)
    return sorted(out, key=lambda r: -(r['ts'] or 0))


@route('GET', '/api/inbox')
def api_inbox(h, q, b):
    pid = int(q['project'])
    th = _threads(pid, q.get('net') or None, q.get('kind') or None, q.get('filter'), q.get('q'))
    counts = db.one('''SELECT SUM(CASE WHEN read=0 AND out=0 THEN 1 ELSE 0 END) unread,
                       SUM(CASE WHEN kind='message' AND read=0 AND out=0 THEN 1 ELSE 0 END) msg,
                       SUM(CASE WHEN kind='comment' AND read=0 AND out=0 THEN 1 ELSE 0 END) com,
                       SUM(flagged) flagged FROM inbox WHERE project_id=? AND deleted=0''', (pid,))
    return {'threads': th[:300], 'counts': counts}


@route('GET', '/api/inbox/thread')
def api_thread(h, q, b):
    pid, thread = int(q['project']), q['thread']
    p = get_p(pid)
    if thread.startswith('vkdm:') and p.get('vk_group_token') and not p['demo'] and q.get('fetch'):
        try:
            sync.vk_history(p, int(thread.split(':')[1]))
        except Exception as e:
            db.log(pid, 'warn', f'История диалога: {e}')
    items = db.q('SELECT * FROM inbox WHERE project_id=? AND thread=? AND deleted=0 ORDER BY ts, id', (pid, thread))
    post = None
    if thread.split(':')[0].endswith('post'):
        net = thread[:2]
        ref = thread.split(':')[1]
        post = db.one('SELECT * FROM targets WHERE project_id=? AND net=? AND ext_id=?', (pid, net, ref)) if ref.isdigit() else None
    db.ex('UPDATE inbox SET read=1 WHERE project_id=? AND thread=?', (pid, thread))
    if thread.startswith('vkdm:') and p.get('vk_group_token') and not p['demo']:
        threading.Thread(target=lambda: _safe(vk.mark_read, p['vk_group_token'], p['vk_group_id'], int(thread.split(':')[1])), daemon=True).start()
    sync.bump()
    return {'items': items, 'post': post}


def _safe(fn, *a):
    try:
        fn(*a)
    except Exception:
        pass


@route('POST', '/api/inbox/reply')
def api_reply(h, q, b):
    row = db.one('SELECT * FROM inbox WHERE id=?', (int(b['id']),))
    p = get_p(row['project_id'])
    text = (b.get('text') or '').strip()
    if not text:
        raise HTTPErr(400, 'Пустой ответ')
    try:
        return sync.reply(p, row, text)
    except (vk.VKError, tg.TGError) as e:
        raise HTTPErr(400, str(e))


@route('POST', r'/api/inbox/(\d+)/(read|unread|star|flag|delete|answered)')
def api_inbox_act(h, q, b, iid, act):
    row = db.one('SELECT * FROM inbox WHERE id=?', (int(iid),))
    p = get_p(row['project_id'])
    if act == 'delete':
        try:
            sync.delete_item(p, row)
        except Exception as e:
            raise HTTPErr(400, str(e))
    elif act in ('read', 'unread'):
        db.ex('UPDATE inbox SET read=? WHERE project_id=? AND thread=?', (int(act == 'read'), p['id'], row['thread']))
    elif act == 'star':
        db.ex('UPDATE inbox SET starred=1-starred WHERE id=?', (row['id'],))
    elif act == 'flag':
        db.ex('UPDATE inbox SET flagged=1-flagged WHERE id=?', (row['id'],))
    elif act == 'answered':
        db.ex('UPDATE inbox SET answered=1 WHERE project_id=? AND thread=?', (p['id'], row['thread']))
    sync.bump()
    return {'ok': True}


@route('POST', '/api/inbox/read_all')
def api_read_all(h, q, b):
    db.ex('UPDATE inbox SET read=1 WHERE project_id=?', (int(b['project']),))
    sync.bump()
    return {'ok': True}


# ================= шаблоны, рубрики =================
@route('GET', '/api/templates')
def api_tpl(h, q, b):
    return db.q('SELECT * FROM templates WHERE (project_id IS NULL OR project_id=?) ORDER BY kind, title', (q.get('project'),))


@route('POST', '/api/templates')
def api_tpl_save(h, q, b):
    d = {'title': b.get('title', '')[:80], 'text': b.get('text', ''), 'kind': b.get('kind', 'reply'),
         'project_id': b.get('project_id')}
    if b.get('id'):
        db.update('templates', int(b['id']), d)
        return {'ok': True}
    d['created'] = int(time.time())
    return {'id': db.insert('templates', d)}


@route('DELETE', r'/api/templates/(\d+)')
def api_tpl_del(h, q, b, id_):
    db.ex('DELETE FROM templates WHERE id=?', (int(id_),))
    return {'ok': True}


@route('GET', '/api/rubrics')
def api_rub(h, q, b):
    return db.q('SELECT * FROM rubrics WHERE project_id=? ORDER BY id', (int(q['project']),))


@route('POST', '/api/rubrics')
def api_rub_save(h, q, b):
    pid = int(b['project'])
    old = {r['id']: r['name'] for r in db.q('SELECT id, name FROM rubrics WHERE project_id=?', (pid,))}
    for r in b.get('items', []):  # переименование — переносим рубрику и у уже размеченных постов
        nm = (r.get('name') or '').strip()[:40]
        if r.get('id') in old and nm and nm != old[r['id']]:
            db.ex('UPDATE posts SET rubric=? WHERE project_id=? AND rubric=?', (nm, pid, old[r['id']]))
    db.ex('DELETE FROM rubrics WHERE project_id=?', (pid,))
    for r in b.get('items', []):
        if r.get('name', '').strip():
            db.insert('rubrics', {'project_id': pid, 'name': r['name'].strip()[:40], 'color': r.get('color') or '#8b5cf6'})
    return api_rub(h, {'project': pid}, None)


# ================= служебное =================
@route('GET', '/api/log')
def api_log(h, q, b):
    pid = q.get('project')
    if pid:
        return db.q('SELECT * FROM log WHERE project_id=? OR project_id IS NULL ORDER BY id DESC LIMIT 300', (int(pid),))
    return db.q('SELECT * FROM log ORDER BY id DESC LIMIT 300')


@route('GET', '/api/backup')
def api_backup(h, q, b):
    buf = io.BytesIO()
    tmp = os.path.join(db.DATA, 'backup_tmp.db')
    src = db.conn()
    import sqlite3
    dst = sqlite3.connect(tmp)
    src.backup(dst)
    dst.close()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        z.write(tmp, 'smm.db')
        for fn in os.listdir(db.MEDIA):          # загруженные фото/видео — чтобы посты переехали целиком
            p = os.path.join(db.MEDIA, fn)
            if os.path.isfile(p):
                z.write(p, 'media/' + fn, zipfile.ZIP_STORED)
    os.remove(tmp)
    h.send_bytes(buf.getvalue(), 'application/zip', {'Content-Disposition': f'attachment; filename="smm_backup_{time.strftime("%Y%m%d")}.zip"'})


@route('POST', '/api/restore')
def api_restore(h, q, b):
    data = h.raw_body
    try:
        z = zipfile.ZipFile(io.BytesIO(data))
        raw = z.read('smm.db')
    except Exception:
        raise HTTPErr(400, 'Это не файл резервной копии SetchatkaSMM')
    if not raw.startswith(b'SQLite format 3'):
        raise HTTPErr(400, 'Повреждённая копия')
    shutil.copy(db.DB_PATH, db.DB_PATH + '.before_restore')
    tmp = db.DB_PATH + '.restore'
    open(tmp, 'wb').write(raw)
    import sqlite3
    s = sqlite3.connect(tmp)
    s.backup(db.conn())
    s.close()
    os.remove(tmp)
    for n in z.namelist():
        fn = os.path.basename(n)
        if n.startswith('media/') and fn and not fn.startswith('.'):
            dst = os.path.join(db.MEDIA, fn)
            if not os.path.exists(dst):
                with open(dst, 'wb') as f:
                    f.write(z.read(n))
    return {'ok': True}


@route('POST', '/api/pin')
def api_pin(h, q, b):
    pin = (b.get('pin') or '').strip()
    if pin and not re.fullmatch(r'\d{4,8}', pin):
        raise HTTPErr(400, 'PIN — от 4 до 8 цифр')
    db.kv_set('pin', hashlib.sha256(('smm' + pin).encode()).hexdigest() if pin else None)
    return {'ok': True}


@route('POST', '/api/clientlog')
def api_clientlog(h, q, b):
    msg = str(b.get('msg', ''))[:600]
    print('[JS]', msg, flush=True)
    db.log(None, 'error', 'Интерфейс: ' + msg)
    return {'ok': True}


@route('POST', '/api/login')
def api_login(h, q, b):
    if hashlib.sha256(('smm' + str(b.get('pin', ''))).encode()).hexdigest() != db.kv_get('pin'):
        time.sleep(1)
        raise HTTPErr(403, 'Неверный PIN')
    sid = secrets.token_hex(16)
    SESS.add(sid)
    h.extra_headers['Set-Cookie'] = f'smm={sid}; Path=/; HttpOnly; SameSite=Strict'
    return {'ok': True}


@route('POST', '/api/logout')
def api_logout(h, q, b):
    m = re.search(r'smm=([0-9a-f]+)', h.headers.get('Cookie', ''))
    if m:
        SESS.discard(m.group(1))
    h.extra_headers['Set-Cookie'] = 'smm=; Path=/; Max-Age=0; SameSite=Strict'
    return {'ok': True}


def startup_dir():
    if sys.platform.startswith('win'):
        return os.path.join(os.environ.get('APPDATA', ''), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup')
    return None


def autostart_status():
    d = startup_dir()
    return {'supported': bool(d), 'on': bool(d and os.path.exists(os.path.join(d, 'SetchatkaSMM.bat')))}


@route('POST', '/api/autostart')
def api_autostart(h, q, b):
    d = startup_dir()
    if not d:
        raise HTTPErr(400, 'Автозапуск настраивается только в Windows')
    f = os.path.join(d, 'SetchatkaSMM.bat')
    if b.get('on'):
        py = sys.executable.replace('python.exe', 'pythonw.exe')
        open(f, 'w', encoding='cp866', errors='ignore').write(
            f'@echo off\r\ncd /d "{db.ROOT}"\r\nstart "" "{py}" "{os.path.join(db.ROOT, "app.py")}" --no-browser\r\n')
    elif os.path.exists(f):
        os.remove(f)
    return autostart_status()


@route('GET', r'/report')
def page_report(h, q, b):
    """Красивый отчёт для клиента — печатается в PDF из браузера."""
    from core import report
    h.send_bytes(report.html_report(int(q['project']), int(q.get('days', 30))).encode('utf-8'), 'text/html; charset=utf-8')


# ================= HTTP =================
class H(BaseHTTPRequestHandler):
    server_version = 'SetchatkaSMM/' + VERSION
    protocol_version = 'HTTP/1.1'

    def log_message(self, *a):
        pass

    def send_bytes(self, data, ctype, headers=None, code=200):
        self.send_response(code)
        self.send_header('Content-Type', ctype)
        self.send_header('Content-Length', str(len(data)))
        hdr = {**(headers or {}), **self.extra_headers}
        if 'Cache-Control' not in hdr:
            self.send_header('Cache-Control', 'max-age=86400' if ctype.startswith(('image/', 'video/', 'font/')) else 'no-cache')
        for k, v in hdr.items():
            self.send_header(k, v)
        self.end_headers()
        if self.command != 'HEAD':
            self.wfile.write(data)

    def send_file(self, path, ctype=None):
        ctype = ctype or mimetypes.guess_type(path)[0] or 'application/octet-stream'
        if ctype.startswith('text/') or ctype in ('application/javascript',):
            ctype += '; charset=utf-8'
        with open(path, 'rb') as f:
            self.send_bytes(f.read(), ctype)

    def authed(self):
        if not db.kv_get('pin'):
            return True
        c = self.headers.get('Cookie', '')
        m = re.search(r'smm=([0-9a-f]+)', c)
        return bool(m and m.group(1) in SESS)

    def handle_any(self, method):
        self.extra_headers = {}
        url = urllib.parse.urlparse(self.path)
        path = url.path
        q = {k: v[-1] for k, v in urllib.parse.parse_qs(url.query).items()}
        try:
            if path.startswith('/api/') or path == '/report':
                if not self.authed() and path not in ('/api/login', '/api/state', '/api/logout', '/api/clientlog'):
                    raise HTTPErr(401, 'locked')
                n = int(self.headers.get('Content-Length') or 0)
                self.raw_body = self.rfile.read(n) if n else b''
                body = {}
                if self.raw_body and 'json' in (self.headers.get('Content-Type') or ''):
                    body = json.loads(self.raw_body.decode('utf-8'))
                for m, rx, fn in ROUTES:
                    mt = rx.match(path)
                    if m == method and mt:
                        res = fn(self, q, body, *mt.groups())
                        if res is not None:
                            if path == '/api/state' and not self.authed():
                                res = {'locked': True, 'version': VERSION}
                            self.send_bytes(json.dumps(res, ensure_ascii=False, default=str).encode('utf-8'), 'application/json; charset=utf-8')
                        return
                raise HTTPErr(404, 'Нет такого адреса')
            # статика
            rel = path.lstrip('/') or 'index.html'
            full = os.path.normpath(os.path.join(WEB, rel))
            if not full.startswith(WEB) or not os.path.isfile(full):
                full = os.path.join(WEB, 'index.html')
            self.send_file(full)
        except HTTPErr as e:
            self.send_bytes(json.dumps({'error': e.msg}, ensure_ascii=False).encode('utf-8'), 'application/json; charset=utf-8', code=e.code)
        except (BrokenPipeError, ConnectionResetError):
            pass
        except Exception as e:
            traceback.print_exc()
            db.log(None, 'error', f'{method} {path}: {e}')
            try:
                self.send_bytes(json.dumps({'error': f'Внутренняя ошибка: {e}'}, ensure_ascii=False).encode('utf-8'), 'application/json; charset=utf-8', code=500)
            except Exception:
                pass

    def do_GET(self):
        self.handle_any('GET')

    def do_HEAD(self):
        self.handle_any('GET')

    def do_POST(self):
        self.handle_any('POST')

    def do_PUT(self):
        self.handle_any('PUT')

    def do_DELETE(self):
        self.handle_any('DELETE')


def main():
    db.init()
    if not db.kv_get('demo_created'):
        demo.create()
        db.kv_set('demo_created', True)
        if not db.kv_get('current'):
            d = db.one('SELECT id FROM projects WHERE demo=1')
            db.kv_set('current', d and d['id'])
    try:
        srv = ThreadingHTTPServer((HOST, PORT), H)
    except OSError:
        print(f'Порт {PORT} занят — похоже, программа уже запущена. Открываю браузер.')
        webbrowser.open(f'http://127.0.0.1:{PORT}')
        return
    sync.start()  # только после того, как порт наш: вторая копия не должна трогать ботов и VK
    srv.daemon_threads = True
    url = f'http://127.0.0.1:{PORT}'
    print(f'\n  SetchatkaSMM {VERSION} запущен: {url}\n  Не закрывайте это окно — пока оно открыто, работают отложенные посты и входящие.\n')
    if '--no-browser' not in sys.argv:
        threading.Timer(1.0, lambda: webbrowser.open(url)).start()
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        print('Остановлено.')


if __name__ == '__main__':
    main()
