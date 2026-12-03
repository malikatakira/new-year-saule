// Unit test for the code blocklist. Run: node test/blocklist.js
'use strict';
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { ALPH, CODE_RE, loadBlocklist, findBlocked, canOccur } = require('../tools/lib/codes');
const list = loadBlocklist();
assert(list.length > 50, 'blocklist loaded');
assert(list.every(w => w === w.toUpperCase() && !/\s/.test(w)), 'entries are upper case, no spaces');
assert(findBlocked('SL-FUCK-A2B3', list), 'FUCK inside first half');
assert(findBlocked('SL-A2DE-ADQ3', list), 'DEAD across the dash (DE+AD)');
assert(findBlocked('SL-23SE-XY45', list), 'SEXY across the dash (SE+XY)');
assert(findBlocked('SL-ab2h-uy99', list), 'HUY, lower case input');
assert.equal(findBlocked('SL-AB23-CD45', list), null, 'clean code passes');
// every entry that can occur must really be caught when put into a code
for (const w of list.filter(canOccur)) {
  const s = (w + ALPH).slice(0, 8), code = 'SL-' + s.slice(0, 4) + '-' + s.slice(4);
  assert(CODE_RE.test(code), 'test code is well-formed: ' + code);
  assert(findBlocked(code, list), 'caught: ' + w);
}
assert(canOccur('FUCK') && canOccur('DEAD') && !canOccur('KILL') && !canOccur('NAZI'), 'canOccur works');
// random codes: rejection rate is small
const rnd = n => Array.from({ length: n }, () => ALPH[crypto.randomInt(ALPH.length)]).join('');
let bad = 0; const N = 20000;
for (let i = 0; i < N; i++) if (findBlocked('SL-' + rnd(4) + '-' + rnd(4), list)) bad++;
assert(bad / N < 0.05, 'rejection rate too high: ' + bad / N);
console.log(`blocklist OK: ${list.length} entries, ${list.filter(canOccur).length} can occur, random rejection ${(100 * bad / N).toFixed(2)}%`);
