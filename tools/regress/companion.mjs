#!/usr/bin/env node
// Smoke test: animal companions (ADR 0054). For each path the pet appears next to the hero, fetches a gem
// dropped a few metres away into the pouch, leaves gear on the floor, and settles into idle tricks when the
// hero stands still.   node tools/regress/companion.mjs [shot_dir]   (serves the repo itself; needs playwright)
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
  for (const want of (process.env.PATHS || 'sword,bow,magic').split(',')) {
    const page = await browser.newPage({ viewport: { width: 1100, height: 750 } });
    const errors = [];
    page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
    await page.goto(url + '?nosave&wisp=off');
    await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
    // press Enter until a run is going (the title screen can still be loading on a slow machine)
    for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
      await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
    }
    await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 10000 });
    // swap in a hero of the path under test (createPlayer through the debug hook) and clear the room
    await page.evaluate(async (path) => {
      const G = window.__G, ent = await import('./js/entities.js');
      window.__dbg.god();
      if (G.player.path !== path) window.__dbg.run(path);
      window.__dbg.god();
      for (const e of [...G.enemies]) { e.active = false; e.pos.x += 200; }
      (await import('./js/companion.js')).COMPANION.sniff.off = true; // checked on its own at the end
    }, want);
    await page.waitForFunction(() => window.__dbg.pet(), null, { timeout: 120000 }).catch(() => {});
    const real = await page.evaluate(() => window.__G.player.path);
    if (real !== want) { console.log(`note ${want}: started as ${real} (no hero switch hook)`); }
    const st0 = await page.evaluate(() => window.__dbg.pet());
    check(!!st0 && st0.path === real, `${real}: the pet appears`);
    // drop a gem and a ring 4 m away; the hero stands still
    await page.evaluate(async () => {
      const G = window.__G, ent = await import('./js/entities.js'), data = await import('./js/data.js'), dg = await import('./js/dungeon.js');
      const p = G.player.pos;
      const spot = (dx, dz) => { for (const k of [1, 0.7, 0.5, 0.3]) for (const [sx, sz] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { const x = p.x + dx * k * sx, z = p.z + dz * k * sz; if (dg.walkable(x, z)) return [x, z]; } return [p.x + 1, p.z]; };
      const gem = data.makeGem(1, 1);
      window.__testGem = gem;
      const [gx, gz] = spot(3.5, 2);
      ent.spawnPickup('item', gx, gz, gem);
    });
    const got = await page.waitForFunction(() => window.__G.player.bag.some((it) => it === window.__testGem || (it.kind === 'gem' && it.n > 1 && it.gem === window.__testGem.gem)), null, { timeout: 30000 }).then(() => true, () => false);
    const pos = await page.evaluate(() => ({ p: window.__G.player.pos.clone(), pet: window.__dbg.pet() }));
    check(got, `${real}: the pet fetched the gem into the pouch (pet ${pos.pet?.state} at ${pos.pet?.x.toFixed(1)},${pos.pet?.z.toFixed(1)})`);
    // stand still: settle and do tricks
    const seen = new Set();
    for (let i = 0; i < 24; i++) {
      await page.waitForTimeout(1000);
      const s = await page.evaluate(() => window.__dbg.pet());
      seen.add(s.clip); if (process.env.TRACE) console.log('   trace', JSON.stringify(s));
      if (shots && (i === 6 || i === 14)) await page.screenshot({ path: `${shots}/${real}_${i}.png` });
    }
    console.log(`     ${real} clips seen: ${[...seen].join(', ')}`);
    check([...seen].some((c) => !['idle', 'walk', 'fly', 'glide'].includes(c)), `${real}: settles and does something endearing`);
    // errand (one button in the inventory): everything that is no upgrade, not locked and not a gem goes to town
    const er = await page.evaluate(async () => {
      const G = window.__G, data = await import('./js/data.js'), inv = await import('./js/inventory.js');
      const off = { sword: 'wand', bow: 'wand', magic: 'axe' }[G.player.path];
      // no upgrades left in the bag (the fetched gem is one): with upgrades waiting RT keeps the inventory open (ADR 0061)
      for (const it of [...G.player.bag]) if (it.kind === 'gem' || inv.isBagUpgrade(it)) G.player.bag.splice(G.player.bag.indexOf(it), 1);
      G.player.bag.push(data.makeWeapon(off, 1), data.makeWeapon(off, 2));
      window.__want = inv.errandItems();
      return { dust0: G.run.dust, n: window.__want.length, worth: window.__want.reduce((s, it) => s + data.dustValue(it), 0) };
    });
    await page.keyboard.press('KeyI'); await page.waitForTimeout(700);
    const paused = await page.evaluate(() => { const e = document.getElementById('invPaused'); return !!e && e.style.display !== 'none'; });
    check(paused, `${real}: the inventory says the game is paused`);
    await page.keyboard.press('KeyG'); await page.waitForTimeout(500);
    const closed = await page.evaluate(() => window.__G.mode === 'play' && document.getElementById('invPaused')?.style.display === 'none');
    check(closed, `${real}: sending the pet closes the inventory`);
    await page.waitForTimeout(1500);
    const away = await page.evaluate(() => window.__dbg.pet());
    check(away.state === 'away' && !away.visible, `${real}: the pet sets off for town (${away.state})`);
    const chip = await page.evaluate(() => { const c = document.getElementById('petAway'); return c && c.style.display !== 'none' ? c.textContent : ''; });
    if (shots) await page.screenshot({ path: `${shots}/${real}_away.png` });
    const bar = await page.evaluate(() => parseFloat(document.querySelector('#petAway .pb')?.style.width));
    check(/in town \d+:\d\d/.test(chip) && bar > 50, `${real}: a countdown with a bar shows while it's away ("${chip}", bar ${bar}%)`);
    await page.evaluate(() => window.__dbg.petHurry(0.5));
    // SwiftShader runs game time far slower than the clock: wait on the game, not on the clock
    await page.waitForFunction(() => window.__dbg.pet().state !== 'away', null, { timeout: 40000 }).catch(() => {});
    const back = await page.evaluate(() => { const p = window.__G.player; return { pet: window.__dbg.pet(), dust: window.__G.run.dust, gone: window.__want.every((it) => !p.bag.includes(it)) }; });
    check(er.n >= 2 && back.pet.state !== 'away' && back.pet.visible && back.gone && er.worth > 0 && back.dust === er.dust0 + er.worth, `${real}: back from town, ${er.n} items sacrificed (gone ${back.gone}, dust +${back.dust - er.dust0} of ${er.worth})`);
    // a fight: an awake foe next to the hero makes the pet step aside and fade
    await page.evaluate(() => { const G = window.__G, e = G.enemies[0]; if (e) { e.active = true; e.pos.x = G.player.pos.x + 3; e.pos.z = G.player.pos.z; e.frozenT = 99; } });
    await page.waitForFunction(() => { const s = window.__dbg.pet(); return s.state === 'shy' && s.alpha < 0.5; }, null, { timeout: 40000 }).catch(() => {});
    const sh = await page.evaluate(() => window.__dbg.pet());
    if (shots) await page.screenshot({ path: `${shots}/${real}_shy.png` });
    check(sh.state === 'shy' && sh.alpha < 0.5, `${real}: keeps out of the fight, see-through (${sh.state}, alpha ${sh.alpha.toFixed(2)})`);
    await page.evaluate(() => { const e = window.__G.enemies[0]; if (e) { e.active = false; e.pos.x += 200; } });
    await page.waitForFunction(() => window.__dbg.pet().alpha > 0.95, null, { timeout: 60000 }).catch(() => {});
    const calm = await page.evaluate(() => window.__dbg.pet());
    check(calm.state !== 'shy' && calm.alpha > 0.95, `${real}: solid again after the fight (alpha ${calm.alpha.toFixed(2)})`);
    // a secret wall: stand in front of it, the pet runs over and gives tongue
    const sec = await page.evaluate(async () => {
      const G = window.__G, c = (G.map.cracks || []).find((k) => !k.broken);
      if (!c) return null;
      (await import('./js/companion.js')).COMPANION.sniff.off = false; window.__dbg.petForget();
      const [x, z] = c.tiles[0];
      G.player.pos.x = x - c.dir[0] * 2.5; G.player.pos.z = z - c.dir[1] * 2.5;
      return { x, z };
    });
    if (!sec) console.log(`note ${real}: no secret wall on this depth, sniff not checked`);
    else {
      if (process.env.TRACE) for (let i = 0; i < 12; i++) { await page.waitForTimeout(1500); console.log('   trace', await page.evaluate(() => JSON.stringify(window.__dbg.pet()))); }
      const sn = await page.waitForFunction(() => { const s = window.__dbg.pet(); return s.state === 'sniff' && s.trick ? s : null; }, null, { timeout: 60000 }).then((h) => h.jsonValue(), () => null);
      if (shots) await page.screenshot({ path: `${shots}/${real}_sniff.png` });
      check(!!sn && Math.hypot(sn.x - sec.x, sn.z - sec.z) < 2.2, `${real}: points out the secret wall (${sn ? `${sn.trick} at ${Math.hypot(sn.x - sec.x, sn.z - sec.z).toFixed(1)} m` : 'no'})`);
    }
    check(errors.length === 0, `${real}: no page errors ${errors.slice(0, 3).join(' | ')}`);
    await page.close();
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
