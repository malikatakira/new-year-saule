// Load codes into the database from a CSV made by gen-codes.js (n;code;url;reserve) or from a plain text file with one code per line.
// Usage: node tools/import-codes.js <codes.csv> --batch test-katya [--db path]
// Codes that already exist are skipped, so it is safe to run twice.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { openDb } = require('../server/db');
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const file = process.argv[2];
if (!file || file.startsWith('--')) { console.error('Usage: node tools/import-codes.js <codes.csv> --batch NAME [--db path]'); process.exit(1); }
const BATCH = arg('batch', path.basename(path.dirname(path.resolve(file))));
const DB = arg('db', process.env.DB_PATH || path.join(__dirname, '..', 'data', 'saule.db'));
const rows = fs.readFileSync(file, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).map(l => l.trim()).filter(Boolean).map(l => l.includes(';') ? l.split(';')[1] : l).filter(c => c && c.toUpperCase() !== 'CODE');
const bad = rows.filter(c => !/^SL-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(c));
if (bad.length) { console.error('Bad codes in file:', bad.slice(0, 5)); process.exit(1); }
const db = openDb(DB), ins = db.prepare('INSERT OR IGNORE INTO codes (code, batch, created_at) VALUES (?, ?, ?)'), t = new Date().toISOString();
let added = 0; db.exec('BEGIN'); for (const c of rows) added += ins.run(c, BATCH, t).changes; db.exec('COMMIT');
console.log(`OK: ${added} new of ${rows.length} codes in batch "${BATCH}" (${rows.length - added} already there)`);
