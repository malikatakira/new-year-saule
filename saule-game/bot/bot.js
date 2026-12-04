'use strict';
// Saule help bot: Telegram long polling, no dependencies (Node 22+).
// Run: node bot/bot.js   (settings come from environment variables, see bot/README.md)
const fs = require('node:fs');
const path = require('node:path');
const { makeTelegram } = require('./telegram');

const HOUR = 3600e3;

// ---------- normalizers ----------
// Box code: SL-XXXX-XXXX, accepts any case, spaces, dashes, dots.
function normBoxCode(text) {
  const s = String(text || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  return s.length === 10 && s.startsWith('SL') ? `SL-${s.slice(2, 6)}-${s.slice(6)}` : null;
}
// Player code like ЁЛКА-4820-MTV (word-4 digits-3 symbols). Never accepts the long secret key.
function normPlayerCode(text) {
  const m = String(text || '').toUpperCase().trim().match(/^([А-ЯЁ]{3,10})[\s\-_.]*(\d{4})[\s\-_.]*([A-Z0-9]{3})$/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const UI_RU = { back: '« В меню', stop: '« Закончить и в меню', check_btn: 'Проверить код', player_btn: 'Проверить код игрока', code_head: 'Код', player_head: 'Код игрока',
  points: 'У этого игрока засчитано точек: {n} из {total}.', full: ' Карта пройдена целиком.', not_box: 'Это не похоже на код из коробки. ', not_player: 'Это не похоже на код игрока. ',
  lang_btn: '🇰🇿 Қазақша', lang_set: 'Язык: русский.' };

function createBot(cfg) {
  // two languages: faq.json (RU) and faq_kk.json (KK). The language is chosen per user; updates are handled one by one,
  // so `faq` and `items` are switched at the start of each update.
  const read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const FAQ = { ru: cfg.faq || read(cfg.faqPath || path.join(__dirname, 'faq.json')) };
  try { FAQ.kk = cfg.faqKk || read(path.join(__dirname, 'faq_kk.json')); } catch { FAQ.kk = null; }
  const ITEMS = Object.fromEntries(Object.entries(FAQ).filter(([, f]) => f).map(([l, f]) => [l, Object.fromEntries(f.items.map(i => [i.id, i]))]));
  let faq = FAQ.ru, items = ITEMS.ru, ui = { ...UI_RU, ...(faq.ui || {}) };
  const langOf = (uid, from) => { const l = state.lang[uid] || (from && /^kk/i.test(from.language_code || '') ? 'kk' : 'ru'); return FAQ[l] ? l : 'ru'; };
  const useLang = l => { faq = FAQ[l] || FAQ.ru; items = ITEMS[l] || ITEMS.ru; ui = { ...UI_RU, ...(faq.ui || {}) }; };
  const tg = makeTelegram(cfg.token, cfg.tgBase);
  const api = (cfg.apiBase || 'http://127.0.0.1:' + (process.env.PORT || 8787)).replace(/\/$/, '');
  const supportChat = cfg.supportChatId ? String(cfg.supportChatId) : '';
  const log = cfg.log || (m => console.log(new Date().toISOString(), m));
  const perUserMax = cfg.perUserMax || 10, globalMax = cfg.globalMax || 300;

  // ---------- persisted state ----------
  let state = { offset: 0, routes: {}, human: {}, lang: {} };
  if (cfg.stateFile) {
    try { state = { ...state, ...JSON.parse(fs.readFileSync(cfg.stateFile, 'utf8')) }; } catch { /* first run */ }
    state.lang = state.lang || {};
  }
  function save() {
    if (!cfg.stateFile) return;
    try {
      const keys = Object.keys(state.routes);
      if (keys.length > 2000) for (const k of keys.slice(0, keys.length - 1500)) delete state.routes[k];
      fs.mkdirSync(path.dirname(cfg.stateFile), { recursive: true });
      const tmp = cfg.stateFile + '.tmp';
      fs.writeFileSync(tmp, JSON.stringify(state));
      fs.renameSync(tmp, cfg.stateFile);
    } catch (e) { log('не удалось сохранить состояние: ' + e.message); }
  }

  // ---------- rate limits (in memory) ----------
  const checks = new Map(); let globalChecks = [];
  function overLimit(uid) {
    const t = Date.now();
    globalChecks = globalChecks.filter(x => t - x < HOUR);
    const h = (checks.get(uid) || []).filter(x => t - x < HOUR);
    if (h.length >= perUserMax) { checks.set(uid, h); return 'user'; }
    if (globalChecks.length >= globalMax) return 'global';
    h.push(t); checks.set(uid, h); globalChecks.push(t);
    return null;
  }

  // ---------- admin API ----------
  async function admin(pathAndQuery) {
    try {
      const r = await fetch(api + pathAndQuery, { headers: { authorization: 'Bearer ' + (cfg.adminToken || '') }, signal: AbortSignal.timeout(8000) });
      let j = null; try { j = await r.json(); } catch { /* */ }
      return { status: r.status, json: j };
    } catch { return { status: 0, json: null }; }
  }

  // ---------- sending ----------
  const send = (chat, text, kb) => tg.call('sendMessage', { chat_id: chat, text, ...(kb ? { reply_markup: { inline_keyboard: kb } } : {}) });
  const menuKb = () => [...faq.items.map(i => [{ text: i.button, callback_data: 'faq:' + i.id }]),
    ...(FAQ.kk ? [[{ text: ui.lang_btn, callback_data: faq === FAQ.kk ? 'lang:ru' : 'lang:kk' }]] : [])];
  const backKb = () => [[{ text: ui.back, callback_data: 'menu' }]];
  const stopKb = () => [[{ text: ui.stop, callback_data: 'stop' }]];
  const sendMenu = (chat, title) => send(chat, title || faq.menu_title, menuKb());
  const safeText = it => (it.draft ? faq.draft_text : it.text);

  const modes = new Map(); // uid -> 'code' | 'player' (what the user is expected to send next)
  const leaveHuman = uid => { if (state.human[uid]) { delete state.human[uid]; save(); } };

  async function showItem(chat, uid, id) {
    const it = items[id]; if (!it) return sendMenu(chat);
    if (id === 'human') return startHuman(chat, uid);
    leaveHuman(uid); modes.delete(uid);
    if (id === 'code' && !it.draft) {
      modes.set(uid, 'code');
      return send(chat, it.text, [[{ text: ui.check_btn, callback_data: 'check' }], ...backKb()]);
    }
    if (id === 'lost' && !it.draft) {
      modes.set(uid, 'player');
      return send(chat, it.text, [[{ text: ui.player_btn, callback_data: 'player' }], ...backKb()]);
    }
    return send(chat, safeText(it), backKb());
  }

  async function startHuman(chat, uid) {
    modes.delete(uid);
    if (!supportChat) return send(chat, faq.human_unavailable, backKb());
    state.human[uid] = true; save();
    return send(chat, safeText(items.human), stopKb());
  }

  // ---------- checks ----------
  async function checkBox(chat, uid, code) {
    const lim = overLimit(uid);
    if (lim) return send(chat, lim === 'user' ? faq.limit_user : faq.limit_global, backKb());
    const r = await admin('/api/admin/code?c=' + encodeURIComponent(code));
    let text;
    if (r.status === 404) text = faq.code_none;
    else if (r.status === 200 && r.json) text = r.json.player_id ? faq.code_used : faq.code_free; // never reveal who used it
    else text = faq.api_down;
    return send(chat, `${ui.code_head} ${code}\n${text}`, backKb());
  }
  async function checkPlayer(chat, uid, pcode) {
    const lim = overLimit(uid);
    if (lim) return send(chat, lim === 'user' ? faq.limit_user : faq.limit_global, backKb());
    const r = await admin('/api/admin/player?q=' + encodeURIComponent(pcode));
    let text;
    if (r.status === 404) text = faq.player_none;
    else if (r.status === 200 && r.json) { // only the number of points is used; the secret key in the reply is never shown
      const n = r.json.points, total = r.json.total;
      text = ui.points.replace('{n}', n).replace('{total}', total) + (n >= total ? ui.full : '') + '\n\n' + faq.player_restore;
    } else text = faq.api_down;
    return send(chat, `${ui.player_head} ${pcode}\n${text}`, backKb());
  }

  // ---------- human handoff ----------
  const who = m => {
    const f = m.from || {}, name = [f.first_name, f.last_name].filter(Boolean).join(' ') || 'без имени';
    return `${name}${f.username ? ' @' + f.username : ''} (id ${f.id})`;
  };
  async function toSupport(m) {
    const head = await send(supportChat, `Сообщение от ${who(m)}. Чтобы ответить, нажмите «Ответить» на это сообщение или на копию ниже.`);
    const copy = await tg.call('copyMessage', { chat_id: supportChat, from_chat_id: m.chat.id, message_id: m.message_id });
    state.routes[head.message_id] = m.chat.id; state.routes[copy.message_id] = m.chat.id; save();
  }
  async function fromSupport(m) {
    const r = m.reply_to_message && state.routes[m.reply_to_message.message_id];
    if (!r) return;
    await tg.call('copyMessage', { chat_id: r, from_chat_id: m.chat.id, message_id: m.message_id });
  }

  // ---------- update handling ----------
  async function onMessage(m) {
    if (!m.chat || !m.from || m.from.is_bot) return;
    const chat = m.chat.id, uid = String(m.from.id), text = (m.text || '').trim();
    const cmd = text.startsWith('/') ? text.split(/[\s@]/)[0].toLowerCase() : '';
    if (cmd === '/chatid') return send(chat, `Идентификатор этого чата: ${chat}`);
    if (supportChat && String(chat) === supportChat) return fromSupport(m);
    if (m.chat.type !== 'private') return; // the bot talks only in private chats and the support chat
    if ((cmd === '/kz' || cmd === '/kk' || cmd === '/ru') && FAQ.kk) { state.lang[uid] = cmd === '/ru' ? 'ru' : 'kk'; save(); useLang(state.lang[uid]); return sendMenu(chat, ui.lang_set + '\n\n' + faq.menu_title); }

    if (cmd === '/start' || cmd === '/menu' || cmd === '/help') {
      leaveHuman(uid); modes.delete(uid);
      return sendMenu(chat, cmd === '/start' ? faq.welcome : faq.menu_title);
    }
    if (cmd === '/stop') { leaveHuman(uid); modes.delete(uid); await send(chat, faq.human_done); return sendMenu(chat); }

    if (state.human[uid]) {
      try { await toSupport(m); return send(chat, faq.human_sent, stopKb()); }
      catch (e) { log('передача человеку: ' + e.message); return send(chat, faq.human_unavailable, backKb()); }
    }
    if (!text) return send(chat, faq.fallback, menuKb());
    // codes are recognised even without pressing a button
    const box = normBoxCode(text), pl = normPlayerCode(text), mode = modes.get(uid);
    if (box && mode !== 'player') return checkBox(chat, uid, box);
    if (pl) return checkPlayer(chat, uid, pl);
    if (box) return checkBox(chat, uid, box);
    if (mode === 'code') return send(chat, ui.not_box + faq.check_prompt, backKb());
    if (mode === 'player') return send(chat, ui.not_player + faq.player_prompt, backKb());
    return send(chat, faq.fallback, menuKb());
  }

  async function onCallback(cq) {
    const chat = cq.message && cq.message.chat.id, uid = String(cq.from.id), d = cq.data || '';
    await tg.call('answerCallbackQuery', { callback_query_id: cq.id }).catch(() => {});
    if (!chat) return;
    if (d.startsWith('lang:') && FAQ[d.slice(5)]) { state.lang[uid] = d.slice(5); save(); useLang(d.slice(5)); return sendMenu(chat, ui.lang_set + '\n\n' + faq.menu_title); }
    if (d === 'menu') { leaveHuman(uid); modes.delete(uid); return sendMenu(chat); }
    if (d === 'stop') { leaveHuman(uid); await send(chat, faq.human_done); return sendMenu(chat); }
    if (d === 'check') { modes.set(uid, 'code'); return send(chat, faq.check_prompt, backKb()); }
    if (d === 'player') { modes.set(uid, 'player'); return send(chat, faq.player_prompt, backKb()); }
    if (d.startsWith('faq:')) return showItem(chat, uid, d.slice(4));
  }

  async function handleUpdate(u) {
    try {
      const from = (u.callback_query || u.message || {}).from;
      useLang(from ? langOf(String(from.id), from) : 'ru');
      if (u.callback_query) await onCallback(u.callback_query);
      else if (u.message) await onMessage(u.message);
    } catch (e) { log(`ошибка обработки обновления ${u.update_id}: ${e.message}`); }
  }

  // ---------- polling loop ----------
  let stopping = false;
  const ctl = new AbortController();
  let running = null;
  async function loop() {
    let backoff = 1000;
    const poll = cfg.pollSeconds ?? 25;
    while (!stopping) {
      try {
        const ups = await tg.call('getUpdates', { offset: state.offset, timeout: poll, allowed_updates: ['message', 'callback_query'] },
          { timeoutMs: (poll + 10) * 1000, signal: ctl.signal });
        backoff = 1000;
        for (const u of ups) { await handleUpdate(u); state.offset = u.update_id + 1; save(); }
      } catch (e) {
        if (stopping) break;
        log(`${e.message}; повтор через ${Math.round(backoff / 1000)} с`);
        await new Promise(r => { const t = setTimeout(r, backoff); ctl.signal.addEventListener('abort', () => { clearTimeout(t); r(); }, { once: true }); });
        backoff = Math.min(backoff * 2, cfg.maxBackoffMs || 60000);
      }
    }
  }
  return {
    handleUpdate, state: () => state,
    start() { running = loop(); return running; },
    async stop() { stopping = true; ctl.abort(); if (running) await running; save(); },
  };
}

// ---------- main ----------
function main() {
  const env = process.env;
  if (!env.BOT_TOKEN) {
    console.error('Не задан BOT_TOKEN. Создайте бота в @BotFather и впишите токен в файл .env (см. bot/README.md).');
    process.exit(1);
  }
  if (!env.ADMIN_TOKEN) console.error('Внимание: не задан ADMIN_TOKEN, проверка кодов работать не будет.');
  if (!env.SUPPORT_CHAT_ID) console.error('Внимание: не задан SUPPORT_CHAT_ID, кнопка «Позвать человека» не будет работать. Узнать id: команда /chatid в группе.');
  const bot = createBot({
    token: env.BOT_TOKEN, supportChatId: env.SUPPORT_CHAT_ID, adminToken: env.ADMIN_TOKEN,
    apiBase: env.API_BASE || 'http://127.0.0.1:' + (env.PORT || 8787),
    tgBase: env.TELEGRAM_API_BASE || undefined, // only for tests
    stateFile: env.BOT_STATE_FILE || path.join(__dirname, '..', 'data', 'bot-state.json'),
  });
  const bye = async sig => { console.log(`получен ${sig}, останавливаюсь`); await bot.stop(); process.exit(0); };
  process.on('SIGINT', () => bye('SIGINT')); process.on('SIGTERM', () => bye('SIGTERM'));
  console.log('Бот Saule запущен.');
  bot.start();
}
if (require.main === module) main();
module.exports = { createBot, normBoxCode, normPlayerCode };
