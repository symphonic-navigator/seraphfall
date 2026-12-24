#!/usr/bin/env node
// Regression: the Unique bosses' legendary gems (ADR 0090). The draw: one or two of four, even odds, every boss alike,
// the extra one at 20 %, or 60 % for a hero with at most one legendary so far (ADR 0115). In a run with the draw on: kept over a reload (the drawn depth is rebuilt the same) and over a
// death, carriers pay a legendary, the others the best normal gem, the extra one comes only from the fourth boss.
//   node tools/regress/boss-legendary.mjs [draw|pay]   (default both; serves the repo itself; needs playwright)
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
const open = async (q, wait) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
  await page.goto(url + q); await page.waitForFunction(wait, null, { timeout: 90000 });
  return page;
};

const inPlay = (page, L) => page.waitForFunction((l) => { const G = window.__G; return G.mode === 'play' && G.level === l && G.player && !G.player.dead; }, L, { timeout: 60000 });
try {
  const page = await open('?wisp=off&dev=1', () => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode));
  const only = process.argv[2]; // draw | pay, to run the halves side by side
  if (only !== 'pay') {
  const d = await page.evaluate(async () => {
    const U = await import('./js/uniques.js'), N = 40000, n = {}, at = {}; let last = 0, lean = 0;
    for (let i = 0; i < N; i++) { const x = U.drawLegendaries(); n[x.on.length] = (n[x.on.length] || 0) + 1; for (const L of new Set(x.on)) at[L] = (at[L] || 0) + 1; if (U.lastPays(x, 2)) last++; if (U.lastPays(x, 1)) lean++; }
    return { n, at, last: last / N, lean: lean / N, N };
  });
  const near = (a, b) => Math.abs(a - b) < 0.015;
  check(Object.keys(d.n).join() === '1,2' && near(d.n[1] / d.N, 0.5), `always one or two carriers, even odds (${JSON.stringify(d.n)})`);
  check([2, 4, 6, 8].every((L) => near(d.at[L] / d.N, 0.375)), `every depth carries one equally often (${JSON.stringify(d.at)})`);
  check(near(d.last, 0.2) && near(d.lean, 0.6), `the extra one in ${(d.last * 100).toFixed(1)} % of draws, ${(d.lean * 100).toFixed(1)} % after lean luck`);

  }
  await page.evaluate(() => { localStorage.setItem('seraphfall.uniques', '1'); document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1);
  const loot = () => page.evaluate(() => JSON.stringify(window.__G.run.uniques?.loot));
  if (only !== 'pay') {
  const l0 = await loot(); check(/"on":\[\d/.test(l0 || ''), `drawn at depth 1 already (${l0})`);
  await page.evaluate(() => { for (const e of window.__G.enemies) e.active = false; window.__dbg.down(); }); await inPlay(page, 2);
  const state = () => page.evaluate(() => { const G = window.__G; return JSON.stringify([G.levelSeed, G.levelSig, G.enemies.find((e) => e.unique && !e.dead)?.unique]); });
  await page.evaluate(() => { window.__G.player.iframes = 1e9; }); await page.waitForTimeout(1500);
  const s0 = await state(); await page.evaluate(() => window.__save.now()); await page.reload();
  const back = async (L) => { await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 }); if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter'); await inPlay(page, L); await page.waitForTimeout(500); };
  await back(2);
  check(await state() === s0 && /"\w+"\]$/.test(s0), `a reload rebuilds the drawn boss's depth exactly (${s0.slice(-60)})`);
  check(await loot() === l0, 'and keeps the draw');
  await page.waitForFunction(() => window.__save && localStorage.length > 2); await page.waitForTimeout(1500);
  await page.evaluate(() => { const p = window.__G.player; p.iframes = 0; p.hp = 0; p.dead = true; p.deadT = 0; });
  await page.waitForFunction(() => window.__G.mode === 'dead', null, { timeout: 30000 }).catch(() => {});
  await page.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 60000 }); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player && !window.__G.player.dead, null, { timeout: 60000 });
  check(await loot() === l0 && await page.evaluate(() => window.__G.run.deaths) === 1, 'a death does not roll again');

  }
  if (only === 'draw') throw 0;
  // pay: the boss of each depth, killed through the real death code, for given draws
  const pay = (tier, draw, order, had = 0) => page.evaluate(async ([tier, draw, order, had]) => {
    const G = window.__G, U = await import('./js/uniques.js'), D = await import('./js/data.js');
    const setTier = (i) => { D.RUN.tier = i; D.RUN.diff = D.DIFFICULTIES[i]; }, t0 = D.RUN.tier, L0 = G.level, deep0 = G.deepest; setTier(tier); G.deepest = 8;
    G.run.uniques = { seen: {}, dead: {}, loot: [] }; G.run.uniques.loot[tier] = draw; for (let i = 0; i < had; i++) U.countLegendary(tier);
    const out = [];
    for (const [L, f7] of order.map((x) => [].concat(x))) {
      G.level = L; const n = G.pickups.length, e = U.makeUnique(U.uniquesFor(L)[0], G.player.pos.x, G.player.pos.z);
      e.home4run = !f7; e.dead = true; U.onUniqueDeath(e);
      const gems = G.pickups.slice(n).map((p) => p.item).filter((it) => it?.kind === 'gem');
      out.push({ L, leg: gems.filter((g) => g.gem2).length, top: Math.max(0, ...gems.filter((g) => !g.gem2).map((g) => g.t)), want: Math.max(D.altarGemCap(8), D.gemTopTier(D.lootLevel(L))) });
      G.enemies = G.enemies.filter((x) => x !== e); e.model.group.removeFromParent();
    }
    G.level = L0; G.deepest = deep0; setTier(t0);
    return out;
  }, [tier, draw, order, had]);
  const legs = (r) => r.map((x) => x.leg).join();
  const a = await pay(0, { on: [2, 8], last: 0.99 }, [2, 4, 6, 8]);
  check(legs(a) === '1,0,0,1', `carriers pay, no extra one (${legs(a)})`);
  check([a[1], a[2]].every((x) => x.top === x.want && x.top === 4), `the others drop a Seraphic gem on Normal (${a.map((x) => x.top)})`);
  const b = await pay(0, { on: [4], last: 0 }, [8, 6, 4, 2]);
  check(legs(b) === '0,0,1,1', `the extra one comes from the fourth, in any order (${legs(b)})`);
  const c = await pay(0, { on: [2], last: 0 }, [4, 6, 8, 2]);
  check(legs(c) === '0,0,0,2', `on top of what the last one carries (${legs(c)})`);
  const e = await pay(0, { on: [2], last: 0 }, [[2, 1], 2, 2, 4, 6]);
  check(legs(e) === '0,1,0,0,0', `a boss put down with F7 or slain again carries none, three are not all (${legs(e)})`);
  const k1 = await pay(0, { on: [2], last: 0.4 }, [2, 4, 6, 8]), k2 = await pay(0, { on: [2], last: 0.4 }, [2, 4, 6, 8], 1), k3 = await pay(0, { on: [2, 4], last: 0.4 }, [2, 4, 6, 8]);
  check(legs(k1) === '1,0,0,1' && legs(k2) === '1,0,0,0' && legs(k3) === '1,1,0,0', `lean luck brings the extra one, an elite's or a second boss's legendary ends it (${[k1, k2, k3].map(legs).join(' | ')})`);
  const more = await page.evaluate(async () => {
    const G = window.__G, U = await import('./js/uniques.js'), D = await import('./js/data.js'), E = await import('./js/elites.js');
    const old = [true, false].map((last) => { G.run.uniques.loot[0] = { on: [2], last }; return U.uniqueLoot(0).last; });
    const c = E.ELITES.legendaryWithBosses, was = { ...c }, n0 = U.legendariesFound(); Object.assign(c, { named: 1, uber: 1 });
    const e = E.makeElite(G.player.pos.x + 2, G.player.pos.z, null, G.level) || G.enemies.at(-1); e.dead = true; E.onEliteDeath(e); Object.assign(c, was);
    G.enemies = G.enemies.filter((x) => x !== e);
    const s = D.TOWN.stakes, t = D.RUN.tier, d = D.RUN.diff, at = (i, L) => { D.RUN.tier = i; D.RUN.diff = D.DIFFICULTIES[i]; return s.map((x) => D.stakeCost(x, L)).join('/'); };
    const cost = [at(0, 6), at(0, 7), at(1, 1), at(2, 1)]; D.RUN.tier = t; D.RUN.diff = d;
    return { old, found: U.legendariesFound() - n0, cost };
  });
  check(more.old[0] < 0.33 && more.old[1] >= 0.33, `saves from before keep their outcome as a roll (${more.old.map((x) => x.toFixed(2))})`);
  check(more.found === 1, 'a legendary from an elite counts');
  check(more.cost.join() === '40/110/260,70/110/260,70/110/260,70/110/260', `Corvin's small stake is 70 once Perfect drops (${more.cost.join(', ')})`);
  const n = await pay(1, { on: [4], last: 0.99 }, [2]), j = await pay(2, { on: [4], last: 0.99 }, [2]);
  check(n[0].top === 5 && j[0].top === 6, `Nightmare pays tier ${n[0].top}, Judgement tier ${j[0].top}`);
} catch (e) { if (e !== 0) { console.log(e); fail++; } } finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
