#!/usr/bin/env node
// Regress: moving through the gem sockets with a gem in hand (ADR 0117), Hunter, on a (fake) controller.
//   the D-pad moves in all four directions, up too (outside socketing it is Upgrade all); every open socket is
//   reachable, the way back leads back, the way from the bow to the quiver visits every armor socket, with and
//   without the jewellery sockets (Resonance 3/3).
//   node tools/regress/socket-nav.mjs   (ROOT=<dir> for another copy; SHOT=<png>; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1000, height: 600 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.addInitScript(() => {
    const pad = { index: 0, id: 'fake pad', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], timestamp: 1, buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
    window.__pad = pad; navigator.getGamepads = () => [pad];
  });
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&mods=off`);
  const play = async () => {
    await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
    for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
    await page.evaluate(() => { window.__dbg.god(); for (const e of window.__G.enemies) { e.active = false; e.pos.x += 200; } });
  };
  await play();
  await page.evaluate(() => { if (window.__G.player.path !== 'bow') window.__dbg.run('bow'); window.__dbg.goto(2); });
  await page.waitForFunction(() => window.__G.level === 2 && window.__G.mode === 'play', null, { timeout: 60000 });
  await page.evaluate(() => { window.__dbg.god(); for (const e of window.__G.enemies) { e.active = false; e.pos.x += 200; } });
  await page.evaluate(async () => {
    const d = await import('./js/data.js'), r = await import('./js/refset.js'), p = window.__G.player;
    r.wearRef('good'); for (const it of Object.values(p.eq)) delete it.ref; window.__G.run.tune = {}; // its six pieces as plain gear
    p.bag.length = 0; p.bag.push({ ...d.makeGem(3, 3), gem: 'ruby', name: 'ruby III' });
  });
  await page.waitForTimeout(300);
  const focus = () => page.evaluate(() => document.querySelector('#inv .sock.focus')?.dataset.key.slice(5) ?? null);
  const pad = async (b) => { for (const on of [true, false]) { await page.evaluate(([b, on]) => { window.__pad.buttons[b] = { pressed: on, value: +on }; }, [b, on]); await page.waitForTimeout(200); } return focus(); };
  const pick = async () => {
    await page.keyboard.press('KeyI'); await page.waitForTimeout(300);
    for (const s of ['.flt[data-f="2"]', '[data-key="gem:ruby:3"]']) { await page.evaluate((s) => document.querySelector(s).click(), s); await page.waitForTimeout(150); }
    if (!(await focus())) await page.evaluate(() => document.querySelector('[data-key="gem:ruby:3"]').click());
    await page.waitForTimeout(150);
  };
  // every step from every socket, through the game's own input handler
  const walk = () => page.evaluate(async () => {
    const { In } = await import('./js/input.js'), { handleInventoryInput } = await import('./js/inventory.js');
    const cur = () => document.querySelector('#inv .sock.focus')?.dataset.key.slice(5), D = { up: 'down', down: 'up', left: 'right', right: 'left' };
    const step = (d) => { for (const k in In.pressed) In.pressed[k] = false; for (const k in D) In.nav[k] = k === d; In.navPadUp = d === 'up'; handleInventoryInput(); In.nav[d] = false; return cur(); };
    const all = [...document.querySelectorAll('#inv [data-key^="sock:"]')].map((e) => e.dataset.key.slice(5)), seen = {}, noWay = [];
    const jump = (k) => { if (cur() !== k) document.querySelector(`#inv [data-key="sock:${k}"]`).click(); }; // a click moves the cursor there
    const todo = [cur()];
    for (const k of todo) {
      seen[k] = {};
      for (const d in D) { jump(k); const to = step(d); if (to === k) continue; seen[k][d] = to; const back = step(D[d]); if (back !== k) noWay.push([k, d, to, back].join(' ')); if (!todo.includes(to)) todo.push(to); }
    }
    jump(todo[0]);
    jump('main:0'); // the bow's only socket
    const line = [cur()]; for (let i = 0; i < 12; i++) { const k = step('left'); if (k === line.at(-1)) break; line.push(k); }
    return { all, reached: Object.keys(seen), noWay, line, seen };
  });
  const test = (w, what) => {
    check(w.all.every((k) => w.reached.includes(k)), `${what}: all ${w.all.length} sockets can be reached (${w.reached.length})`);
    check(!w.noWay.length, `${what}: the opposite direction leads back (${w.noWay.join('; ') || 'always'})`);
    check(w.line.join() === 'main:0,armor:2,armor:1,armor:0,off:1,off:0', `${what}: bow to quiver, socket by socket (${w.line.join(' ')})`);
  };
  await pick();
  check(!!(await focus()), `a gem in hand, on ${await focus()}`);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  const w1 = await walk(); test(w1, 'jewellery sockets open');
  for (const [k, v] of Object.entries(w1.seen)) console.log(`     ${k.padEnd(9)} ${JSON.stringify(v)}`);
  // the real D-pad: 12 up, 13 down, 14 left, 15 right (standing on the quiver)
  await page.evaluate(() => { const el = document.querySelector('#inv [data-key="sock:off:0"]'); if (!el.classList.contains('focus')) el.click(); });
  const f = [await focus()]; for (const b of [12, 13, 15, 14]) f.push(await pad(b));
  check(f.join() === 'off:0,armor:0,off:0,off:1,off:0', `D-pad up, down, right, left: ${f.join(' ')}`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(200); await page.keyboard.press('KeyI'); await page.waitForTimeout(300);
  // below 3/3
  await page.evaluate(async () => { window.__G.player.eq.amulet = null; (await import('./js/entities.js')).computeStats(); });
  await pick(); test(await walk(), 'no Resonance');
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
