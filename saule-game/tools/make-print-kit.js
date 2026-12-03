// Print kit for a batch made by gen-codes.js.
// Usage: node tools/make-print-kit.js <batch-dir> [--name print-1] [--out <batch-dir>/kit]
//        [--ec M|Q] [--quiet 4] [--size-mm 20] [--pdf-limit 0] [--no-pdf] [--no-zip]
// Writes into <out>:
//   <name>-printer.csv      for the print shop (UTF-8 with BOM, separator ;, columns n;code;url;reserve)
//   svg/NNNN_CODE.svg       one vector QR per code, width/height set in mm (size-mm = the dotted area, quiet zone comes on top)
//   print-test.pdf          A4, 5 columns, QR + code under it, legend with the recommended size and a 50 mm ruler
//   ЧИТАЙ-МЕНЯ.txt          short notes for the print shop
// and <batch-dir>/<name>-print-kit.zip with all of the above.
// Defaults and why: error correction M, quiet zone 4 modules (see deploy/RUNBOOK-codes.md, section "Печать").
// The kit never touches the database. Real codes stay out of git: out/ is ignored.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const QRCode = require('qrcode');
const { makeZip } = require('./lib/zip');
const { svgGeometry } = require('./lib/raster');

const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const has = k => process.argv.includes('--' + k);
const dir = process.argv[2];
if (!dir || dir.startsWith('--')) { console.error('Usage: node tools/make-print-kit.js <batch-dir> [--ec M|Q] [--quiet 4] [--size-mm 20] [--pdf-limit N] [--no-pdf] [--no-zip]'); process.exit(2); }
const NAME = arg('name', path.basename(path.resolve(dir)));
const OUT = path.resolve(arg('out', path.join(dir, 'kit')));
const EC = String(arg('ec', 'M')).toUpperCase(), QUIET = +arg('quiet', 4), SIZE = +arg('size-mm', 20);
const PDF_LIMIT = +arg('pdf-limit', 0);
if (!['L', 'M', 'Q', 'H'].includes(EC)) { console.error('--ec must be M or Q'); process.exit(2); }

const pad = n => String(n).padStart(4, '0');
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

(async () => {
  const csv = path.join(dir, 'codes.csv');
  if (!fs.existsSync(csv)) { console.error('Нет файла ' + csv); process.exit(1); }
  const rows = fs.readFileSync(csv, 'utf8').replace(/^﻿/, '').trim().split(/\r?\n/).slice(1)
    .map(l => { const [n, code, url, reserve] = l.split(';'); return { n: +n, code, url, reserve }; });
  if (!rows.length) { console.error('В codes.csv нет строк'); process.exit(1); }
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(path.join(OUT, 'svg'), { recursive: true });

  // (a) printer CSV
  const csvOut = '﻿' + ['n;code;url;reserve', ...rows.map(r => `${r.n};${r.code};${r.url};${r.reserve}`)].join('\r\n') + '\r\n';
  fs.writeFileSync(path.join(OUT, `${NAME}-printer.csv`), csvOut);

  // (b) vector SVG per code, size in mm
  let geo = null; const files = [];
  const svgs = [];
  for (const r of rows) {
    let svg = await QRCode.toString(r.url, { type: 'svg', errorCorrectionLevel: EC, margin: QUIET });
    const g = svgGeometry(svg); geo = geo || g;
    const mm = +(SIZE * g.total / g.modules).toFixed(2);
    svg = svg.replace(/^<svg /, `<svg width="${mm}mm" height="${mm}mm" `);
    const f = `svg/${pad(r.n)}_${r.code}.svg`;
    fs.writeFileSync(path.join(OUT, f), svg); files.push(f); svgs.push(svg);
  }
  const totalMm = +(SIZE * geo.total / geo.modules).toFixed(2), pitch = +(SIZE / geo.modules).toFixed(3);
  const quietMm = +(QUIET * pitch).toFixed(2), minPitch = +(15 / geo.modules).toFixed(2);
  const reserveN = rows.filter(r => r.reserve === 'yes').length;

  const notes = `Печатный комплект "${NAME}"
Кодов: ${rows.length} (из них запасных: ${reserveN}). Адрес в QR: ${rows[0].url.replace(/\?c=.*/, '?c=КОД')}

Размер QR: ${SIZE} мм по точкам (${geo.modules} x ${geo.modules} клеток, одна клетка ${pitch} мм)
плюс белая рамка ${QUIET} клетки (${quietMm} мм) со всех сторон. Вместе с рамкой: ${totalMm} x ${totalMm} мм.
Не меньше 15 мм по точкам (клетка ${minPitch} мм). Рамку не обрезать и не закрашивать, на ней нельзя печатать рисунок.
Цвет: чёрный (или очень тёмный) на белом. Не инвертировать, не растягивать, не добавлять логотип в центр.
Коррекция ошибок: ${EC}${EC === 'M' ? ' (стандартная, 15%)' : ' (повышенная, 25%)'}.

Файлы:
  ${NAME}-printer.csv  данные для печати переменных данных (кодировка UTF-8, разделитель ;)
  svg/                 векторные QR, имя файла = номер строки + код
  print-test.pdf       пробный лист A4: печатать в масштабе 100%, отсканировать телефоном
`;
  fs.writeFileSync(path.join(OUT, 'ЧИТАЙ-МЕНЯ.txt'), notes);

  // (c) test PDF (all codes; --pdf-limit N for the first N only)
  let pdfPath = null, pages = 0;
  if (!has('no-pdf')) {
    const use = PDF_LIMIT ? rows.slice(0, PDF_LIMIT) : rows;
    const cell = Math.max(34, Math.ceil(totalMm) + 2), gap = 5;
    const cols = 5, pageW = 210, side = (pageW - cols * cell - (cols - 1) * gap) / 2;
    const cells = use.map((r, i) => `<div class="c${r.reserve === 'yes' ? ' res' : ''}">${svgs[i]}<b>${esc(r.code)}</b><i>${pad(r.n)}${r.reserve === 'yes' ? ' запас' : ''}</i></div>`).join('');
    const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><title>${esc(NAME)}</title><style>
@page{size:A4;margin:0}*{box-sizing:border-box}
body{margin:0;padding:10mm ${side}mm;font:9pt/1.3 "DejaVu Sans",Arial,sans-serif;color:#000}
.legend{width:${cols * cell + (cols - 1) * gap}mm;border:0.3mm solid #000;padding:3mm 4mm;margin-bottom:6mm;break-inside:avoid;font-size:8.5pt}
.legend h1{font-size:12pt;margin:0 0 1.5mm}.legend p{margin:0.6mm 0}
.ruler{display:flex;align-items:center;gap:2mm;margin-top:1.5mm}.ruler span{display:block;width:50mm;height:3mm;border:0.3mm solid #000;border-top:none;border-bottom:none;background:linear-gradient(#000,#000) center/100% 0.3mm no-repeat}
.g{display:grid;grid-template-columns:repeat(${cols},${cell}mm);gap:${gap}mm}
.c{width:${cell}mm;border:0.15mm dashed #999;text-align:center;break-inside:avoid;padding:0.5mm 0 1mm}
.c svg{display:block;margin:0 auto}
.c b{display:block;font:700 9.5pt "DejaVu Sans Mono",monospace;margin-top:0.5mm;letter-spacing:0.2mm}
.c i{display:block;font:normal 6.5pt sans-serif;color:#666}
.res{background:#f2f2f2}
</style><body>
<div class="legend"><h1>Пробный лист "${esc(NAME)}": ${rows.length} кодов${PDF_LIMIT ? ', в листе первые ' + use.length : ''}</h1>
<p><b>Печатать в масштабе 100%</b> (не "по размеру страницы"). Проверьте линейкой: полоска ниже ровно 50 мм.</p>
<p>QR ${SIZE} мм по точкам, вместе с белой рамкой ${QUIET} клетки (${quietMm} мм) ${totalMm} мм. Минимум 15 мм по точкам.</p>
<p>Коррекция ошибок ${EC}, чёрный на белом, рамку не обрезать. Серые ячейки: запасные коды. Резать по пунктиру.</p>
<p>Тест: отсканируйте 5 штук с листа тремя разными телефонами, откроется адрес с этим кодом.</p>
<div class="ruler"><span></span>50 мм</div></div>
<div class="g">${cells}</div></body></html>`;
    const { chromium } = (() => { for (const t of [() => require('playwright'), () => require('playwright-core'), () => require(path.join(require('node:child_process').execSync('npm root -g').toString().trim(), 'playwright'))]) { try { return t(); } catch { /* next */ } } throw new Error('Playwright не найден: npm i -g playwright && npx playwright install chromium (или --no-pdf)'); })();
    const browser = await chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load' });
      pdfPath = path.join(OUT, 'print-test.pdf');
      await page.pdf({ path: pdfPath, format: 'A4', printBackground: true, preferCSSPageSize: true });
    } finally { await browser.close(); }
    pages = (fs.readFileSync(pdfPath, 'latin1').match(/\/Type\s*\/Page[^s]/g) || []).length;
  }

  // (d) zip
  let zipPath = null;
  if (!has('no-zip')) {
    const entries = [`${NAME}-printer.csv`, 'ЧИТАЙ-МЕНЯ.txt', ...(pdfPath ? ['print-test.pdf'] : []), ...files]
      .map(f => ({ name: `${NAME}-print-kit/${f}`, data: fs.readFileSync(path.join(OUT, f)) }));
    zipPath = path.join(dir, `${NAME}-print-kit.zip`);
    fs.writeFileSync(zipPath, makeZip(entries));
  }
  const kb = f => f ? (fs.statSync(f).size / 1024 / 1024).toFixed(2) + ' МБ' : '-';
  console.log(`OK: комплект "${NAME}": ${rows.length} кодов, EC ${EC}, рамка ${QUIET}, QR ${SIZE} мм (с рамкой ${totalMm} мм)`);
  console.log(`  CSV: ${path.join(OUT, NAME + '-printer.csv')}\n  SVG: ${files.length} шт в ${path.join(OUT, 'svg')}`);
  if (pdfPath) console.log(`  PDF: ${pdfPath} (${pages} стр., ${kb(pdfPath)})`);
  if (zipPath) console.log(`  ZIP: ${zipPath} (${kb(zipPath)})`);
})().catch(e => { console.error('FAIL: ' + e.message); process.exit(1); });
