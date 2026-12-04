// Full check of a printed batch WITHOUT touching real data:
// copies the live database, starts the game server on the copy, and plays every code of the batch
// the way a buyer would (code taken from the printed QR link), 5 codes per player.
// Usage: node tools/check-batch.js out/print-2/codes.csv --db data/saule.db [--batch print-2]
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const csv = process.argv[2], live = arg('db', path.join(__dirname, '..', 'data', 'saule.db')), batch = arg('batch', 'print-2');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-check-')), copy = path.join(tmp, 'copy.db');
const { DatabaseSync } = require('node:sqlite');
new DatabaseSync(live, { readOnly: true }).exec(`VACUUM INTO '${copy.replace(/'/g, "''")}'`);
process.env.DB_PATH = copy; process.env.ADMIN_TOKEN = 'check'; process.env.PORT = '0';
const { server, db } = require('../server/server');
const rows = fs.readFileSync(csv, 'utf8').replace(/^﻿/, '').split(/\r?\n/).filter(Boolean);
const head = rows.shift().split(';'), ci = head.indexOf('code'), ui = head.indexOf('url');
const list = rows.map(r => r.split(';')).map(c => ({ code: c[ci], url: c[ui] }));
const fail = [];
const inDb = new Set(db.prepare('SELECT code FROM codes WHERE batch = ?').all(batch).map(r => r.code));
const usedLive = db.prepare('SELECT COUNT(*) n FROM codes WHERE batch = ? AND player_id IS NOT NULL').get(batch).n;
console.log(`файл: ${list.length} кодов, в базе партия ${batch}: ${inDb.size}, уже активировано в боевой базе: ${usedLive}`);
for (const r of list) {
  let u; try { u = new URL(r.url); } catch { fail.push(r.code + ': битая ссылка'); continue; }
  if (u.origin !== 'https://saule.shustudio.kz') fail.push(r.code + ': чужой адрес ' + u.origin);
  if (u.searchParams.get('c') !== r.code) fail.push(r.code + ': в ссылке другой код ' + u.searchParams.get('c'));
  if (!inDb.has(r.code)) fail.push(r.code + ': нет в базе');
}
if (new Set(list.map(r => r.code)).size !== list.length) fail.push('в файле есть повторы');
server.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  let n = 0;
  const post = (p, b) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': '10.0.' + (n >> 8 & 255) + '.' + (n++ & 255) }, body: JSON.stringify(b) }).then(r => r.json());
  const st = { new: 0 }; let finished = 0;
  for (let i = 0; i < list.length; i += 5) {
    const pl = await post('/api/player', {});
    let last;
    for (const r of list.slice(i, i + 5)) {
      last = await post('/api/scan', { key: pl.key, code: new URL(r.url).searchParams.get('c') });
      st[last.status] = (st[last.status] || 0) + 1;
      if (last.status !== 'new') fail.push(`${r.code}: при скане ответ ${last.status}`);
    }
    if (last && last.points === Math.min(5, list.length - i)) finished += last.points === 5 ? 1 : 0;
  }
  // a used code must be refused for another player
  const other = await post('/api/player', {}), again = await post('/api/scan', { key: other.key, code: list[0].code });
  if (again.status !== 'taken') fail.push('повторный скан чужим игроком не отклонён: ' + again.status);
  console.log(`отсканировано: ${JSON.stringify(st)}, игроков прошли карту: ${finished}, повторный скан: ${again.status}`);
  console.log(fail.length ? 'ОШИБКИ (' + fail.length + '):\n' + fail.slice(0, 30).join('\n') : 'ВСЕ КОДЫ РАБОТАЮТ: ' + list.length + ' из ' + list.length);
  server.close(); fs.rmSync(tmp, { recursive: true, force: true }); process.exitCode = fail.length ? 1 : 0;
});
