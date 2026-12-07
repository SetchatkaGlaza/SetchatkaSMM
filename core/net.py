"""HTTP-запросы на стандартной библиотеке: GET/POST, формы, multipart для загрузки фото."""
import json
import mimetypes
import os
import ssl
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid

UA = 'SetchatkaSMM/1.0 (+https://setchatkaglaza.site)'
_ctx = ssl.create_default_context()


class NetError(Exception):
    pass


def _open(req, timeout):
    try:
        with urllib.request.urlopen(req, timeout=timeout, context=_ctx) as r:
            return r.read()
    except urllib.error.HTTPError as e:
        body = e.read()
        if body.strip().startswith(b'{'):
            return body  # API вернул JSON с описанием ошибки — разберём выше
        raise NetError(f'HTTP {e.code}')
    except (urllib.error.URLError, TimeoutError, ConnectionError, OSError) as e:
        raise NetError(f'Нет связи: {getattr(e, "reason", e)}')


def get(url, params=None, timeout=30, headers=None):
    if params:
        url += ('&' if '?' in url else '?') + urllib.parse.urlencode(params)
    h = {'User-Agent': UA}
    h.update(headers or {})
    return _open(urllib.request.Request(url, headers=h), timeout)


def post_form(url, data, timeout=60):
    body = urllib.parse.urlencode({k: v for k, v in data.items() if v is not None}).encode()
    req = urllib.request.Request(url, data=body, headers={'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded'})
    return _open(req, timeout)


def post_json(url, data, timeout=60):
    req = urllib.request.Request(url, data=json.dumps(data, ensure_ascii=False).encode(), headers={'User-Agent': UA, 'Content-Type': 'application/json'})
    return _open(req, timeout)


def post_multipart(url, fields=None, files=None, timeout=120):
    """files: [(field, path_or_(name, bytes, mime))]"""
    b = uuid.uuid4().hex
    out = []
    for k, v in (fields or {}).items():
        if v is None:
            continue
        out += [f'--{b}\r\n'.encode(), f'Content-Disposition: form-data; name="{k}"\r\n\r\n'.encode(), str(v).encode(), b'\r\n']
    for field, f in files or []:
        if isinstance(f, str):
            name, data, mime = os.path.basename(f), open(f, 'rb').read(), mimetypes.guess_type(f)[0] or 'application/octet-stream'
        else:
            name, data, mime = f
        out += [f'--{b}\r\n'.encode(), f'Content-Disposition: form-data; name="{field}"; filename="{name}"\r\n'.encode(),
                f'Content-Type: {mime}\r\n\r\n'.encode(), data, b'\r\n']
    out.append(f'--{b}--\r\n'.encode())
    req = urllib.request.Request(url, data=b''.join(out), headers={'User-Agent': UA, 'Content-Type': f'multipart/form-data; boundary={b}'})
    return _open(req, timeout)


def jget(*a, **k):
    return json.loads(get(*a, **k).decode('utf-8'))


def retry(fn, tries=3, delay=1.5):
    for i in range(tries):
        try:
            return fn()
        except NetError:
            if i == tries - 1:
                raise
            time.sleep(delay * (i + 1))
