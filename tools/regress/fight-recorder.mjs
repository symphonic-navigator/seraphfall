#!/usr/bin/env node
// Regression: the dev-mode fight recorder (js/fightrec.js, ADR 0048).
// Starts a run in dev mode with a fake artifact database (window.claude.use('db')), lets a monster fight the hero,
// kills it and waits for the fight to end. Checks: one numbered fight is saved to `fightlogs`, with hits, hurts,
// a kill, ticks and a summary; the HUD shows "Last combat #N"; a second fight gets N+1; the Lab still works.
//   node tools/regress/fight-recorder.mjs          (serves the repo itself; needs playwright, see tools/lab)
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
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// a stand-in for the claude.ai artifact database: collection('fightlogs').doc(id).set / orderBy().limit().get()
await page.addInitScript(() => {
  const store = (window.__fakeDb = {});
  const coll = (c) => ({
    doc: (id) => ({ set: async (d) => { store[`${c}/${id}`] = JSON.parse(JSON.stringify(d)); } }),
    orderBy: (f, dir) => ({ limit: (n) => ({ get: async () => {
      const docs = Object.entries(store).filter(([k]) => k.startsWith(c + '/')).map(([, v]) => v).sort((a, b) => (dir === 'desc' ? b[f] - a[f] : a[f] - b[f])).slice(0, n);
      return { docs: docs.map((d) => ({ data: () => d })) };
    } }) }),
  });
  window.claude = { use: async (name) => (name === 'db' ? { collection: coll } : null) };
});
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
// headless SwiftShader runs game time far slower than real time, so the fight is driven by hand: a monster hits the
// hero, the hero hits back and kills it, then the clock jumps past the quiet time that ends a fight
const fight = async () => {
  await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js'), recap = await import('./js/recap.js');
    const e = window.__dbg.monster(undefined, 'warrior', true, 1.5, 0);
    G.player.hp = G.player.stats.maxHp; G.god = false;
    for (let i = 0; i < 3; i++) {
      ent.damagePlayer(8, e.pos.x, e.pos.z, recap.foeSrc(e, 'Slash'));
      G.player.iframes = 0;
      await new Promise((r) => setTimeout(r, 300));
      ent.damageEnemy(e, Math.max(1, e.maxHp * 0.2), 'melee', { skill: 'cleave' });
      await new Promise((r) => setTimeout(r, 300));
    }
    ent.damageEnemy(e, 99999, 'melee', { skill: 'cleave' });
    await new Promise((r) => setTimeout(r, 500));
    G.time += 3;
  });
};
try {
  await page.goto(url + '?nosave&dev=1&mods=off');
  await page.waitForFunction(() => window.__G && window.__dbg && window.__rec, null, { timeout: 60000 });
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
  await page.evaluate(async () => {
    const m = await import('./js/fightrec.js'); m.FIGHTREC.quiet = 2;
    window.__dbg.killRoom(); window.__G.god = false;
    await new Promise((r) => setTimeout(r, 500));
    window.__G.time += 3;
  });
  // the clearing above is itself recorded as a fight: wait until it is saved
  await page.waitForFunction(() => !window.__rec.status().fight, null, { timeout: 60000 });
  const before = await page.evaluate(() => Object.keys(window.__fakeDb).length);
  check(await page.evaluate(() => window.__rec.status().on), 'recorder is on by default in dev mode');

  await fight();
  await page.waitForFunction((n) => Object.keys(window.__fakeDb).length > n, before, { timeout: 60000 }).catch(() => {});
  const res = await page.evaluate(() => {
    const docs = Object.values(window.__fakeDb).filter((d) => d.part === 1).sort((a, b) => b.no - a.no);
    const d = docs[0];
    if (!d) return null;
    const k = (x) => d.events.filter((e) => e.k === x).length;
    return { no: d.no, id: d.id, at: d.at, path: d.path, depth: d.depth, hits: k('hit'), hurts: k('hurt') + k('avoid'), kills: k('kill'), ticks: k('tick'), attacks: k('attack'),
      result: d.result, foes: d.foes.length, hero: !!d.heroSheet?.maxHp, badge: document.getElementById('recBadge')?.textContent, size: JSON.stringify(d).length };
  });
  console.log(JSON.stringify(res && { ...res, result: { outcome: res.result.outcome, time: res.result.time, dealt: res.result.dealt, taken: res.result.taken, kills: res.result.kills } }));
  check(!!res, 'a fight document was saved to fightlogs');
  if (res) {
    check(res.no >= 1 && res.id.startsWith(String(res.no).padStart(4, '0')), `fight is numbered (#${res.no}, ${res.id})`);
    check(!!res.at && !Number.isNaN(Date.parse(res.at)), 'fight has a timestamp');
    check(res.hurts + res.attacks >= 1, `enemy side recorded (${res.attacks} attacks, ${res.hurts} hurts/avoids)`);
    check(res.hits >= 1 && res.kills >= 1, `hero side recorded (${res.hits} hits, ${res.kills} kills)`);
    check(res.ticks >= 1, 'hp/mana snapshots recorded');
    check(res.hero && res.foes >= 1 && res.result?.kills >= 1, 'hero sheet, foe list and summary present');
    check(res.badge?.includes(`#${res.no}`), `HUD shows the number: "${res.badge}"`);

    await fight();
    await page.waitForFunction((n) => Object.values(window.__fakeDb).some((d) => d.no === n + 1), res.no, { timeout: 60000 }).catch(() => {});
    check(await page.evaluate((n) => Object.values(window.__fakeDb).some((d) => d.no === n + 1), res.no), 'the next fight gets the next number');
  }
  // a bare F6 (next to the trials' F7) does nothing; Shift+F6 switches it off
  await page.keyboard.press('F6');
  check(await page.evaluate(() => window.__rec.status().on), 'a bare F6 leaves the recorder on');
  await page.keyboard.press('Shift+F6');
  check(!(await page.evaluate(() => window.__rec.status().on)), 'Shift+F6 switches the recorder off');
} catch (e) { console.log('FAIL', e.message); fail++; }
check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
