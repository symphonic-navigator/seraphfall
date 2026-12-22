#!/usr/bin/env node
// The gem pouch beside the filter tabs at every interface size: page badges and hints inside the panel, title level with the
// tabs (ADR 0068, 0080).   node tools/regress/pouch-lift.mjs   (needs playwright; SHOT_SCALE=<prefix> saves pictures)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(url + '?nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(async () => {
    const G = window.__G; window.__dbg.god();
    for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; }
    (await import('./js/companion.js')).COMPANION.sniff.off = true;
  });
  // the lift is measured on zoomed boxes: at every interface size the page badges stay inside the panel and the
  // pouch title sits level with the filter tabs (Chris, 2026-12-21: the "+N" was cut off by the panel's top edge)
  for (const [w, h] of [[1200, 800], [1920, 1080]]) for (const ui of [0.8, 0.9, 1, 1.15, 1.3]) {
    await page.setViewportSize({ width: w, height: h });
    const m = await page.evaluate(async (ui) => {
      const v = await import('./js/view.js'), inv = await import('./js/inventory.js'), G = window.__G, d = await import('./js/data.js');
      v.setUiScale(ui); if (G.mode !== 'inv') inv.openInventory();
      document.querySelector('#filters .flt[data-f="2"]').click();
      for (const el of document.querySelectorAll('.ppage')) if (el.dataset.page === 'legendary') el.click();
      const g = d.makeGem(3, 1); g.gem = 'ruby'; d.bagAdd(G.player.bag, g, 99); inv.onInventoryChanged();
      const r = (q) => document.querySelector(q)?.getBoundingClientRect(), mid = (b) => (b.top + b.bottom) / 2;
      const b = r('.ppage .newb'), p = r('.invp');
      return { lift: document.getElementById('inv').classList.contains('lift'), room: b ? b.top - p.top : null,
        level: mid(r('#inv .bagcol h3')) - mid(r('#filters')), over: r('#inv .bagcol').bottom - p.bottom };
    }, ui);
    check(m.room !== null && m.room >= 2 && (!m.lift || Math.abs(m.level) <= 3) && m.over <= 0, `${w}x${h} at ${Math.round(ui * 100)} %: page badge and hints inside the panel ${JSON.stringify(m)}`);
    if (process.env.SHOT_SCALE && (ui === 0.8 || ui >= 1.15)) await page.screenshot({ path: `${process.env.SHOT_SCALE}-${w}-${Math.round(ui * 100)}.png` });
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all good');
process.exit(fail ? 1 : 0);
