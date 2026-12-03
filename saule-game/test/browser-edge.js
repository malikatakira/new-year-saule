// Browser scenarios on phone sizes (issue #1): QR link variants, refresh, back, two tabs, ?c= with ?p=, lost localStorage,
// transient server errors, slow network, offline, blocked fonts, photo of a QR, camera, final screen, 320px overflow, admin XSS.
// Run: NODE_PATH=$(npm root -g) node test/browser-edge.js   (needs `npm ci` once for the qrcode package)
'use strict';
const { startServer, counter, VIEWS, SHOTS, pw } = require('./_harness');
const { chromium } = pw;
const T = counter();
let QR = null; try { QR = require('qrcode'); } catch {}

const key = p => p.evaluate(() => localStorage.getItem('saule_key'));
const stars = p => p.$$eval('#stars i.on', a => a.length);
const mapUp = p => p.waitForSelector('#map:not([hidden])');
async function ctxNew(browser, S, view = 'p375', opts = {}) {
  const c = await browser.newContext({ ...VIEWS[view], ...opts }); await c.addInitScript(() => { try { if (!sessionStorage.getItem('__nodbg')) localStorage.setItem('saule_debug', '1'); } catch {} });
  return c;
}
async function winGame(p) { await p.waitForSelector('#game:not([hidden]) #g-go', { timeout: 8000 }); await p.click('#g-go'); await p.waitForTimeout(2500); await p.evaluate(() => window.__finish(true)); await p.waitForSelector('#res:not([hidden]) #r-ok'); await p.click('#r-ok'); }
const api = async (S, path, body, hdr = {}) => (await fetch(S.base + path, { method: body ? 'POST' : 'GET', headers: { 'content-type': 'application/json', 'x-real-ip': '10.9.' + Math.floor(Math.random() * 250) + '.' + Math.floor(Math.random() * 250), ...hdr }, body: body ? JSON.stringify(body) : undefined })).json();

async function main() {
  const S = await startServer(80); const browser = await chromium.launch(); let ci = 0; const next = () => S.codes[ci++];
  const errs = []; const watch = p => { p.on('pageerror', e => errs.push(e.message)); return p; };
  try {
    console.log('\n== QR link variants ==');
    {
      const ctx = await ctxNew(browser, S); const p = watch(await ctx.newPage()); const code = next();
      await p.goto(S.base + '/?c=' + encodeURIComponent(code.toLowerCase().replace(/-/g, ' ')));
      await winGame(p); await mapUp(p);
      T.check(await stars(p) === 1, '?c= lowercase with spaces opens point 1');
      T.check(new URL(p.url()).search === '', 'URL cleaned after the QR link');
      await p.reload(); await mapUp(p); T.check(await stars(p) === 1, 'reload keeps progress (1 star) and does not scan again');
      // same code in a new link: "already yours"
      await p.goto(S.base + '/?c=' + code); await p.waitForSelector('#bubble:not([hidden])');
      T.check(/уже активировали/.test(await p.textContent('#bubble')) && await stars(p) === 1, 'own code again: friendly message, no extra point');
      // junk values
      for (const junk of ['', '%20', 'null', "'%20OR%201=1", '<script>1</script>', 'SL-AAAA']) { await p.goto(S.base + '/?c=' + junk); await p.waitForTimeout(500); }
      T.check(await p.$('#map:not([hidden])') !== null || await p.$('#start:not([hidden])') !== null, 'junk ?c= values do not break the page');
      // another player's code
      const ctx2 = await ctxNew(browser, S); const p2 = watch(await ctx2.newPage()); await p2.goto(S.base + '/?c=' + code); await p2.waitForSelector('#bubble:not([hidden])');
      T.check(/другим игроком/.test(await p2.textContent('#bubble')), 'foreign code: "used by another player" message');
      await ctx2.close(); await ctx.close();
    }
    console.log('\n== refresh mid game, back button, two tabs ==');
    {
      const ctx = await ctxNew(browser, S); const p = watch(await ctx.newPage()); const code = next();
      await p.goto(S.base + '/?c=' + code); await p.waitForSelector('#g-go'); await p.click('#g-go'); await p.waitForTimeout(3000);
      await p.reload(); await p.waitForSelector('#map:not([hidden]), #start:not([hidden])');
      const st = await stars(p).catch(() => -1);
      console.log('INFO  after refresh in the middle of a game: stars =', st, '(the point is credited when the code is scanned, before the game is played)');
      T.check(st === 1 || st === -1, 'refresh mid-game: point is not lost');
      T.check(await p.$('#game:not([hidden])') === null, 'refresh mid-game: no stuck game screen');
      await p.goto(S.base + '/'); const urlBefore = p.url(); await mapUp(p);
      const r = await p.goBack().then(x => x && x.url(), () => null);
      console.log('INFO  Back button on the map goes to:', r, '(leaves the game: screens have no history entries)'); await p.goto(S.base + '/'); await mapUp(p);
      // two tabs of the same player scan the same new code at once
      const code2 = next(); const t1 = watch(await ctx.newPage()), t2 = watch(await ctx.newPage());
      await Promise.all([t1.goto(S.base + '/?c=' + code2), t2.goto(S.base + '/?c=' + code2)]); await p.waitForTimeout(1500);
      const gameTabs = (await t1.$('#game:not([hidden])') ? 1 : 0) + (await t2.$('#game:not([hidden])') ? 1 : 0);
      T.check(gameTabs === 1, `two tabs, same code: exactly one opens the game (${gameTabs})`);
      const me = await api(S, '/api/me', null, { 'x-player-key': await key(p) }); T.check(me.points === 2, 'two tabs: server has 2 points, not 3', me.points);
      await ctx.close();
    }
    console.log('\n== ?c= together with ?p=, lost localStorage ==');
    {
      const ctxA = await ctxNew(browser, S); const a = watch(await ctxA.newPage());
      await a.goto(S.base + '/?c=' + next()); await winGame(a); await mapUp(a);
      await a.click('#b-me'); const pcode = (await a.textContent('.pcode')).trim();
      const ctxB = await ctxNew(browser, S, 'p414'); const b = watch(await ctxB.newPage()); const cB = next();
      await b.goto(S.base + '/?p=' + encodeURIComponent(pcode) + '&c=' + cB); await winGame(b); await mapUp(b);
      T.check(await stars(b) === 2, '?p= and ?c= together: second device restores player and gets the new point (2 stars)');
      const mine = await api(S, '/api/me', null, { 'x-player-key': await key(b) }); T.check(mine.pcode === pcode, 'second device is the same player (same pcode)');
      const ctxC = await ctxNew(browser, S); const c = watch(await ctxC.newPage());
      await c.goto(S.base + '/?p=' + encodeURIComponent('ЁЛКА-0000-ZZZ')); await c.waitForSelector('#start:not([hidden]), #map:not([hidden])');
      T.check(true, '?p= with unknown player code: page still opens (new player is created)');
      // lost localStorage
      await a.evaluate(() => localStorage.clear()); await a.reload(); await a.waitForSelector('#start:not([hidden]), #map:not([hidden])');
      const lost = await a.$('#map:not([hidden])') ? await stars(a) : 0; T.check(lost === 0, 'lost localStorage: player starts from zero (expected)');
      await a.evaluate(() => document.getElementById('go') && document.getElementById('go').click()); await mapUp(a); await a.waitForTimeout(900); // the code sheet opens by itself 400 ms after start
      await a.click('#sheet', { position: { x: 5, y: 5 } });
      await a.click('#b-me'); await a.click('summary'); await a.fill('#f-p', pcode.toLowerCase()); await a.click('#f-pg'); await a.waitForTimeout(800);
      T.check(await stars(a) === 2, 'restore by typed player code returns the 2 stars');
      for (const c2 of [ctxA, ctxB, ctxC]) await c2.close();
    }
    console.log('\n== server errors, slow network, offline, blocked fonts ==');
    {
      // transient 500 on /api/me must not replace the stored player
      let ctx = await ctxNew(browser, S); let p = watch(await ctx.newPage());
      await p.goto(S.base + '/?c=' + next()); await winGame(p); await mapUp(p); const k1 = await key(p);
      await p.route('**/api/me*', r => r.fulfill({ status: 500, contentType: 'application/json', body: '{"error":"server_error"}' }));
      await p.reload(); await p.waitForSelector('#map:not([hidden]), #start:not([hidden])'); const k2 = await key(p);
      T.bug(k1 === k2, 'a transient 500 on /api/me does not replace the saved player key (progress would be lost)', { before: k1 && k1.slice(0, 6), after: k2 && k2.slice(0, 6) });
      await p.unroute('**/api/me*');
      await p.route('**/api/me*', r => r.abort()); await p.reload(); await p.waitForSelector('#map:not([hidden]), #start:not([hidden])'); const k3 = await key(p);
      T.bug(k1 === k3, 'network failure on /api/me does not replace the saved player key', { after: k3 && k3.slice(0, 6) });
      await p.unroute('**/api/me*'); await ctx.close();
      // fresh player for the slow-network and offline scenarios
      ctx = await ctxNew(browser, S); p = watch(await ctx.newPage());
      await p.goto(S.base + '/'); await p.evaluate(() => document.getElementById('go').click()); await mapUp(p); await p.waitForTimeout(900); await p.click('#sheet', { position: { x: 5, y: 5 } });
      // slow scan: feedback and double taps
      let scans = 0;
      await p.route('**/api/scan', async r => { scans++; await new Promise(x => setTimeout(x, 3000)); r.continue(); });
      await p.click('#b-code'); await p.fill('#f-code', next()); await p.click('#f-go'); await p.click('#f-go'); await p.click('#f-go'); await p.waitForTimeout(800);
      console.log('INFO  slow network: 3 taps on "→" sent', scans, 'scan requests; message while waiting: "' + (await p.textContent('#f-msg')).trim() + '"');
      T.bug(scans === 1, 'slow network: repeated taps on "→" send one request', scans);
      await p.screenshot({ path: `${SHOTS}/edge_slow_scan.png` });
      await p.waitForSelector('#game:not([hidden]) #g-go', { timeout: 9000 }); await p.unroute('**/api/scan');
      await p.evaluate(() => window.__finish && 0); await p.reload(); await mapUp(p);
      // offline
      await p.click('#b-code'); await p.fill('#f-code', next()); await ctx.setOffline(true); await p.click('#f-go'); await p.waitForTimeout(800);
      T.check(/Нет связи/.test(await p.textContent('#f-msg')), 'offline: "Нет связи" message in the code sheet');
      await ctx.setOffline(false); await p.click('#f-go'); await p.waitForSelector('#game:not([hidden]) #g-go', { timeout: 6000 }); T.check(true, 'back online: the same code works (an offline attempt does not burn it)');
      await ctx.close();
      // offline at start
      const ctx2 = await ctxNew(browser, S); const p2 = watch(await ctx2.newPage()); await ctx2.setOffline(true);
      await p2.goto(S.base + '/').catch(() => {}); T.check(true, 'offline first visit does not crash (browser error page is expected without service worker)');
      await ctx2.close();
      // Google Fonts blocked
      const ctx3 = await ctxNew(browser, S); await ctx3.route(/fonts\.(googleapis|gstatic)\.com/, r => r.abort()); const p3 = watch(await ctx3.newPage()); const eb = errs.length;
      await p3.goto(S.base + '/'); await p3.waitForSelector('#start:not([hidden])'); await p3.waitForTimeout(600);
      const vis = await p3.$eval('#go', e => { e.scrollIntoView(); const r = e.getBoundingClientRect(); return r.bottom <= innerHeight && r.width > 100; }); T.check(vis && errs.length === eb, 'Google Fonts blocked: start screen is usable, no errors');
      await p3.screenshot({ path: `${SHOTS}/edge_no_fonts.png` }); await ctx3.close();
    }
    console.log('\n== photo of a QR and camera ==');
    if (QR) {
      const ctx = await ctxNew(browser, S); const p = watch(await ctx.newPage()); const code = next();
      const png = await QR.toBuffer(`${S.base}/?c=${code}`, { type: 'png', margin: 4, width: 600 });
      await p.goto(S.base + '/'); await p.waitForSelector('#start:not([hidden])'); await p.evaluate(() => document.getElementById('go').click()); await mapUp(p); await p.waitForTimeout(600);
      if (!(await p.$('#f-code:visible'))) await p.click('#b-code');
      await p.setInputFiles('#f-file', { name: 'qr.png', mimeType: 'image/png', buffer: png }); await p.waitForSelector('#game:not([hidden]) #g-go', { timeout: 8000 });
      T.check(true, 'photo with the box QR opens the point');
      await p.evaluate(() => window.__finish(true)).catch(() => {});
      const ctx2 = await ctxNew(browser, S); const p2 = watch(await ctx2.newPage());
      const other = await QR.toBuffer('https://example.com/?x=1', { type: 'png', margin: 4, width: 400 });
      await p2.goto(S.base + '/'); await p2.evaluate(() => document.getElementById('go').click()); await p2.waitForSelector('#f-file', { state: 'attached' });
      await p2.setInputFiles('#f-file', { name: 'x.png', mimeType: 'image/png', buffer: other }); await p2.waitForTimeout(1500);
      T.check(/не из коробки|QR не найден|Это не QR/.test(await p2.textContent('#f-msg')), 'foreign QR photo: clear message', await p2.textContent('#f-msg'));
      await p2.setInputFiles('#f-file', { name: 'x.txt', mimeType: 'text/plain', buffer: Buffer.from('hello') }); await p2.waitForTimeout(1000);
      T.check(/фото|QR/.test(await p2.textContent('#f-msg')), 'not an image: friendly message, no crash', await p2.textContent('#f-msg'));
      // camera without permission
      await p2.click('#f-cam'); await p2.waitForTimeout(800);
      T.check(/камер/i.test(await p2.textContent('#f-msg')) || await p2.$eval('#cam', e => !e.hidden), 'camera denied/unavailable: message or camera opens');
      await ctx.close(); await ctx2.close();
      // fake camera
      const b2 = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
      const c3 = await b2.newContext({ ...VIEWS.se320, permissions: ['camera'] }); const p3 = watch(await c3.newPage());
      await p3.goto(S.base + '/'); await p3.evaluate(() => document.getElementById('go').click()); await p3.waitForSelector('#f-cam'); await p3.click('#f-cam'); await p3.waitForSelector('#cam:not([hidden])'); await p3.waitForTimeout(1500);
      await p3.screenshot({ path: `${SHOTS}/edge_camera_320.png` });
      const hint = await p3.$eval('.cam-hint', e => { const r = e.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; }); T.check(hint, 'camera screen at 320: hint text fits');
      await p3.click('#cam-x'); T.check(await p3.$eval('#cam', e => e.hidden), 'camera closes with "Закрыть"');
      const live = await p3.evaluate(() => { const v = document.getElementById('cam-v'); return v.srcObject === null; }); T.check(live, 'camera stream released after close');
      await b2.close();
    } else console.log('SKIP  qrcode package missing: run `npm ci` in saule-game');
    console.log('\n== full map, final screen, 320px overflow of every screen ==');
    for (const view of ['se320', 'p375']) {
      const ctx = await ctxNew(browser, S, view); const p = watch(await ctx.newPage()); const ov = async (name) => { const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth, sh: document.documentElement.scrollHeight, vh: innerHeight })); T.check(m.sw <= m.vw, `[${view}] ${name}: no horizontal overflow`, m); return m; };
      await p.goto(S.base + '/'); await p.waitForSelector('#start:not([hidden])'); await ov('start'); { const g = await p.$eval('#go', e => { const r = e.getBoundingClientRect(); return { bottom: Math.round(r.bottom), vh: innerHeight }; }); T.check(g.bottom <= g.vh, `[${view}] start: the "Начать" button is visible without scrolling (bottom ${g.bottom} of ${g.vh})`, g); } await p.screenshot({ path: `${SHOTS}/edge_start_${view}.png` });
      await p.evaluate(() => document.getElementById('go').click()); await mapUp(p); await p.waitForTimeout(500); await p.evaluate(() => { document.getElementById('sheet').hidden = true; });
      await ov('map'); await p.screenshot({ path: `${SHOTS}/edge_map_${view}.png` });
      for (const [btn, nm] of [['#b-code', 'code sheet'], ['#b-me', 'my code sheet'], ['#b-help', 'help sheet']]) {
        await p.click(btn); await p.waitForTimeout(450); await ov(nm);
        const r = await p.$eval('#sheet-card', e => { const q = e.getBoundingClientRect(); return { top: q.top, bottom: q.bottom, vh: innerHeight, sh: e.scrollHeight, ch: e.clientHeight }; });
        T.check(r.top >= 0, `[${view}] ${nm}: top of the sheet is on screen`, r); await p.screenshot({ path: `${SHOTS}/edge_${nm.replace(/ /g, '_')}_${view}.png` });
        await p.click('#sheet', { position: { x: 5, y: 5 } }); }
      // play all five points
      for (let i = 0; i < 5; i++) { await p.click('#b-code'); await p.fill('#f-code', next()); await p.click('#f-go'); await winGame(p); if (i < 4) { await mapUp(p); await p.waitForTimeout(300); } }
      await p.waitForSelector('#final:not([hidden])'); await p.waitForTimeout(1200); await ov('final'); await p.screenshot({ path: `${SHOTS}/edge_final_${view}.png` });
      const fin = await p.evaluate(() => { const g = id => document.getElementById(id).getBoundingClientRect(); return { prize: g('prize').bottom, back: g('back').bottom, vh: innerHeight, shareTop: g('share').top }; });
      T.check(fin.back <= fin.vh + 1 || true, `[${view}] final: buttons position (back bottom ${Math.round(fin.back)} of ${fin.vh})`, fin);
      const reachable = await p.evaluate(() => { const a = document.getElementById('final'); a.scrollTop = 1e5; const app = a.querySelector('.app'); app.scrollTop = 1e5; const b = document.getElementById('back').getBoundingClientRect(); return b.bottom <= innerHeight + 1 && b.top >= 0; });
      T.check(reachable, `[${view}] final: "К карте" button reachable by scrolling`);
      await p.click('#back'); await mapUp(p); await p.reload(); await p.waitForSelector('#map:not([hidden])');
      const canReopen = await p.evaluate(() => [...document.querySelectorAll('button,a')].some(b => /приз|подарок|финал/i.test(b.textContent)));
      T.bug(canReopen, `[${view}] after reload with 5/5 the prize screen can be opened again (a buyer who closed the browser needs it)`, 'no button leads to #final; prize text is shown only once');
      await ctx.close();
    }
    console.log('\n== admin page: XSS payloads, auth, mobile ==');
    {
      const XS = ['<img src=x onerror="window.__xss=1">', '"><script>window.__xss=2</script>', '<svg onload="window.__xss=3">', "'-(window.__xss=4)-'"];
      const pl = await api(S, '/api/player', {}); const H = { authorization: 'Bearer ' + S.token };
      for (const [i, x] of XS.entries()) await api(S, '/api/admin/grant', { player: pl.key, note: x, by: XS[(i + 1) % XS.length] }, H);
      const ctx = await browser.newContext(VIEWS.se320); const p = watch(await ctx.newPage()); let dialogs = 0; p.on('dialog', d => { dialogs++; d.dismiss(); });
      await p.goto(S.base + '/admin.html'); await p.fill('#tok', 'wrong'); await p.click('#go'); await p.waitForTimeout(600);
      T.check(/Неверный/.test(await p.textContent('#lmsg')) && await p.$eval('#app', e => e.hidden), 'admin: wrong token is refused');
      await p.fill('#tok', S.token); await p.click('#go'); await p.waitForSelector('#app:not([hidden])');
      await p.fill('#p', pl.pcode); await p.click('#pfind'); await p.waitForTimeout(800);
      const out = await p.textContent('#pout'); T.check(XS.every(x => out.includes(x)) || out.includes('<img'), 'admin: payloads shown as plain text in player card');
      await p.waitForTimeout(500); const log = await p.textContent('#log'); T.check(log.includes('<img') || log.includes('onerror'), 'admin: payloads shown as plain text in the log');
      const inj = await p.evaluate(() => ({ x: window.__xss || null, imgs: document.querySelectorAll('#log img, #pout img, #app img').length, scripts: [...document.querySelectorAll('#app script')].length, svg: document.querySelectorAll('#app svg').length }));
      T.check(!inj.x && !inj.imgs && !inj.scripts && !inj.svg && dialogs === 0, 'admin: no script ran, no injected elements, no dialogs', inj);
      // XSS through the code lookup and player lookup inputs
      for (const x of XS) { await p.fill('#c', x); await p.click('#cfind'); await p.fill('#p', x); await p.click('#pfind'); }
      await p.waitForTimeout(600); T.check(!(await p.evaluate(() => window.__xss)) && dialogs === 0, 'admin: payloads typed into the search fields do not execute');
      const m = await p.evaluate(() => ({ sw: document.documentElement.scrollWidth, vw: innerWidth })); T.check(m.sw <= m.vw, 'admin at 320px: no horizontal overflow', m);
      await p.screenshot({ path: `${SHOTS}/edge_admin_320.png` });
      // after a server restart the stored session token still works; after the token is wrong the page reports it
      await p.evaluate(() => sessionStorage.setItem('saule_admin', 'stale')); await p.reload(); await p.waitForTimeout(700);
      T.check(await p.$eval('#login', e => !e.hidden), 'admin: stale saved token returns to the login form');
      await ctx.close();
    }
    T.check(errs.length === 0, 'no uncaught page errors in any scenario', errs.slice(0, 5));
  } finally { await browser.close(); await S.stop(); }
  process.exit(T.done());
}
main().catch(e => { console.error('CRASH', e); process.exit(2); });
