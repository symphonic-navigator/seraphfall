#!/usr/bin/env node
// Smoke test: keyboard + mouse controls (ADR 0072).
//   WASD + mouse: left click fires at the cursor, right click is the X skill, 1 the Y skill, Tab/M map, Ctrl+M mute,
//   hover target, glyphs on the skill bar; inventory right click equips (never drops); Blade holds A to keep swinging;
//   click to move walks to the clicked floor; F / Enter talk in town; keyboard-only preset shows J/K/L.
//   node tools/regress/controls.mjs [root]   (serves the repo, or the given folder; needs playwright)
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
  await page.goto(url + '?nosave&wisp=off&dev=1'); // dev mode: the Blade is dev-only for now (ADR 0057)
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  const calm = () => page.evaluate(() => { window.__dbg.god(); for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 300; } });
  await page.evaluate(async () => {
    const G = window.__G;
    if (G.player.path !== 'bow') window.__dbg.run('bow');
    (await import('./js/input.js')).setControlPreset('wasd');
  });
  await page.waitForTimeout(800);
  await calm();
  check(await page.evaluate(() => window.__G.player.path === 'bow'), 'a Hunter run');
  // screen point of a floor spot relative to the hero
  const screenOf = (dx, dz) => page.evaluate(([dx, dz]) => {
    const G = window.__G, p = G.player.pos, v = p.clone(); v.x += dx; v.z += dz; v.y = 0; v.project(G.camera);
    const r = G.renderer.domElement.getBoundingClientRect();
    return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height };
  }, [dx, dz]);
  // count the hero's shots (bowCd jumps) while fn runs, and wait for game time, not real time (headless frames are slow)
  const startShots = () => page.evaluate(() => { const G = window.__G, p = G.player; window.__sh = { n: 0, was: 0, t0: G.time }; const tick = () => { const w = window.__sh; if (!w) return; if ((p.bowCd || 0) > w.was + 0.02) w.n++; w.was = p.bowCd || 0; requestAnimationFrame(tick); }; tick(); });
  const stopShots = () => page.evaluate(() => { const n = window.__sh.n; window.__sh = null; return n; });
  const gameWait = (sec) => page.evaluate((sec) => new Promise((res) => { const t0 = window.__G.time; const f = () => (window.__G.time - t0 >= sec ? res() : requestAnimationFrame(f)); f(); }), sec);
  const mana = () => page.evaluate(() => { const p = window.__G.player; p.mana = 999; });

  // 1) glyphs follow the preset
  await page.mouse.move(600, 300); await page.mouse.move(640, 320);
  await page.waitForTimeout(200);
  check(await page.evaluate(() => document.querySelector('#skSword .glyph')?.textContent) === 'LMB', 'skill bar shows LMB for the primary in WASD + mouse');

  // 2) left click held fires toward the cursor
  const east = await screenOf(6, 0);
  await page.mouse.move(east.x, east.y);
  await startShots(); await page.mouse.down(); await gameWait(0.8);
  const shot = await page.evaluate(() => ({ face: window.__G.player.face }));
  await page.mouse.up(); shot.n = await stopShots();
  check(shot.n >= 2, `holding the left button keeps shooting (${shot.n} shots in 0.8 game seconds)`);
  check(Math.abs(Math.sin(shot.face) - 1) < 0.15, `the hero faces the cursor (face ${shot.face.toFixed(2)}, east = 1.57)`);

  // 3) right click = Multishot, 1 = trap
  await mana(); await page.waitForTimeout(300);
  await page.mouse.click(east.x, east.y, { button: 'right' }); await page.waitForTimeout(200);
  check(await page.evaluate(() => (window.__G.player.multiCd || 0) > 0), 'right click casts the X skill (Multishot)');
  await mana();
  const t0 = await page.evaluate(() => window.__G.player.trapCd || 0);
  await page.keyboard.press('Digit1'); await page.waitForTimeout(200);
  const t1 = await page.evaluate(() => ({ cd: window.__G.player.trapCd || 0, traps: (window.__G.traps || []).length }));
  check(t1.cd > t0 || t1.traps > 0, `1 sets the snare trap (cd ${t1.cd}, traps ${t1.traps})`);

  // 4) Tab / M toggle the map, Ctrl+M mutes, M alone does not
  await page.keyboard.press('Tab'); await page.waitForTimeout(150);
  const m1 = await page.evaluate(() => !!window.__G.bigmap);
  await page.keyboard.press('KeyM'); await page.waitForTimeout(150);
  const m2 = await page.evaluate(() => !!window.__G.bigmap);
  check(m1 && !m2, 'Tab opens the map, M closes it');
  const mute0 = await page.evaluate(async () => (await import('./js/audio.js')).AudioState.muted);
  await page.keyboard.down('ControlLeft'); await page.keyboard.press('KeyM'); await page.keyboard.up('ControlLeft'); await page.waitForTimeout(150);
  const mute1 = await page.evaluate(async () => (await import('./js/audio.js')).AudioState.muted);
  check(mute0 !== mute1 && !(await page.evaluate(() => !!window.__G.bigmap)), 'Ctrl+M toggles mute and leaves the map shut');
  if (mute1) { await page.keyboard.down('ControlLeft'); await page.keyboard.press('KeyM'); await page.keyboard.up('ControlLeft'); }

  // 5) hover target
  await page.evaluate(() => { const e = window.__dbg.foe('brute', 4, 0); e.active = true; window.__foe = e; e.speed = 0; e.ai && (e.ai.frozen = true); });
  const fs = await page.evaluate(() => { const G = window.__G, e = window.__foe, v = e.pos.clone(); v.y = 0.4 + e.r * 0.9; v.project(G.camera); const r = G.renderer.domElement.getBoundingClientRect(); return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; });
  await page.mouse.move(fs.x, fs.y); await page.waitForTimeout(150);
  check(await page.evaluate(() => window.__G.hover === window.__foe), 'the foe under the cursor is the hover target');
  await page.evaluate(() => { const e = window.__foe; e.pos.x += 300; e.active = false; });

  // 6) inventory: right click equips, never drops
  await page.evaluate(async () => {
    const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    p.bag.length = 0; window.__up = d.makeWeapon('bow', 9, { roll: 1.2 }); p.bag.push(window.__up); inv.onInventoryChanged();
  });
  await page.keyboard.press('KeyI'); await page.waitForTimeout(400);
  const key = await page.evaluate(() => `bag:${window.__up.id}`);
  const el = page.locator(`#inv [data-key="${key}"]`);
  check(await el.count() === 1, 'the new bow shows in the bag');
  if (await el.count()) { await el.click({ button: 'right' }); await page.waitForTimeout(300); }
  const eq = await page.evaluate(() => ({ main: window.__G.player.eq.main === window.__up, dropped: (window.__G.pickups || []).some((k) => k.item === window.__up) }));
  check(eq.main && !eq.dropped, `right click equips the bow (equipped ${eq.main}, dropped ${eq.dropped})`);
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  // 7) click to move
  await page.evaluate(async () => { (await import('./js/input.js')).setControlPreset('click'); });
  await calm();
  let best = null;
  for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [-3, -3]]) {
    const ok = await page.evaluate(async ([dx, dz]) => { const d = await import('./js/dungeon.js'), p = window.__G.player.pos; return d.walkable(p.x + dx, p.z + dz) && d.lineClear(p.x, p.z, p.x + dx, p.z + dz); }, [dx, dz]);
    if (ok) { best = [dx, dz]; break; }
  }
  if (best) {
    const start = await page.evaluate(() => ({ x: window.__G.player.pos.x, z: window.__G.player.pos.z }));
    const tgt = await screenOf(best[0], best[1]);
    await page.mouse.click(tgt.x, tgt.y);
    await gameWait(2); // 4 m at ~6 m/s
    const end = await page.evaluate(() => ({ x: window.__G.player.pos.x, z: window.__G.player.pos.z }));
    const left = Math.hypot(start.x + best[0] - end.x, start.z + best[1] - end.z);
    if (left >= 0.8) console.log('     walk', JSON.stringify({ start, best, end, dbg: await page.evaluate(async () => (await import('./js/mouse.js')).mouseDebug()) }));
    check(left < 0.8, `a click on the floor walks there (${left.toFixed(2)} m short)`);
  } else check(false, 'found a free floor spot to click');
  // Shift + click attacks in place, no walking
  await page.mouse.move(east.x, east.y);
  const s0 = await page.evaluate(() => ({ x: window.__G.player.pos.x }));
  await startShots(); await page.keyboard.down('ShiftLeft'); await page.mouse.down(); await gameWait(0.8); await page.mouse.up(); await page.keyboard.up('ShiftLeft');
  const s1 = await page.evaluate(() => ({ x: window.__G.player.pos.x })); s1.n = await stopShots();
  check(s1.n >= 2 && Math.abs(s1.x - s0.x) < 0.3, `Shift + click shoots in place (${s1.n} shots, moved ${Math.abs(s1.x - s0.x).toFixed(2)} m)`);

  // 8) keyboard only: the old keys show
  await page.evaluate(async () => { (await import('./js/input.js')).setControlPreset('keys'); });
  await page.keyboard.press('KeyW'); await page.waitForTimeout(200);
  check(await page.evaluate(() => document.querySelector('#skSword .glyph')?.textContent) === 'J', 'keyboard only shows J on the skill bar');
  await page.evaluate(async () => { (await import('./js/input.js')).setControlPreset('wasd'); });

  // 9) the Blade keeps swinging while A is held
  await page.evaluate(() => window.__dbg.run('sword')); await page.waitForTimeout(1500); await calm();
  // count swings per game second (headless frames are slow and dt is capped, so real time says little)
  await page.evaluate(() => { const G = window.__G, p = G.player; window.__sw = { n: 0, was: 0, t0: G.time }; const tick = () => { const w = window.__sw; if (!w) return; if (p.atkT > w.was + 0.05) w.n++; w.was = p.atkT; requestAnimationFrame(tick); }; tick(); });
  await page.keyboard.down('KeyJ');
  await page.waitForFunction(() => window.__G.time - window.__sw.t0 > 2.5, null, { timeout: 60000 }).catch(() => {});
  await page.keyboard.up('KeyJ');
  const n = await page.evaluate(() => { const n = window.__sw.n; window.__sw = null; return n; });
  check(n >= 3, `holding the attack key keeps the Blade's combo going (${n} swings in 2.5 game seconds)`);

  // 10) town: F and Enter talk to the NPC the prompt names
  await page.evaluate(() => window.__dbg.town()); await page.waitForTimeout(4000);
  const npc = await page.evaluate(() => { const o = window.__G.built?.town?.interact?.find((x) => x.npc); if (!o) return null; window.__dbg.tp(o.x + 1, o.z); return o.label; });
  if (npc) {
    await page.waitForTimeout(300);
    const pr = await page.evaluate(() => document.getElementById('prompt')?.textContent || '');
    check(/^F /.test(pr), `the town prompt names F on keyboard + mouse ("${pr}")`);
    await page.keyboard.press('Enter'); await page.waitForTimeout(400);
    check(await page.evaluate(() => window.__G.mode !== 'play'), `Enter talks to ${npc} (mode ${await page.evaluate(() => window.__G.mode)})`);
  } else check(false, 'reached the town');
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
