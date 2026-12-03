'use strict';
// "Print and scan" simulation: draw an SVG QR in headless Chromium at a physical size and 300 dpi,
// make it worse (blur, noise, small rotation) and decode it with jsQR. Used by verify-batch.js.
// Chromium comes from Playwright (global install or devDependency); see deploy/RUNBOOK-codes.md.
const fs = require('node:fs');
const path = require('node:path');

function loadPlaywright() {
  const tries = [() => require('playwright'), () => require('playwright-core'),
    () => require(path.join(require('node:child_process').execSync('npm root -g').toString().trim(), 'playwright'))];
  for (const t of tries) { try { return t(); } catch { /* next */ } }
  throw new Error('Playwright не найден (нужен для проверки QR в Chromium). Поставьте: npm i -g playwright && npx playwright install chromium');
}

// qrcode svg: viewBox "0 0 W W", dark path starts with "M<margin> ...". Returns modules and quiet zone (in modules).
function svgGeometry(svg) {
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg), m = /stroke="#000000" d="M(\d+) /.exec(svg) || /d="M(\d+)[ ,]/.exec(svg);
  if (!vb || !m) return null;
  const quiet = +m[1], total = +vb[1];
  return { total, quiet, modules: total - 2 * quiet };
}

const DEFAULTS = { sizesMm: [15, 20, 25], dpi: 300, blur: 0.6, noise: 8, rotate: 3, seed: 1, tries: 3 };

// items: [{ name, svg }]. Returns [{ name, mm, ok, text }] for every item and size.
async function scanAll(items, opts = {}) {
  const o = { ...DEFAULTS, ...opts };
  const { chromium } = loadPlaywright();
  const jsqrFile = require.resolve('jsqr/dist/jsQR.js');
  const browser = await chromium.launch();
  const results = [];
  try {
    const page = await browser.newPage();
    await page.setContent('<!doctype html><canvas id="c"></canvas>');
    await page.addScriptTag({ content: fs.readFileSync(jsqrFile, 'utf8') });
    await page.evaluate(() => {
      window.__scan = async (svgText, px, quietFrac, blur, noise, rotDeg, seed) => {
        // deterministic pseudo random so a failure can be repeated
        let s = seed >>> 0; const rnd = () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
        const gauss = () => Math.sqrt(-2 * Math.log(rnd() || 1e-9)) * Math.cos(2 * Math.PI * rnd());
        // drop width/height of the file (kit SVGs are in mm) and force our pixel size
        const sized = svgText.replace(/<svg\b[^>]*>/, tag => tag.replace(/\s(width|height)="[^"]*"/g, '').replace(/^<svg/, `<svg width="${px}" height="${px}"`));
        const img = new Image(); img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(sized);
        await img.decode();
        const pad = Math.ceil(px * 0.25), W = px + 2 * pad; // white paper around the label, room for rotation
        const cv = document.getElementById('c'); cv.width = W; cv.height = W;
        const ctx = cv.getContext('2d', { willReadFrequently: true });
        ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, W);
        ctx.save(); ctx.translate(W / 2, W / 2); ctx.rotate(rotDeg * Math.PI / 180);
        ctx.filter = blur > 0 ? `blur(${blur}px)` : 'none'; ctx.drawImage(img, -px / 2, -px / 2, px, px); ctx.restore();
        const d = ctx.getImageData(0, 0, W, W), a = d.data;
        for (let i = 0; i < a.length; i += 4) { const n = noise ? gauss() * noise : 0; for (let k = 0; k < 3; k++) a[i + k] = Math.max(0, Math.min(255, a[i + k] + n)); }
        const r = jsQR(a, W, W, { inversionAttempts: 'dontInvert' });
        return r ? r.data : null;
      };
    });
    let k = 0;
    for (const it of items) {
      const g = svgGeometry(it.svg);
      for (const mm of o.sizesMm) {
        // mm = size of the module area; the quiet zone comes on top of it
        let text = null, err = null, tries = 0;
        if (!g) err = 'не удалось разобрать SVG';
        else {
          const px = Math.round(mm / 25.4 * o.dpi * g.total / g.modules);
          // jsQR is a weak decoder and pixel noise can break it by chance, so a failed draw is repeated
          // with another noise pattern and angle (up to o.tries). A code that fails every time is really bad.
          for (tries = 1; tries <= o.tries && text === null && !err; tries++) {
            const rot = ((((it.seedN ?? k) + (tries - 1) * 389) * 7919) % 2001) / 1000 - 1; // -1..+1
            try { text = await page.evaluate(a => window.__scan(...a), [it.svg, px, g.quiet / g.total, o.blur, o.noise, rot * o.rotate, o.seed * 100003 + k + tries * 7777]); }
            catch (e) { err = e.message.split('\n')[0]; }
          }
          tries--;
        }
        results.push({ name: it.name, mm, text, err, tries });
        k++;
      }
    }
  } finally { await browser.close(); }
  return results;
}

module.exports = { scanAll, svgGeometry, DEFAULTS };
