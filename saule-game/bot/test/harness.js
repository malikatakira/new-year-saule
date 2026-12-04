'use strict';
// Test harness: a fake Telegram Bot API (node:http) plus the REAL game server on a temporary database.
// No network, no real token.
const http = require('node:http');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');

const SUPPORT = -100500;
const TOKEN = '123456:TEST-TOKEN-not-real';
const ADMIN = 'test-admin-token';

class MockTelegram {
  constructor() { this.updates = []; this.nextUpdate = 1; this.nextMsg = 1000; this.msgs = new Map(); this.sent = []; this.calls = []; this.waiters = []; this.failNext = 0; }
  listen() {
    this.server = http.createServer((req, res) => {
      let s = ''; req.on('data', c => s += c);
      req.on('end', () => this.handle(req, res, s ? JSON.parse(s) : {}));
    });
    return new Promise(r => this.server.listen(0, '127.0.0.1', () => { this.base = `http://127.0.0.1:${this.server.address().port}`; r(); }));
  }
  close() { this.server.closeAllConnections?.(); return new Promise(r => this.server.close(r)); }
  reply(res, result) { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: true, result })); }
  handle(req, res, p) {
    const m = req.url.match(/^\/bot([^/]+)\/(\w+)$/);
    this.calls.push({ method: m && m[2], url: req.url, params: p });
    if (!m || m[1] !== TOKEN) { res.writeHead(401, { 'content-type': 'application/json' }); return res.end(JSON.stringify({ ok: false, description: 'Unauthorized' })); }
    const method = m[2];
    if (this.failNext > 0 && method === 'getUpdates') { this.failNext--; res.writeHead(502); return res.end('bad gateway'); }
    if (method === 'getUpdates') {
      // all history is kept, so a bot that forgets its offset WOULD get old updates again
      const pending = () => this.updates.filter(u => u.update_id >= (p.offset || 0));
      const answer = () => this.reply(res, pending());
      if (pending().length) return answer();
      const t = setTimeout(() => { this.waiters = this.waiters.filter(w => w !== fire); answer(); }, 300);
      const fire = () => { clearTimeout(t); answer(); };
      this.waiters.push(fire); res.on('close', () => clearTimeout(t));
      return;
    }
    if (method === 'sendMessage') {
      const msg = { message_id: this.nextMsg++, chat: { id: Number(p.chat_id) }, text: p.text, kb: p.reply_markup };
      this.msgs.set(msg.message_id, msg); this.sent.push({ ...msg, kind: 'text' }); return this.reply(res, msg);
    }
    if (method === 'copyMessage') {
      const src = this.msgs.get(p.message_id) || {};
      const msg = { message_id: this.nextMsg++, chat: { id: Number(p.chat_id) }, text: src.text, photo: src.photo };
      this.msgs.set(msg.message_id, msg); this.sent.push({ ...msg, kind: 'copy', from: p.from_chat_id }); return this.reply(res, { message_id: msg.message_id });
    }
    if (method === 'answerCallbackQuery' || method.startsWith('setMy')) return this.reply(res, true);
    res.writeHead(404, { 'content-type': 'application/json' }); res.end(JSON.stringify({ ok: false, description: 'unknown method' }));
  }
  push(u) { u.update_id = this.nextUpdate++; this.updates.push(u); const w = this.waiters.splice(0); w.forEach(f => f()); return u; }
  // a person writes to the bot (private chat id = user id) or to the support group
  say(user, text, extra = {}) {
    const chat = extra.chat || { id: user.id, type: 'private' };
    const message_id = this.nextMsg++;
    const msg = { message_id, from: { id: user.id, first_name: user.name, username: user.username, ...(user.lang ? { language_code: user.lang } : {}), is_bot: false }, chat, date: 0, ...(text != null ? { text } : {}), ...extra.fields };
    this.msgs.set(message_id, { message_id, chat, text, photo: extra.fields && extra.fields.photo });
    return this.push({ message: msg });
  }
  photo(user, caption) { return this.say(user, null, { fields: { photo: [{ file_id: 'abc' }], caption } }); }
  press(user, data, fromMsg) {
    return this.push({ callback_query: { id: 'cb' + this.nextUpdate, from: { id: user.id, first_name: user.name }, data, message: { message_id: fromMsg || 1, chat: { id: user.id, type: 'private' } } } });
  }
  // a human in the support group replies to a message of the bot
  supportReply(human, toMsgId, text) {
    return this.say(human, text, { chat: { id: SUPPORT, type: 'supergroup' }, fields: { reply_to_message: { message_id: toMsgId } } });
  }
  async waitFor(pred, ms = 5000) {
    const t0 = Date.now();
    for (;;) {
      const f = this.sent.find(pred); if (f) return f;
      if (Date.now() - t0 > ms) throw new Error('timeout waiting for bot message; got: ' + JSON.stringify(this.sent.map(s => s.text)));
      await new Promise(r => setTimeout(r, 15));
    }
  }
  // wait until the bot has confirmed everything (offset moved past our last update)
  async idle(ms = 5000) {
    const t0 = Date.now();
    for (;;) {
      const lastId = this.nextUpdate - 1;
      const confirmed = [...this.calls].reverse().find(c => c.method === 'getUpdates');
      if (confirmed && (confirmed.params.offset || 0) > lastId) return;
      if (Date.now() - t0 > ms) throw new Error('bot did not catch up');
      await new Promise(r => setTimeout(r, 15));
    }
  }
}

// the game server module is a singleton per process: one temp DB, shared by all worlds
let gameTmp = null;
async function startWorld() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-bot-'));
  if (!gameTmp) { gameTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-game-')); process.env.DB_PATH = path.join(gameTmp, 'game.db'); process.env.ADMIN_TOKEN = ADMIN; process.env.PORT = '0'; }
  const { server, db } = require('../../server/server');
  if (!server.listening) await new Promise(r => server.listen(0, '127.0.0.1', r));
  const game = `http://127.0.0.1:${server.address().port}`;
  const t = new Date().toISOString();
  for (const c of ['SL-CCCC-CCC2', 'SL-CCCC-CCC3', 'SL-CCCC-CCC4']) db.prepare('INSERT OR IGNORE INTO codes (code, batch, created_at) VALUES (?, ?, ?)').run(c, 'test', t);
  const post = (p, b) => fetch(game + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) }).then(r => r.json());
  const player = await post('/api/player', {});
  await post('/api/scan', { key: player.key, code: 'SL-CCCC-CCC2' }); // used by someone
  await post('/api/scan', { key: player.key, code: 'SL-CCCC-CCC3' });
  const tg = new MockTelegram(); await tg.listen();
  return {
    tg, game, db, player, tmp, stateFile: path.join(tmp, 'bot-state.json'),
    botConfig: (o = {}) => ({ token: TOKEN, tgBase: tg.base, apiBase: game, adminToken: ADMIN, supportChatId: SUPPORT, stateFile: path.join(tmp, 'bot-state.json'), pollSeconds: 1, log: () => {}, ...o }),
    async stop() { await tg.close(); fs.rmSync(tmp, { recursive: true, force: true }); },
  };
}
async function closeGame() {
  const { server } = require('../../server/server');
  server.closeAllConnections?.(); await new Promise(r => server.close(r));
  if (gameTmp) fs.rmSync(gameTmp, { recursive: true, force: true });
}
module.exports = { closeGame, startWorld, MockTelegram, SUPPORT, TOKEN, ADMIN };
