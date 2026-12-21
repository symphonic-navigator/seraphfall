#!/usr/bin/env node
// Smoke test: the 16:9 stage and the interface size (ADR 0080).
//   Every window shape shows the same 16:9 playfield (the backdrop fills the margins), the camera sees the same slice of the world,
//   world-to-screen code (life ring) stays on the hero. The pause menu's Interface size row zooms HUD and menus
//   (80-130 %), is remembered across a reload and grows the life ring around the hero.
//   node tools/regress/stage.mjs [shots-dir]   (serves the repo itself; needs playwright)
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
const shots = process.argv[2];

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
// hold each key for a few frames: SwiftShader frames are slow and a quick tap can fall between two input polls
const tap = async (page, k, wait = 200) => { await page.keyboard.down(k); await page.waitForTimeout(90); await page.keyboard.up(k); await page.waitForTimeout(wait); };
const near = (a, b, eps = 1.5) => Math.abs(a - b) <= eps;
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(url + '?nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(() => { window.__dbg.god(); for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } });

  const geo = () => page.evaluate(() => {
    const b = document.body.getBoundingClientRect(), c = document.getElementById('c').getBoundingClientRect(), cam = window.__G.camera;
    const sk = document.getElementById('skills').getBoundingClientRect(), ring = document.getElementById('ring').getBoundingClientRect();
    const V = window.__G.player.pos.clone(); V.y = 0.9; V.project(cam);
    return { b: { x: b.left, y: b.top, w: b.width, h: b.height }, c: { x: c.left, y: c.top, w: c.width, h: c.height },
      camAspect: (cam.right - cam.left) / (cam.top - cam.bottom), camW: cam.right - cam.left,
      skills: { l: sk.left, r: sk.right, b: sk.bottom, w: sk.width },
      ringC: { x: ring.left + ring.width / 2, y: ring.top + ring.height / 2, w: ring.width },
      hero: { x: b.left + (V.x * 0.5 + 0.5) * b.width, y: b.top + (-V.y * 0.5 + 0.5) * b.height } };
  });

  let camW0 = null;
  for (const [w, h, name] of [[1280, 720, '16:9'], [1920, 1080, 'full HD'], [2560, 1080, '21:9'], [1280, 1024, '5:4'], [800, 1200, 'portrait']]) {
    await page.setViewportSize({ width: w, height: h }); await page.waitForTimeout(700);
    const g = await geo();
    const sw = Math.min(w, h * 16 / 9), sh = Math.min(h, w * 9 / 16);
    check(near(g.b.w, sw) && near(g.b.h, sh), `${name} ${w}x${h}: stage is ${g.b.w.toFixed(0)}x${g.b.h.toFixed(0)} (16:9)`);
    check(near(g.b.x, (w - sw) / 2) && near(g.b.y, (h - sh) / 2), `${name}: stage is centred (${g.b.x.toFixed(0)}, ${g.b.y.toFixed(0)})`);
    check(near(g.c.w, w) && near(g.c.h, h) && near(g.c.x, 0) && near(g.c.y, 0), `${name}: canvas covers the window (backdrop in the margins)`);
    check(Math.abs(g.camAspect - 16 / 9) < 1e-3, `${name}: camera aspect 16:9`);
    camW0 ??= g.camW;
    check(Math.abs(g.camW - camW0) < 1e-6, `${name}: camera sees the same width of the world (${g.camW.toFixed(2)} m)`);
    check(g.skills.l >= g.b.x - 1 && g.skills.r <= g.b.x + g.b.w + 1 && g.skills.b <= g.b.y + g.b.h + 1, `${name}: skill bar inside the stage`);
    check(near(g.ringC.x, g.hero.x, 3) && near(g.ringC.y, g.hero.y, 3), `${name}: life ring sits on the hero`);
    if (shots) await page.screenshot({ path: `${shots}/stage-${w}x${h}.png` });
  }

  // interface size: pause menu row, 5 % steps, 80-130 %
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(500);
  const g100 = await geo();
  await page.keyboard.press('Escape'); await page.waitForTimeout(500);
  for (let i = 0; i < 5; i++) { await tap(page, 'ArrowDown', 200); }
  const row = () => page.evaluate(() => document.querySelector('#pause .opt.sel')?.textContent || '');
  check(/Interface size/.test(await row()) && /100%/.test(await row()), `pause menu has an Interface size row (${(await row()).trim()})`);
  for (let i = 0; i < 4; i++) { await tap(page, 'ArrowRight', 200); }
  check(/120%/.test(await row()), `four steps right: 120 % (${(await row()).trim()})`);
  for (let i = 0; i < 6; i++) { await tap(page, 'ArrowRight', 150); }
  check(/130%/.test(await row()), `the row stops at 130 % (${(await row()).trim()})`);
  for (let i = 0; i < 2; i++) { await tap(page, 'ArrowLeft', 150); }
  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('seraphfall.ui') || '{}').scale);
  check(stored === 1.2, `120 % is stored (${stored})`);
  if (shots) await page.screenshot({ path: `${shots}/pause-120.png` });
  await page.keyboard.press('Escape'); await page.waitForTimeout(700);
  const g120 = await geo();
  check(near(g120.skills.w / g100.skills.w, 1.2, 0.02), `skill bar grows 1.2x (${(g120.skills.w / g100.skills.w).toFixed(3)})`);
  check(near(g120.ringC.w / g100.ringC.w, 1.2, 0.03), `life ring grows 1.2x (${(g120.ringC.w / g100.ringC.w).toFixed(3)})`);
  check(near(g120.ringC.x, g120.hero.x, 3) && near(g120.ringC.y, g120.hero.y, 3), 'the bigger ring stays on the hero');
  check(g120.skills.b <= g120.b.y + g120.b.h + 1, 'the bigger skill bar stays inside the stage');
  if (shots) await page.screenshot({ path: `${shots}/play-120.png` });
  // the inventory at the largest size still fits a full HD stage
  await page.evaluate(() => window.__view.setUiScale(1.3));
  await page.keyboard.press('i'); await page.waitForTimeout(800);
  const inv = await page.evaluate(() => { const r = document.querySelector('#inv .invp').getBoundingClientRect(); return { t: r.top, b: r.bottom, l: r.left, r: r.right }; });
  check(inv.t >= -1 && inv.b <= 1081 && inv.l >= -1 && inv.r <= 1921, `inventory at 130 % fits a full HD stage (${inv.t.toFixed(0)}-${inv.b.toFixed(0)})`);
  if (shots) await page.screenshot({ path: `${shots}/inventory-130.png` });
  await page.keyboard.press('i'); await page.waitForTimeout(500);
  // remembered across a reload
  await page.evaluate(() => window.__view.setUiScale(1.15));
  await page.reload();
  await page.waitForFunction(() => window.__view, null, { timeout: 60000 });
  const after = await page.evaluate(() => [window.__view.UI_PREFS.scale, getComputedStyle(document.documentElement).getPropertyValue('--ui').trim()]);
  check(after[0] === 1.15 && after[1] === '1.15', `115 % survives a reload (${after.join(', ')})`);
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
