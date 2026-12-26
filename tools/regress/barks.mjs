#!/usr/bin/env node
// Regression: the heroes' barks (ADR 0108). Plays all six heroes, two at a time: every line has its clip, the first
// depth and the first town visit speak once, the empty mana pool and life below 25 % keep their cooldowns (3-4 min;
// one per minute against trash after life was above 90 %, never with an elite around), no line twice in a row, no two
// lines at once, a muted game keeps one-time lines for later, and a reload or a death remembers what was said.
//   node tools/regress/barks.mjs [root] [hero,hero]     (all heroes by default; serves the repo itself; needs playwright, see tools/lab)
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
const url = `http://localhost:${server.address().port}/?dev=1&wisp=off&pet=off`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
// each hero in a browser context of its own (own saves), both at the same time
async function play(hero) {
const page = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage();
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
const ready = () => page.waitForFunction(() => window.__G && window.__dbg && window.__G.mode !== 'loading', null, { timeout: 90000 });
const mem = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__G.run.barks || {})));
// the page's own loop stands still (mode 'test'), the rules are stepped by hand: life or mana as given, seconds pass
const helpers = () => page.evaluate(async () => {
  const B = await import('./js/barks.js'), A = await import('./js/audio.js'), G = window.__G;
  window.T = {
    B, A,
    async hush() { while (A.voiceBusy()) await new Promise((r) => setTimeout(r, 50)); },
    // plays on until the one-time line `id` was spoken (software rendering is too slow to wait for it)
    async until(id) { for (let i = 0; i < 80 && !G.run.barks.said[id]; i++) { B.updateBarks(0.25); await new Promise((r) => setTimeout(r, 150)); } return !!G.run.barks.said[id]; },
    pass(s) { for (let i = 0; i < s * 4; i++) B.updateBarks(0.25); },
    // life drops from `from` to `to`; true if the hero said something about it
    async hurt(from, to) {
      await this.hush(); const p = G.player, n = G.run.barks.lifeT;
      p.hp = p.stats.maxHp * from; B.updateBarks(0.01); p.hp = p.stats.maxHp * to;
      B.updateBarks(0.01); this.pass(1); return G.run.barks.lifeT !== n;
    },
    async dry(refill) {
      await this.hush(); const p = G.player, n = G.run.barks.manaT;
      p.mana = p.stats.maxMana * refill; B.updateBarks(0.01); p.mana = 0; B.barkNoMana(); this.pass(1); return G.run.barks.manaT !== n;
    },
  };
});
try {
  {
    const path = await (async () => { await page.goto(url); await ready(); return page.evaluate(async (h) => (await import('./js/data.js')).HEROES[h].path, hero); })();
    await page.evaluate(([w, h]) => window.__dbg.run(w, h), [path, hero]);
    await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
    check(await page.evaluate(() => window.__G.player.hero) === hero, `${hero}: playing`);
    await page.waitForFunction(() => window.__G.run.barks?.t > 0, null, { timeout: 60000 }); // the game's own loop drives them
    await helpers();
    const lines = await page.evaluate((h) => Object.values(T.B.LINES[h]).flat().map((l) => l[0]), hero);
    const bad = [];
    for (const k of lines) if ((await page.request.get(`http://localhost:${server.address().port}/sfx/barks/${hero}_${k}.mp3`)).status() !== 200) bad.push(k);
    check(lines.length === new Set(lines).size && lines.length >= 8 && !bad.length, `${hero}: ${lines.length} lines, all have a clip ${bad}`);

    check(await page.evaluate(() => T.until('depth1.0')) && (await mem()).last === 'depth1', `${hero}: speaks on entering depth 1`);

    // the first visit to the town, the second stays quiet
    if (hero === 'archer') {
      await page.evaluate(async () => { await T.hush(); T.A.setMuted(true); window.__dbg.town(); });
      await page.waitForFunction(() => window.__G.map.isTown && window.__G.mode === 'play', null, { timeout: 60000 });
      await page.evaluate(() => T.pass(20));
      check(!(await mem()).said.town, 'muted: the town line is kept for later');
      await page.evaluate(() => { T.A.setMuted(false); T.B.barkTown(); });
    } else {
      await page.evaluate(() => window.__dbg.town());
      await page.waitForFunction(() => window.__G.map.isTown && window.__G.mode === 'play', null, { timeout: 60000 });
    }
    check(await page.evaluate(() => T.until('town')) && (await mem()).last === 'town', `${hero}: speaks on the first visit to the town`);
    check(await page.evaluate(() => T.B.barkTown() === false && T.B.barkDepth(1) === false), `${hero}: town and depth 1 only once`);
    check(await page.evaluate(() => T.B.barkDepth(2) === false), `${hero}: a depth without a line stays quiet`);

    // from here on by hand, without foes
    await page.evaluate(() => { const G = window.__G; G.mode = 'test'; G.enemies.forEach((e) => { e.active = false; }); T.pass(20); });
    const life = await page.evaluate(async () => {
      const G = window.__G, m = G.run.barks, r = {};
      r.above = await T.hurt(1, 0.3);
      r.first = await T.hurt(0.3, 0.2);
      r.soon = await T.hurt(1, 0.2);                                  // seconds later
      T.pass(30); r.half = await T.hurt(1, 0.2);                      // half a minute
      m.lifeFull = false; T.pass(40); r.notWell = await T.hurt(0.8, 0.2); // over a minute, but never above 90 %
      r.well = await T.hurt(0.95, 0.2);                               // now it was
      const elite = { active: true, named: true, pos: G.player.pos.clone() }; G.enemies.push(elite);
      T.pass(100); r.elite = await T.hurt(1, 0.2);
      T.pass(150); r.eliteLate = await T.hurt(1, 0.2);                // over four minutes
      T.pass(70); elite.dead = true; T.B.updateBarks(0.01); r.justDead = await T.hurt(1, 0.2);
      T.pass(10); r.afterElite = await T.hurt(1, 0.2);
      G.enemies.splice(G.enemies.indexOf(elite), 1);
      return r;
    });
    check(!life.above && life.first, `${hero}: life speaks below 25 %, not at 30 %`);
    check(!life.soon && !life.half, `${hero}: not again within a minute`);
    check(!life.notWell && life.well, `${hero}: trash: again after a minute only if life was above 90 %`);
    check(!life.elite && life.eliteLate, `${hero}: with an elite around only after 3-4 minutes`);
    check(!life.justDead && life.afterElite, `${hero}: an elite counts until seconds after its death`);
    const row = await page.evaluate(async () => {
      const said = [], gaps = [];
      for (let i = 0; i < 6; i++) { T.pass(245); await T.hurt(0.5, 0.2); said.push(window.__G.run.barks.last); gaps.push(window.__G.run.barks.lifeGap); }
      return { said, gaps };
    });
    check(row.said.every((k, i) => /^life/.test(k) && k !== row.said[i - 1]) && new Set(row.said).size === 4, `${hero}: all four lines, none twice in a row (${row.said.join(' ')})`);
    check(row.gaps.every((g) => g >= 180 && g <= 240), `${hero}: pauses of 3 to 4 minutes (${row.gaps.map(Math.round).join(' ')})`);
    const mana = await page.evaluate(async () => {
      const r = {}; T.pass(20);
      r.first = await T.dry(0.5); r.soon = await T.dry(1); T.pass(310);
      window.__G.run.barks.manaFull = false; r.noRefill = await T.dry(0.5); r.refill = await T.dry(0.8);
      return r;
    });
    check(mana.first && !mana.soon && !mana.noRefill && mana.refill, `${hero}: mana: 5 minutes and a refilled pool in between (${JSON.stringify(mana)})`);
    const two = await page.evaluate(async () => {
      T.pass(400); await T.hush(); const G = window.__G, p = G.player, m = G.run.barks, n = m.manaT;
      p.hp = p.stats.maxHp; p.mana = p.stats.maxMana; T.B.updateBarks(0.01);
      p.hp *= 0.2; T.B.updateBarks(0.01); T.pass(1); const spoke = T.A.voiceBusy();
      p.mana = 0; T.B.barkNoMana(); T.pass(1);
      return { spoke, silent: m.manaT === n };
    });
    check(two.spoke && two.silent, `${hero}: never two lines at once`);
  }

  // a reload goes on where the run was, a death too
  const before = await page.evaluate(async () => { const G = window.__G, S = await import('./js/save.js'); G.player.hp = G.player.stats.maxHp; G.mode = 'play'; S.saveNow(); return G.run.barks.t; });
  await page.goto(url); await ready();
  await page.waitForFunction(() => window.__G.player && window.__G.run?.barks, null, { timeout: 60000 });
  let m = await mem();
  check(m.said.town && m.said['depth1.0'] && m.t >= before && m.lifeT, `${hero}: a reload remembers the lines and their clocks`);
  await helpers();
  await page.evaluate(async () => { const G = window.__G, S = await import('./js/save.js'); G.player.dead = true; S.onHeroDeath(); });
  m = await page.evaluate(async () => (await import('./js/save.js')).loadSave()?.run?.barks);
  check(m?.said?.town && m.lifeT, `${hero}: rising from a checkpoint remembers them too`);
  check(errors.length === 0, `${hero}: no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', hero, e.message); fail++; }
}
const heroes = (process.argv[3] || 'archer,ranger,mage,witch,warrior,valkyrie').split(',');
for (let i = 0; i < heroes.length; i += 2) await Promise.all(heroes.slice(i, i + 2).map(play));
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
