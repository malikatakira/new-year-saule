// End of the promo: delete personal data as promised in the privacy policy (contacts and progress until 28 Feb 2027).
// Keeps the list of codes and which ones were used (so used codes stay blocked), removes everything that points to a person.
// Usage: node tools/forget-personal.js --db data/saule.db [--bot-state data/bot-state.json] [--backups backups] --yes
'use strict';
const fs = require('node:fs'), path = require('node:path');
const arg = (n, d) => { const i = process.argv.indexOf('--' + n); return i > 0 ? process.argv[i + 1] : d; };
const root = path.join(__dirname, '..');
const DB = arg('db', path.join(root, 'data', 'saule.db')), STATE = arg('bot-state', path.join(root, 'data', 'bot-state.json')), BK = arg('backups', path.join(root, 'backups'));
const { openDb } = require('../server/db');
const db = openDb(DB);
const count = () => ({ claims: db.prepare('SELECT COUNT(*) n FROM claims').get().n, players: db.prepare('SELECT COUNT(*) n FROM players').get().n,
  grants: db.prepare('SELECT COUNT(*) n FROM grants').get().n, log: db.prepare('SELECT COUNT(*) n FROM admin_log').get().n,
  usedCodes: db.prepare('SELECT COUNT(*) n FROM codes WHERE player_id IS NOT NULL').get().n });
console.log('сейчас:', JSON.stringify(count()));
if (!process.argv.includes('--yes')) { console.log('Пробный запуск. Чтобы удалить, добавьте --yes'); process.exit(0); }
db.exec('BEGIN');
try {
  db.exec("DELETE FROM claims; DELETE FROM grants; DELETE FROM admin_log; UPDATE codes SET player_id = 'deleted' WHERE player_id IS NOT NULL; DELETE FROM players;");
  db.exec('COMMIT');
} catch (e) { db.exec('ROLLBACK'); throw e; }
db.exec('VACUUM'); db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
console.log('после:', JSON.stringify(count()));
try { const s = JSON.parse(fs.readFileSync(STATE, 'utf8')); fs.writeFileSync(STATE, JSON.stringify({ offset: s.offset || 0, routes: {}, human: {}, lang: {} })); console.log('бот: переписка и языки очищены'); } catch { console.log('бот: файла состояния нет'); }
let n = 0; try { for (const f of fs.readdirSync(BK)) if (/\.db$/.test(f)) { fs.unlinkSync(path.join(BK, f)); n++; } } catch { /* no dir */ }
console.log('локальных копий базы удалено:', n);
