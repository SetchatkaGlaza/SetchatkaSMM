"""VK API. Два ключа:
  • ключ сообщества (Управление → Работа с API) — сообщения, комментарии от имени группы, Long Poll, участники;
  • ключ пользователя (админа группы) — публикация на стене (wall.post), фото на стену, опросы, статистика.
VK выдаёт право wall только ключам пользователя, поэтому без него публиковать нельзя — это ограничение VK, не программы.
"""
import json
import random
import re
import threading
import time
import urllib.parse

from . import net

# VK переезжает на домен vk.ru; старый api.vk.com пока работает — держим оба и запоминаем рабочий
APIS = ['https://api.vk.ru/method/', 'https://api.vk.com/method/']
_api = {'i': 0}
V = '5.199'
USER_SCOPE = 'wall,photos,video,docs,groups,stats,offline'

# Через какие приложения получать ключ пользователя. Свои приложения с правом «стена» VK новым разработчикам
# не выдаёт (только по запросу в поддержку), поэтому берём приложения самого VK, у которых это право есть.
# Kate Mobile (2685278) VK отключил в сентябре 2026, VK Admin (6121396) — в апреле 2026.
LOGIN_APPS = [
    {'id': 6287487, 'name': 'Веб-версия VK', 'note': 'рекомендуем'},
    {'id': 7793118, 'name': 'VK Звонки', 'note': 'если первый способ не сработал'},
    {'id': 6463690, 'name': 'Маруся', 'note': 'запасной вариант'},
]
DEFAULT_APP = LOGIN_APPS[0]['id']

# биты прав из account.getAppPermissions
RIGHTS = {'photos': 4, 'video': 16, 'wall': 8192, 'offline': 65536, 'docs': 131072, 'groups': 262144, 'stats': 1048576}
RIGHTS_RU = {'wall': 'публикация на стене', 'photos': 'загрузка фото', 'groups': 'работа с группами',
             'video': 'загрузка видео', 'docs': 'файлы', 'stats': 'статистика охвата', 'offline': 'бессрочный доступ'}

_rl = threading.Lock()
_last = {}


class VKError(Exception):
    def __init__(self, code, msg, method=''):
        self.code, self.msg, self.method = code, msg, method
        super().__init__(f'VK {code}: {humanize(code, msg)}')


HUMAN = {
    5: 'ключ недействителен или устарел — вставьте новый в настройках проекта',
    6: 'слишком много запросов, повторим позже',
    7: 'у ключа нет нужного права',
    9: 'слишком много однотипных действий (флуд-контроль VK). Если ошибка не проходит, VK ограничил приложение, '
       'через которое получен ключ — получите ключ пользователя другим способом (Подключения → VK → Шаг 2)',
    29: 'VK ограничил число запросов для приложения, через которое получен ключ — получите ключ пользователя '
        'другим способом (Подключения → VK → Шаг 2)',
    10: 'внутренняя ошибка VK, повторим позже',
    14: 'VK просит капчу — подождите несколько минут',
    15: 'доступ запрещён (проверьте, что вы администратор группы)',
    27: 'этот метод не работает с ключом сообщества — нужен ключ пользователя',
    100: 'неверные параметры',
    214: 'публикация запрещена (стена закрыта или превышен лимит 50 постов в сутки)',
    219: 'ссылка или рекламный пост отклонены VK',
    220: 'слишком много получателей',
    901: 'пользователь не разрешил сообщения от сообщества',
}


def humanize(code, msg):
    return HUMAN.get(code, msg)


def call(method, token, **params):
    """Вызов метода с паузой между запросами (3 в сек. для пользователя) и повтором при code 6/10."""
    params = {k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in params.items() if v is not None}
    params.update(access_token=token, v=V)
    for attempt in range(4):
        with _rl:
            wait = 0.36 - (time.time() - _last.get(token, 0))
            if wait > 0:
                time.sleep(wait)
            _last[token] = time.time()
        raw = _post(method, params)
        data = json.loads(raw.decode('utf-8'))
        if 'error' in data:
            e = data['error']
            code = e.get('error_code')
            if code in (6, 10) and attempt < 3:
                time.sleep(1.2 * (attempt + 1))
                continue
            raise VKError(code, e.get('error_msg', ''), method)
        return data.get('response')


def _post(method, params):
    """Запрос к API: сначала рабочий домен, при сетевой ошибке — запасной."""
    err = None
    for k in range(len(APIS)):
        i = (_api['i'] + k) % len(APIS)
        try:
            raw = net.retry(lambda: net.post_form(APIS[i] + method, params))
            _api['i'] = i
            return raw
        except net.NetError as e:
            err = e
    raise err


# ---------- ключи ----------
def parse_token(s):
    """Принимает сам ключ или всю ссылку из адресной строки после входа."""
    s = (s or '').strip()
    m = re.search(r'access_token=([^&\s]+)', s)
    return urllib.parse.unquote(m.group(1)) if m else s


def token_expires(s):
    """Срок жизни из ссылки после входа: 0 — бессрочный, N секунд, None — неизвестно (вставлен сам ключ)."""
    m = re.search(r'expires_in=(\d+)', s or '')
    return int(m.group(1)) if m else None


def auth_url(client_id=DEFAULT_APP):
    return 'https://oauth.vk.com/authorize?' + urllib.parse.urlencode({
        'client_id': client_id, 'scope': USER_SCOPE, 'redirect_uri': 'https://oauth.vk.com/blank.html',
        'display': 'page', 'response_type': 'token', 'revoke': 1})


def check_user(token):
    """Проверяет ключ пользователя и какие права он реально дал."""
    u = call('users.get', token, fields='photo_100')[0]
    try:
        mask = call('account.getAppPermissions', token)
    except VKError:
        mask = None  # некоторые приложения VK не отвечают на этот метод — тогда права проверит первая публикация
    rights = None if mask is None else {k: bool(mask & bit) for k, bit in RIGHTS.items()}
    missing = [] if rights is None else [k for k, has in rights.items() if not has]
    return {'id': u['id'], 'name': f"{u.get('first_name', '')} {u.get('last_name', '')}".strip(), 'photo': u.get('photo_100'),
            'rights': rights, 'missing': missing}


def check_group_token(token):
    """Ключ сообщества: groups.getById без параметров возвращает саму группу."""
    r = call('groups.getById', token, fields='members_count,screen_name,photo_100')
    g = (r.get('groups') if isinstance(r, dict) else r)[0]
    return g


def resolve_group(token, ref):
    """ref: 'club123', 'public123', 'setchatka_glaza', ссылка vk.com/..., -123 или 123."""
    ref = (ref or '').strip().rstrip('/')
    ref = re.sub(r'^https?://(m\.)?vk\.(com|ru)/', '', ref)
    m = re.fullmatch(r'-?(?:club|public|event)?(\d+)', ref)
    r = call('groups.getById', token, group_id=m.group(1) if m else ref, fields='members_count,screen_name,photo_100')
    return (r.get('groups') if isinstance(r, dict) else r)[0]


def members(token, gid):
    r = call('groups.getById', token, group_id=gid, fields='members_count')
    return (r.get('groups') if isinstance(r, dict) else r)[0].get('members_count', 0)


# ---------- медиа ----------
def upload_wall_photo(user_token, gid, path):
    srv = call('photos.getWallUploadServer', user_token, group_id=gid)
    up = json.loads(net.post_multipart(srv['upload_url'], files=[('photo', path)]).decode())
    if not up.get('photo') or up.get('photo') == '[]':
        raise VKError(0, 'VK не принял фото (формат JPG/PNG/GIF, до 50 МБ)')
    ph = call('photos.saveWallPhoto', user_token, group_id=gid, photo=up['photo'], server=up['server'], hash=up['hash'])[0]
    return f"photo{ph['owner_id']}_{ph['id']}"


def upload_video(user_token, gid, path, name=''):
    sv = call('video.save', user_token, group_id=gid, name=name or 'Видео', wallpost=0)
    net.post_multipart(sv['upload_url'], files=[('video_file', path)], timeout=900)
    return f"video{sv['owner_id']}_{sv['video_id']}"


def upload_doc(user_token, gid, path):
    srv = call('docs.getWallUploadServer', user_token, group_id=gid)
    up = json.loads(net.post_multipart(srv['upload_url'], files=[('file', path)]).decode())
    d = call('docs.save', user_token, file=up['file'])
    doc = d.get('doc') or d.get('audio_message') or d
    return f"doc{doc['owner_id']}_{doc['id']}"


def create_poll(user_token, gid, question, answers, anonymous=False, multiple=False):
    p = call('polls.create', user_token, owner_id=-gid, question=question, add_answers=answers,
             is_anonymous=int(anonymous), is_multiple=int(multiple))
    return f"poll{p['owner_id']}_{p['id']}"


# ---------- стена ----------
def wall_post(user_token, gid, text, attachments=None, publish_date=None, signed=False, close_comments=False,
              mute=False, copyright=None, primary_mode=None):
    att = list(attachments or [])
    r = call('wall.post', user_token, owner_id=-gid, from_group=1, message=text or None,
             attachments=','.join(att) or None, publish_date=publish_date, signed=int(signed),
             close_comments=int(close_comments), mute_notifications=int(mute), copyright=copyright or None,
             primary_attachments_mode=primary_mode, guid=random.getrandbits(40))
    return r['post_id']


def wall_edit(user_token, gid, post_id, text, attachments=None):
    return call('wall.edit', user_token, owner_id=-gid, post_id=post_id, message=text, attachments=','.join(attachments or []) or None)


def wall_delete(user_token, gid, post_id):
    return call('wall.delete', user_token, owner_id=-gid, post_id=post_id)


def wall_get(token, gid, count=100, offset=0, filter_='owner'):
    return call('wall.get', token, owner_id=-gid, count=count, offset=offset, filter=filter_)


def post_kind(p):
    a = [x.get('type') for x in p.get('attachments') or []]
    if 'video' in a or 'clip' in a:
        return 'video'
    if 'poll' in a:
        return 'poll'
    if 'photo' in a or 'album' in a:
        return 'photo' if a.count('photo') <= 1 else 'gallery'
    if 'link' in a:
        return 'link'
    if 'doc' in a:
        return 'doc'
    if p.get('copy_history'):
        return 'repost'
    return 'text'


def post_reach(user_token, gid, ids):
    """Охват (подписчики/виральный/рекламный). Только ключ пользователя с правом stats."""
    return call('stats.getPostReach', user_token, owner_id=-gid, post_ids=','.join(map(str, ids[:30])))


# ---------- комментарии ----------
def get_comments(token, gid, post_id, count=100):
    return call('wall.getComments', token, owner_id=-gid, post_id=post_id, count=count, sort='desc',
                extended=1, need_likes=1, thread_items_count=10, fields='photo_50')


def create_comment(token, gid, post_id, text, reply_to=None):
    """Ключ сообщества подходит — ответ уйдёт от имени группы."""
    r = call('wall.createComment', token, owner_id=-gid, post_id=post_id, from_group=gid, message=text,
             reply_to_comment=reply_to, guid=random.getrandbits(40))
    return r['comment_id']


def delete_comment(token, gid, comment_id):
    return call('wall.deleteComment', token, owner_id=-gid, comment_id=comment_id)


# ---------- сообщения сообщества ----------
def conversations(group_token, gid, count=100, offset=0):
    return call('messages.getConversations', group_token, group_id=gid, count=count, offset=offset, extended=1, fields='photo_50')


def history(group_token, gid, peer_id, count=50):
    return call('messages.getHistory', group_token, group_id=gid, peer_id=peer_id, count=count, extended=1, fields='photo_50')


def send_message(group_token, gid, peer_id, text, attachment=None):
    return call('messages.send', group_token, group_id=gid, peer_id=peer_id, message=text,
                attachment=attachment, random_id=random.getrandbits(31))


def mark_read(group_token, gid, peer_id):
    return call('messages.markAsRead', group_token, group_id=gid, peer_id=peer_id, mark_conversation_as_read=1)


def upload_msg_photo(group_token, peer_id, path):
    srv = call('messages.getMessagesUploadServer', group_token, peer_id=peer_id)
    up = json.loads(net.post_multipart(srv['upload_url'], files=[('photo', path)]).decode())
    ph = call('photos.saveMessagesPhoto', group_token, photo=up['photo'], server=up['server'], hash=up['hash'])[0]
    return f"photo{ph['owner_id']}_{ph['id']}"


def users(token, ids):
    if not ids:
        return {}
    r = call('users.get', token, user_ids=','.join(map(str, list(ids)[:900])), fields='photo_50')
    return {u['id']: u for u in r}


# ---------- Bots Long Poll ----------
def enable_longpoll(group_token, gid):
    """Включает Long Poll в группе и подписывает на нужные события (ключ сообщества, право manage)."""
    try:
        call('groups.setLongPollSettings', group_token, group_id=gid, enabled=1, api_version=V,
             message_new=1, message_reply=1, wall_reply_new=1, wall_reply_edit=1, wall_reply_delete=1,
             wall_post_new=1, group_join=1, group_leave=1)
        return True
    except VKError:
        return False


def longpoll_server(group_token, gid):
    return call('groups.getLongPollServer', group_token, group_id=gid)


def longpoll_wait(srv, ts, wait=25):
    raw = net.get(srv['server'], {'act': 'a_check', 'key': srv['key'], 'ts': ts, 'wait': wait}, timeout=wait + 10)
    return json.loads(raw.decode())


def post_url(gid, post_id):
    return f'https://vk.com/wall-{gid}_{post_id}'
