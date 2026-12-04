'use strict';
// Bot tests: fake Telegram + real game server on a temp DB. Run: npm run bot:test
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { startWorld, closeGame, SUPPORT, TOKEN } = require('./harness');
const { createBot, normBoxCode, normPlayerCode } = require('../bot');
const faq = require('../faq.json');

let w, bot, tg;
const U = (id, name, username) => ({ id, name, username });
const anna = U(11, 'Анна', 'anna'), boris = U(12, 'Борис'), vera = U(13, 'Вера'), gleb = U(14, 'Глеб'), human = U(900, 'Саша-поддержка');
const texts = from => tg.sent.slice(from).map(s => s.text);
const mark = () => tg.sent.length;
const lastTo = chat => [...tg.sent].reverse().find(s => s.chat.id === chat);
const btns = m => (m.kb ? m.kb.inline_keyboard.flat().map(b => b.text) : []);

test.before(async () => {
  w = await startWorld(); tg = w.tg;
  bot = createBot(w.botConfig()); bot.start();
});
test.after(async () => { await bot.stop(); await w.stop(); await closeGame(); });

test('normalizers: box code and player code', () => {
  assert.equal(normBoxCode('sl aaaa-bbbb'), 'SL-AAAA-BBBB');
  assert.equal(normBoxCode(' SL-CCCC-CCC2 '), 'SL-CCCC-CCC2');
  assert.equal(normBoxCode('привет'), null);
  assert.equal(normPlayerCode('ёлка 4820 mtv'), 'ЁЛКА-4820-MTV');
  assert.equal(normPlayerCode('0123456789abcdef0123456789abcdef'), null, 'secret key is never accepted');
});

test('/start shows welcome and the five menu buttons', async () => {
  const m = mark(); tg.say(anna, '/start'); await tg.idle();
  const r = tg.sent[m];
  assert.equal(r.text, faq.welcome);
  assert.deepEqual(btns(r), ['Как играть', 'Код не принимается', 'Потерял прогресс', 'Что я получу в конце', 'Позвать человека', '🇰🇿 Қазақша']);
});

test('Kazakh: button switches language, answers and checks come in Kazakh, /ru switches back', async () => {
  const dana = U(21, 'Дана');
  let m = mark(); tg.press(dana, 'lang:kk'); await tg.idle();
  assert.match(tg.sent[m].text, /Тіл: қазақша/);
  assert.deepEqual(btns(tg.sent[m]).slice(0, 2), ['Қалай ойнау керек', 'Код қабылданбайды']);
  assert.equal(btns(tg.sent[m]).at(-1), '🇷🇺 Русский');
  m = mark(); tg.press(dana, 'faq:prize'); await tg.idle();
  assert.match(tg.sent[m].text, /31 қаңтарға дейін/); assert.deepEqual(btns(tg.sent[m]), ['« Мәзірге']);
  m = mark(); tg.say(dana, 'SL-ZZZZ-ZZZZ'); await tg.idle();
  assert.match(tg.sent[m].text, /Мұндай код жоқ/);
  m = mark(); tg.say(dana, 'сәлем'); await tg.idle(); assert.match(tg.sent[m].text, /Түсінбедім/);
  m = mark(); tg.say(dana, '/ru'); await tg.idle(); assert.match(tg.sent[m].text, /Язык: русский/);
  m = mark(); tg.say(dana, '/start'); await tg.idle(); assert.equal(tg.sent[m].text, faq.welcome);
  // Telegram set to Kazakh: Kazakh from the first message
  const erlan = { ...U(22, 'Ерлан'), lang: 'kk' };
  m = mark(); tg.say(erlan, '/start'); await tg.idle();
  assert.match(tg.sent[m].text, /Сәлем/);
});

test('Kazakh file has every key and item of the Russian one', () => {
  const kk = require('../faq_kk.json');
  for (const k of Object.keys(faq)) assert.ok(k in kk, 'missing ' + k);
  for (const k of Object.keys(faq.ui)) assert.ok(k in kk.ui, 'missing ui.' + k);
  assert.deepEqual(kk.items.map(i => i.id), faq.items.map(i => i.id));
});

test('every menu button answers', async () => {
  const ans = {};
  for (const it of faq.items.filter(i => i.id !== 'human')) {
    const m = mark(); tg.press(anna, 'faq:' + it.id); await tg.idle();
    ans[it.id] = tg.sent[m].text;
  }
  assert.match(ans.how, /QR/); assert.match(ans.how, /5 точек/); assert.match(ans.how, /Ввести код/);
  assert.match(ans.code, /только один раз/);
  assert.match(ans.lost, /Мой код/);
  assert.ok(tg.calls.some(c => c.method === 'answerCallbackQuery'), 'callbacks are acknowledged');
});

test('prize answer: real conditions (dates, gift deadline, Instagram)', async () => {
  const m = mark(); tg.press(anna, 'faq:prize'); await tg.idle();
  assert.match(tg.sent[m].text, /15 декабря по 15 января/);
  assert.match(tg.sent[m].text, /до 31 января/);
  assert.match(tg.sent[m].text, /saule_konditerskaya_fabrika/);
  assert.doesNotMatch(tg.sent[m].text, /Впишите/);
});

test('box code check: invalid, free, used (lowercase, spaces), no identity leaked', async () => {
  let m = mark(); tg.say(boris, 'SL-ZZZZ-ZZZZ'); await tg.idle();
  assert.match(tg.sent[m].text, /Такого кода нет/);
  m = mark(); tg.say(boris, 'sl cccc ccc4'); await tg.idle();
  assert.match(tg.sent[m].text, /SL-CCCC-CCC4/); assert.match(tg.sent[m].text, /не использован/);
  m = mark(); tg.press(boris, 'check'); tg.say(boris, 'sl-cccc-ccc2'); await tg.idle();
  const used = tg.sent[m + 1].text;
  assert.match(used, /уже использован/);
  assert.ok(!used.includes(w.player.pcode) && !used.includes(w.player.key), 'owner is not revealed');
});

test('player code report: points of 5, restore steps, secret key never shown', async () => {
  const m = mark(); tg.say(vera, w.player.pcode.toLowerCase()); await tg.idle();
  const t = tg.sent[m].text;
  assert.match(t, /2 из 5/); assert.match(t, /Мой код/); assert.match(t, /Продолжить игру с другого телефона/);
  assert.ok(!t.includes(w.player.key));
  const m2 = mark(); tg.say(vera, 'ЁЛКА-0000-AAA'); await tg.idle();
  assert.match(tg.sent[m2].text, /не найден/);
  // the secret key typed by a user is not looked up
  const m3 = mark(); tg.say(vera, w.player.key); await tg.idle();
  assert.equal(tg.sent[m3].text, faq.fallback);
});

test('unknown text gets the menu', async () => {
  const m = mark(); tg.say(vera, 'что-то непонятное'); await tg.idle();
  assert.equal(tg.sent[m].text, faq.fallback); assert.equal(btns(tg.sent[m]).length, 6);
});

test('rate limit: 10 checks per hour per user, others unaffected', async () => {
  const m = mark();
  for (let i = 0; i < 11; i++) tg.say(gleb, 'SL-ZZZZ-ZZZ' + 'ABCDEFGHJKM'[i]);
  await tg.idle();
  const out = texts(m);
  assert.equal(out.filter(t => /Такого кода нет/.test(t)).length, 10);
  assert.equal(out.filter(t => t === faq.limit_user).length, 1);
  const m2 = mark(); tg.say(boris, 'SL-ZZZZ-ZZZZ'); await tg.idle();
  assert.match(tg.sent[m2].text, /Такого кода нет/);
});

test('global rate limit', async () => {
  const w2 = await startWorld();
  const b2 = createBot(w2.botConfig({ globalMax: 2, stateFile: null })); b2.start();
  const t2 = w2.tg;
  for (const id of [21, 22, 23]) t2.say(U(id, 'U' + id), 'SL-ZZZZ-ZZZZ');
  await t2.idle();
  assert.equal(t2.sent.filter(s => s.text === faq.limit_global).length, 1);
  await b2.stop(); await w2.stop();
});

test('handoff: user to support (text and photo) and human reply back', async () => {
  tg.press(anna, 'faq:human'); await tg.idle();
  assert.deepEqual(btns(lastTo(anna.id)), ['« Закончить и в меню']);
  tg.say(anna, 'Коробку открыли, а код уже занят'); tg.photo(anna, 'вот фото'); await tg.idle();
  const head = tg.sent.find(s => s.chat.id === SUPPORT && /Анна @anna \(id 11\)/.test(s.text));
  assert.ok(head, 'support sees name, username and id');
  const copies = tg.sent.filter(s => s.chat.id === SUPPORT && s.kind === 'copy');
  assert.equal(copies.length, 2);
  assert.equal(copies[0].text, 'Коробку открыли, а код уже занят');
  assert.ok(copies[1].photo, 'photo forwarded');
  assert.equal(tg.sent.filter(s => s.chat.id === anna.id && s.text === faq.human_sent).length, 2);
  // human replies to the copy
  tg.supportReply(human, copies[0].message_id, 'Здравствуйте! Сейчас проверим.'); await tg.idle();
  const back = tg.sent.find(s => s.kind === 'copy' && s.chat.id === anna.id);
  assert.equal(back.text, 'Здравствуйте! Сейчас проверим.');
  // a human message that is not a reply goes nowhere
  const n = tg.sent.length; tg.say(human, 'просто болтаем', { chat: { id: SUPPORT, type: 'supergroup' } }); await tg.idle();
  assert.equal(tg.sent.length, n);
  // leaving handoff: menu returns, text is checked as before
  tg.press(anna, 'stop'); await tg.idle();
  const m = mark(); tg.say(anna, 'привет'); await tg.idle();
  assert.equal(tg.sent[m].text, faq.fallback);
  assert.equal(tg.sent.filter(s => s.chat.id === SUPPORT && s.kind === 'copy').length, 2, 'no forwarding after leaving');
});

test('/chatid prints the chat id (also in a group)', async () => {
  let m = mark(); tg.say(anna, '/chatid'); await tg.idle();
  assert.match(tg.sent[m].text, /11/);
  m = mark(); tg.say(human, '/chatid@saule_bot', { chat: { id: -777, type: 'supergroup' } }); await tg.idle();
  assert.match(tg.sent[m].text, /-777/);
});

test('the bot ignores ordinary talk in other groups', async () => {
  const m = mark(); tg.say(human, 'привет всем', { chat: { id: -888, type: 'group' } }); await tg.idle();
  assert.equal(tg.sent.length, m);
});

test('token is never printed or sent to users', async () => {
  const logs = [];
  const b = createBot(w.botConfig({ tgBase: 'http://127.0.0.1:1', stateFile: null, log: m => logs.push(m), maxBackoffMs: 50 }));
  b.start(); await new Promise(r => setTimeout(r, 400)); await b.stop();
  assert.ok(logs.length > 0, 'errors were logged');
  assert.ok(logs.every(l => !l.includes(TOKEN) && !l.includes('TEST-TOKEN')), 'token not in logs');
  assert.ok(tg.sent.every(s => !String(s.text).includes('TEST-TOKEN')), 'token not in messages');
});

test('refuses to start without BOT_TOKEN, in Russian, without a stack trace', () => {
  const { spawnSync } = require('node:child_process');
  const r = spawnSync(process.execPath, [require.resolve('../bot')], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Не задан BOT_TOKEN/);
  assert.doesNotMatch(r.stderr, /at .*\.js/);
});

test('restart does not replay old updates; offset is persisted; recovers from API errors', async () => {
  const w3 = await startWorld();
  const cfg = w3.botConfig();
  const t3 = w3.tg;
  let b = createBot(cfg); b.start();
  t3.failNext = 2; // Telegram hiccups: bot backs off and retries
  t3.say(anna, '/start'); await t3.idle(15000);
  await b.stop();
  assert.ok(JSON.parse(fs.readFileSync(w3.stateFile, 'utf8')).offset > 0);
  const before = t3.sent.length;
  b = createBot(cfg); b.start();
  t3.say(anna, '/menu'); await t3.idle();
  assert.equal(t3.sent.length, before + 1, 'only the new message was answered');
  await b.stop();
  // sanity check of the test itself: without a state file the old updates WOULD come again
  fs.rmSync(w3.stateFile);
  b = createBot(cfg); b.start(); await t3.idle(); await new Promise(r => setTimeout(r, 200)); await b.stop();
  assert.ok(t3.sent.length > before + 1);
  await w3.stop();
});

test('handoff state survives a restart (human reply still routed)', async () => {
  const w4 = await startWorld(); const t4 = w4.tg;
  let b = createBot(w4.botConfig()); b.start();
  t4.press(boris, 'faq:human'); t4.say(boris, 'вопрос'); await t4.idle(); await b.stop();
  const copy = t4.sent.find(s => s.kind === 'copy' && s.chat.id === SUPPORT);
  b = createBot(w4.botConfig()); b.start();
  t4.say(boris, 'ещё одно'); t4.supportReply(human, copy.message_id, 'ответ после перезапуска'); await t4.idle();
  assert.ok(t4.sent.some(s => s.kind === 'copy' && s.chat.id === boris.id && s.text === 'ответ после перезапуска'));
  assert.equal(t4.sent.filter(s => s.kind === 'copy' && s.chat.id === SUPPORT).length, 2, 'still in handoff mode');
  await b.stop(); await w4.stop();
});

test('setup-profile calls setMyCommands, setMyDescription, setMyShortDescription', async () => {
  const { setupProfile } = require('../setup-profile');
  await setupProfile(TOKEN, tg.base);
  const ms = tg.calls.map(c => c.method);
  for (const x of ['setMyCommands', 'setMyDescription', 'setMyShortDescription']) assert.ok(ms.includes(x), x);
});
