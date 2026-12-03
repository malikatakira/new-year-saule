// Regression checks from the tester report: start screen fits phones, a failed /api/me does not wipe progress,
// the prize can be reopened from the map, double taps send one request.
'use strict';
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-ui-'));
process.env.DB_PATH = path.join(tmp, 'u.db'); process.env.ADMIN_TOKEN = 'u';
const { server, db } = require('../server/server');
const { chromium } = require('playwright');
const t = new Date().toISOString(), codes = ['SL-AAAA-AAAA', 'SL-BBBB-BBBB', 'SL-CCCC-CCCC', 'SL-DDDD-DDDD', 'SL-EEEE-EEEE'];
codes.forEach(c => db.prepare('INSERT INTO codes (code,batch,created_at) VALUES (?,?,?)').run(c, 'ui', t));
let bad = 0; const check = (c, m) => { console.log(c ? 'ok' : 'FAIL', m); if (!c) bad++; };
server.listen(0, '127.0.0.1', async () => {
  const base = `http://127.0.0.1:${server.address().port}`, b = await chromium.launch();
  try {
    for (const [w, h] of [[375, 667], [320, 568], [390, 844], [412, 915]]) {
      const p = await (await b.newContext({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true })).newPage();
      await p.goto(base + '/'); await p.waitForSelector('#start:not([hidden])'); await p.waitForTimeout(400);
      const bottom = await p.evaluate(() => Math.round(document.getElementById('go').getBoundingClientRect().bottom));
      check(bottom <= h, `start button inside the screen at ${w}x${h} (bottom ${bottom})`);
    }
    // progress survives a failed /api/me
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 } }); const p = await ctx.newPage();
    await p.goto(base + '/'); await p.waitForSelector('#start:not([hidden])'); await p.click('#go');
    const key1 = await p.evaluate(() => localStorage.getItem('saule_key'));
    await p.route('**/api/me', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server_error"}' }));
    await p.reload(); await p.waitForSelector('#start:not([hidden])'); await p.waitForTimeout(500);
    const key2 = await p.evaluate(() => localStorage.getItem('saule_key'));
    check(key1 && key1 === key2, 'key kept after /api/me 500');
    check((await p.textContent('#go')).includes('Нет связи'), 'offline message with retry shown');
    await p.unroute('**/api/me');
    // prize reopen at 5/5
    const pl = await (await fetch(base + '/api/player', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).json();
    for (const c of codes) await fetch(base + '/api/scan', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: pl.key, code: c }) });
    const p2 = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
    await p2.addInitScript(k => { localStorage.setItem('saule_key', k); localStorage.setItem('saule_started', '1'); }, pl.key);
    await p2.goto(base + '/'); await p2.waitForSelector('#map:not([hidden])'); await p2.waitForTimeout(500);
    await p2.locator('.chest.open').dispatchEvent('click'); await p2.waitForSelector('#final:not([hidden])');
    check(true, 'chest opens the final screen after reload at 5/5');
    await p2.click('#back'); await p2.waitForSelector('#map:not([hidden])');
    // double tap sends one scan
    const p3 = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage(); let n = 0;
    p3.on('request', r => { if (r.url().endsWith('/api/scan')) n++; });
    await p3.route('**/api/scan', async r => { await new Promise(x => setTimeout(x, 600)); r.continue(); });
    await p3.addInitScript(() => localStorage.setItem('saule_started', '1'));
    await p3.goto(base + '/'); await p3.waitForSelector('#map:not([hidden])'); await p3.click('#b-code'); await p3.fill('#f-code', 'SL-ZZZZ-ZZZZ');
    await p3.click('#f-go'); await p3.click('#f-go', { force: true }).catch(() => {}); await p3.waitForTimeout(1500);
    check(n === 1, `double tap sends one scan request (${n})`);
  } catch (e) { console.error('UI REGRESS ERROR', e); bad++; }
  await b.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
  console.log(bad ? `FAILED ${bad}` : 'UI REGRESS OK'); process.exitCode = bad ? 1 : 0;
});
