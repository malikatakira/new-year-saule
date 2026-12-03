// Safely delete a batch of codes (for example the test batch "test-katya").
// Usage: node tools/delete-batch.js <batch> --db path [--yes]
// Without --yes it only shows what would be deleted (dry run).
// A batch is deleted ONLY if no code in it is used. Otherwise nothing is touched, the used codes are listed and the exit code is 1.
// Every real deletion is written to admin_log (action "delete_batch").
'use strict';
const path = require('node:path');
const { openDb } = require('../server/db');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const batch = process.argv[2];
if (!batch || batch.startsWith('--')) { console.error('Usage: node tools/delete-batch.js <batch> --db path [--yes]'); process.exit(2); }
const DB = arg('db', process.env.DB_PATH || path.join(__dirname, '..', 'data', 'saule.db'));
const YES = process.argv.includes('--yes');

const db = openDb(DB);
const all = db.prepare('SELECT code, player_id, used_at FROM codes WHERE batch = ?').all(batch);
if (!all.length) {
  const names = db.prepare('SELECT batch, COUNT(*) n FROM codes GROUP BY batch').all().map(r => `${r.batch} (${r.n})`);
  console.error(`Партия "${batch}" не найдена. В базе есть: ${names.join(', ') || 'пусто'}`);
  process.exit(1);
}
const used = all.filter(r => r.player_id || r.used_at);
if (used.length) {
  console.error(`ОТКАЗ: в партии "${batch}" есть использованные коды (${used.length} из ${all.length}). Ничего не удалено.`);
  used.slice(0, 50).forEach(r => console.error(`  ${r.code}  использован ${r.used_at || '?'}`));
  if (used.length > 50) console.error(`  ... и ещё ${used.length - 50}`);
  process.exit(1);
}
if (!YES) {
  console.log(`Пробный запуск: будет удалено ${all.length} неиспользованных кодов партии "${batch}" из ${DB}.`);
  console.log('Чтобы удалить по-настоящему, добавьте --yes');
  process.exit(0);
}
db.exec('BEGIN IMMEDIATE');
try {
  // check again inside the transaction, so a code scanned a moment ago is not lost
  const n = db.prepare('DELETE FROM codes WHERE batch = ? AND player_id IS NULL AND used_at IS NULL').run(batch).changes;
  if (n !== all.length) throw new Error(`за это время ${all.length - n} кодов стали использованными, отмена`);
  db.prepare('INSERT INTO admin_log (at, action, detail) VALUES (?, ?, ?)').run(new Date().toISOString(), 'delete_batch', JSON.stringify({ batch, deleted: n }));
  db.exec('COMMIT');
  console.log(`OK: удалено ${n} кодов партии "${batch}". Запись есть в журнале (admin_log).`);
} catch (e) {
  db.exec('ROLLBACK');
  console.error('ОТКАЗ: ' + e.message + '. Ничего не удалено.');
  process.exit(1);
}
