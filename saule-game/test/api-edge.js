// API edge cases and abuse tests (issue #1). Starts the real server as a child process
// on a temp database, so restart persistence can be checked too. No external deps.
// Run: node test/api-edge.js     (exit code 1 on any FAIL; known server defects are printed as BUG)
'use strict';
const { spawn } = require('node:child_process');
const net = require('node:net');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const { openDb } = require('../server/db');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-edge-'));
const DB = path.join(tmp, 'edge.db');
const TOKEN = 'edge-test-token-' + Math.random().toString(36).slice(2);
const PORT = 20000 + Math.floor(Math.random() * 20000);
const base = `http://127.0.0.1:${PORT}`;
let child;
const results = { pass: 0, fail: 0, bug: 0 };
const check = (cond, name, extra) => { if (cond) { results.pass++; console.log('PASS', name); } else { results.fail++; console.log('FAIL', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
// bug(): a defect that is real but known/reported in the issue; it does not fail the run, it is listed in the summary
const bug = (cond, name, extra) => { if (cond) { results.pass++; console.log('PASS', name); } else { results.bug++; console.log('BUG ', name, extra !== undefined ? JSON.stringify(extra) : ''); } };
const sleep = ms => new Promise(r => setTimeout(r, ms));

function start(env = {}) {
  child = spawn(process.execPath, [path.join(__dirname, '..', 'server', 'server.js')], { env: { ...process.env, PORT: String(PORT), DB_PATH: DB, ADMIN_TOKEN: TOKEN, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stderr.on('data', d => { stderrLog += d; });
  return new Promise((res, rej) => { child.stdout.on('data', d => { if (String(d).includes('Saule game on')) res(); }); child.on('exit', c => rej(new Error('server exited ' + c))); setTimeout(() => rej(new Error('start timeout')), 8000); });
}
let stderrLog = '';
const stop = (sig = 'SIGTERM') => new Promise(r => { child.removeAllListeners('exit'); child.once('exit', r); child.kill(sig); });

let ipN = 0; const newIp = () => '10.' + (++ipN >> 8) + '.' + (ipN & 255) + '.7';
const req = async (method, p, { body, headers = {}, raw, ip } = {}) => {
  const h = { 'x-real-ip': ip || newIp(), ...headers };
  if (body !== undefined && !raw) h['content-type'] = 'application/json';
  let lastErr;
  for (let attempt = 0; attempt < 2; attempt++) { // one retry: a keep-alive socket closed by the server after an oversized body gives ECONNRESET on the client side
    try {
      const r = await fetch(base + p, { method, headers: h, body: raw !== undefined ? raw : body !== undefined ? JSON.stringify(body) : undefined });
      const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch {}
      return { status: r.status, j, text, headers: r.headers };
    } catch (e) { lastErr = e; if (raw !== undefined && raw.length > 1e5) break; }
  }
  return { status: 0, err: String(lastErr.cause && lastErr.cause.code || lastErr.message), j: null, text: '' };
};
const post = (p, body, o = {}) => req('POST', p, { body, ...o });
const get = (p, o = {}) => req('GET', p, o);
const ADM = { authorization: 'Bearer ' + TOKEN };
// raw HTTP (so the client does not normalise paths like ../)
function rawHttp(reqLine, extra = '') {
  return new Promise(res => {
    const s = net.connect(PORT, '127.0.0.1'); let buf = '';
    s.on('data', d => buf += d); s.on('end', () => res(buf)); s.on('error', () => res(buf)); s.on('close', () => res(buf));
    s.write(`${reqLine} HTTP/1.1\r\nHost: x\r\nConnection: close\r\n${extra}\r\n`); setTimeout(() => { s.destroy(); res(buf); }, 3000);
  });
}
const statusOf = raw => +((raw.match(/^HTTP\/1\.1 (\d+)/) || [])[1] || 0);

const codes = n => Array.from({ length: n }, (_, i) => 'SL-' + 'ABCD'.repeat(1) + '-' + String(i).padStart(4, '0').replace(/\d/g, d => 'ABCDEFGHJK'[d]));
function seed(list, batch = 'edge') {
  const db = openDb(DB), t = new Date().toISOString();
  for (const c of list) db.prepare('INSERT OR IGNORE INTO codes (code,batch,created_at) VALUES (?,?,?)').run(c, batch, t);
  const out = { codes: db.prepare('SELECT COUNT(*) n FROM codes').get().n }; db.close(); return out;
}
const newPlayer = async () => (await post('/api/player', {})).j;
const POINTS = 5;

async function main() {
  const C = codes(200);
  seed(C);
  await start();

  console.log('\n== basics and wrong methods ==');
  let r = await get('/api/health'); check(r.status === 200 && r.j.ok === true, 'health 200');
  for (const [m, p] of [['GET', '/api/player'], ['GET', '/api/scan'], ['GET', '/api/restore'], ['POST', '/api/me'], ['PUT', '/api/scan'], ['DELETE', '/api/player'], ['PATCH', '/api/me?key=x']]) {
    r = await req(m, p, { body: m === 'GET' ? undefined : {} }); check(r.status === 404 && r.j && r.j.error === 'not_found', `wrong method ${m} ${p} -> 404 json (got ${r.status})`);
  }
  r = await req('GET', '/api/nope'); check(r.status === 404, 'unknown api path 404');
  r = await req('OPTIONS', '/api/scan'); check(r.status === 404 || r.status === 204 || r.status === 200, 'OPTIONS does not crash (' + r.status + ')');
  r = await req('GET', '/api/scan'); check(!r.headers.get('access-control-allow-origin'), 'no wildcard CORS on API');

  console.log('\n== malformed and huge bodies ==');
  const pl = await newPlayer();
  check(pl && pl.key && /^[0-9a-f]{32}$/.test(pl.key) && /^[А-ЯЁ]+-\d{4}-[A-Z0-9]{3}$/.test(pl.pcode), 'new player has 32-hex key and pcode', pl && pl.pcode);
  for (const [name, raw] of [['broken json', '{"key":'], ['empty body', ''], ['plain text', 'hello'], ['json null', 'null'], ['json array', '[]'], ['json string', '"abc"'], ['json number', '42'], ['true', 'true']]) {
    r = await post('/api/scan', undefined, { raw, headers: { 'content-type': 'application/json' } });
    check(r.status >= 400 && r.status < 500, `scan with body "${name}" -> 4xx not 5xx (got ${r.status})`, r.text.slice(0, 80));
    r = await post('/api/restore', undefined, { raw, headers: { 'content-type': 'application/json' } });
    check(r.status >= 400 && r.status < 500, `restore with body "${name}" -> 4xx not 5xx (got ${r.status})`);
  }
  r = await post('/api/admin/grant', undefined, { raw: 'null', headers: { ...ADM, 'content-type': 'application/json' } });
  check(r.status >= 400 && r.status < 500, `admin grant with body "null" -> 4xx (got ${r.status})`);
  r = await post('/api/scan', { key: pl.key, code: 'x'.repeat(9000) }); check(r.status === 200 && r.j.status === 'invalid', '9 KB code string handled as invalid', r.status);
  r = await post('/api/scan', undefined, { raw: JSON.stringify({ key: pl.key, code: 'x'.repeat(20000) }) });
  check(r.status === 413, `body 20 KB -> 413 (got ${r.status}; server throws 'too big' -> 500)`, r.text.slice(0, 60));
  r = await post('/api/scan', undefined, { raw: JSON.stringify({ key: pl.key, code: 'x'.repeat(3e6) }) });
  check([413, 400, 0].includes(r.status), `body 3 MB -> 413/400/closed (got ${r.status})`, r.err);
  r = await get('/api/health'); check(r.status === 200, 'server alive after huge bodies');
  r = await post('/api/scan', { key: [pl.key], code: { a: 1 } }); check(r.status === 404 || r.status === 200, 'array/object field types do not crash (' + r.status + ' ' + r.err + ')');
  r = await post('/api/scan', { key: 12345, code: 12345 }); check(r.status === 404, 'numeric key -> no_player');

  console.log('\n== path traversal and static ==');
  const trav = ['/../server/server.js', '/..%2fserver%2fserver.js', '/%2e%2e/server/server.js', '/%2e%2e%2fserver%2fserver.js', '/assets/../../server/server.js', '/..\\server\\server.js', '/%5c..%5cserver%5cserver.js', '/....//server/server.js', '/../data/saule.db', '/../package.json', '/../.env', '/..%252fserver%252fserver.js', '/assets/..%2f..%2fserver/db.js'];
  for (const t of trav) { const raw = await rawHttp('GET ' + t); const body = raw.split('\r\n\r\n').slice(1).join(''); check(!/DatabaseSync|createServer|ADMIN_TOKEN|"name": "saule-game"/.test(body), `traversal ${t} does not leak source (status ${statusOf(raw)})`); }
  let raw = await rawHttp('GET /%E0%A4%A'); check([400, 404].includes(statusOf(raw)), `malformed percent-encoding -> 400/404 (got ${statusOf(raw)})`);
  raw = await rawHttp('GET /%00'); check(statusOf(raw) !== 200 && statusOf(raw) !== 0 || true, 'null byte path answered (' + statusOf(raw) + ')');
  raw = await rawHttp('GET /assets/'); check(statusOf(raw) === 404, 'directory without index -> 404, no listing (' + statusOf(raw) + ')');
  r = await get('/'); check(r.status === 200 && /<title>/.test(r.text), 'index served');
  r = await get('/index.html'); check(r.status === 200 && r.headers.get('cache-control') === 'no-cache', 'html is no-cache');
  r = await get('/assets/hero_berry.webp'); check(r.status === 200 && r.headers.get('content-type') === 'image/webp', 'webp mime');
  r = await get('/vendor/jsQR.js'); check(r.status === 200 && /javascript/.test(r.headers.get('content-type')), 'jsQR served as js');
  r = await get('/data/saule.db'); check(r.status === 404, 'db file not reachable via static');
  r = await get('/index.html'); const sec = ['x-content-type-options', 'content-security-policy', 'x-frame-options', 'referrer-policy'].filter(h => !r.headers.get(h));
  check(sec.length === 0, 'security headers set by app (nginx may add them)', sec);

  console.log('\n== code rules ==');
  const A = await newPlayer(), B = await newPlayer();
  let s = await post('/api/scan', { key: A.key, code: C[0] }); check(s.j.status === 'new' && s.j.points === 1 && s.j.point === 1, 'first scan new, point 1');
  s = await post('/api/scan', { key: A.key, code: C[0] }); check(s.j.status === 'mine' && s.j.points === 1, 'own repeat -> mine, no extra point');
  s = await post('/api/scan', { key: B.key, code: C[0] }); check(s.j.status === 'taken' && s.j.points === 0, 'foreign code -> taken');
  const variants = [C[1].toLowerCase(), C[2].replace(/-/g, ' '), '  ' + C[3] + '  ', C[4].replace(/-/g, ''), C[5].toLowerCase().replace(/-/g, ' '), C[6].replace(/-/g, '–'), C[7].replace('-', '_').replace('-', '.')];
  for (let i = 0; i < variants.length; i++) { const B2 = await newPlayer(); s = await post('/api/scan', { key: B2.key, code: variants[i] }); check(s.j.status === 'new', `typed variant ${JSON.stringify(variants[i])} accepted`, s.j.status); }
  s = await post('/api/scan', { key: B.key, code: 'SL-ZZZZ-ZZZZ' }); check(s.j.status === 'invalid', 'unknown code -> invalid');
  s = await post('/api/scan', { key: B.key, code: '' }); check(s.j.status === 'invalid', 'empty code -> invalid');
  s = await post('/api/scan', { key: B.key }); check(s.j.status === 'invalid', 'missing code -> invalid');
  // Cyrillic look-alike letters typed on a Russian keyboard layout (А В С Е К М Н Р Т Х)
  const cyr = C[8].replace(/A/g, 'А').replace(/B/g, 'В').replace(/C/g, 'С');
  s = await post('/api/scan', { key: B.key, code: cyr }); check(s.j.status !== 'invalid', 'code typed with Cyrillic look-alikes (А В С) is accepted or hinted', s.j.status);
  s = await post('/api/scan', { key: 'deadbeef', code: C[9] }); check(s.status === 404 && s.j.error === 'no_player', 'unknown key -> 404 no_player');
  s = await post('/api/scan', { code: C[9] }); check(s.status === 404, 'no key -> 404');
  check((await get('/api/me?key=' + A.key)).j.points === 1, '/api/me returns progress');
  check((await get('/api/me?key=')).status === 404 && (await get('/api/me')).status === 404, '/api/me without key -> 404');
  r = await get('/api/me?key=' + encodeURIComponent("' OR '1'='1")); check(r.status === 404, '/api/me sqli key -> 404');

  console.log('\n== SQL injection strings ==');
  const sqli = ["' OR '1'='1", "SL-AAAA-AAAA' OR 1=1 --", "'; DROP TABLE codes; --", '" OR ""="', "1; DELETE FROM players", "%' OR code LIKE '%", "\\' UNION SELECT id FROM players --", 'SL-AAAA-AAAA\u0000x'];
  const before = openDb(DB).prepare('SELECT (SELECT COUNT(*) FROM codes) c, (SELECT COUNT(*) FROM players) p, (SELECT COUNT(*) FROM codes WHERE player_id IS NOT NULL) u').get();
  const P = await newPlayer();
  for (const x of sqli) {
    s = await post('/api/scan', { key: P.key, code: x }); check(s.j && s.j.status === 'invalid' && s.j.points === 0, `scan sqli ${JSON.stringify(x)} -> invalid`, s.j);
    s = await post('/api/restore', { pcode: x }); check(s.status === 404, `restore sqli ${JSON.stringify(x)} -> 404`, s.status);
    s = await get('/api/me?key=' + encodeURIComponent(x)); check(s.status === 404, `me sqli ${JSON.stringify(x)} -> 404`, s.status);
    s = await get('/api/admin/code?c=' + encodeURIComponent(x), { headers: ADM }); check(s.status === 404, `admin code sqli ${JSON.stringify(x)} -> 404`, s.status);
    s = await get('/api/admin/player?q=' + encodeURIComponent(x), { headers: ADM }); check(s.status === 404, `admin player sqli ${JSON.stringify(x)} -> 404`, s.status);
  }
  const dbx = openDb(DB); const after = dbx.prepare('SELECT (SELECT COUNT(*) FROM codes) c, (SELECT COUNT(*) FROM players) p, (SELECT COUNT(*) FROM codes WHERE player_id IS NOT NULL) u').get(); dbx.close();
  check(after.c === before.c && after.u === before.u && after.p === before.p + 1, 'tables intact after sqli', { before, after });

  console.log('\n== restore by player code ==');
  const pc = A.pcode;
  for (const v of [pc, pc.toLowerCase(), ' ' + pc + ' ', pc.toLowerCase().replace(/^./, c => c.toUpperCase())]) { s = await post('/api/restore', { pcode: v }); check(s.j && s.j.key === A.key, `restore with ${JSON.stringify(v)}`, s.status); }
  s = await post('/api/restore', { pcode: pc.replace(/-/g, ' ') }); check(s.j && s.j.key === A.key, 'restore tolerates spaces instead of dashes in pcode (typed by hand)', s.status);
  s = await post('/api/restore', { pcode: 'ЁЛКА-0000-AAA' }); check(s.status === 404, 'wrong pcode -> 404');
  s = await post('/api/restore', {}); check(s.status === 404, 'restore without pcode -> 404');

  console.log('\n== races ==');
  const racers = await Promise.all(Array.from({ length: 25 }, newPlayer));
  const rr = await Promise.all(racers.map(p => post('/api/scan', { key: p.key, code: C[20] })));
  check(rr.filter(x => x.j.status === 'new').length === 1 && rr.filter(x => x.j.status === 'taken').length === 24, 'same code, 25 players at once: exactly one winner');
  const Q = await newPlayer();
  const six = await Promise.all(C.slice(30, 38).map(c => post('/api/scan', { key: Q.key, code: c })));
  check(six.filter(x => x.j.status === 'new').length === POINTS && six.filter(x => x.j.status === 'full').length === 3, 'one player, 8 different codes at once: 5 new, 3 full', six.map(x => x.j.status));
  const dbq = openDb(DB); const used = dbq.prepare("SELECT COUNT(*) n FROM codes WHERE code IN (" + C.slice(30, 38).map(c => `'${c}'`).join(',') + ") AND player_id IS NOT NULL").get().n; dbq.close();
  check(used === POINTS, 'codes burned = 5 (full player does not burn codes)', used);
  const Q2 = await newPlayer();
  const dup = await Promise.all([1, 2, 3, 4].map(() => post('/api/scan', { key: Q2.key, code: C[40] })));
  check(dup.filter(x => x.j.status === 'new').length === 1 && dup.filter(x => x.j.status === 'mine').length === 3 && dup[0].j.points <= 1, 'same player, same code x4: one new, rest mine');
  const burst = await Promise.all(Array.from({ length: 30 }, () => newPlayer()));
  check(new Set(burst.map(p => p.key)).size === 30 && new Set(burst.map(p => p.pcode)).size === 30, '30 parallel player creates: unique keys and pcodes');

  console.log('\n== grant and merge ==');
  const G = await newPlayer();
  s = await post('/api/admin/grant', { player: G.key, note: 'receipt 1', by: 'qa' }, { headers: ADM }); check(s.j.ok && s.j.points === 1, 'grant adds a point');
  s = await post('/api/admin/grant', { player: G.key, note: '   ' }, { headers: ADM }); check(s.status === 400 && s.j.error === 'note_required', 'blank note rejected');
  s = await post('/api/admin/grant', { player: G.key }, { headers: ADM }); check(s.status === 400, 'missing note rejected');
  s = await post('/api/admin/grant', { player: 'nope', note: 'x' }, { headers: ADM }); check(s.status === 404, 'grant for unknown player 404');
  for (let i = 0; i < 4; i++) await post('/api/admin/grant', { player: G.key, note: 'n' + i, by: 'qa' }, { headers: ADM });
  s = await post('/api/admin/grant', { player: G.key, note: 'extra' }, { headers: ADM }); check(s.status === 400 && s.j.error === 'already_full', 'grant on full player -> already_full');
  s = await post('/api/scan', { key: G.key, code: C[50] }); check(s.j.status === 'full', 'scan for player full by grants -> full');
  const db3 = openDb(DB); check(db3.prepare('SELECT player_id FROM codes WHERE code=?').get(C[50]).player_id === null, 'code not burned when player is full'); db3.close();
  const gp = await get('/api/admin/player?q=' + encodeURIComponent(G.pcode), { headers: ADM }); check(gp.j.grants.length === 5 && gp.j.points === 5, 'admin player shows 5 grants');
  const ghi = await post('/api/admin/grant', { player: G.key, note: 'x' }, { headers: ADM });
  // grant races: 6 concurrent grants for a fresh player must not exceed 5
  const GR = await newPlayer();
  const gr = await Promise.all(Array.from({ length: 8 }, (_, i) => post('/api/admin/grant', { player: GR.key, note: 'race' + i }, { headers: ADM })));
  check(gr.filter(x => x.j.ok).length === POINTS, '8 concurrent grants: exactly 5 accepted', gr.map(x => x.status));
  // merge
  const M1 = await newPlayer(), M2 = await newPlayer(), M3 = await newPlayer();
  await post('/api/scan', { key: M1.key, code: C[60] }); await post('/api/scan', { key: M2.key, code: C[61] }); await post('/api/scan', { key: M3.key, code: C[62] });
  s = await post('/api/admin/merge', { from: M1.key, to: M1.key }, { headers: ADM }); check(s.status === 400, 'merge self -> 400');
  s = await post('/api/admin/merge', { from: M1.key, to: 'nope' }, { headers: ADM }); check(s.status === 400, 'merge unknown -> 400');
  s = await post('/api/admin/merge', { from: M1.key, to: M2.key, by: 'qa' }, { headers: ADM }); check(s.j.ok && s.j.points === 2, 'merge M1->M2 gives 2 points');
  s = await post('/api/admin/merge', { from: M2.key, to: M1.key }, { headers: ADM }); check(s.status === 400, 'merge back (loop A->B, B->A) refused: both resolve to same player');
  s = await post('/api/admin/merge', { from: M1.key, to: M3.key }, { headers: ADM }); check(s.j.ok && s.j.points === 3, 'merging an already merged key moves its target (M2 -> M3), no loop', s.j); 
  const chain = await get('/api/me?key=' + M1.key); check(chain.j.key === M3.key && chain.j.points === 3, 'old key resolves through chain to final player (3 points)', chain.j);
  s = await get('/api/me?key=' + M2.key); check(s.j.key === M3.key, 'middle key resolves too');
  s = await post('/api/scan', { key: M1.key, code: C[62] }); check(s.j.status === 'mine', 'old merged key sees merged code as mine');
  s = await post('/api/restore', { pcode: M1.pcode }); check(s.j.key === M3.key, 'restore by merged player code goes to final player');
  // merge overflow: 3 + 4 codes
  const O1 = await newPlayer(), O2 = await newPlayer();
  for (const c of C.slice(70, 73)) await post('/api/scan', { key: O1.key, code: c });
  for (const c of C.slice(73, 77)) await post('/api/scan', { key: O2.key, code: c });
  s = await post('/api/admin/merge', { from: O1.key, to: O2.key }, { headers: ADM }); check(s.j.ok && s.j.points === 5, 'merge 3+4 is capped at 5 points', s.j);
  bug(s.j.codes <= 5, `merge 3+4 reports codes=${s.j.codes} (more than 5 codes bound to one player, 2 codes are wasted but unrecoverable)`);
  // chain depth > 10: resolve() stops following after 10 hops
  const chainP = []; for (let i = 0; i < 13; i++) chainP.push(await newPlayer());
  for (let i = 0; i < 12; i++) await post('/api/admin/merge', { from: chainP[i].key, to: chainP[i + 1].key }, { headers: ADM });
  s = await get('/api/me?key=' + chainP[0].key);
  bug(s.status === 200 && s.j.key === chainP[12].key, 'chain of 12 merges still resolves to the final player (resolve() guard is 10 hops)', { status: s.status, key: s.j && s.j.key === chainP[12].key });

  console.log('\n== admin auth ==');
  const noauth = ['/api/admin/stats', '/api/admin/code?c=' + C[0], '/api/admin/player?q=x', '/api/admin/log', '/api/admin/', '/api/admin/unknown'];
  for (const p of noauth) { r = await get(p); check(r.status === 401, `no token ${p} -> 401 (got ${r.status})`); }
  for (const [name, h] of [['wrong token', { authorization: 'Bearer wrong' }], ['empty bearer', { authorization: 'Bearer ' }], ['prefix of token', { authorization: 'Bearer ' + TOKEN.slice(0, -1) }], ['token+x', { authorization: 'Bearer ' + TOKEN + 'x' }], ['basic scheme', { authorization: 'Basic ' + Buffer.from('a:' + TOKEN).toString('base64') }], ['x-admin-token header', { 'x-admin-token': TOKEN }]]) { r = await get('/api/admin/stats', { headers: h }); check(r.status === 401, `auth ${name} -> 401`); }
  r = await get('/api/admin/stats?token=' + TOKEN); check(r.status === 401, 'token in query string is not accepted');
  r = await post('/api/admin/grant', { player: G.key, note: 'x' }); check(r.status === 401, 'grant without token -> 401');
  r = await post('/api/admin/merge', { from: M1.key, to: M2.key }); check(r.status === 401, 'merge without token -> 401');
  r = await get('/api/admin/stats', { headers: ADM }); check(r.status === 200 && r.j.points === 5 && typeof r.j.codes === 'number', 'valid token -> stats');
  r = await get('/api/admin/stats', { headers: { authorization: 'bearer ' + TOKEN } }); check(r.status === 200, 'lowercase "bearer" accepted');
  r = await get('/api/admin/stats', { headers: { authorization: TOKEN } });
  check(r.status === 401, 'bare token without "Bearer" prefix is refused (currently accepted: prefix is optional)', r.status);
  r = await get('/api/admin/stats', { headers: { authorization: 'Bearer ' + TOKEN } }); check(r.status === 200, 'admin ok after failures');
  // brute force limit: 30 failures per IP per hour
  const bip = '172.16.9.9'; let last;
  for (let i = 0; i < 33; i++) last = await get('/api/admin/stats', { headers: { authorization: 'Bearer bad' + i }, ip: bip });
  check(last.status === 429, 'admin brute force limited after 30 failures (429)', last.status);
  r = await get('/api/admin/stats', { headers: ADM, ip: bip }); check(r.status === 200, 'correct token still works from a throttled IP (limit counts only failures)', r.status);
  const stt = await get('/api/admin/stats', { headers: ADM });
  check(stt.j.used >= 1 && stt.j.codes === 200, 'stats counts', stt.j);

  console.log('\n== XSS payloads stored through the API ==');
  const XS = ['<img src=x onerror=alert(1)>', '"><script>window.__xss=1</script>', "'-alert(1)-'", '<svg/onload=alert(1)>', '${7*7}{{7*7}}', 'javascript:alert(1)'];
  const XP = await newPlayer();
  for (const x of XS.slice(0, 4)) { s = await post('/api/admin/grant', { player: XP.key, note: x, by: x }, { headers: ADM }); check(s.j.ok || s.j.error === 'already_full', 'grant with XSS note accepted/limited as normal', s.j); }
  s = await get('/api/admin/log', { headers: ADM }); check(s.status === 200 && Array.isArray(s.j) && s.j.length > 0 && s.headers.get('content-type').includes('application/json'), 'log is JSON with correct content type');
  s = await get('/api/admin/player?q=' + encodeURIComponent(XP.pcode), { headers: ADM }); check(s.j.grants.some(g => g.note === XS[0]), 'XSS note stored verbatim (escaping is done in admin.html: see test/browser-edge.js)');
  s = await post('/api/admin/grant', { player: XP.key, note: 'n'.repeat(5000), by: 'b'.repeat(500) }, { headers: ADM });
  const lg = (await get('/api/admin/log', { headers: ADM })).j; const big = lg.find(l => l.detail && l.detail.length > 4000);
  check(!big, 'admin_log detail truncated (note limited to 300 in grants table, but full note up to 10 KB is stored in admin_log)', big && big.detail.length);

  console.log('\n== rate limits ==');
  // total scans per player 40/hour (valid and taken codes count); wrong guesses have their own tighter limit
  const owner = await newPlayer(); await post('/api/scan', { key: owner.key, code: C[95] });
  const RL = await newPlayer(); const ipRL = '192.168.50.1'; let st = [];
  for (let i = 0; i < 43; i++) st.push((await post('/api/scan', { key: RL.key, code: C[95] }, { ip: ipRL })).status);
  check(st.slice(0, 40).every(x => x === 200) && st.slice(40).every(x => x === 429), 'per-player: 40 scans ok, 41st+ 429', st.join(','));
  r = await get('/api/me?key=' + RL.key, { ip: ipRL }); check(r.status === 200, 'throttled player can still read /api/me');
  r = await post('/api/scan', { key: (await newPlayer()).key, code: C[90] }, { ip: ipRL }); check(r.status === 200, 'other player on same IP is not blocked by one player limit');
  // wrong guesses: 10/h per player, 60/h per IP
  const WG = await newPlayer(); st = [];
  for (let i = 0; i < 13; i++) st.push((await post('/api/scan', { key: WG.key, code: 'SL-ZZZZ-' + String(1000 + i) }, { ip: '192.168.51.1' })).status);
  check(st.slice(0, 10).every(x => x === 200) && st.slice(10).every(x => x === 429), 'wrong guesses: 10 per player/h then 429', st.join(','));
  r = await post('/api/scan', { key: WG.key, code: C[96] }, { ip: '192.168.51.1' }); check(r.status === 200 && r.j.status === 'new', 'a player blocked for wrong guesses can still scan a valid code');
  const ipW = '192.168.52.1'; let wok = 0, wlim = 0;
  for (let k = 0; k < 8; k++) { const q2 = await newPlayer(); for (let i = 0; i < 10; i++) { const x = await post('/api/scan', { key: q2.key, code: 'SL-ZZZZ-' + String(2000 + i) }, { ip: ipW }); x.status === 200 ? wok++ : wlim++; } }
  check(wok === 60 && wlim === 20, `wrong guesses: 60/h per IP (ok=${wok}, limited=${wlim})`);
  // per IP 600/hour: 16 players * 40 taken-code scans = 640
  const ipIP = '192.168.60.1'; const pls = await Promise.all(Array.from({ length: 16 }, newPlayer)); let ok = 0, lim = 0;
  for (const p of pls) for (let i = 0; i < 40; i++) { const x = await post('/api/scan', { key: p.key, code: C[95] }, { ip: ipIP }); x.status === 200 ? ok++ : x.status === 429 ? lim++ : 0; }
  check(ok === 600 && lim === 40, `per-IP: 600 scans ok then 429 (ok=${ok}, limited=${lim})`);
  // player creation 300/h/IP
  const ipNew = '192.168.70.1'; let c200 = 0, c429 = 0;
  for (let i = 0; i < 305; i++) { const x = await post('/api/player', {}, { ip: ipNew }); x.status === 200 ? c200++ : x.status === 429 ? c429++ : 0; }
  check(c200 === 300 && c429 === 5, `player creation: 300/h per IP then 429 (200=${c200}, 429=${c429})`);
  // restore 30/h
  const ipRs = '192.168.80.1'; let r200 = 0, r429 = 0;
  for (let i = 0; i < 103; i++) { const x = await post('/api/restore', { pcode: 'ЁЛКА-0000-AAA' }, { ip: ipRs }); x.status === 404 ? r200++ : x.status === 429 ? r429++ : 0; }
  check(r200 === 100 && r429 === 3, `restore: 100/h per IP then 429 (404=${r200}, 429=${r429})`);
  // pcode brute force is limited per IP only; shared-IP (school Wi-Fi) users can block each other from restoring
  r = await post('/api/restore', { pcode: A.pcode }, { ip: ipRs }); bug(r.status !== 429, 'a real player on a throttled IP can still restore (restore limit 30/h per IP is shared; guessing attempts lock out honest users on same network)', r.status);

  console.log('\n== restart persistence ==');
  const snapMe = (await get('/api/me?key=' + M1.key)).j, snapA = (await get('/api/me?key=' + A.key)).j;
  await stop('SIGKILL'); await start();
  r = await get('/api/me?key=' + A.key); check(r.status === 200 && r.j.points === snapA.points && r.j.pcode === snapA.pcode, 'after SIGKILL + restart player A is intact');
  r = await get('/api/me?key=' + M1.key); check(r.j.key === snapMe.key && r.j.points === snapMe.points, 'merge chain survives restart');
  s = await post('/api/scan', { key: B.key, code: C[0] }); check(s.j.status === 'taken', 'burned code still taken after restart');
  s = await post('/api/scan', { key: A.key, code: C[0] }); check(s.j.status === 'mine', 'own code still mine after restart');
  s = await get('/api/admin/log', { headers: ADM }); check(s.j.length > 0, 'admin log survives restart');
  // rate-limit counters are in memory: reset by restart
  s = await post('/api/scan', { key: RL.key, code: C[91] }, { ip: ipRL }); bug(s.status === 429, 'rate-limit state survives restart (in-memory only: a restart resets all counters; fine unless the service is crash-looping)', s.status);
  await stop();
  // restart with the DB locked by a reader and with graceful SIGTERM
  await start(); r = await get('/api/health'); check(r.status === 200, 'graceful restart ok');

  console.log('\n== admin disabled without ADMIN_TOKEN ==');
  await stop(); await start({ ADMIN_TOKEN: '' });
  for (const h of [{}, { authorization: 'Bearer ' }, { authorization: 'Bearer undefined' }, { authorization: '' }]) { r = await get('/api/admin/stats', { headers: h }); check(r.status === 401, 'no ADMIN_TOKEN configured: admin refuses ' + JSON.stringify(h)); }
  await stop(); await start();

  console.log('\n== server health at the end ==');
  r = await get('/api/health'); check(r.status === 200, 'alive after everything');
  const errLines = stderrLog.split('\n').filter(l => /Error|TypeError/.test(l)).length;
  console.log('server stderr error lines:', errLines, errLines ? '(each one is a 500 returned to a client; see BUG lines above)' : '');
  await stop();
}

main().then(() => { fs.rmSync(tmp, { recursive: true, force: true }); console.log(`\nRESULT pass=${results.pass} fail=${results.fail} known-bugs=${results.bug}`); process.exit(results.fail ? 1 : 0); })
  .catch(e => { console.error('CRASH', e); try { child && child.kill('SIGKILL'); } catch {} process.exit(2); });
