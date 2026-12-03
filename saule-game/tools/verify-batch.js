// Check a batch of codes before it goes to print.
// Usage: node tools/verify-batch.js <batch-dir> [--base https://saule.shustudio.kz] [--db path] [--batch NAME]
//        [--svg-dir qr] [--sizes 15,20,25] [--blur 0.6] [--noise 8] [--rotate 3] [--tries 3] [--limit N]
// <batch-dir> has codes.csv and qr/*.svg (as written by gen-codes.js). With --svg-dir kit/svg you check the print kit SVG instead.
// Checks: unique codes, format, no blocked words, file name = CSV row, URL = BASE/?c=CODE,
// every QR decodes to exactly its URL at 15/20/25 mm, 300 dpi, with blur, noise and a few degrees of rotation,
// and with --db: the database holds exactly these codes in this batch and none is used.
// Exit code 0 = all green, 1 = something is wrong (the message says what).
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { CODE_RE, loadBlocklist, findBlocked } = require('./lib/codes');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const dir = process.argv[2];
if (!dir || dir.startsWith('--')) { console.error('Usage: node tools/verify-batch.js <batch-dir> [--base URL] [--db path] [--batch NAME]'); process.exit(2); }
const BATCH = arg('batch', path.basename(path.resolve(dir)));
const DB = arg('db', null);
const svgDir = path.join(dir, arg('svg-dir', 'qr'));
const fails = [];
const ok = (m) => console.log('  OK    ' + m);
const bad = (m, list) => { fails.push(m); console.log('  FAIL  ' + m); (list || []).slice(0, 10).forEach(x => console.log('          ' + x)); if ((list || []).length > 10) console.log(`          ... и ещё ${list.length - 10}`); };
const check = (cond, okMsg, badMsg, list) => cond ? ok(okMsg) : bad(badMsg, list);

(async () => {
  console.log(`Проверка партии "${BATCH}" в ${path.resolve(dir)}`);
  const csvFile = path.join(dir, 'codes.csv');
  if (!fs.existsSync(csvFile)) { console.error('FAIL: нет файла ' + csvFile); process.exit(1); }
  const lines = fs.readFileSync(csvFile, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/);
  check(lines[0] === 'n;code;url;reserve', 'заголовок CSV верный', 'заголовок CSV не "n;code;url;reserve": ' + lines[0]);
  const rows = lines.slice(1).map(l => { const [n, code, url, reserve] = l.split(';'); return { n, code, url, reserve }; });
  check(rows.length > 0, `строк в CSV: ${rows.length}`, 'в CSV нет строк');

  const codes = rows.map(r => r.code);
  const dup = codes.filter((c, i) => codes.indexOf(c) !== i);
  check(!dup.length, 'все коды уникальны', `повторяющихся кодов: ${new Set(dup).size}`, [...new Set(dup)]);
  const badFmt = rows.filter(r => !CODE_RE.test(r.code || '')).map(r => `строка ${r.n}: ${r.code}`);
  check(!badFmt.length, 'формат SL-XXXX-XXXX у всех кодов', `кодов с неверным форматом: ${badFmt.length}`, badFmt);
  const BLOCK = loadBlocklist();
  const blocked = rows.map(r => [r, findBlocked(r.code || '', BLOCK)]).filter(x => x[1]).map(([r, w]) => `${r.code} содержит ${w}`);
  check(!blocked.length, `нет слов из чёрного списка (${BLOCK.length} слов)`, `кодов с запрещённым словом: ${blocked.length}`, blocked);
  const badN = rows.filter((r, i) => +r.n !== i + 1).map(r => 'n=' + r.n);
  check(!badN.length, 'нумерация n идёт подряд 1..N', 'нумерация n сбита', badN);

  const base = String(arg('base', (rows[0] && rows[0].url || '').replace(/\/\?c=.*$/, ''))).replace(/\/$/, '');
  check(/^https:\/\/[a-z0-9.-]+$/i.test(base), `адрес в QR: ${base}`, `адрес "${base}" не похож на https://домен`);
  const badUrl = rows.filter(r => r.url !== `${base}/?c=${r.code}`).map(r => `${r.code}: ${r.url}`);
  check(!badUrl.length, 'ссылки совпадают с BASE/?c=КОД', `неверных ссылок: ${badUrl.length}`, badUrl);

  // files
  const files = fs.existsSync(svgDir) ? fs.readdirSync(svgDir).filter(f => f.endsWith('.svg')).sort() : [];
  check(files.length === rows.length, `SVG-файлов столько же, сколько строк: ${files.length}`, `SVG-файлов ${files.length}, а строк в CSV ${rows.length} (${svgDir})`);
  const badName = rows.filter(r => !files.includes(`${String(r.n).padStart(4, '0')}_${r.code}.svg`)).map(r => `нет файла для строки ${r.n} ${r.code}`);
  const extra = files.filter(f => !rows.some(r => f === `${String(r.n).padStart(4, '0')}_${r.code}.svg`));
  check(!badName.length && !extra.length, 'имена файлов совпадают со строками CSV', `имена файлов не совпадают с CSV: нет ${badName.length}, лишних ${extra.length}`, [...badName, ...extra.map(f => 'лишний ' + f)]);

  // database
  if (DB) {
    const { DatabaseSync } = require('node:sqlite');
    process.removeAllListeners('warning');
    if (!fs.existsSync(DB)) bad('база не найдена: ' + DB);
    else {
      const db = new DatabaseSync(DB, { readOnly: true });
      const inDb = db.prepare('SELECT code, player_id, used_at FROM codes WHERE batch = ?').all(BATCH);
      const set = new Set(inDb.map(r => r.code)), csvSet = new Set(codes);
      const missing = codes.filter(c => !set.has(c)), extraDb = inDb.filter(r => !csvSet.has(r.code)).map(r => r.code);
      check(!missing.length && !extraDb.length && inDb.length === csvSet.size, `в базе ровно эти ${inDb.length} кодов в партии "${BATCH}"`,
        `база и CSV не совпадают: в базе ${inDb.length}, в CSV ${csvSet.size}, нет в базе ${missing.length}, лишних в базе ${extraDb.length}`, [...missing.map(c => 'нет в базе ' + c), ...extraDb.map(c => 'лишний в базе ' + c)]);
      const used = inDb.filter(r => r.player_id || r.used_at).map(r => r.code);
      check(!used.length, 'ни один код не использован', `уже использованных кодов: ${used.length}`, used);
    }
  } else console.log('  --    база не проверялась (нет --db)');

  // QR decoding
  const sizes = String(arg('sizes', '15,20,25')).split(',').map(Number);
  const limit = +arg('limit', 0);
  const toScan = files.filter(f => rows.some(r => f === `${String(r.n).padStart(4, '0')}_${r.code}.svg`)).slice(0, limit || undefined);
  const t0 = Date.now();
  let res;
  try {
    const { scanAll } = require('./lib/raster');
    const items = toScan.map((f, i) => ({ name: f, svg: fs.readFileSync(path.join(svgDir, f), 'utf8'), seedN: i }));
    res = await scanAll(items, { sizesMm: sizes, blur: +arg('blur', 0.6), noise: +arg('noise', 8), rotate: +arg('rotate', 3), tries: +arg('tries', 3) });
  } catch (e) { bad('проверка QR не запустилась: ' + e.message); }
  if (res) {
    const byRow = new Map(rows.map(r => [`${String(r.n).padStart(4, '0')}_${r.code}.svg`, r]));
    const wrong = res.filter(x => x.text !== byRow.get(x.name).url).map(x => `${x.name} при ${x.mm} мм: ${x.err ? x.err : x.text === null ? 'не считался' : 'считалось другое: ' + x.text}`);
    check(!wrong.length, `все QR считались точно в свою ссылку: ${toScan.length} шт x ${sizes.join('/')} мм, 300 dpi, размытие, шум, поворот до ±${arg('rotate', 3)} градусов (${((Date.now() - t0) / 1000).toFixed(1)} с; с повтора: ${res.filter(x => x.tries > 1 && x.text !== null).length}, из-за шума декодера jsQR)`,
      `QR не считались даже с ${arg('tries', 3)} попыток: ${wrong.length} из ${res.length}`, wrong);
  }

  console.log(fails.length ? `\nИТОГ: ПРОВЕРКА НЕ ПРОЙДЕНА, проблем: ${fails.length}. Печатать нельзя.` : '\nИТОГ: всё зелёное, партию можно печатать.');
  process.exit(fails.length ? 1 : 0);
})();
