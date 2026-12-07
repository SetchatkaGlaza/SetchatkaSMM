"""База данных SetchatkaSMM: один файл SQLite в папке data/. Без внешних библиотек."""
import json
import os
import sqlite3
import threading
import time

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATA = os.path.join(ROOT, 'data')
MEDIA = os.path.join(DATA, 'media')
DB_PATH = os.path.join(DATA, 'smm.db')
os.makedirs(MEDIA, exist_ok=True)

_local = threading.local()
_lock = threading.RLock()

SCHEMA = """
CREATE TABLE IF NOT EXISTS projects(
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, color TEXT DEFAULT '#8b5cf6',
  vk_group_id INTEGER, vk_group_name TEXT, vk_group_photo TEXT, vk_screen TEXT,
  vk_user_token TEXT, vk_group_token TEXT,
  tg_bot_token TEXT, tg_channel TEXT, tg_channel_id INTEGER, tg_channel_title TEXT, tg_username TEXT,
  tg_chat_id INTEGER, tg_bot_name TEXT,
  signature TEXT DEFAULT '', settings TEXT DEFAULT '{}', demo INTEGER DEFAULT 0, created INTEGER
);
CREATE TABLE IF NOT EXISTS posts(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, status TEXT DEFAULT 'draft',
  text TEXT DEFAULT '', text_tg TEXT, media TEXT DEFAULT '[]', link TEXT DEFAULT '', poll TEXT,
  buttons TEXT DEFAULT '[]', targets TEXT DEFAULT '["vk","tg"]', rubric TEXT DEFAULT '',
  opts TEXT DEFAULT '{}', publish_at INTEGER, created INTEGER, updated INTEGER, error TEXT DEFAULT '', note TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS targets(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, post_id INTEGER, net TEXT NOT NULL,
  ext_id INTEGER NOT NULL, ext_ids TEXT DEFAULT '[]', url TEXT, published_at INTEGER, scheduled INTEGER DEFAULT 0,
  text TEXT DEFAULT '', kind TEXT DEFAULT 'text', n_media INTEGER DEFAULT 0,
  views INTEGER DEFAULT 0, likes INTEGER DEFAULT 0, reposts INTEGER DEFAULT 0, comments INTEGER DEFAULT 0,
  updated INTEGER, imported INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0,
  UNIQUE(project_id, net, ext_id)
);
CREATE TABLE IF NOT EXISTS metrics(target_id INTEGER, ts INTEGER, views INTEGER, likes INTEGER, reposts INTEGER, comments INTEGER);
CREATE INDEX IF NOT EXISTS metrics_t ON metrics(target_id, ts);
CREATE TABLE IF NOT EXISTS followers(project_id INTEGER, net TEXT, day TEXT, count INTEGER, PRIMARY KEY(project_id, net, day));
CREATE TABLE IF NOT EXISTS inbox(
  id INTEGER PRIMARY KEY, project_id INTEGER NOT NULL, net TEXT NOT NULL, kind TEXT NOT NULL,
  ext_id TEXT NOT NULL, thread TEXT, post_ref TEXT, reply_to TEXT, author_id TEXT, author_name TEXT, author_photo TEXT,
  text TEXT DEFAULT '', att TEXT DEFAULT '', ts INTEGER, out INTEGER DEFAULT 0, read INTEGER DEFAULT 0, answered INTEGER DEFAULT 0,
  starred INTEGER DEFAULT 0, deleted INTEGER DEFAULT 0, flagged INTEGER DEFAULT 0,
  UNIQUE(project_id, net, kind, ext_id)
);
CREATE INDEX IF NOT EXISTS inbox_p ON inbox(project_id, ts);
CREATE TABLE IF NOT EXISTS templates(id INTEGER PRIMARY KEY, project_id INTEGER, kind TEXT, title TEXT, text TEXT, created INTEGER);
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY, project_id INTEGER, name TEXT, mime TEXT, path TEXT, size INTEGER, created INTEGER);
CREATE TABLE IF NOT EXISTS rubrics(id INTEGER PRIMARY KEY, project_id INTEGER, name TEXT, color TEXT);
CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT);
CREATE TABLE IF NOT EXISTS log(id INTEGER PRIMARY KEY, ts INTEGER, project_id INTEGER, level TEXT, msg TEXT);
"""


def conn():
    c = getattr(_local, 'c', None)
    if c is None:
        c = sqlite3.connect(DB_PATH, timeout=30, check_same_thread=False)
        c.row_factory = sqlite3.Row
        c.execute('PRAGMA journal_mode=WAL')
        c.execute('PRAGMA foreign_keys=ON')
        _local.c = c
    return c


def init():
    with _lock:
        conn().executescript(SCHEMA)
        # v1.0 создавал шаблоны демо-проекта общими для всех проектов — переносим их в демо
        try:
            demo = conn().execute('SELECT id FROM projects WHERE demo=1').fetchone()
            if demo:
                conn().execute("UPDATE templates SET project_id=? WHERE project_id IS NULL AND title IN "
                               "('Спасибо за отзыв','Часы работы','Бронь','Растительное молоко','Акция недели') "
                               "AND (text LIKE '%Зерн%' OR text LIKE '%8:00 до 22:00%' OR text LIKE '%900 000-00-00%' "
                               "OR text LIKE '%кокосовое молоко%' OR text LIKE '%Акция недели: …%')", (demo[0],))
        except Exception:
            pass
        conn().commit()


def q(sql, args=()):
    return [dict(r) for r in conn().execute(sql, args).fetchall()]


def one(sql, args=()):
    r = conn().execute(sql, args).fetchone()
    return dict(r) if r else None


def ex(sql, args=()):
    with _lock:
        cur = conn().execute(sql, args)
        conn().commit()
        return cur.lastrowid


def insert(table, d):
    keys = list(d.keys())
    return ex(f'INSERT INTO {table}({",".join(keys)}) VALUES({",".join("?" * len(keys))})', [d[k] for k in keys])


def update(table, id_, d):
    if not d:
        return
    ex(f'UPDATE {table} SET {",".join(k + "=?" for k in d)} WHERE id=?', list(d.values()) + [id_])


def kv_get(k, default=None):
    r = one('SELECT v FROM kv WHERE k=?', (k,))
    return json.loads(r['v']) if r else default


def kv_set(k, v):
    ex('INSERT INTO kv(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v', (k, json.dumps(v, ensure_ascii=False)))


def log(project_id, level, msg):
    ex('INSERT INTO log(ts,project_id,level,msg) VALUES(?,?,?,?)', (int(time.time()), project_id, level, str(msg)[:1000]))
    ex('DELETE FROM log WHERE id < (SELECT MAX(id) - 2000 FROM log)')


def project(pid):
    return one('SELECT * FROM projects WHERE id=?', (pid,))


def jl(s, default=None):
    try:
        return json.loads(s) if s else default
    except Exception:
        return default
