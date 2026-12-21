#!/usr/bin/env node
// Regression: taking the keybearer's key stirs one more omen on the depth (ADR 0082). Kills the keybearer, walks
// the hero onto the key and checks: one omen more, marked NEW in the HUD chip and the banner, foes already on
// the depth catch up with it (Frenzy speed), no omen when every omen of the pool is already active.
//   node tools/regress/key-omen.mjs [shot.png]     (serves the repo itself; needs playwright, see tools/lab)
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
try {
  await page.goto(url + '?nosave&wisp=off&pet=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  // depth 1 pool: leave only Frenzy free, so the key must pick it and living foes must speed up
  const before = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js');
    window.__dbg.god();
    const pool = Object.keys(m.MODIFIERS).filter((k) => m.MODIFIERS[k].minL <= G.level && k !== 'frenzy');
    m.setModifiers(pool); m.applyModifierEnv();
    const kb = G.enemies.find((e) => e.keybearer && !e.dead);
    const other = G.enemies.find((e) => !e.dead && !e.keybearer && !e.isBoss);
    window.__other = other;
    return { mods: [...G.mods], kb: !!kb, speed: other?.speed };
  });
  check(before.kb, 'the depth has a keybearer');
  await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js');
    const kb = G.enemies.find((e) => e.keybearer && !e.dead);
    for (const e of G.enemies) if (e !== kb && e !== window.__other && !e.dead) { e.active = false; e.pos.x += 200; }
    ent.damageEnemy(kb, 1e7, 'myth');
  });
  await page.waitForFunction(() => window.__G.pickups.some((pk) => pk.kind === 'key'), null, { timeout: 60000 });
  check(await page.evaluate((n) => !window.__G.keyHeld && window.__G.mods.length === n, before.mods.length), 'no new omen before the key is taken');
  await page.evaluate(() => { const G = window.__G, pk = G.pickups.find((q) => q.kind === 'key'); G.player.pos.x = pk.x; G.player.pos.z = pk.z; window.__other.active = false; });
  await page.waitForFunction(() => window.__G.keyHeld, null, { timeout: 60000 });
  if (shots) await page.screenshot({ path: shots.replace(/\.png$/, '-banner.png') });
  await page.waitForTimeout(700);
  const after = await page.evaluate(() => {
    const G = window.__G;
    return { mods: [...G.mods], fresh: G.modNew, speed: window.__other?.speed,
      chip: document.querySelector('#mods .mod.new')?.textContent || '', banner: document.querySelector('#banner p')?.textContent || '' };
  });
  check(after.mods.length === before.mods.length + 1 && after.fresh === 'frenzy', `one omen added: ${after.fresh} (${before.mods.length} -> ${after.mods.length})`);
  check(/Frenzy/.test(after.chip) && /new/i.test(after.chip), `HUD chip marked NEW: "${after.chip}"`);
  check(/Frenzy/.test(after.banner), `banner names the omen: "${after.banner}"`);
  check(before.speed && Math.abs(after.speed / before.speed - 1.3) < 0.01, `a living foe caught up with Frenzy (${before.speed?.toFixed(2)} -> ${after.speed?.toFixed(2)})`);
  if (shots) await page.screenshot({ path: shots });
  const none = await page.evaluate(async () => (await import('./js/modifiers.js')).keyOmen());
  check(none === null, 'no omen added when the whole pool is already active');
  const saved = await page.evaluate(async () => (await import('./js/save.js')).depthRecord()?.modNew ?? 'n/a');
  check(saved === 'frenzy', `depth record keeps the NEW mark (${saved})`);
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
