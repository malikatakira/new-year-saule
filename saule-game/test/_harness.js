// Shared helpers for the browser tests: temp server (child process) + seeded codes + page helpers.
'use strict';
const { spawn } = require('node:child_process');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openDb } = require('../server/db');
const SHOTS = process.env.SHOTS || path.join(os.tmpdir(), 'saule-shots');
fs.mkdirSync(SHOTS, { recursive: true });
const pw = require('playwright');

async function startServer(nCodes = 60, env = {}) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-br-'));
  const DB = path.join(tmp, 't.db'), port = 21000 + Math.floor(Math.random() * 20000), token = 'br-token';
  const db = openDb(DB), t = new Date().toISOString();
  const L = 'ABCDEFGHJKMNPQRSTUVWXYZ';
  const codes = Array.from({ length: nCodes }, (_, i) => 'SL-' + L[i % 23] + L[(i * 7 + 3) % 23] + 'QQ' + '-' + L[(i * 5 + 1) % 23] + String(1000 + i));
  codes.forEach(c => db.prepare('INSERT INTO codes (code,batch,created_at) VALUES (?,?,?)').run(c, 'br', t)); db.close();
  const mk = () => spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], { env: { ...process.env, PORT: String(port), DB_PATH: DB, ADMIN_TOKEN: token, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  let child = mk();
  await new Promise((res, rej) => { child.stdout.on('data', d => String(d).includes('Saule game on') && res()); child.on('exit', c => rej(new Error('server exit ' + c))); setTimeout(() => rej(new Error('timeout')), 8000); });
  return { base: `http://127.0.0.1:${port}`, port, token, codes, DB,
    async restart() { child.removeAllListeners('exit'); await new Promise(r => { child.once('exit', r); child.kill('SIGKILL'); }); child = mk(); await new Promise(r => child.stdout.on('data', d => String(d).includes('Saule game on') && r())); },
    async stop() { child.removeAllListeners('exit'); child.kill(); fs.rmSync(tmp, { recursive: true, force: true }); },
    db: () => openDb(DB) };
}
function counter() {
  const r = { pass: 0, fail: 0, nbug: 0, lines: [] };
  const out = (k, m, x) => { r.lines.push(k + ' ' + m); console.log(k.padEnd(5), m, x !== undefined ? JSON.stringify(x) : ''); };
  r.check = (c, m, x) => { c ? (r.pass++, out('PASS', m)) : (r.fail++, out('FAIL', m, x)); return c; };
  r.bug = (c, m, x) => { c ? (r.pass++, out('PASS', m)) : (r.nbug++, out('BUG', m, x)); return c; };
  r.done = () => { console.log(`\nRESULT pass=${r.pass} fail=${r.fail} known-bugs=${r.nbug}`); return r.fail ? 1 : 0; };
  return r;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
const VIEWS = {
  se320: { viewport: { width: 320, height: 568 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  p375: { viewport: { width: 375, height: 667 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  p414: { viewport: { width: 414, height: 896 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  land667: { viewport: { width: 667, height: 375 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  land568: { viewport: { width: 568, height: 320 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
// open game n (1..5) in demo mode via Help -> demo buttons (no server needed, no code burned)
async function openDemoGame(p, base, n) {
  await p.goto(base + '/?demo'); await p.waitForSelector('#start:not([hidden]), #map:not([hidden])');
  if (await p.$('#start:not([hidden])')) { await p.evaluate(() => document.getElementById('go').click()); await p.waitForTimeout(500); await p.evaluate(() => { document.getElementById('sheet').hidden = true; }); }
  await p.click('#b-help'); await p.click(`.demo-g button[data-g="${n}"]`);
  await p.waitForSelector('#game:not([hidden]) #g-go');
}
module.exports = { startServer, counter, sleep, VIEWS, SHOTS, pw, openDemoGame };
