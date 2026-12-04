// Gift claims: only finished players can leave a contact; admin sees it, marks it sent, exports CSV.
'use strict';
const assert = require('node:assert');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'saule-'));
process.env.DB_PATH = path.join(tmp, 't.db'); process.env.ADMIN_TOKEN = 'test-token'; process.env.PORT = '0';
const { server, db } = require('../server/server');
const t = new Date().toISOString();
const codes = ['SL-CCCC-CCCC', 'SL-CCCC-CCCD', 'SL-CCCC-CCCE', 'SL-CCCC-CCCF', 'SL-CCCC-CCCG'];
for (const c of codes) db.prepare('INSERT INTO codes (code, batch, created_at) VALUES (?, ?, ?)').run(c, 'test', t);
server.listen(0, async () => {
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (p, b, h = {}) => fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(b) }).then(r => r.json());
  const get = (p, h = {}) => fetch(base + p, { headers: h }).then(r => r.json());
  const H = { authorization: 'Bearer test-token' };
  try {
    const a = await post('/api/player', {});
    assert.equal((await post('/api/claim', { key: a.key, contact: '@anna' })).error, 'not_finished', 'no claim before 5 points');
    assert.equal((await post('/api/claim', { key: 'nope', contact: '@anna' })).error, 'no_player');
    for (const c of codes) await post('/api/scan', { key: a.key, code: c });
    assert.equal((await get('/api/me', { 'x-player-key': a.key })).points, 5);
    assert.equal((await post('/api/claim', { key: a.key, contact: ' @ ' })).error, 'bad_contact');
    let r = await post('/api/claim', { key: a.key, contact: '<b>@anna_kz</b>', name: 'Анна' });
    assert.ok(r.ok);
    assert.ok(!/[<>]/.test(r.claim.contact));
    r = await post('/api/claim', { key: a.key, contact: '+7 701 111 22 33', name: 'Анна' }); assert.ok(r.ok, 'contact can be changed');
    const me = await get('/api/me', { 'x-player-key': a.key }); assert.equal(me.claim.contact, '+7 701 111 22 33');
    assert.equal((await get('/api/admin/claims')).error, 'unauthorized');
    const list = await get('/api/admin/claims', H); assert.equal(list.length, 1); assert.equal(list[0].pcode, a.pcode); assert.equal(list[0].status, 'new');
    let st = await get('/api/admin/stats', H); assert.equal(st.claims, 1); assert.equal(st.claimsSent, 0);
    assert.ok((await post('/api/admin/claim-status', { player: a.key, status: 'sent', by: 'test' }, H)).ok);
    st = await get('/api/admin/stats', H); assert.equal(st.claimsSent, 1);
    assert.equal((await post('/api/claim', { key: a.key, contact: '@other' })).error, 'already_sent', 'no change after sending');
    const csv = await fetch(base + '/api/admin/claims?format=csv', { headers: H }).then(r => r.text());
    assert.ok(csv.includes('+7 701 111 22 33') && csv.includes('отправлен'));
    // formula injection is neutralised in CSV
    const b = await post('/api/player', {});
    db.prepare("INSERT INTO claims (player_id, name, contact, at) VALUES (?, ?, ?, ?)").run(b.key, '', '=HYPERLINK(1)', t);
    assert.ok((await fetch(base + '/api/admin/claims?format=csv', { headers: H }).then(r => r.text())).includes(`"'=HYPERLINK(1)"`));
    assert.equal((await post('/api/admin/claim-status', { player: 'nope', status: 'sent' }, H)).error, 'no_claim');
    console.log('claims OK');
  } catch (e) { console.error(e); process.exitCode = 1; } finally { server.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
