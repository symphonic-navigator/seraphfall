#!/usr/bin/env node
// A newcomer with mouse and keyboard, and the pad beside it (ADR 0109): the first-steps list, two mouse buttons at once,
// Multishot repeating while held, F as the lock key, J without cursor aim, the speaker button giving up its focus,
// shooting a crate in the click preset, and none of it on a gamepad.
//   node tools/regress/kb-newcomer.mjs [root] [shot.png]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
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
  const page = await browser.newPage({ viewport: { width: 1200, height: 660 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  // a gamepad that is only there once the test plugs it in
  await page.addInitScript(() => { window.__pad = null; navigator.getGamepads = () => (window.__pad ? [window.__pad] : []); });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&mods=off`);
  const ev = (f, a) => page.evaluate(f, a);
  await page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 60000 });
  const wait = (sec) => ev((sec) => new Promise((res) => { const t0 = __G.time; const f = () => (__G.time - t0 >= sec ? res() : requestAnimationFrame(f)); f(); }), sec);
  const intro = () => ev(() => document.getElementById('kbIntro').classList.contains('show'));

  await page.click('#muteBtn'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => __G.mode === 'class', null, { timeout: 10000 });
  check(await ev(async () => (await import('./js/audio.js')).AudioState.muted), 'Enter after a click on the speaker leaves it muted');
  check(await ev(() => { const s = document.getElementById('classSel'), r = [...s.children].filter((e) => e.offsetParent !== null || e.offsetHeight).map((e) => e.getBoundingClientRect()); return Math.min(...r.map((x) => x.top)) >= 0 && Math.max(...r.map((x) => x.bottom)) <= innerHeight; }), 'the hero choice fits a laptop window, heading and keys included');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => __G.mode === 'play', null, { timeout: 30000 });
  const calm = () => ev(() => { __dbg.god(); for (const e of [...__G.enemies]) { e.active = false; e.pos.x += 300; } });
  await calm(); await wait(0.3);
  check(await intro(), 'a new hero on the first depth gets the first steps');
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] });

  await page.setViewportSize({ width: 640, height: 360 }); // small from here on: headless frames are slow

  // two buttons at once; the right one repeats while held
  await ev(() => { window.__ms = 0; let was = 0; const p = __G.player; const f = () => { p.mana = 999; if ((p.multiCd || 0) > was + 0.05) window.__ms++; was = p.multiCd || 0; requestAnimationFrame(f); }; f(); });
  const held = () => ev(async () => { const { Mouse, In } = await import('./js/input.js'); return { b: [...Mouse.held].sort().join(), atk: !!In.held.attack }; });
  await page.mouse.move(430, 180); await page.mouse.down(); await wait(0.2);
  await page.mouse.down({ button: 'right' }); await wait(2.5);
  const both = await held(), n = await ev(() => window.__ms);
  check(both.b === '0,2' && both.atk, `left and right button are both held (${both.b})`);
  check(n >= 2, `Multishot repeats while the right button is held (${n} volleys in 2.5 s)`);
  await page.mouse.up(); await wait(0.1);
  check((await held()).b === '2', 'letting go of the left button keeps the right one');
  await page.mouse.up({ button: 'right' }); await wait(0.1);
  check((await held()).b === '', 'no button sticks');

  // F locks the foe under the cursor; J shoots with the aim assist, not at a cursor pointing elsewhere
  // the foe stands where the hero can see it, straight along one axis; the cursor later points the other way
  const dir = await ev(async () => {
    const d = await import('./js/dungeon.js'), p = __G.player.pos, D = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const o = D.find(([x, z]) => d.lineClear(p.x, p.z, p.x + x * 3, p.z + z * 3)) || D[0];
    const e = __dbg.foe('brute', o[0] * 3, o[1] * 3); e.active = true; e.speed = 0; window.__foe = e; return o;
  });
  await page.keyboard.down('KeyF'); await wait(0.2);
  check(await ev(() => __G.player.lock === window.__foe), 'F locks on to a foe in the mouse presets');
  await page.keyboard.up('KeyF'); await wait(0.6);
  check(await ev(() => !__G.player.lock), 'letting go of F frees the lock');
  const away = await ev(([x, z]) => { const v = __G.player.pos.clone(); v.x -= x * 4; v.z -= z * 4; v.y = 0; v.project(__G.camera); const r = document.body.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; }, dir);
  await page.mouse.move(away.x, away.y);
  await ev(([x, z]) => { __G.player.face = Math.atan2(x, z); window.__foe.hp = window.__foe.maxHp = 1e6; }, dir);
  await page.keyboard.down('KeyJ'); await wait(0.5);
  const face = await ev(() => __G.player.face);
  await page.keyboard.up('KeyJ');
  check(Math.sin(face) * dir[0] + Math.cos(face) * dir[1] > 0.8, `J shoots the foe in front, not at the cursor behind (face ${face.toFixed(2)}, foe towards ${dir})`);
  await ev(() => { window.__foe.active = false; window.__foe.pos.x += 300; });

  // the rest of the list, then it leaves for good
  for (const k of ['KeyW', 'Digit1', 'Space', 'KeyQ']) { await page.keyboard.down(k); await wait(0.15); await page.keyboard.up(k); await wait(0.1); }
  await page.keyboard.press('KeyM'); await wait(0.2); await page.keyboard.press('KeyM');
  await wait(3);
  check(!(await intro()) && await ev(() => localStorage.getItem('seraphfall.kbIntro') === '1'), 'every step done: the list leaves for good');

  // click preset: a crate is shot, not walked into
  await ev(async () => (await import('./js/input.js')).setControlPreset('click'));
  const spot = await ev(() => { const G = __G, p = G.player.pos, b = { x: p.x + 3, z: p.z, r: 0.45, h: 0.7, broken: true }; window.__crate = b; const v = p.clone(); v.x = b.x; v.z = b.z; v.y = 0; v.project(G.camera); const r = document.body.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await ev(() => { const real = __G.built.breakables || []; window.__real = real; __G.built.breakables = [{ ...window.__crate, broken: false, mesh: { rotation: {}, position: {}, scale: {} }, iT: 9, hp: 9, wob: 0, base: {}, stub: true }]; });
  await page.mouse.move(spot.x, spot.y); await page.mouse.down();
  await page.waitForTimeout(300);
  const intent = await ev(async () => (await import('./js/mouse.js')).mouseDebug().intent);
  await page.mouse.up(); await ev(() => { __G.built.breakables = window.__real; });
  check(intent === 'stand', `a click on a crate shoots it (${intent})`);
  await ev(async () => (await import('./js/input.js')).setControlPreset('wasd'));

  // the pad: one Multishot per press as before, and no first steps
  await ev(() => localStorage.removeItem('seraphfall.kbIntro'));
  await wait(1.5);
  await ev(() => { window.__ms = 0; window.__pad = { id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: i === 2, value: i === 2 ? 1 : 0 })) }; });
  await wait(2.5);
  const pad = await ev(async () => ({ n: window.__ms, dev: (await import('./js/input.js')).In.lastDevice, g: document.querySelector('#skBow .glyph').textContent }));
  check(pad.n === 1 && pad.dev === 'pad' && pad.g === 'X', `on the pad a held X is one Multishot and the glyphs are its own (${JSON.stringify(pad)})`);
  check(!(await intro()), 'no first steps on the pad');
} catch (e) { fail++; console.log('FAIL', e.message); } finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
