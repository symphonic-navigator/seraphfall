#!/usr/bin/env node
// Regression: the low-life warning (ADR 0104). Below 25 % life the screen edges pulse red; above it, and once the
// hero is dead, they don't. The glow stays at the edges: the middle of the playfield keeps its colours.
//   node tools/regress/low-life.mjs [shot_dir] [root]          (serves the repo itself, or another build; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const shots = process.argv[2], root = path.resolve(process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: shots ? 2 : 1 });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 100 });
// hold life at a share of the maximum (regeneration would creep over the line) and read the glow once it has faded
const glowAt = async (f) => {
  await page.evaluate((f) => { clearInterval(window.__hold); const p = window.__G.player, set = () => { p.hp = p.stats.maxHp * f; }; set(); window.__hold = setInterval(set, 5); }, f);
  // settled = no fade running and the same value twice, half a second apart
  const read = () => page.evaluate(() => { const el = document.getElementById('lowLife'); return { v: +getComputedStyle(el).opacity, busy: el.getAnimations().length > 0 }; });
  let last = null;
  for (let i = 0; i < 30; i++) {
    await page.waitForTimeout(500);
    const o = await read(); if (!o.busy && o.v === last) break;
    last = o.busy ? null : o.v;
  }
  return last;
};
// stop the pulse at a point of its cycle (0-1), so pictures don't depend on timing
const pulseAt = (k) => page.evaluate((k) => {
  const a = document.getElementById('lowLife').getAnimations({ subtree: true }).find((x) => x.animationName === 'lowLife');
  a.pause(); a.currentTime = a.effect.getTiming().duration * k;
  return +getComputedStyle(document.getElementById('lowLife'), '::before').opacity;
}, k);
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&nosave`);
  await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow', 'archer'));
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(500); }
  await page.evaluate(() => { for (const el of document.querySelectorAll('.screen.show')) el.classList.remove('show'); }); // __dbg.run leaves the title up
  // drawing in software is slow and this is about the HUD: the 3D picture is only drawn for the shots
  await page.evaluate(() => { const r = window.__G.renderer, draw = r.render; r.render = function (...a) { if (window.__draw) draw.apply(this, a); }; });
  await page.evaluate(() => { for (const e of window.__G.enemies) e.passive = true; });
  check((await glowAt(1)) === 0, 'full life: no glow');
  check((await glowAt(0.3)) === 0, '30 % life: no glow at the edges yet');
  check(await page.evaluate(() => document.getElementById('ring').classList.contains('lowhp')), '30 % life: the life arc already warns');
  check((await glowAt(0.24)) === 1, '24 % life: the edges glow');
  const lo = await pulseAt(0), hi = await pulseAt(0.45);
  check(lo < 0.3 && hi > 0.9, `the glow pulses (${lo} to ${hi})`);

  if (shots) { // red ground warnings from the middle to the very edge, at the peak of the pulse
    await page.evaluate(async () => {
      const { addTelegraph } = await import('/js/gfx.js'), p = window.__G.player.pos;
      for (const [x, z] of [[4, 0], [8, -8], [-7, 7], [-3, -3], [6, 6], [-9, -2]]) addTelegraph({ shape: 'circle', x: p.x + x, z: p.z + z, r: 1.8, dur: 60 });
    });
    await page.evaluate(() => { window.__draw = true; }); await page.waitForTimeout(6000);
    await page.screenshot({ path: path.join(shots, 'low-life-peak.png') });
    await pulseAt(0); await page.screenshot({ path: path.join(shots, 'low-life-rest.png') });
    await pulseAt(0.45); await page.evaluate(() => { window.__draw = false; });
  }
  // the glow alone on black: strong at the rim, gone in the playfield
  const png = await (async () => {
    await page.evaluate(() => { const s = document.createElement('style'); s.id = 'only'; s.textContent = 'body>*:not(#hud),#hud>*:not(#lowLife){visibility:hidden!important}html,body{background:#000!important}'; document.head.append(s); });
    const b = await page.screenshot({ scale: 'css' }); await page.evaluate(() => document.getElementById('only').remove()); return b.toString('base64');
  })();
  const red = await page.evaluate(async (b64) => {
    const im = new Image(); im.src = `data:image/png;base64,${b64}`; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const at = (x, y) => g.getImageData(Math.round(x * im.width), Math.round(y * im.height), 1, 1).data[0];
    return { rim: at(0.005, 0.5), top: at(0.5, 0.008), in10: at(0.1, 0.5), mid: at(0.5, 0.5), in20: at(0.2, 0.2) };
  }, png);
  check(red.rim > 110 && red.top > 110, `clearly red at the rim (${JSON.stringify(red)})`);
  check(red.in10 < 20 && red.in20 < 12 && red.mid === 0, 'the playfield stays clear');
  check((await glowAt(0.5)) === 0, 'healed to 50 %: the glow is gone');
  await glowAt(0.1);
  check((await glowAt(0)) === 0, 'no glow for a dead hero');
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
