'use strict';
// Shared code rules: alphabet, format, blocklist. Used by gen-codes.js and verify-batch.js.
const fs = require('node:fs');
const path = require('node:path');
const ALPH = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O, 1/I/L: easy to type by hand
const CODE_RE = /^SL-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}-[ABCDEFGHJKMNPQRSTUVWXYZ2-9]{4}$/;
const BLOCKLIST_FILE = path.join(__dirname, '..', 'code-blocklist.txt');

function loadBlocklist(file = BLOCKLIST_FILE) {
  return [...new Set(fs.readFileSync(file, 'utf8').split(/\r?\n/)
    .map(l => l.replace(/#.*/, '').trim().toUpperCase()).filter(Boolean))];
}
// The 8 random chars, glued: "SL-AB12-CD34" -> "AB12CD34" (so words across the dash are caught too).
const body = code => String(code).replace(/^SL-/i, '').replace(/-/g, '').toUpperCase();
// Returns the first blocked substring found in the code, or null.
function findBlocked(code, list) {
  const b = body(code);
  for (const w of list) if (b.includes(w)) return w;
  return null;
}
// Can this word appear at all with the allowed alphabet?
const canOccur = w => w.length <= 8 && [...w].every(ch => ALPH.includes(ch));

module.exports = { ALPH, CODE_RE, BLOCKLIST_FILE, loadBlocklist, findBlocked, canOccur, body };
