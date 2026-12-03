// READ-ONLY checks of the live site (issue #1, point 4). Only GET/HEAD requests, no POST,
// no codes are sent, no players are created. Safe to run any time.
// Run: node test/prod-readonly.js [https://saule.shustudio.kz]
'use strict';
const BASE = (process.argv[2] || 'https://saule.shustudio.kz').replace(/\/$/, '');
let fail = 0, warn = 0;
const ok = (c, m, x) => { if (c) console.log('PASS', m); else { fail++; console.log('FAIL', m, x !== undefined ? JSON.stringify(x) : ''); } };
const note = (c, m, x) => { if (c) console.log('PASS', m); else { warn++; console.log('WARN', m, x !== undefined ? JSON.stringify(x) : ''); } };
const get = async (p, o = {}) => { const r = await fetch(BASE + p, { redirect: 'manual', ...o }); const b = Buffer.from(await r.arrayBuffer()); return { r, s: r.status, h: r.headers, b, t: b.toString('utf8') }; };

(async () => {
  let x = await get('/api/health'); const j = JSON.parse(x.t);
  ok(x.s === 200 && j.ok === true, 'health ok'); ok(Math.abs(Date.parse(j.time) - Date.now()) < 120e3, 'server clock within 2 min of ours', j.time);
  ok(/application\/json/.test(x.h.get('content-type')) && x.h.get('cache-control') === 'no-store', 'health is json, no-store');
  x = await get('/'); ok(x.s === 200 && /Новогодняя карта/.test(x.t), 'index served');
  ok(!/DEMO_MODE|localhost:|127\.0\.0\.1/.test(x.t), 'no localhost leftovers in index');
  ok(x.h.get('cache-control') === 'no-cache', 'index is no-cache');
  const http = await fetch(BASE.replace('https:', 'http:') + '/api/health', { redirect: 'manual' }).catch(e => ({ status: 0, e }));
  note(http.status === 301 || http.status === 308 || http.status === 0, 'http:// redirects to https (or is closed)', http.status);
  x = await get('/admin.html'); ok(x.s === 200 && /noindex/.test(x.t), 'admin page served with noindex (no data without token)');
  x = await get('/api/admin/stats'); ok(x.s === 401, 'admin API without token -> 401 (GET, no token sent)', x.s);
  for (const p of ['/assets/hero_berry.webp', '/assets/map_locked.webp', '/assets/map_open.webp', '/assets/puzzle.webp', '/vendor/jsQR.js']) { x = await get(p); ok(x.s === 200 && x.b.length > 1000, `static ${p} (${x.b.length} bytes)`); (p.endsWith('.webp') ? ok : note)(/max-age/.test(x.h.get('cache-control') || ''), `static ${p} cacheable`); }
  // everything index.html references must exist
  const refs = [...(await get('/')).t.matchAll(/(?:src|href)="((?:assets|vendor)\/[^"]+)"/g)].map(m => m[1]);
  for (const f of new Set(refs)) { x = await get('/' + f); ok(x.s === 200, `referenced file exists ${f}`); }
  for (const p of ['/data/saule.db', '/server/server.js', '/package.json', '/.env', '/deploy/test-katya/codes.csv', '/tools/gen-codes.js', '/out/print-1/codes.csv', '/test/smoke.js']) { x = await get(p); ok(x.s === 404 || (x.s === 200 && /<title>/.test(x.t) === false && x.t.length < 20) , `not exposed ${p} (${x.s})`, x.s); if (x.s === 200) console.log('   LEAK?', p, x.t.slice(0, 80)); }
  // traversal over raw TLS path (fetch normalises, so use encoded forms)
  for (const p of ['/%2e%2e/server/server.js', '/..%2fserver%2fserver.js', '/assets/..%2f..%2fserver%2fdb.js']) { x = await get(p); ok(!/DatabaseSync|createServer/.test(x.t), `traversal ${p} no source (${x.s})`); }
  // headers
  x = await get('/');
  for (const h of ['strict-transport-security', 'x-content-type-options', 'x-frame-options', 'content-security-policy', 'referrer-policy']) note(!!x.h.get(h), `response header ${h}`, x.h.get(h) || 'missing');
  note(!/nginx\/\d/.test(x.h.get('server') || ''), 'server header does not disclose nginx version', x.h.get('server'));
  x = await get('/robots.txt'); note(x.s === 200, 'robots.txt exists (pages carry noindex meta)', x.s);
  x = await get('/favicon.ico'); note(x.s === 200, 'favicon.ico exists (otherwise a 404 per visit)', x.s);
  // Google Fonts is the only third party; the game must work when it is blocked (checked in test/browser-edge.js)
  const idx = (await get('/')).t; ok(/fonts\.googleapis\.com/.test(idx), 'only third-party dependency is Google Fonts (informational)');
  console.log(`\nRESULT fail=${fail} warn=${warn} (read-only: GET requests only)`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
