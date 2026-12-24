#!/usr/bin/env node
// Smoke test: the level-up choice waits until the fight is over (ADR 0075). With an alerted foe next to the
// hero, XP for a level-up must not open the choice; once the foe is dead and a short calm has passed, it opens.
// A hit taken just now also counts as combat.   node tools/regress/levelup-calm.mjs   (serves the repo; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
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
  const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
  page.on('pageerror', (e) => { console.log('pageerror', e.message); fail++; });
  await page.goto(url + '?nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 10000 });
  // wait s seconds of game time (or until the game leaves play mode, which stops the clock)
  const gameTime = async (s) => { const t0 = await page.evaluate(() => window.__G.time); await page.waitForFunction((t) => window.__G.time > t || window.__G.mode !== 'play', t0 + s, { timeout: 60000 }); };
  const why = () => page.evaluate(() => { const G = window.__G, p = G.player; return JSON.stringify({ calm: G.calmT?.toFixed(2), boss: !!G.bossActive, near: G.enemies.filter((e) => e.active && !e.dead).map((e) => Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z).toFixed(1)) }); });

  // 1) an alerted foe right beside the hero: the level-up waits
  await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js');
    window.__dbg.killRoom(); G.god = true;
    const p = G.player, e = ent.spawnEnemy('warrior', p.pos.x + 2, p.pos.z, null, G.biome.id, G.level);
    e.active = true; window.__foe = e;
  });
  await gameTime(0.3); // the fight has been noticed (G.inCombat) before the XP comes in
  await page.evaluate(() => window.__dbg.xp(4000));
  const toastOk = await page.evaluate(() => document.getElementById('toasts').textContent.includes('choose once the fight is over'));
  await gameTime(3);
  let s = await page.evaluate(() => ({ mode: window.__G.mode, ups: window.__G.player.levelUps, inCombat: window.__G.inCombat }));
  check(s.mode === 'play' && s.ups > 0, `level-up held during the fight (mode ${s.mode}, levelUps ${s.ups})`);
  check(s.inCombat === true, 'G.inCombat is true with an alerted foe close by');
  check(toastOk, 'toast says the choice waits for the end of the fight');

  // 2) foe dead -> after the calm the choice opens
  await page.evaluate(() => { window.__dbg.killRoom(); });
  await gameTime(0.6);
  s = await page.evaluate(() => window.__G.mode);
  check(s === 'play', `not opened right after the kill (mode ${s})`);
  await gameTime(2.5);
  s = await page.evaluate(() => window.__G.mode);
  check(s === 'levelup', `level-up choice opens once the fight is over (mode ${s}) ${s === 'levelup' ? '' : await why()}`);
  await page.waitForTimeout(800); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__G.mode === 'play', null, { timeout: 10000 });

  // 3) a hit taken just now counts as combat, even with no foe around
  await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js');
    window.__dbg.killRoom(); G.god = false; G.player.iframes = 0;
    G.player.hp = G.player.stats.maxHp ?? G.player.hp;
    ent.damagePlayer(1, G.player.pos.x + 1, G.player.pos.z, { what: 'test' });
    window.__hitAt = G.time;
    window.__dbg.xp(9000);
  });
  await gameTime(0.5);
  s = await page.evaluate(() => ({ mode: window.__G.mode, ups: window.__G.player.levelUps }));
  check(s.mode === 'play' && s.ups > 0, `level-up held right after a hit (mode ${s.mode})`);
  await gameTime(2.5);
  s = await page.evaluate(() => window.__G.mode);
  check(s === 'levelup', `opens after the calm following the hit (mode ${s})`);
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
