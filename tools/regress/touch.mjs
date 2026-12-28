#!/usr/bin/env node
// Smoke test: touch controls on a phone-sized screen (ADR 0136), with real multi-touch events.
//   stick walks, second thumb aims and shoots, held Multishot casts, lock toggles, bag / pause / prompt / hint buttons,
//   the "turn your phone" screen pauses, "my screen does not turn" plays with the game turned by 90 degrees
//   node tools/regress/touch.mjs [root] [outdir for screenshots]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..')), out = process.argv[3];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const ctx = await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage(), cdp = await ctx.newCDPSession(page);
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) });
  const G = (f, a) => page.evaluate(f, a), mode = () => G(() => window.__G.mode), dbg = () => G(() => window.__touch());
  const until = (f, a) => page.waitForFunction(f, a, { timeout: 40000 }).then(() => true, () => false);
  const inMode = (m) => until((m) => window.__G?.mode === m, m);
  const shot = async (n) => { if (out) { await page.waitForTimeout(500); await page.screenshot({ path: path.join(out, `${n}.png`) }); } };
  await page.goto(`http://localhost:${server.address().port}/?wisp=off`);
  check(await inMode('title'), 'title on a phone');
  check(await G(() => document.documentElement.classList.contains('touch')), 'recognised as a touch device');
  await page.locator('#titleMenu .opt').first().tap(); await inMode('class'); await shot('class');
  await page.locator('#classSel > .hint:last-child .glyph').first().tap();
  check(await inMode('play'), 'the hint line\'s sign starts the run');
  await page.waitForTimeout(500);
  await G(() => { window.__dbg.god(); window.__dbg.legendary(1); });
  const pos = () => G(() => ({ x: window.__G.player.pos.x, z: window.__G.player.pos.z, face: window.__G.player.face }));

  // both thumbs
  const a = await pos();
  await touch('touchStart', [[120, 280, 1]]); await touch('touchMove', [[180, 280, 1]]);
  check(await until((x) => window.__G.player.pos.x > x + 1, a.x), 'left thumb walks');
  await touch('touchStart', [[180, 280, 1], [780, 330, 2]]); await touch('touchMove', [[180, 280, 1], [780, 290, 2]]);
  await page.waitForTimeout(600);
  let d = await dbg();
  check(d.fingers === 2 && d.held.attack && d.aim.y === -1 && d.move.x === 1, 'right thumb shoots and aims while the left one walks');
  check(Math.abs(Math.abs((await pos()).face) - Math.PI) < 0.2, 'the hero faces where the right thumb slides');
  await shot('fight'); await touch('touchEnd', []); d = await dbg();
  check(d.fingers === 0 && !d.held.attack && !d.move.x, 'letting go stops both');
  // Multishot
  const m0 = await G(() => { const p = window.__G.player; p.mana = p.stats.maxMana; return p.mana; });
  await touch('touchStart', [[716, 278, 3]]);
  check(await until((m) => window.__G.player.mana < m - 3, m0), 'the Multishot button casts'); await touch('touchEnd', []);
  await page.locator('#skLock').tap(); check((await dbg()).held.lock === true, 'lock stays on after a tap');
  await page.locator('#skLock').tap(); check((await dbg()).held.lock === false, 'and off after the next');
  // bag
  await page.locator('#skInv').tap(); check(await inMode('inv'), 'bag button');
  await page.waitForTimeout(400); check(await mode() === 'inv', 'the tap that opened the bag does nothing in it');
  await page.locator('.flt').nth(2).tap(); await page.waitForTimeout(300); await page.locator('.ppage').nth(1).tap(); await page.waitForTimeout(300); await shot('pouch');
  await page.locator('#invHints > span', { hasText: 'Lock pair' }).tap();
  check(await until(() => /Unlock pair/.test(document.getElementById('invHints').textContent)), 'hint lines are buttons');
  await page.locator('#tBack').tap(); check(await inMode('play'), 'the round button closes');
  // the size of the walking stick (ADR 0144): four steps, drawn at once, the thumb travels further, and it is remembered
  await page.locator('#skPause').tap(); await inMode('pause'); await page.waitForTimeout(400);
  const ring = () => G(() => parseFloat(getComputedStyle(document.getElementById('tStick'), '::before').width) / window.__touch().k);
  const row = page.locator('#optStick'), r0 = await ring(), seen = [await row.textContent()];
  for (let i = 0; i < 3; i++) { const b = await row.boundingBox(); await page.touchscreen.tap(b.x + b.width * 0.8, b.y + b.height / 2); await page.waitForTimeout(150); seen.push(await row.textContent()); }
  check(/Normal/.test(seen[0]) && /20 %/.test(seen[1]) && /35 %/.test(seen[2]) && /50 %/.test(seen[3]), `joystick row: ${seen.join(' | ')}`);
  check(Math.abs(r0 - 108) < 1 && Math.abs(await ring() - 162) < 1 && await page.locator('#tStick').evaluate((e) => getComputedStyle(e.parentNode).display === 'block'), 'the stick is drawn half as big again, beside the menu');
  await shot('stick'); await page.locator('#tBack').tap(); await inMode('play');
  await touch('touchStart', [[120, 280, 1]]); await touch('touchMove', [[150, 280, 1]]); const half = (await dbg()).move.x; await touch('touchEnd', []);
  check(half > 0.3 && half < 0.45, `and the thumb travels further (30 px: ${half.toFixed(2)}, was 0.71)`);
  check(await G(() => localStorage.getItem('seraphfall.stick')) === '1.5', 'the size is remembered');
  // turning
  await page.setViewportSize({ width: 390, height: 844 });
  check(await inMode('pause') && await page.locator('#turn').isVisible(), 'upright: the game pauses and asks to turn the phone');
  await page.locator('#turn [data-t=side]').tap(); await page.waitForTimeout(500);
  check(!(await page.locator('#turn').isVisible()), 'a screen that does not turn can play anyway');
  await shot('sideways'); await page.locator('#tBack').tap(); await inMode('play');
  const b = await pos();
  await touch('touchStart', [[110, 180, 1]]); await touch('touchMove', [[110, 120, 1]]); // towards the glass' top = the player's left
  check(await until((x) => window.__G.player.pos.x < x - 0.5, b.x), 'turned: the stick follows the turned picture');
  await touch('touchEnd', []);
  await page.setViewportSize({ width: 915, height: 412 }); await page.waitForTimeout(500); await shot('android');
  check(Math.abs((await dbg()).w - 915) < 1, 'turned back to landscape: normal again');
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
