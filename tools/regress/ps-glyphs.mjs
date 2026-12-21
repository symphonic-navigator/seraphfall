#!/usr/bin/env node
// Smoke test: PlayStation glyphs (ADR 0074). A fake DualSense (navigator.getGamepads) presses Cross: the skill bar
// shows ✕ □ △ ○ L1 R1 L2 with Sony colours; a fake Xbox pad switches back to A X Y B; the id test knows the real ids.
//   node tools/regress/ps-glyphs.mjs [root]   (serves the repo, or the given folder; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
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
  // a fake pad whose id and pressed buttons the test sets through window.__pad
  await page.addInitScript(() => {
    window.__pad = null;
    navigator.getGamepads = () => {
      const p = window.__pad; if (!p) return [];
      return [{ id: p.id, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: p.down === i, value: p.down === i ? 1 : 0 })) }];
    };
  });
  await page.goto(url + '?nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(() => { window.__dbg.god(); for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 300; } });
  const frames = (n) => page.evaluate((n) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? res() : requestAnimationFrame(f)); f(); }), n);
  const bar = () => page.evaluate(() => ['skSword', 'skBow', 'skSpell', 'skDodge', 'skHeal', 'skPortal', 'skLock'].map((id) => document.querySelector(`#${id} .glyph`)?.textContent).join(' '));
  // a pad press: hold the button a few frames, then let go (D-pad left does nothing in play)
  const press = async (id, btn = 14) => { await page.evaluate(([id, btn]) => { window.__pad = { id, down: btn }; }, [id, btn]); await frames(4); await page.evaluate(() => { window.__pad.down = -1; }); await frames(4); };

  const ids = await page.evaluate(async () => {
    const { isPlayStationPad: ps } = await import('./js/input.js');
    return [ps('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)'), ps('054c-09cc-Wireless Controller'), ps('Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 05c4)'),
      ps('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)'), ps('045e-02ea-Microsoft X-Box One pad')];
  });
  check(ids.join() === 'true,true,true,false,false', `pad ids: DualSense, DualShock 4 (Firefox, Chrome) are PlayStation, Xbox ones are not (${ids})`);

  await press('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)');
  const psBar = await bar();
  check(psBar === '✕ □ △ ○ L1 R1 L2', `DualSense: skill bar shows PlayStation glyphs (${psBar})`);
  const col = await page.evaluate(() => getComputedStyle(document.querySelector('#skSword .glyph')).color);
  check(col === 'rgb(122, 168, 255)', `Cross is blue on a dark cap (${col})`);
  check(await page.evaluate(() => document.querySelector('#invHint .glyph')?.textContent) === 'Create', 'the inventory hint names the Create button');

  await press('Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)');
  const xbBar = await bar();
  check(xbBar === 'A X Y B LB RB LT', `Xbox pad: back to Xbox glyphs (${xbBar})`);
  const xcol = await page.evaluate(() => getComputedStyle(document.querySelector('#skSword .glyph')).backgroundColor);
  check(xcol === 'rgb(58, 168, 74)', `A is green again (${xcol})`);

  await press('054c-0ce6-Wireless Controller', 9); // Options opens the pause menu
  check(await page.evaluate(() => window.__G.mode) === 'pause', 'Options opens the pause menu');
  const legend = await page.evaluate(() => [...document.querySelectorAll('#pause [data-glyph="rt"]')].map((e) => e.textContent).join());
  check(legend === 'R2', `pause legend: RT reads R2 on PlayStation (${legend})`);
} catch (e) { fail++; console.log('error', e.message); }
finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
