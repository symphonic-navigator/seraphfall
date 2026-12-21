#!/usr/bin/env node
// Regression: omen fountains and healing springs (ADR 0085). Every dungeon depth gets 1-2 omen fountains and
// 2-3 healing springs, spread apart, none in the Archon's Sanctum; walking into a fountain lays its positive
// omen on the hero for 60 s (chip with a shrinking bar at the top, blinking at the end, Quicksilver really
// speeds the hero up); a spring restores a hurt hero once;
// spent shrines go into the depth record and come back spent. With a shot dir it also photographs one
// shrine of each kind per biome.
//   node tools/regress/shrines.mjs [shot_dir] [root]   (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const shrines = () => page.evaluate(() => (window.__G.built.shrines || []).map((s) => ({ x: s.x, z: s.z, type: s.type, kind: s.kind, used: s.used, set: s.set, model: !!s.g.children[0]?.userData?.dims && !s.g.children[0].userData.fallback })));
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await page.waitForTimeout(2000);
  }
  await page.evaluate(() => window.__dbg.god());
  // placement over several seeds of every biome
  let bad = 0, n = 0, gapMin = 99;
  for (const L of [1, 2, 3, 4, 5, 6, 7]) for (const seed of [11, 222, 3333]) {
    await page.evaluate(([l, s]) => window.__dbg.goto(l, s), [L, seed]);
    const S = await shrines();
    const b = S.filter((s) => s.type === 'boost').length, h = S.length - b;
    if (b < 1 || b > 2 || h < 2 || h > 3) { bad++; console.log(`  depth ${L} seed ${seed}: ${b} boosts, ${h} springs`); }
    if (new Set(S.filter((s) => s.kind).map((s) => s.kind)).size !== b) bad++;
    if (await page.evaluate(() => window.__G.built.shrines.some((s) => s.kind && window.__G.mods.includes(s.kind)))) bad++;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) gapMin = Math.min(gapMin, Math.hypot(S[i].x - S[j].x, S[i].z - S[j].z));
    n++;
  }
  check(bad === 0, `every depth has 1-2 omen fountains (different omens, none the depth rolled) and 2-3 springs (${n} depths)`);
  check(gapMin >= 9, `shrines stand apart (closest pair ${gapMin.toFixed(1)} m)`);
  const sets = {};
  for (const L of [1, 3, 5, 7]) { await page.evaluate((l) => window.__dbg.goto(l, 11), L); sets[L] = (await shrines())[0]?.set; }
  check(sets[1] === 'forest' && sets[3] === 'cellar' && sets[5] === 'hell' && sets[7] === 'heaven', `each biome its own set (${JSON.stringify(sets)})`);
  await page.evaluate(() => window.__dbg.goto(8, 11));
  check((await shrines()).length === 0, 'none in the Archon\u2019s Sanctum');

  // use them on depth 3
  await page.evaluate(() => { window.__dbg.goto(3, 222); for (const e of window.__G.enemies) e.active = false; });
  await page.waitForTimeout(500);
  const S = await shrines();
  const boost = S.find((s) => s.type === 'boost'), spring = S.find((s) => s.type === 'heal');
  check(S.every((s) => s.model), 'shrines use the generated models');
  // walking up shows the name, walking in uses it
  await page.evaluate(([x, z]) => window.__dbg.tp(x + 2.4, z), [boost.x, boost.z]);
  await page.waitForTimeout(400);
  const label = await page.evaluate(() => document.getElementById('prompt').classList.contains('show') ? document.getElementById('prompt').textContent : '');
  check(/Omen Fountain/.test(label), `prompt names it near by ("${label}")`);
  await page.evaluate(([x, z]) => window.__dbg.tp(x + 0.9, z), [boost.x, boost.z]);
  await page.waitForTimeout(400);
  const st = await page.evaluate((k) => ({ t: window.__G.player.boost?.[k] || 0, used: window.__G.built.shrines.find((s) => s.kind === k).used, chip: !!document.querySelector(`#mods [data-omen="${k}"] .ob`) }), boost.kind);
  check(st.used && st.t > 55 && st.t <= 60, `${boost.kind} omen runs for a minute (${st.t.toFixed(1)} s left)`);
  check(st.chip, 'its chip with a countdown bar shows at the top');
  // Quicksilver from a fountain really works (modStats), and the chip blinks in the last 5 s, then goes
  await page.evaluate(() => { window.__G.mods = window.__G.mods.filter((k) => k !== 'haste'); });
  const sp = await page.evaluate(async () => { const p = window.__G.player; p.boost = {}; const m = await import('./js/entities.js'); m.computeStats(); return p.stats.speed; });
  await page.evaluate(() => { window.__G.player.boost = { haste: 60 }; });
  const sp2 = await page.evaluate(async () => { const m = await import('./js/entities.js'); m.computeStats(); return window.__G.player.stats.speed; });
  check(Math.abs(sp2 / sp - 1.2) < 0.01, `Quicksilver from a fountain: speed x${(sp2 / sp).toFixed(2)}`);
  await page.evaluate(() => { window.__G.player.boost.haste = 4; });
  await page.waitForTimeout(300);
  check(await page.evaluate(() => document.querySelector('#mods [data-omen="haste"]')?.classList.contains('ending')), 'the chip blinks in the last seconds');
  await page.evaluate(() => { window.__G.player.boost.haste = 0.01; });
  await page.waitForFunction(() => !document.querySelector('#mods [data-omen="haste"]'), null, { timeout: 10000 }).catch(() => {});
  const after = await page.evaluate(() => ({ chip: !!document.querySelector('#mods [data-omen="haste"]'), speed: window.__G.player.stats.speed }));
  check(!after.chip && Math.abs(after.speed - sp) < 0.01, `when it ends the chip goes and the speed is back (${JSON.stringify(after)} vs ${sp})`);
  // a spring heals a hurt hero, once
  // god mode: a foe near the spring must not hurt the hero between the checks
  await page.evaluate(() => { window.__G.god = true; const p = window.__G.player; p.stats.maxHp = 400; p.hp = 400; p.mana = p.stats.maxMana; });
  await page.evaluate(([x, z]) => window.__dbg.tp(x + 0.9, z), [spring.x, spring.z]);
  await page.waitForTimeout(400);
  check(await page.evaluate(() => !window.__G.built.shrines.find((s) => s.type === 'heal').used), 'an unhurt hero leaves the spring full');
  await page.evaluate(() => { window.__G.player.hp = 100; });
  await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.player.hp === 400), 'the spring restores a hurt hero');
  await page.evaluate(() => { window.__G.player.hp = 100; });
  await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.player.hp === 100), 'a dry spring does nothing');
  // spent shrines come back spent from the depth record (the stairs down and back)
  await page.evaluate(() => window.__dbg.next());
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__dbg.up());
  await page.waitForTimeout(4000);
  const back = await page.evaluate(() => window.__G.level);
  if (back === 3) {
    const S2 = await shrines();
    check(S2.filter((s) => s.used).length === 2, `spent shrines stay spent after leaving the depth (${S2.filter((s) => s.used).length})`);
  } else {
    const rec = await page.evaluate(() => window.__G.depths[3]?.depth?.shrines);
    check(/1/.test(rec || ''), `the depth record keeps the spent shrines ("${rec}")`);
  }

  if (shots) {
    await page.evaluate(() => { const H = document.getElementById('hud'); if (H) H.style.visibility = 'hidden'; });
    for (const L of [1, 3, 5, 7]) {
      await page.evaluate((l) => { window.__dbg.goto(l, 222); for (const e of window.__G.enemies) { e.model.group.visible = false; e.active = false; } }, L);
      for (const type of ['boost', 'heal']) {
        const s = (await shrines()).find((x) => x.type === type);
        await page.evaluate(([x, z]) => { window.__dbg.tp(x - 2.2, z + 2.6); window.__G.camera.zoom = 2.4; window.__G.camera.updateProjectionMatrix(); }, [s.x, s.z]);
        await page.waitForTimeout(2500);
        await page.screenshot({ path: path.join(shots, `shrine-${s.set}-${type}.png`) });
      }
    }
  }
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok');
process.exit(fail ? 1 : 0);
