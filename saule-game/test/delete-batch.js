// Test for tools/delete-batch.js on a temporary database. Run: node test/delete-batch.js
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { spawnSync } = require('node:child_process');
const { openDb } = require('../server/db');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-del-')), file = path.join(tmp, 't.db');
const db = openDb(file), t = new Date().toISOString();
const ins = db.prepare('INSERT INTO codes (code, batch, created_at, player_id, used_at) VALUES (?, ?, ?, ?, ?)');
for (const c of ['SL-AAAA-AAA2', 'SL-AAAA-AAA3', 'SL-AAAA-AAA4']) ins.run(c, 'test-katya', t, null, null);
ins.run('SL-BBBB-BBB2', 'print-1', t, null, null);
ins.run('SL-CCCC-CCC2', 'used-batch', t, null, null);
ins.run('SL-CCCC-CCC3', 'used-batch', t, 'p1', t);
const run = (...a) => spawnSync('node', [path.join(__dirname, '..', 'tools', 'delete-batch.js'), ...a, '--db', file], { encoding: 'utf8' });
const count = b => db.prepare('SELECT COUNT(*) n FROM codes WHERE batch = ?').get(b).n;

let r = run('test-katya');
assert.equal(r.status, 0); assert.match(r.stdout, /Пробный запуск/); assert.equal(count('test-katya'), 3, 'dry run deletes nothing');
r = run('used-batch', '--yes');
assert.equal(r.status, 1); assert.match(r.stderr, /SL-CCCC-CCC3/); assert.equal(count('used-batch'), 2, 'used batch is kept');
r = run('nope', '--yes'); assert.equal(r.status, 1, 'unknown batch fails');
r = run('test-katya', '--yes');
assert.equal(r.status, 0, r.stderr); assert.equal(count('test-katya'), 0); assert.equal(count('print-1'), 1, 'other batches untouched');
const log = db.prepare("SELECT * FROM admin_log WHERE action = 'delete_batch'").all();
assert.equal(log.length, 1); assert.deepEqual(JSON.parse(log[0].detail), { batch: 'test-katya', deleted: 3 });
assert.equal(db.prepare("SELECT COUNT(*) n FROM admin_log").get().n, 1, 'refusals write no log');
console.log('delete-batch OK');
