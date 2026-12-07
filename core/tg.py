"""Telegram: бот-администратор канала публикует посты, читает комментарии из чата обсуждения
и личные сообщения боту. Просмотры и реакции берём с публичной страницы t.me/s/<канал>."""
import html
import json
import os
import re

from . import net

API = 'https://api.telegram.org/bot{}/{}'


class TGError(Exception):
    pass


CONFLICT = ('этого бота одновременно опрашивает другая программа. Обычно это вторая копия SetchatkaSMM '
            '(на другом компьютере или в другой папке) или другой бот/сервис с тем же токеном. '
            'Закройте лишнюю копию или создайте для SetchatkaSMM отдельного бота в @BotFather')

HUMAN = {
    'chat not found': 'канал не найден — проверьте @username и что бот добавлен в канал',
    'not enough rights': 'у бота нет прав — сделайте его администратором с правом «Публикация сообщений»',
    'bot is not a member': 'бот не добавлен в канал/чат',
    'Unauthorized': 'токен бота неверный — возьмите новый у @BotFather',
    'message is too long': 'текст длиннее 4096 символов',
    'caption is too long': 'подпись к фото длиннее 1024 символов',
    'bot was blocked by the user': 'пользователь заблокировал бота',
    'terminated by other getUpdates': CONFLICT,
    "can't use getUpdates method while webhook is active": CONFLICT,
}


def humanize(msg):
    for k, v in HUMAN.items():
        if k.lower() in msg.lower():
            return v
    return msg


def call(token, method, files=None, _t=60, **params):
    params = {k: (json.dumps(v, ensure_ascii=False) if isinstance(v, (list, dict)) else v) for k, v in params.items() if v is not None}
    url = API.format(token, method)
    if files:
        raw = net.post_multipart(url, params, files, timeout=max(_t, 300))
    else:
        raw = net.retry(lambda: net.post_form(url, params, timeout=_t))
    data = json.loads(raw.decode('utf-8'))
    if not data.get('ok'):
        d = data.get('description', 'ошибка Telegram')
        ra = (data.get('parameters') or {}).get('retry_after')
        raise TGError(f'Telegram: {humanize(d)}' + (f' (подождите {ra} с)' if ra else ''))
    return data['result']


def norm_channel(ch):
    ch = (ch or '').strip()
    ch = re.sub(r'^https?://t\.me/(s/)?', '', ch).strip('/')
    if re.fullmatch(r'-?\d+', ch):
        return int(ch)
    return '@' + ch.lstrip('@')


def setup(token, channel):
    """Проверяет бота и канал, находит привязанный чат комментариев."""
    me = call(token, 'getMe')
    chat = call(token, 'getChat', chat_id=norm_channel(channel))
    member = call(token, 'getChatMember', chat_id=chat['id'], user_id=me['id'])
    if member.get('status') != 'administrator' or not member.get('can_post_messages', True):
        raise TGError('Бот найден, но он не администратор канала с правом публикации')
    try:
        cnt = call(token, 'getChatMemberCount', chat_id=chat['id'])
    except TGError:
        cnt = 0
    linked, chat_warn = chat.get('linked_chat_id'), ''
    if not linked:
        chat_warn = ('У канала не включено «Обсуждение». Канал → Управление (карандаш) → Обсуждение → выберите или создайте группу, '
                     'добавьте в неё бота администратором и снова нажмите «Проверить и сохранить».')
    else:
        try:
            cm = call(token, 'getChatMember', chat_id=linked, user_id=me['id'])
            st = cm.get('status')
            if st in ('left', 'kicked'):
                chat_warn = ('Группа для комментариев найдена, но бота в ней нет. Добавьте бота в эту группу администратором, '
                             'иначе комментарии не будут приходить.')
            elif st != 'administrator':
                chat_warn = ('Бот есть в группе комментариев, но не администратор. Сделайте его администратором, '
                             'иначе он увидит не все комментарии и не сможет их удалять.')
        except TGError:
            chat_warn = ('Группа для комментариев найдена, но бот не может её открыть. Добавьте бота в эту группу администратором '
                         'и снова нажмите «Проверить и сохранить».')
    return {'bot': me.get('username'), 'id': chat['id'], 'title': chat.get('title'), 'username': chat.get('username'),
            'linked': linked, 'chat_warn': chat_warn, 'members': cnt}


def members(token, chat_id):
    return call(token, 'getChatMemberCount', chat_id=chat_id)


# ---------- форматирование ----------
def to_html(text):
    """Простой текст → HTML Telegram: экранирование + **жирный**, __курсив__, ||спойлер||, ссылки остаются ссылками."""
    t = html.escape(text or '', quote=False)
    t = re.sub(r'\*\*(.+?)\*\*', r'<b>\1</b>', t, flags=re.S)
    t = re.sub(r'__(.+?)__', r'<i>\1</i>', t, flags=re.S)
    t = re.sub(r'\|\|(.+?)\|\|', r'<tg-spoiler>\1</tg-spoiler>', t, flags=re.S)
    t = re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+)\)', r'<a href="\2">\1</a>', t)
    return t


def strip_marks(text):
    """Для VK: VK не поддерживает разметку, убираем звёздочки и т.п."""
    t = re.sub(r'\*\*(.+?)\*\*', r'\1', text or '', flags=re.S)
    t = re.sub(r'__(.+?)__', r'\1', t, flags=re.S)
    t = re.sub(r'\|\|(.+?)\|\|', r'\1', t, flags=re.S)
    t = re.sub(r'\[([^\]]+)\]\((https?://[^)\s]+)\)', r'\1 (\2)', t)
    return t


def keyboard(buttons):
    rows = [[{'text': b['text'], 'url': b['url']}] for b in buttons or [] if b.get('text') and b.get('url')]
    return {'inline_keyboard': rows} if rows else None


# ---------- публикация ----------
def publish(token, chat_id, text, media=None, buttons=None, silent=False, no_preview=False, protect=False, poll=None):
    """media: [{'path','mime'}]. Возвращает список message_id (первый — основной пост)."""
    media = media or []
    body = to_html(text)
    kb = keyboard(buttons)
    common = dict(chat_id=chat_id, disable_notification=silent or None, protect_content=protect or None)
    ids = []

    def kind(m):
        mime = m.get('mime') or ''
        return 'photo' if mime.startswith('image/') and not mime.endswith('gif') else 'video' if mime.startswith('video/') else 'animation' if mime.endswith('gif') else 'document'

    if not media:
        r = call(token, 'sendMessage', text=body, parse_mode='HTML', reply_markup=kb,
                 link_preview_options={'is_disabled': bool(no_preview)}, **common)
        ids.append(r['message_id'])
    elif len(media) == 1:
        m = media[0]
        k = kind(m)
        method = {'photo': 'sendPhoto', 'video': 'sendVideo', 'animation': 'sendAnimation', 'document': 'sendDocument'}[k]
        long_text = len(re.sub('<[^>]+>', '', body)) > 1024
        r = call(token, method, files=[(k, m['path'])], caption=None if long_text else (body or None),
                 parse_mode='HTML', reply_markup=None if long_text else kb, **common)
        ids.append(r['message_id'])
        if long_text:
            r2 = call(token, 'sendMessage', text=body, parse_mode='HTML', reply_markup=kb,
                      link_preview_options={'is_disabled': True}, **common)
            ids.append(r2['message_id'])
    else:
        long_text = len(re.sub('<[^>]+>', '', body)) > 1024 or kb
        group, files = [], []
        for i, m in enumerate(media[:10]):
            k = kind(m)
            k = 'photo' if k == 'animation' else k
            item = {'type': k, 'media': f'attach://f{i}'}
            if i == 0 and body and not long_text:
                item.update(caption=body, parse_mode='HTML')
            group.append(item)
            files.append((f'f{i}', m['path']))
        r = call(token, 'sendMediaGroup', files=files, media=group, **common)
        ids += [x['message_id'] for x in r]
        if long_text and body:
            r2 = call(token, 'sendMessage', text=body, parse_mode='HTML', reply_markup=kb,
                      link_preview_options={'is_disabled': True}, **common)
            ids.append(r2['message_id'])
    if poll and poll.get('question') and len(poll.get('answers') or []) >= 2:
        r = call(token, 'sendPoll', chat_id=chat_id, question=poll['question'][:300],
                 options=[{'text': a[:100]} for a in poll['answers'][:10]], is_anonymous=True,
                 allows_multiple_answers=bool(poll.get('multiple')))
        ids.append(r['message_id'])
    return ids


def edit(token, chat_id, message_id, text, has_media=False):
    if has_media:
        return call(token, 'editMessageCaption', chat_id=chat_id, message_id=message_id, caption=to_html(text), parse_mode='HTML')
    return call(token, 'editMessageText', chat_id=chat_id, message_id=message_id, text=to_html(text), parse_mode='HTML')


def delete(token, chat_id, message_id):
    return call(token, 'deleteMessage', chat_id=chat_id, message_id=message_id)


def pin(token, chat_id, message_id):
    return call(token, 'pinChatMessage', chat_id=chat_id, message_id=message_id, disable_notification=True)


def send(token, chat_id, text, reply_to=None):
    return call(token, 'sendMessage', chat_id=chat_id, text=text,
                reply_parameters={'message_id': int(reply_to), 'allow_sending_without_reply': True} if reply_to else None)


def updates(token, offset, timeout=25):
    return call(token, 'getUpdates', _t=timeout + 15, offset=offset, timeout=timeout,
                allowed_updates=['message', 'channel_post', 'edited_message', 'edited_channel_post'])


def file_url(token, file_id):
    f = call(token, 'getFile', file_id=file_id)
    return f'https://api.telegram.org/file/bot{token}/{f["file_path"]}'


# ---------- публичная статистика канала ----------
def _num(s):
    s = (s or '0').strip().replace(',', '.').upper()
    mult = 1
    if s.endswith('K'):
        mult, s = 1000, s[:-1]
    elif s.endswith('M'):
        mult, s = 1_000_000, s[:-1]
    try:
        return int(float(s) * mult)
    except ValueError:
        return 0


def scrape(username, before=None):
    """Парсит t.me/s/<username>: просмотры, реакции, дата, тип и текст каждого поста.
    Работает только для публичных каналов (с @username)."""
    url = f'https://t.me/s/{username.lstrip("@")}' + (f'?before={before}' if before else '')
    s = net.get(url, headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/120 Safari/537.36',
                              'Accept-Language': 'ru'}).decode('utf-8', 'replace')
    out = {'subscribers': 0, 'posts': []}
    m = re.search(r'<span class="counter_value">([^<]+)</span>\s*<span class="counter_type">(subscribers|подписчик[^<]*)', s)
    if m:
        out['subscribers'] = _num(m.group(1))
    for b in s.split('<div class="tgme_widget_message_wrap')[1:]:
        m = re.search(r'data-post="[^"/]+/(\d+)"', b)
        if not m:
            continue
        pid = int(m.group(1))
        views = re.search(r'tgme_widget_message_views">([^<]+)<', b)
        dt = re.search(r'<time datetime="([^"]+)"', b)
        reacts = sum(_num(x) for x in re.findall(r'class="tgme_reaction[^"]*">(?:<i[^>]*></i>|<tg-emoji[^>]*>(?:</tg-emoji>)?|<b>[^<]*</b>|<i class="emoji"[^>]*><b>[^<]*</b></i>)*\s*([\d.,]+[KM]?)</span>', b))
        txt = re.search(r'tgme_widget_message_text[^>]*>(.*?)</div>', b, re.S)
        text = html.unescape(re.sub(r'<br\s*/?>', '\n', txt.group(1))) if txt else ''
        text = re.sub(r'<[^>]+>', '', text).strip()
        n_ph = b.count('tgme_widget_message_photo_wrap')
        kind = 'video' if 'tgme_widget_message_video' in b else 'poll' if 'tgme_widget_message_poll' in b else \
            ('gallery' if n_ph > 1 else 'photo') if n_ph else 'link' if 'tgme_widget_message_link_preview' in b else 'text'
        out['posts'].append({'id': pid, 'views': _num(views.group(1)) if views else 0, 'reactions': reacts,
                             'date': dt.group(1) if dt else None, 'text': text, 'kind': kind, 'n_media': n_ph})
    return out
