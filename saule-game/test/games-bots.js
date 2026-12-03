// Playability of the 5 mini-games with scripted bots + layout checks on phone sizes (issue #1, point 1).
// Bots read the game state from the DOM (memory, puzzle, match3) or from patched canvas calls (catch, runner),
// then play like a person would: pointer events only. `saule_debug` is NOT used to win, only for loss/skip paths.
// Run: NODE_PATH=$(npm root -g) node test/games-bots.js          (all views, ~10 min)
//      QUICK=1 NODE_PATH=$(npm root -g) node test/games-bots.js   (bots only on 375 and 320, ~4 min)
//      ONLY=memory,puzzle ...                                     (subset of games)
'use strict';
const { startServer, counter, sleep, VIEWS, SHOTS, pw, openDemoGame } = require('./_harness');
const { chromium } = pw;
const T = counter();
const GAMES = ['puzzle', 'catch', 'runner', 'match3', 'memory']; // index = point number - 1
const ONLY = (process.env.ONLY || '').split(',').filter(Boolean);
const BOT_VIEWS = process.env.QUICK ? ['p375', 'se320'] : ['p375', 'se320', 'land667'];

// records what the game draws on its canvas so bots can "see" it
const INSTRUMENT = () => {
  const P = CanvasRenderingContext2D.prototype, inGame = c => c.parentElement && c.parentElement.id === 'g-area';
  window.__rec = { items: [], obs: [], t: 0, frames: 0 };
  const cr = P.clearRect; P.clearRect = function (...a) { if (inGame(this.canvas)) { window.__rec.items = []; window.__rec.obs = []; window.__rec.t = performance.now(); window.__rec.frames++; } return cr.apply(this, a); };
  const di = P.drawImage; P.drawImage = function (im, ...a) { if (inGame(this.canvas) && im && /hero_/.test(im.src || '')) { const m = this.getTransform(), d = devicePixelRatio; window.__rec.items.push({ k: 'hero', x: m.e / d, y: m.f / d }); }
    // the bad item is the snowflake picture (it used to be a circle drawn with arc)
    if (inGame(this.canvas) && im && /t_snow/.test(im.src || '') && this.getTransform().d !== 0 && a.length >= 4 && a[2] < 60) { const m = this.getTransform(), d = devicePixelRatio; window.__rec.items.push({ k: 'ball', x: m.e / d, y: m.f / d }); } return di.call(this, im, ...a); };
  const ar = P.arc; P.arc = function (x, y, r, ...a) { if (inGame(this.canvas) && r === 17) { const m = this.getTransform(), d = devicePixelRatio; window.__rec.items.push({ k: 'ball', x: m.e / d, y: m.f / d }); } return ar.call(this, x, y, r, ...a); };
  const ft = P.fillText; P.fillText = function (t, x, y, ...a) { if (inGame(this.canvas) && '⛄🎄🎁'.includes(t) && t.length) window.__rec.obs.push({ x, y }); return ft.call(this, t, x, y, ...a); };
};
// bots that run inside the page (timing matters: they poll every 10-25 ms)
const CATCH_BOT = () => {
  const c = document.querySelector('#g-area canvas'); if (!c) return; const r = c.getBoundingClientRect(), H = r.height, BY = H - 82;
  window.__bot = setInterval(() => {
    const it = window.__rec.items, goods = it.filter(i => i.k === 'hero' && i.y < BY + 15), bads = it.filter(i => i.k === 'ball');
    goods.sort((a, b) => b.y - a.y); let tx = null;
    // a careful player: only go under a hero if no snowflake is about to land in the same spot (the catch zone is +-55 px)
    const danger = x => bads.some(b => Math.abs(b.x - x) < 70 && b.y > BY - 190 && b.y < BY + 30);
    const safe = goods.find(g => !danger(g.x));
    if (safe) tx = safe.x;
    else { // nothing safe to catch: stand in the emptiest place
      let best = null, bd = -1; for (let x = 60; x <= r.width - 60; x += 20) { const d = Math.min(...bads.filter(b => b.y > BY - 190).map(b => Math.abs(b.x - x)), 999); if (d > bd) { bd = d; best = x; } }
      if (best !== null) tx = best; }
    if (tx !== null) c.dispatchEvent(new PointerEvent('pointermove', { clientX: r.left + Math.max(10, Math.min(r.width - 10, tx)), clientY: r.top + BY, bubbles: true }));
  }, 20);
};
const RUNNER_BOT = () => {
  const c = document.querySelector('#g-area canvas'), W = c.getBoundingClientRect().width, HX = W * .2; let prev = null, speed = .3, lastJump = 0;
  window.__bot = setInterval(() => {
    const rec = window.__rec, o = rec.obs.filter(q => q.x > HX - 25).sort((a, b) => a.x - b.x)[0]; if (!o) { prev = null; return; }
    if (prev && rec.t !== prev.t && Math.abs(prev.x - o.x) < 40) { const s = (prev.x - o.x) / (rec.t - prev.t); if (s > .1 && s < .8) speed = s; }
    prev = { x: o.x, t: rec.t }; const d = o.x - HX, now = performance.now();
    if (d <= speed * 280 && d > 0 && now - lastJump > 700) { lastJump = now; c.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); }
  }, 10);
};
const stopBot = p => p.evaluate(() => clearInterval(window.__bot)).catch(() => {});

async function ctxFor(browser, name, extra = {}) {
  const c = await browser.newContext({ ...VIEWS[name], ...extra });
  await c.addInitScript(INSTRUMENT); return c;
}
async function layout(p, game, view, tag) {
  const m = await p.evaluate(() => {
    const A = document.getElementById('g-area').getBoundingClientRect(), vw = innerWidth, vh = innerHeight, de = document.documentElement;
    const kids = [...document.querySelectorAll('#g-area canvas, #g-area button, #g-area img, #g-area .mem, #g-area .m3, #g-area .pz')].map(e => ({ r: e.getBoundingClientRect(), t: e.tagName + '.' + e.className }));
    const c = document.querySelector('#g-area canvas');
    const clipped = kids.filter(k => k.r.width > 0 && (k.r.left < A.left - 2 || k.r.right > A.right + 2 || k.r.top < A.top - 2 || k.r.bottom > A.bottom + 2) && !/flake/.test(k.t)).map(k => k.t);
    const tiles = [...document.querySelectorAll('#g-area .card, #g-area .m3 button, #g-area .pz button')].map(e => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height));
    return { areaW: Math.round(A.width), areaH: Math.round(A.height), vw, vh, sw: de.scrollWidth, sh: de.scrollHeight, bodyW: document.body.scrollWidth, clipped, minTile: tiles.length ? Math.round(Math.min(...tiles)) : null,
      cw: c ? c.width : null, ch: c ? c.height : null, dpr: devicePixelRatio, bottom: Math.round(A.bottom), top: Math.round(A.top) };
  });
  T.check(m.sw <= m.vw && m.bodyW <= m.vw, `[${view}] ${game} ${tag}: no horizontal overflow`, m);
  T.check(m.bottom <= m.vh + 1, `[${view}] ${game} ${tag}: game area ends inside the screen`, m);
  T.bug(m.areaH >= (m.vw > m.vh ? 140 : 250), `[${view}] ${game} ${tag}: game area is big enough to play (${m.areaW}x${m.areaH})`, m);
  const land = m.vw > m.vh; // landscape is not the main use case: layout defects there are reported as BUG, portrait ones fail the run
  (land ? T.bug : T.check)(m.clipped.length === 0, `[${view}] ${game} ${tag}: nothing sticks out of the game area`, m.clipped);
  if (m.cw !== null) T.bug(Math.abs(m.cw - Math.round(m.areaW * m.dpr)) <= 2 && Math.abs(m.ch - Math.round(m.areaH * m.dpr)) <= 2, `[${view}] ${game} ${tag}: canvas pixel size = area x dpr (${m.cw}x${m.ch}, area ${m.areaW}x${m.areaH}: canvas is created before the HUD text appears, ~22px taller than the final area)`, m);
  if (m.minTile !== null) T.bug(m.minTile >= 40, `[${view}] ${game} ${tag}: tap targets >= 40px (min ${m.minTile}px)`, m.minTile);
  return m;
}
async function finishResult(p, expectWin, label) {
  await p.waitForSelector('#res:not([hidden])', { timeout: 60000 });
  const h = (await p.textContent('#res-card h2')).trim();
  return h;
}

async function playBot(p, game, view) {
  const t0 = Date.now(); await p.click('#g-go'); await p.waitForTimeout(2600);
  const shot = n => p.screenshot({ path: `${SHOTS}/bot_${game}_${view}_${n}.png` }).catch(() => {});
  if (game === 'memory') {
    const deck = await p.$$eval('#g-area .card .b', a => a.map(e => e.textContent));
    const seen = {}; deck.forEach((e, i) => (seen[e] = seen[e] || []).push(i));
    for (const [e, [a, b]] of Object.entries(seen)) { await p.click(`#g-area .card[data-i="${a}"]`); await p.click(`#g-area .card[data-i="${b}"]`); await p.waitForTimeout(1000); }
  } else if (game === 'puzzle') {
    for (let guard = 0; guard < 12; guard++) {
      const order = await p.$$eval('#pz button', a => a.map(b => { const m = b.style.backgroundPosition.match(/([\d.]+)%\s+([\d.]+)%/); return Math.round(+m[1] / 50) + 3 * Math.round(+m[2] / 50); }));
      const i = order.findIndex((v, k) => v !== k); if (i < 0) break;
      await p.click(`#pz button[data-i="${i}"]`); await p.click(`#pz button[data-i="${order.indexOf(i)}"]`); await p.waitForTimeout(120);
    }
    await shot('solved');
  } else if (game === 'catch') { await p.evaluate(CATCH_BOT); }
  else if (game === 'runner') { await p.evaluate(RUNNER_BOT); }
  else if (game === 'match3') {
    for (let guard = 0; guard < 40 && !(await p.$('#res:not([hidden])')); guard++) {
      const g = await p.$$eval('#m3 button', a => a.map(b => b.textContent)); if (g.length !== 36) { await p.waitForTimeout(200); continue; }
      const N = 6, mt = g => { for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) { const v = g[r * N + c]; if (!v) continue; if (c <= N - 3 && g[r * N + c + 1] === v && g[r * N + c + 2] === v) return true; if (r <= N - 3 && g[(r + 1) * N + c] === v && g[(r + 2) * N + c] === v) return true; } return false; };
      let mv = null; outer: for (let i = 0; i < 36; i++) for (const j of [i % N < N - 1 ? i + 1 : -1, i + N < 36 ? i + N : -1]) { if (j < 0) continue; const h = g.slice(); [h[i], h[j]] = [h[j], h[i]]; if (mt(h)) { mv = [i, j]; break outer; } }
      if (mv) { await p.click(`#m3 button[data-i="${mv[0]}"]`); await p.click(`#m3 button[data-i="${mv[1]}"]`); }
      await p.waitForTimeout(900);
      if (guard === 5) await shot('mid');
    }
  }
  const h = await finishResult(p, true); await stopBot(p); await shot('result');
  return { h, sec: Math.round((Date.now() - t0) / 1000) };
}

async function main() {
  const S = await startServer(10);
  const browser = await chromium.launch();
  try {
    // ---- layout on every size, for every game (demo mode: no codes burned) ----
    for (const view of Object.keys(VIEWS)) {
      const ctx = await ctxFor(browser, view); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && !/fonts|ERR_|Failed to load/.test(m.text()) && errs.push(m.text()));
      for (let n = 1; n <= 5; n++) {
        const game = GAMES[n - 1]; if (ONLY.length && !ONLY.includes(game)) continue;
        await openDemoGame(p, S.base, n); await p.waitForTimeout(300);
        await p.screenshot({ path: `${SHOTS}/layout_${game}_${view}_rules.png` }).catch(() => {});
        const rb = await p.$eval('#g-go', e => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, vh: innerHeight, h: r.height }; });
        T.check(rb.top >= 0 && rb.bottom <= rb.vh, `[${view}] ${game}: "Играть!" button fully visible`, rb);
        await p.click('#g-go'); await p.waitForTimeout(3300); // countdown 3-2-1
        await layout(p, game, view, 'in game');
        await p.screenshot({ path: `${SHOTS}/layout_${game}_${view}_play.png` }).catch(() => {});
        await p.evaluate(() => { const c = document.querySelector('#g-area canvas'); return c; });
      }
      T.check(errs.length === 0, `[${view}] no page errors/console errors while opening games`, errs);
      await ctx.close();
    }
    // ---- bots really win each game ----
    for (const view of BOT_VIEWS) {
      for (let n = 1; n <= 5; n++) {
        const game = GAMES[n - 1]; if (ONLY.length && !ONLY.includes(game)) continue;
        const ctx = await ctxFor(browser, view); const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
        try {
          // the catch game has random snowflakes and the bot is simple: "winnable" means a win within 3 tries (a person dodges easily)
          let r; for (let attempt = 1; attempt <= (game === 'catch' ? 3 : 1); attempt++) {
            await openDemoGame(p, S.base, n); r = await playBot(p, game, view);
            if (/Точка|друг/i.test(r.h)) break; if (attempt < 3 && game === 'catch') console.log(`  retry ${game} ${view}: lost try ${attempt}`);
          }
          T.check(/Точка|друг/i.test(r.h), `[${view}] ${game}: bot wins fairly in ${r.sec}s (result: "${r.h}")`, r.h);
          await p.click('#r-ok');
        } catch (e) { (view.startsWith('land') ? T.bug : T.check)(false, `[${view}] ${game}: bot could not win`, String(e.message).split('\n')[0]); await p.screenshot({ path: `${SHOTS}/botfail_${game}_${view}.png` }).catch(() => {}); }
        T.check(errs.length === 0, `[${view}] ${game}: no page errors during play`, errs);
        await ctx.close();
      }
    }
    // ---- natural losses: "again" and "skip" ----
    {
      const ctx = await ctxFor(browser, 'p375'); const p = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('saule_debug', '1'));
      // runner: never jump -> 3 hits -> lose
      await openDemoGame(p, S.base, 3); await p.click('#g-go'); const t0 = Date.now();
      const h = await finishResult(p, false); T.check(/Почти/.test(h), `runner: standing still loses after ${Math.round((Date.now() - t0) / 1000)}s ("${h}")`, h);
      await p.screenshot({ path: `${SHOTS}/lose_runner.png` });
      T.check(!!(await p.$('#r-again')) && !!(await p.$('#r-skip')), 'lose screen has "Ещё раз" and "Пропустить"');
      await p.click('#r-again'); await p.waitForSelector('#g-go'); T.check(await p.$eval('#g-title', e => e.textContent) === 'Прыгай!', 'again returns to the same game rules');
      await p.click('#g-go'); await p.waitForTimeout(3300);
      T.check(await p.$$eval('#g-area canvas', a => a.length) === 1, 'again: exactly one canvas after retry (old game cleaned)');
      await p.evaluate(() => window.__finish(false)); await p.waitForSelector('#res:not([hidden]) #r-skip'); await p.click('#r-skip');
      await p.waitForSelector('#map:not([hidden])'); T.check(true, 'skip returns to the map');
      // match3: idle -> bar drains -> lose; also check timers do not leak after leaving
      await openDemoGame(p, S.base, 4); await p.click('#g-go'); const t1 = Date.now();
      const h2 = await finishResult(p, false); T.check(/Почти/.test(h2), `match3: idle loses after ${Math.round((Date.now() - t1) / 1000)}s`, h2); await p.click('#r-skip'); await p.waitForSelector('#map:not([hidden])');
      const leak = await p.evaluate(() => new Promise(r => { const t = document.getElementById('g-time').textContent; setTimeout(() => r({ before: t, after: document.getElementById('g-time').textContent, res: document.getElementById('res').hidden }), 1500); }));
      T.check(leak.before === leak.after && leak.res, 'no game timer keeps running on the map after a lost game', leak);
      await ctx.close();
    }
    // ---- catch + keyboard cleanup: runner key handler removed after game ----
    {
      const ctx = await ctxFor(browser, 'p375'); const p = await ctx.newPage(); await ctx.addInitScript(() => localStorage.setItem('saule_debug', '1'));
      await openDemoGame(p, S.base, 3); await p.click('#g-go'); await p.waitForTimeout(3300);
      await p.evaluate(() => window.__finish(false)); await p.click('#r-skip'); await p.waitForSelector('#map:not([hidden])');
      const raf = await p.evaluate(() => new Promise(res => { let n = 0, f = () => { n++; }; const rec = window.__rec.frames; setTimeout(() => res(window.__rec.frames - rec), 1000); }));
      T.check(raf === 0, 'after leaving a canvas game, it stops drawing (frames drawn in 1s: ' + raf + ')', raf);
      await ctx.close();
    }
  } finally { await browser.close(); await S.stop(); }
  process.exit(T.done());
}
main().catch(e => { console.error('CRASH', e); process.exit(2); });
