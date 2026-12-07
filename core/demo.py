"""Демо-проект: вымышленная кофейня с историей за 90 дней — для знакомства с программой и скриншотов в портфолио."""
import json
import random
import time

from . import db

TOPICS = [
    ('photo', 'Новинка', 'Встречайте раф «Солёная карамель» ☕ Мягкий, сливочный, с щепоткой морской соли. Только до конца месяца!\n\n#новинка #зерно_кофе'),
    ('photo', 'Новинка', 'Тыквенный латте вернулся 🎃 Да-да, тот самый. Приходите греться — с 8:00 до 22:00.\n\n#новинка'),
    ('gallery', 'Атмосфера', 'Утро в «Зерне»: свежая выпечка, первый эспрессо и тишина до 9:00. Лучшее время, чтобы поработать с ноутбуком 💻\n\n#атмосфера'),
    ('text', 'Полезное', 'Почему эспрессо горчит? Разбираем три главные причины ☕\n\n1. Слишком мелкий помол. Вода проходит через кофе слишком медленно и вымывает лишнюю горечь. Помол должен быть как мелкая соль, а не как пудра.\n\n2. Перегретая вода. Идеальная температура — 92–94 °C. Кипяток буквально «обжигает» кофе.\n\n3. Старое зерно. После обжарки кофе раскрывается 2–3 недели, а потом начинает выдыхаться и горчить.\n\nВ «Зерне» обжарка не старше 14 дней, а кофемолку бариста настраивают каждое утро — поэтому без горечи 😉 Сохраняйте пост, чтобы не потерять!\n\n#полезное #кофе'),
    ('poll', 'Вовлечение', 'Какой сироп добавить в меню на зиму? Голосуйте — победитель появится уже в пятницу!\n\n#опрос'),
    ('video', 'Атмосфера', 'Как наш бариста рисует лебедя на латте — 15 секунд магии 🦢\n\n#латтеарт #атмосфера'),
    ('photo', 'Акция', 'Акция недели: второй капучино за полцены с 15:00 до 17:00 ☕☕ Приводите друга!\n\n#акция'),
    ('link', 'Полезное', 'Собрали гид по кофе для новичков: от арабики до V60. Читайте в нашем блоге 👇\nhttps://example.ru/guide\n\n#полезное'),
    ('text', 'Вовлечение', 'Признавайтесь: вы с сахаром или без? 🍬 Пишите в комментариях — посчитаем, кого больше!\n\n#вопрос'),
    ('photo', 'Акция', 'Счастливые часы в будни: с 8:00 до 9:00 любой кофе с собой —20% 🏃\n\n#акция'),
    ('gallery', 'Команда', 'Знакомьтесь — Аня, наш старший бариста 🏆\n\nЧетыре года назад Аня пришла в «Зерно» стажёром и честно призналась, что пьёт только чай. Сегодня она обучает новых бариста, сама подбирает зерно для эспрессо-смеси и прошлой весной выиграла городской латте-арт баттл.\n\nАня, какой кофе ты пьёшь сама? «Утром — фильтр на эфиопии, днём — капучино на овсяном. А вечером… всё-таки чай» 😄\n\nЛюбимый момент в работе — когда гость впервые пробует альтернативу и говорит: «Ого, так кофе бывает фруктовым?» Ради этого стоит вставать в 6 утра.\n\nЕсли увидите Аню за стойкой, попросите нарисовать лебедя — это её фирменный рисунок. Расскажите в комментариях, какой напиток она готовила вам 👇\n\n#команда'),
    ('text', 'Новости', 'Важно: 4 ноября работаем с 10:00 до 20:00. Хороших праздников!\n\n#новости'),
    ('photo', 'Новинка', 'Чизкейк «Нью-Йорк» теперь печём сами 🍰 Попробуйте с флэт уайтом — идеальная пара.\n\n#новинка #десерты'),
    ('link', 'Новости', 'Мы теперь на Яндекс Картах с отзывами — будем рады вашему мнению ⭐\nhttps://example.ru/maps\n\n#новости'),
    ('video', 'Полезное', 'Как варить кофе в турке дома: пошаговое видео от нашего бариста 🎬\n\n#полезное #кофе'),
    ('photo', 'Атмосфера', 'Дождь за окном, плед и какао с маршмеллоу. Ждём вас в «Зерне» 🌧️\n\n#атмосфера'),
]
NAMES = ['Мария Смирнова', 'Алексей Иванов', 'Екатерина Попова', 'Дмитрий Козлов', 'Ольга Новикова', 'Игорь Морозов',
         'Анна Волкова', 'Сергей Лебедев', 'Наталья Соколова', 'Павел Егоров', 'Юлия Павлова', 'Артём Семёнов']
COMMENTS = ['Вчера пробовала — очень вкусно! 😍', 'А до скольки сегодня работаете?', 'Лучший кофе в городе, без вариантов',
            'А есть на растительном молоке?', 'Можно забронировать столик на субботу?', 'Цены поднялись? 🤔',
            'Аня — лучший бариста!', 'Ставлю за карамельный 🙌', 'Без сахара, конечно!', 'Подскажите, есть ли доставка?',
            'Очень уютно у вас', 'Когда вернёте имбирный пряник?', 'С сахаром и побольше 😄', 'Отличная акция, спасибо!']
MESSAGES = [
    ['Здравствуйте! Можно заказать торт на день рождения?', 'Добрый день! Да, конечно. На какую дату и сколько гостей?', 'На 14 декабря, человек 10'],
    ['Добрый вечер, вы работаете 31 декабря?'],
    ['Здравствуйте, у вас есть вакансия бариста?', 'Здравствуйте! Да, пришлите резюме сюда или на почту hr@example.ru', 'Спасибо, сейчас пришлю!'],
    ['Сколько стоит кофе-брейк на 20 человек?'],
    ['Забыл у вас вчера зонтик, чёрный 🙈', 'Нашёлся! Лежит у бариста, заходите 🙂'],
    ['Можно ли прийти с собакой?'],
]


def create():
    if db.one('SELECT id FROM projects WHERE demo=1'):
        return
    rnd = random.Random(42)
    now = int(time.time())
    settings = {'slots': ['09:00', '13:00', '19:00'], 'vk_native_schedule': True,
                'autoreply': [{'on': True, 'title': 'Часы работы', 'words': 'до скольки, часы работы, работаете', 'kinds': ['message', 'comment'],
                               'nets': ['vk', 'tg'], 'reply': 'Мы работаем каждый день с 8:00 до 22:00 ☕ Ждём вас!'},
                              {'on': True, 'title': 'Доставка', 'words': 'доставк', 'kinds': ['message', 'comment'], 'nets': ['vk', 'tg'],
                               'reply': 'Доставляем через Яндекс Еду и Delivery Club — ищите «Зерно» 🚀'}],
                'welcome': 'Здравствуйте! Спасибо, что написали в «Зерно» ☕ Ответим в течение 15 минут.',
                'offhours': {'on': True, 'from': '22:00', 'to': '08:00', 'text': 'Мы уже закрылись 🌙 Ответим утром, после 8:00!'},
                'stopwords': ['казино', 'заработок', 'ставки'], 'stop_autodelete': False}
    pid = db.insert('projects', {'name': 'Демо · Кофейня «Зерно»', 'color': '#f59e0b', 'vk_group_id': 1, 'vk_group_name': 'Кофейня «Зерно»',
                                 'vk_screen': 'zerno_coffee', 'tg_channel': '@zerno_coffee', 'tg_channel_title': 'Зерно · кофейня',
                                 'tg_username': 'zerno_coffee', 'tg_channel_id': -100, 'tg_chat_id': -101, 'tg_bot_name': 'zerno_smm_bot',
                                 'signature': '📍 ул. Мира, 12 · ежедневно 8:00–22:00', 'settings': json.dumps(settings, ensure_ascii=False),
                                 'demo': 1, 'created': now})
    rubrics = {'Новинка': '#22d3ee', 'Атмосфера': '#8b5cf6', 'Полезное': '#34d399', 'Вовлечение': '#ec4899', 'Акция': '#f43f5e',
               'Команда': '#ffd479', 'Новости': '#a6a1bd'}
    for n, c in rubrics.items():
        db.insert('rubrics', {'project_id': pid, 'name': n, 'color': c})
    kind_k = {'text': .7, 'photo': 1.15, 'gallery': 1.3, 'video': 1.55, 'link': .6, 'poll': 1.1}
    hour_k = {9: .9, 10: .85, 12: .95, 13: 1.0, 15: .8, 18: 1.2, 19: 1.35, 20: 1.25, 21: 1.05}
    day_k = [1.0, 1.2, .95, 1.25, 1.05, .8, .75]
    vk_f, tg_f = 2140, 860
    for d in range(92, 0, -1):
        day = now - d * 86400
        lt = time.localtime(day)
        dstr = time.strftime('%Y-%m-%d', lt)
        vk_f += rnd.randint(-3, 9)
        tg_f += rnd.randint(-1, 6)
        db.ex('INSERT OR REPLACE INTO followers VALUES(?,?,?,?)', (pid, 'vk', dstr, vk_f))
        db.ex('INSERT OR REPLACE INTO followers VALUES(?,?,?,?)', (pid, 'tg', dstr, tg_f))
        if rnd.random() < .38:
            continue
        for _ in range(1 if rnd.random() < .8 else 2):
            kind, rub, text = rnd.choice(TOPICS)
            hour = rnd.choice(list(hour_k))
            ts = int(time.mktime(lt[:3] + (hour, rnd.choice([0, 0, 15, 30]), 0, 0, 0, -1)))
            if ts > now - 3600:
                continue
            post_id = db.insert('posts', {'project_id': pid, 'status': 'published', 'text': text, 'targets': '["vk","tg"]',
                                          'rubric': rub, 'publish_at': ts, 'created': ts - 3600, 'updated': ts,
                                          'poll': json.dumps({'question': 'Какой сироп добавить?', 'answers': ['Имбирный пряник', 'Солёная карамель', 'Лаванда']}, ensure_ascii=False) if kind == 'poll' else None})
            k = kind_k[kind] * hour_k[hour] * day_k[lt.tm_wday] * rnd.uniform(.7, 1.35) * (1 + (92 - d) / 260)
            for net, base, ext0 in (('vk', 640, 1000), ('tg', 410, 200)):
                if rnd.random() < .12:
                    continue
                views = int(base * k)
                likes = int(views * rnd.uniform(.025, .06) * (1.3 if kind in ('poll', 'gallery') else 1))
                reps = int(views * rnd.uniform(.002, .012)) if net == 'vk' else 0
                coms = int(views * rnd.uniform(.002, .012) * (2.2 if rub == 'Вовлечение' else 1))
                ext = ext0 + post_id
                url = f'https://vk.com/wall-1_{ext}' if net == 'vk' else f'https://t.me/zerno_coffee/{ext}'
                tid = db.ex('''INSERT INTO targets(project_id,post_id,net,ext_id,url,published_at,text,kind,n_media,views,likes,reposts,comments,updated)
                               VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)''', (pid, post_id, net, ext, url, ts, text, kind,
                                                                        {'photo': 1, 'gallery': 4, 'video': 1}.get(kind, 0), views, likes, reps, coms, now))
                for step, frac in ((3600, .35), (6 * 3600, .7), (86400, .92), (3 * 86400, 1)):
                    if ts + step < now:
                        db.ex('INSERT INTO metrics VALUES(?,?,?,?,?,?)', (tid, ts + step, int(views * frac), int(likes * frac), int(reps * frac), int(coms * frac)))
                if d < 20:
                    for c in range(min(coms, 4)):
                        nm = rnd.choice(NAMES)
                        db.ex('''INSERT OR IGNORE INTO inbox(project_id,net,kind,ext_id,thread,post_ref,author_id,author_name,text,ts,out,read,answered)
                                 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''', (pid, net, 'comment', f'{tid}-{c}', f'{net}post:{ext}', str(ext), str(rnd.randint(1000, 99999)),
                                                                        nm, rnd.choice(COMMENTS), ts + rnd.randint(600, 30000), 0, int(d > 3), int(d > 5 and rnd.random() < .6)))
    # спам-комментарий
    last = db.one("SELECT * FROM targets WHERE project_id=? AND net='vk' ORDER BY published_at DESC LIMIT 1", (pid,))
    if last:
        db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,post_ref,author_id,author_name,text,ts,out,read,flagged)
                 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)''', (pid, 'vk', 'comment', 'spam1', f'vkpost:{last["ext_id"]}', str(last['ext_id']), '777',
                                                        'Заработок Онлайн', 'Заработок от 5000 в день! Пиши в лс, казино без вложений', now - 5400, 0, 0, 1))
    # личка
    for i, conv in enumerate(MESSAGES):
        net = 'vk' if i % 3 != 2 else 'tg'
        nm = NAMES[i + 3]
        peer = 5000 + i
        base = now - rnd.randint(1800, 5 * 86400)
        for j, txt in enumerate(conv):
            out = j % 2 == 1
            db.ex('''INSERT INTO inbox(project_id,net,kind,ext_id,thread,author_id,author_name,text,ts,out,read,answered)
                     VALUES(?,?,?,?,?,?,?,?,?,?,?,?)''', (pid, net, 'message', f'm{i}-{j}', f'{net}dm:{peer}', 'me' if out else str(peer),
                                                         ('Кофейня «Зерно»' if out else nm), txt, base + j * 420, int(out),
                                                         int(out or len(conv) > 1), int(len(conv) % 2 == 0)))
    # запланированные и черновики
    future = [('Пятничный розыгрыш 🎁 Сделайте репост и подпишитесь — разыграем сертификат на 1000 ₽! Итоги в понедельник.\n\n#розыгрыш', 'Вовлечение', 1, 19),
              ('Зимнее меню уже завтра ❄️ Глинтвейн б/а, имбирный раф и облепиховый чай.\n\n#новинка', 'Новинка', 2, 13),
              ('Как выбрать зерно для дома: 5 советов от обжарщика ☕\n\n#полезное', 'Полезное', 3, 9),
              ('Аня проводит мастер-класс по латте-арту в воскресенье, 6 мест. Запись в личные сообщения ✍️\n\n#команда', 'Команда', 5, 19)]
    for text, rub, dd, hh in future:
        lt = time.localtime(now + dd * 86400)
        ts = int(time.mktime(lt[:3] + (hh, 0, 0, 0, 0, -1)))
        db.insert('posts', {'project_id': pid, 'status': 'scheduled', 'text': text, 'targets': '["vk","tg"]', 'rubric': rub,
                            'publish_at': ts, 'created': now, 'updated': now})
    for text, st in (('Идея: серия постов «Кофе разных стран» — Эфиопия, Колумбия, Бразилия', 'idea'),
                     ('Идея: сторис с опросом «Какой десерт добавить?»', 'idea'),
                     ('Черновик: Новогодние подарочные наборы — зерно + кружка + открытка 🎄', 'draft')):
        db.insert('posts', {'project_id': pid, 'status': st, 'text': text, 'targets': '["vk","tg"]', 'created': now, 'updated': now})
    for title, text in (('Спасибо за отзыв', 'Спасибо большое за тёплые слова! ❤️ Ждём вас снова в «Зерне»'),
                        ('Часы работы', 'Мы работаем ежедневно с 8:00 до 22:00 ☕'),
                        ('Бронь', 'Бронируем столики по телефону +7 900 000-00-00 или прямо здесь — напишите дату, время и количество гостей.'),
                        ('Растительное молоко', 'Да! Есть овсяное, миндальное и кокосовое молоко — без доплаты 🌱')):
        db.insert('templates', {'project_id': pid, 'kind': 'reply', 'title': title, 'text': text, 'created': now})
    db.insert('templates', {'project_id': pid, 'kind': 'post', 'title': 'Акция недели',
                            'text': '🔥 Акция недели: …\n\nКогда: …\nУсловия: …\n\n#акция', 'created': now})
    db.log(pid, 'info', 'Создан демо-проект')
