#!/usr/bin/env node
// Regression: mimics (js/mimic.js, ADR 0096) and the Nasty Surprise omen. Checks the share of mimics with and without
// the omen, none on depth 1, the wake-up bite on touch, the stun when the hero strikes first, all four moves, that a
// roll tears free of the tongue, the chest's loot on death, save/restore (disguise and wounds kept), and that a depth
// built before the omen existed still rolls its old omens. ~1.5 min on SwiftShader.
//   node tools/regress/mimic.mjs     (serves the repo itself; needs playwright, see tools/lab)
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

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
try {
  await page.goto(url + '?nosave&wisp=off&pet=off');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  // the hero stands in an empty hall on depth 3
  await page.evaluate(async () => {
    window.__m = await import('./js/mimic.js'); window.__mods = await import('./js/modifiers.js'); window.__sv = await import('./js/save.js'); window.__ent = await import('./js/entities.js');
  });
  const setup = (L = 3) => page.evaluate((L) => {
    window.__dbg.goto(L, 77); const G = window.__G; G.mods = []; window.__dbg.god();
    for (const e of G.enemies) { e.dead = true; e.model.group.visible = false; if (e.plate) e.plate.visible = false; } G.enemies.length = 0;
    const r = G.map.rooms.filter((q) => !q.start && !q.stairs && !q.branch).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    r.cleared = true; r.activated = true; G.player.pos.set(Math.floor(r.cx) - 2, 0, Math.floor(r.cy)); G.player.iframes = 0; G.hunt = { t: 1e9 };
    return G.level;
  }, L);
  const until = (fn, arg, ms = 25000) => page.waitForFunction(fn, arg, { timeout: ms, polling: 'raf' }).then(() => true, () => false);

  await setup();
  const share = await page.evaluate(() => {
    const G = window.__G, n = 20000, count = () => { let c = 0; for (let i = 0; i < n; i++) if (window.__m.rollMimic()) c++; return c / n; };
    const plain = count(); G.mods = ['nasty']; const nasty = count(); G.mods = [];
    const L = G.level; G.level = 1; const d1 = count(); G.level = L;
    return { plain, nasty, d1 };
  });
  check(Math.abs(share.plain - 0.1) < 0.012, `one chest in ten is a mimic (${(share.plain * 100).toFixed(1)} %)`);
  check(Math.abs(share.nasty - 0.4) < 0.02, `Nasty Surprise: ${(share.nasty * 100).toFixed(1)} %`);
  check(share.d1 === 0, 'none on depth 1');
  const omen = await page.evaluate(() => {
    const G = window.__G, M = window.__mods, b = G.levelBuild; let old = 0, now = 0;
    for (let i = 0; i < 400; i++) { G.levelBuild = {}; if (M.rollModifiers(3, false).includes('nasty')) old++; G.levelBuild = { nasty: 1 }; if (M.rollModifiers(3, false).includes('nasty')) now++; }
    G.levelBuild = b; G.mods = [];
    return { old, now, fresh: b?.nasty, text: M.MODIFIERS.nasty.desc };
  });
  check(omen.old === 0 && omen.now > 20 && omen.fresh === 1, `fresh depths roll Nasty Surprise (${omen.now}/400), older saves never (${omen.old})`);
  check(!/mimic|chest/i.test(omen.text), `its text only hints: "${omen.text}"`);

  // touch: it bites
  await page.evaluate(() => { const G = window.__G; const c = window.__c = window.__dbg.mimic(4, 0); c.nextPeek = 0; window.__hp = G.player.hp; });
  check(await until(() => window.__c.model.mimic.peek.visible && window.__c.model.mimic.lid.rotation.z > 0.05), 'the tell: the lid lifts, eyes glow');
  await page.waitForTimeout(900);
  await page.evaluate(() => { const p = window.__G.player; p.pos.x = window.__c.x - 1.1; });
  check(await until(() => !!window.__c.foe && window.__G.player.hp < window.__hp), 'touching it wakes it, and it bites');
  // the moves, one by one
  const move = async (what, dist, cds) => {
    await until(() => { const e = window.__c.foe; return !e.gap; });
    await page.evaluate(({ dist, cds }) => { const G = window.__G, e = window.__c.foe, p = G.player; e.pos.x = p.pos.x + dist; e.pos.z = p.pos.z; e.state = 'chase'; e.cd = 0; e.tongueCd = cds[0]; e.leapCd = cds[1]; e.spitCd = cds[2]; p.iframes = 0; p.hp = window.__hp = 90000; window.__start = dist; }, { dist, cds });
    const began = await until((w) => window.__c.foe.gap?.what === w, what);
    const hit = await until(() => window.__G.player.hp < window.__hp);
    check(began && hit, `${what}: starts and hits a hero who stands still`);
  };
  await move('Bite', 1.4, [99, 99, 99]);
  await move('Tongue lash', 6, [0, 99, 99]);
  check(await until(() => { const p = window.__G.player.pos, e = window.__c.foe.pos; return Math.hypot(p.x - e.x, p.z - e.z) < 2; }, null, 6000), 'the tongue drags the hero into biting range');
  await move('Pouncing slam', 6, [99, 0, 99]);
  await move('Cursed coins', 6, [99, 99, 0]);
  await until(() => !window.__c.foe.gap);
  await page.evaluate(() => { const e = window.__c.foe, p = window.__G.player; window.__G.projs.length = 0; e.pos.x = p.pos.x + 6; e.pos.z = p.pos.z; e.state = 'chase'; e.cd = 0; e.tongueCd = 0; e.leapCd = e.spitCd = 99; p.iframes = 0; });
  await until(() => window.__c.foe.gap?.phase === 'pull');
  await page.evaluate(() => { window.__G.player.dodgeT = 0.3; });
  check(await until(() => !window.__c.foe.gap || window.__c.foe.gap.phase !== 'pull', null, 5000) && await page.evaluate(() => { const p = window.__G.player.pos, e = window.__c.foe.pos; return Math.hypot(p.x - e.x, p.z - e.z) > 2; }), 'a roll tears free of the tongue');

  // save in mid-fight: back into the disguise, still wounded
  const rec = await page.evaluate(() => { const e = window.__c.foe; e.hp = Math.round(e.maxHp * 0.5); const r = window.__sv.depthRecord(); window.__rec = JSON.parse(JSON.stringify(r)); return r.depth.chests; });
  check(rec.length === 1 && rec[0][4] === 1 && Math.abs(rec[0][5] - 0.5) < 0.02, `saved with the chests: ${JSON.stringify(rec)}`);
  const back = await page.evaluate(() => {
    window.__dbg.goto(3, 77); const G = window.__G; window.__dbg.god(); const ok = window.__sv.restoreDepth(window.__rec), c = G.chests[0];
    G.player.pos.set(c.x - 6, 0, c.z); window.__c = c;
    return { ok, n: G.chests.length, mimic: c?.mimic, foe: !!c?.foe, hpK: c?.hpK };
  });
  check(back.ok && back.n === 1 && back.mimic && !back.foe && Math.abs(back.hpK - 0.5) < 0.02, `restored in disguise (${JSON.stringify(back)})`);

  // struck first: stunned, then slain for the chest's loot
  await setup();
  await page.evaluate(() => { const G = window.__G, c = window.__c = window.__dbg.mimic(4, 0); c.t = 2; window.__hp = G.player.hp; const p = G.player; window.__ent.spawnProj({ kind: 'arrow', owner: 'p', x: p.pos.x + 0.5, z: p.pos.z, a: Math.PI / 2, speed: 14, dmg: 5, type: 'phys', life: 2, r: 0.2, src: 'main' }); });
  check(await until(() => window.__c.foe?.snareT > 0.5), 'an arrow catches it out: stunned');
  const kill = await page.evaluate(() => {
    const G = window.__G, e = window.__c.foe, el = [G.run.elites || 0, G.run.eliteTotal || 0]; G.pickups.length = 0;
    window.__ent.damageEnemy(e, 1e7, 'myth', { noMod: true });
    return { items: G.pickups.filter((k) => k.kind === 'item').length, orbs: G.pickups.filter((k) => k.kind === 'hp' || k.kind === 'mana').length, chests: G.chests.length, dead: e.dead, same: el[0] === (G.run.elites || 0) && el[1] === (G.run.eliteTotal || 0) };
  });
  check(kill.dead && kill.items >= 1 && kill.items <= 2 && kill.orbs === 1, `slain: drops a chest's loot (${kill.items} item(s), ${kill.orbs} orb)`);
  check(kill.chests === 0 && kill.same, 'gone from the chests, elite counter untouched');
  check(await until(() => window.__G.enemies.length === 0, null, 8000), 'the body goes');
  // an ordinary chest still opens
  await page.evaluate(() => { const G = window.__G, p = G.player; window.__ent.spawnChest({ cx: p.pos.x, cy: p.pos.z, id: -1 }, false); const c = G.chests[0]; c.x = p.pos.x + 0.9; c.z = p.pos.z; c.g.position.set(c.x, 0, c.z); });
  check(await until(() => window.__G.chests[0].open), 'an ordinary chest still opens on touch');
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
