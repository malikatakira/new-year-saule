"""Master Coffee: advent calendar for partners, 20 to 31 December (12 days), 3 variants.

Build: python3 tools/make_brand_kp.py mastercoffee  ->  mastercoffee/index.html
Demo modules (calendar with mini-game, coffee path, partner rating): tools/mastercoffee_modules.js
"""
import pathlib
ROOT = pathlib.Path(__file__).resolve().parent.parent

# ---- Logo: the only place to change it. ----
# No logo file yet, so a text wordmark. To use a file, put it into shu-newyear/assets/ (or mastercoffee/assets/)
# and set e.g. LOGO = '<img class="logo" src="assets/mc_logo.svg" alt="Master Coffee">'
LOGO = '<div class="mc-word" role="img" aria-label="Master Coffee"><i aria-hidden="true"></i>MASTER COFFEE</div>'

CSS = '''body{background:var(--bg);font-size:15px}
.top{background:radial-gradient(120% 90% at 85% 0%,#5A3C2A,#3B2A20 45%,#24170F);text-align:left;padding:22px 20px 24px;box-shadow:0 6px 0 rgba(36,23,15,.16)}
.top .stars{color:var(--gold);font-size:18px}
.top .lead{color:#EFE2CF}
.top .logo{display:block;width:min(220px,60vw);height:auto;margin-bottom:12px}
.mc-word{display:inline-flex;align-items:center;gap:10px;font:700 clamp(17px,5.2vw,24px) var(--display);letter-spacing:.16em;color:#F4E6D2;margin:2px 0 12px}
.mc-word i{width:16px;height:22px;border-radius:50%;background:var(--gold);position:relative;transform:rotate(25deg);flex:none}
.mc-word i::after{content:"";position:absolute;left:50%;top:3px;bottom:3px;width:3px;margin-left:-1.5px;border-radius:3px;background:#3B2A20}
.kp-label{background:rgba(244,230,210,.12);color:#F4E6D2;font-weight:700;letter-spacing:.1em}
h1{font-weight:600;text-shadow:none;letter-spacing:.01em;font-size:clamp(24px,6.4vw,38px);color:#fff}
h2{color:var(--brand);font-weight:700;letter-spacing:.005em}
h3{color:var(--berry);font-weight:700}
.btn{font-weight:800}
.tab{font-weight:700}
.tab[aria-current="true"]{background:var(--brand);border-color:var(--brand)}
.ov h3{color:var(--brand)}
.ov span{color:var(--berry)}
.pk h4{color:var(--berry)}
.pk.best{background:linear-gradient(160deg,#4A3224,#24170F);border-color:#3B2A20}
.ribbon{background:var(--gold);color:#24170F}
.cost{color:var(--berry)}
.terms h4{color:var(--brand)}
.why{margin-top:16px;background:var(--card);border:2px solid var(--line);border-radius:24px;padding:18px;display:flex;flex-direction:column;gap:10px}
.wanted{border-color:var(--gold)}
.mc-cal{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;width:100%}
.mc-win{position:relative;aspect-ratio:1/1.05;border-radius:14px;border:2px solid var(--line);background:var(--card);display:flex;flex-direction:column;align-items:center;justify-content:center;font:inherit;color:var(--muted);cursor:pointer;padding:0;min-width:0}
.mc-win b{font:700 20px var(--pixel);line-height:1.1}
.mc-win small{font-size:10px;font-weight:800;text-transform:uppercase;letter-spacing:.08em}
.mc-win i{position:absolute;top:3px;right:5px;font-style:normal;font-size:13px}
.mc-win.today{background:var(--berry);border-color:var(--berry);color:#fff;animation:pulse 1.6s infinite}
.mc-win.open{background:var(--soft);border-color:var(--gold);color:var(--berry)}
.mc-win.future{opacity:.55}
.mc-win.past{border-style:dashed;opacity:.75}
.mc-win.big:not(.open):not(.today){border-color:var(--gold)}
@media (prefers-reduced-motion:reduce){.mc-win.today{animation:none}}
.mc-play{width:100%;display:flex;flex-direction:column;gap:8px}
.mc-play h3{margin:0;text-align:center}
.mc-hud{display:flex;justify-content:space-between;font-weight:800;font-variant-numeric:tabular-nums}
.mc-field{position:relative;height:260px;border-radius:18px;background:radial-gradient(circle at 30% 20%,#FFF9F0,#EADBC6);border:2px solid var(--line);overflow:hidden;touch-action:manipulation}
.mc-bean{position:absolute;width:40px;height:54px;margin:-27px 0 0 -20px;border:0;padding:0;border-radius:50%;background:radial-gradient(circle at 35% 30%,#8A5A3A,#4A2C1B 70%);box-shadow:0 3px 6px rgba(36,23,15,.35);cursor:pointer;animation:mcpop .25s ease-out}
.mc-bean::after{content:"";position:absolute;left:50%;top:7px;bottom:7px;width:4px;margin-left:-2px;border-radius:4px;background:#2A170D;opacity:.85}
@keyframes mcpop{from{scale:.3;opacity:0}}
.mc-path{position:relative;width:100%;max-width:360px;margin:0 auto}
.mc-path svg{width:100%;height:auto;display:block}
.mc-node{cursor:pointer}
.mc-node text{pointer-events:none}
.mc-ring{animation:mcring 1.3s ease-out infinite;transform-box:fill-box;transform-origin:center}
@keyframes mcring{from{transform:scale(.9);opacity:1}to{transform:scale(1.45);opacity:0}}
@media (prefers-reduced-motion:reduce){.mc-ring{animation:none}}
.mc-card{width:100%;background:var(--card);border:2px solid var(--line);border-radius:18px;padding:14px;display:flex;flex-direction:column;gap:8px;margin-top:10px}
.mc-card .tag{background:var(--berry)}
.mc-card .q{font-weight:800}
.mc-ans{display:flex;flex-wrap:wrap;gap:8px}
.mc-ans .btn{flex:1 1 140px}
.mc-lb{width:100%;display:flex;flex-direction:column;gap:6px;margin-top:12px}
.mc-lb h3{margin:0 0 2px}
.mc-row{display:grid;grid-template-columns:30px 1fr auto;gap:4px 10px;align-items:center;background:var(--card);border:2px solid var(--line);border-radius:14px;padding:8px 10px;transition:background .4s}
.mc-row.me{border-color:var(--berry);background:var(--soft)}
.mc-row.top3 .mc-rk{font-size:18px}
.mc-row.flash{background:#F7E3C2}
.mc-rk{font:800 15px var(--body);text-align:center}
.mc-row b{font-size:14px;min-width:0;overflow-wrap:anywhere}
.mc-row em{font-style:normal;font:700 15px var(--pixel);color:var(--berry);font-variant-numeric:tabular-nums}
.mc-row .bt-bar{grid-column:2/-1;height:8px}
.mc-task{width:100%;display:flex;flex-wrap:wrap;gap:8px;align-items:center;background:var(--ice);border:2px dashed var(--line);border-radius:14px;padding:10px 12px;margin-top:10px;font-size:14px}
.mc-task span{flex:1 1 160px}
'''

def update(C):
    C['mastercoffee'] = dict(
        name='Master Coffee', kp_for='Master Coffee',
        fonts='https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600;700&family=Nunito:wght@400;600;700;800&display=swap&subset=cyrillic',
        vars='''  /* Master Coffee: espresso brown, cream, warm caramel accent */
  --bg:#F7F1E8; --card:#FFFFFF; --ink:#2B1D16; --muted:#6E5A4C; --line:#E6D7C4;
  --berry:#7A4A2C; --pine:#3B2A20; --gold:#C8914A; --ice:#F4ECE1; --soft:#F3E4D0;
  --red-deep:#24170F; --stage-a:#FFFBF5; --stage-b:#F1E5D5; --brand:#3B2A20;
  --display:"Unbounded", "Nunito", system-ui, sans-serif;
  --pixel:"Unbounded", "Nunito", system-ui, sans-serif;
  --body:"Nunito", system-ui, -apple-system, "Segoe UI", sans-serif;''',
        css=CSS,
        header=f'''  <header class="top">
    <span class="stars" aria-hidden="true">☕ ❄</span>
    {LOGO}
    <div class="kp-label">Коммерческое предложение для Master Coffee</div>
    <h1>Адвент-календарь для партнёров</h1>
    <p class="lead">С 20 по 31 декабря партнёры Master Coffee каждый день открывают с телефона новое окошко: активность и подарок от Master Coffee. Подготовлено SHŪ Studio.</p>
  </header>''',
        idea_title='Что вы хотели',
        idea='Адвент-календарь для ваших партнёров с 20 по 31 декабря: каждый день новое окошко, активность и подарок от Master Coffee. Ниже 3 варианта и как работает каждый.',
        why='''  <section class="why">
    <h2>Почему это выгодно</h2>
    <ul class="list">
      <li><b>Проще и дешевле</b>, чем рассылать партнёрам физические подарки или устраивать мероприятие.</li>
      <li><b>Сразу для всех партнёров:</b> одна ссылка или QR, и календарь работает у каждого.</li>
      <li><b>Каждый день сезона с Master Coffee:</b> партнёр возвращается к календарю все 12 дней.</li>
      <li><b>Можно делиться в соцсетях:</b> окошки, подарки и результаты удобно показать в сторис.</li>
      <li><b>Запускаем быстро:</b> срок от 1 недели, зависит от варианта и пакета.</li>
    </ul>
  </section>''',
        code_card='<span class="ic">🔗</span><b>Ссылка или QR</b><small>Для партнёров</small>',
        code_line='Сколько партнёров, столько и игроков.',
        ovimg={},
        brand_game={'catcher': '☕', 'toys': ['☕', '🥐', '🍪', '🧁', '🎁']},
        games=[
            dict(id='calendar', em='📅', title='Кофейный адвент', short='12 окошек с 20 по 31 декабря: мини-игра и подарок каждый день', **{'from': 350000}, term='1 неделя',
                 lead='С 20 по 31 декабря партнёр каждый день открывает с телефона одно окошко: мини-игра на 30 секунд и подарок от Master Coffee. 31 декабря в последнем окошке главный подарок.',
                 how='Партнёр открывает календарь по ссылке или QR. Каждый день доступно одно новое окошко, будущие окошки закрыты до своей даты. В окошке короткая мини-игра, после неё подарок от Master Coffee. Что именно в окошках, согласуем на созвоне.',
                 extras=[],
                 pk=[{'n': 'Старт', 'd': '12 окошек с подарками', 'p': 350000, 't': '1 неделя'},
                     {'n': 'С мини-игрой', 'd': 'Старт + мини-игра в каждом окошке', 'p': 450000, 't': '1,5 недели', 'best': 1}]),
            dict(id='path', em='🌱', title='Путь зерна', short='12 шагов от фермы до чашки: факт о кофе, задание и зерно в копилку', **{'from': 350000}, term='1,5 недели',
                 lead='12 дней как 12 шагов пути кофе от фермы до чашки. Каждый день открывается новый шаг: короткий факт о кофе и простое задание. Кто соберёт все 12 зёрен, получает финальный подарок от Master Coffee.',
                 how='Шаги открываются по одному в день с 20 по 31 декабря. Партнёр читает факт, выполняет задание и получает зерно. Счётчик показывает, сколько зёрен собрано. Факты и задания согласуем с вами.',
                 extras=[],
                 pk=[{'n': 'Старт', 'd': '12 шагов, факты и задания, финальный подарок', 'p': 350000, 't': '1,5 недели'},
                     {'n': 'С мини-игрой', 'd': 'Старт + мини-игра на каждом шаге', 'p': 500000, 't': '2 недели', 'best': 1}]),
            dict(id='rating', em='🏆', title='Адвент + рейтинг партнёров', short='Календарь и общий рейтинг: топ-3 получают главные подарки', **{'from': 500000}, term='1,5 недели',
                 lead='Тот же календарь на 12 дней плюс общий рейтинг партнёров. За окошки и задания партнёры получают очки, а 31 декабря первые три места получают главные подарки от Master Coffee.',
                 how='Каждое открытое окошко и выполненное задание добавляет очки. Таблица обновляется сразу, и партнёры видят, кто впереди. Правила начисления очков и подарки для топ-3 согласуем с вами.',
                 extras=[],
                 pk=[{'n': 'Старт', 'd': 'Календарь + общий рейтинг', 'p': 500000, 't': '1,5 недели'},
                     {'n': 'С наградами и сторис', 'd': 'Старт + итоги рейтинга и карточки для сторис', 'p': 600000, 't': '2 недели', 'best': 1}]),
        ],
        extra_js=(ROOT / 'tools' / 'mastercoffee_modules.js').read_text(),
        extra_mount=',calendar:mountMcAdvent,path:mountMcPath,rating:mountMcRating',
        battle=[{'e': '☕', 'n': 'Партнёр 1', 'v': 30}, {'e': '☕', 'n': 'Партнёр 2', 'v': 25}],
        battle_note='В демо названия для примера.',
        advent=[['🎁', 'Подарок от Master Coffee', 'Окошко дня']],
        advent_last=['🎄', 'Главный подарок', 'Главный подарок сезона от Master Coffee'],
        scratch=[['🎁', 'Подарок от Master Coffee']],
        foods=[{'e': '☕', 'n': 'кофе', 'v': 20}, {'e': '🥐', 'n': 'круассан', 'v': 20}, {'e': '🍪', 'n': 'печенье', 'v': 20}, {'e': '🧁', 'n': 'капкейк', 'v': 15}],
        catch=['☕', '🥐', '🍪', '🎁'],
        texts=[
            ('Сервер и база уникальных кодов в цену не входят, считаем по тиражу и сроку акции.', 'Для короткой акции (до 31 января 2027) сервер и база кодов входят в стоимость. Для более долгой акции цена сервера зависит от срока, то есть до какого числа работает игра, а цена QR-кодов зависит от их количества (сколько игроков вы планируете: 1000, 2000 и больше).'), ('      <div><span>🎨</span><span class="tag">Дополнительно</span><h3>Художник из Казахстана</h3><p>Рисунки для игры может нарисовать художник из Казахстана. Это отдельная договорённость: стоимость и сроки художник обсуждает индивидуально, поэтому в цену пакетов она не входит.</p></div>\n', ''),
            ('<title>Master Coffee: новогодние игры</title>', '<title>Master Coffee: адвент для партнёров</title>'),
            ('  <p class="ov-hint">Нажмите на игру, чтобы попробовать её и посмотреть пакеты.</p>',
             '  <p class="ov-hint">Нажмите на вариант, чтобы попробовать демо и посмотреть пакеты.</p>'),
            ('<p>Например, покупатель получает новогоднюю картинку со своим результатом, чтобы опубликовать её в сторис.</p>',
             '<p>Например, партнёр получает новогоднюю картинку со своим результатом, чтобы опубликовать её в сторис.</p>'),
            ('<b>Выбираете игру и пакет.</b> Можно взять одну игру или несколько.', '<b>Выбираете вариант и пакет.</b> Можно совместить идеи из разных вариантов.'),
            ('Обсуждаем тираж, призы и где будут коды.', 'Обсуждаем тираж (сколько игроков планируете), что в окошках и какие подарки.'),
            ('готовая игра и коды для печати, срок зависит от пакета.', 'готовая игра и коды для печати, срок зависит от пакета.'),
            ('Чтобы игра заработала в декабре, решение лучше принять до 4 декабря. Коды для печати даём в первые 2–3 дня после получения файлов.',
             'Чтобы запустить игру к 20 декабря, решение лучше принять до 4 декабря. Коды для печати даём в первые 2–3 дня после получения файлов.'),
            ('В настоящей игре покупатель сканирует код камерой телефона. Здесь покупку заменяет кнопка.',
             'В настоящей игре календарь открывается по QR с печатной карточки или по ссылке, а окошки открываются по датам. Здесь дни переключает кнопка.'),
                        ("'Статистика: сколько кодов активировано и сколько дошли до финала.'", "'Простая статистика: сколько партнёров играет и сколько окошек открыто.'"),
            ('Итоговая цена зависит от сложности игры и тиража (количества кодов). Срок считается после оплаты и получения материалов бренда.',
             'Цена указана «от»: она зависит от того, сколько игроков вы планируете (на 1000, 2000 человек и больше), и от количества окошек. Срок считается после оплаты и получения материалов бренда.'),
            ('Выберите игру, и договоримся о созвоне', 'Выберите вариант, и договоримся о созвоне'),
            # unused shared puzzle module: keep the page free of the substring "чек"
            ('Открыт кусочек ${open.size} из ${N}.', 'Открыта часть ${open.size} из ${N}.'),
        ],
        sections=[
            ('  <section class="codes-how">', '</section>', '''  <section class="codes-how">
    <h2>Как это работает</h2>
    <div class="cflow">
      <div><span class="ic">🎨</span><b>1. Оформляем игру</b><small>В стиле Master Coffee</small></div>
      <div><span class="ic">🔗</span><b>2. QR и ссылка</b><small>Печатаете QR-карточки или отправляете ссылку</small></div>
      <div><span class="ic">📱</span><b>3. Партнёры играют</b><small>С 20 по 31 декабря с телефона, без приложений</small></div>
      <div><span class="ic">📊</span><b>4. Вы видите статистику</b><small>Кто и сколько играет</small></div>
    </div>
  </section>'''),
        ],
    )
