#!/usr/bin/env node
// Regression: skill bar hints (Chris 2026-12-21). The Hunter's trap slot blinks while a named elite or Uber Elite
// is awake nearby and the trap is ready; the bar shows D-pad down = Map (lit while open) and D-pad up = Upgrade,
// which glows with a "+N" while an item upgrade waits.
//   node tools/regress/hud-hints.mjs [shot_dir] [root]   (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
await page.addInitScript(() => {
  const btn = () => Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
  window.__pad = { connected: false, mapping: 'standard', axes: [0, 0, 0, 0], buttons: btn(), id: 'fake', index: 0 };
  navigator.getGamepads = () => [window.__pad.connected ? window.__pad : null];
});
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const has = (id, cls) => page.evaluate(([id, cls]) => document.getElementById(id)?.classList.contains(cls) || false, [id, cls]);
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  await page.waitForFunction(() => window.__G.mode === 'title', null, { timeout: 60000 });
  await wait(1500);
  await page.evaluate(() => window.__dbg.start('bow'));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player && window.__G.map && !window.__G.map.isTown, null, { timeout: 120000 });
  await wait(1500);
  await page.evaluate(() => { window.__dbg.god(); const G = window.__G; for (const e of G.enemies) if (e.named) { e.hp = 0; e.dead = true; } });
  await wait(600);
  check(await page.evaluate(() => !!document.getElementById('skMap') && !!document.getElementById('skUpg')), 'skill bar has Map and Upgrade slots');
  check(!(await has('skSpell', 'hint')), 'trap slot calm with no elite around');
  // an elite next to the hero, awake
  await page.evaluate(() => { const e = window.__dbg.elite(); e.active = true; e.passive = true; window.__G.player.trapCd = 0; window.__G.player.mana = 999; });
  await wait(800);
  check(await has('skSpell', 'hint'), 'trap slot blinks while an elite is near and the trap is ready');
  if (shots) await page.screenshot({ path: path.join(shots, 'hud-trap-hint.png') });
  await page.evaluate(() => { window.__G.player.trapCd = 5; });
  await wait(400);
  check(!(await has('skSpell', 'hint')), 'no blink while the trap is on cooldown');
  await page.evaluate(() => { for (const e of window.__G.enemies) if (e.named) { e.hp = 0; e.dead = true; } window.__G.player.trapCd = 0; });
  await wait(400);
  check(!(await has('skSpell', 'hint')), 'blink stops once the elite is dead');
  // upgrade slot
  await page.evaluate(() => { window.__G.upgradesN = 0; });
  await wait(300);
  check(!(await has('skUpg', 'glow')), 'Upgrade slot dim with nothing to put on');
  await page.evaluate(() => { window.__G.upgradesN = 2; });
  await wait(300);
  check(await has('skUpg', 'glow'), 'Upgrade slot glows while an upgrade waits');
  check(await page.evaluate(() => document.getElementById('skUpgN').textContent === '+2'), 'Upgrade slot shows the count');
  // map slot lights while the map is open
  await page.keyboard.press('KeyN'); await wait(700);
  check(await has('skMap', 'on'), 'Map slot lit while the map is open');
  if (shots) await page.screenshot({ path: path.join(shots, 'hud-map-upgrade.png') });
  await page.keyboard.press('KeyN'); await wait(700);
  check(!(await has('skMap', 'on')), 'Map slot back to normal when the map closes');
  // inventory: D-pad up = Upgrade all, like the quick upgrade in play (Chris 2026-12-21)
  const pad = async (b) => {
    await page.evaluate((b) => { window.__pad.connected = true; window.__pad.buttons[b] = { pressed: true, value: 1 }; }, b);
    await wait(500);
    await page.evaluate((b) => { window.__pad.buttons[b] = { pressed: false, value: 0 }; }, b);
    await wait(500);
  };
  const invOpen = () => page.evaluate(() => window.__G.mode === 'inventory' || document.getElementById('inv')?.classList.contains('show'));
  await page.evaluate(() => { window.__G.upgradesN = 0; });
  await page.keyboard.press('KeyI'); await wait(800);
  check(await invOpen(), 'inventory opens');
  const f0 = await page.evaluate(() => document.querySelector('#inv .focus')?.outerHTML.slice(0, 80) || '');
  await pad(12);
  check(await invOpen(), 'D-pad up with nothing to put on keeps the inventory open');
  check(await page.evaluate((f0) => (document.querySelector('#inv .focus')?.outerHTML.slice(0, 80) || '') === f0, f0), 'D-pad up no longer moves the focus in the inventory');
  check(await page.evaluate(() => [...document.querySelectorAll('#inv [data-glyph="upgradeAll"]')].every((g) => g.textContent === '▲')), 'inventory shows ▲ for Upgrade all on the pad');
  // a far better armour in the bag: D-pad up puts it on
  const before = await page.evaluate(async () => {
    const { makeArmor } = await import('/js/data.js');
    const G = window.__G, it = makeArmor(40);
    G.player.bag.push(it); window.__testArmor = it;
    return G.player.eq.armor?.id;
  });
  await page.keyboard.press('KeyI'); await wait(500);
  if (!(await invOpen())) { await page.keyboard.press('KeyI'); await wait(800); }
  await pad(12);
  check(await page.evaluate(() => window.__G.player.eq.armor === window.__testArmor), 'D-pad up in the inventory puts the upgrade on');
  if (await invOpen()) { await page.keyboard.press('Escape'); await wait(500); }
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (e) {
  console.log('FAIL', e.message); fail++;
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
