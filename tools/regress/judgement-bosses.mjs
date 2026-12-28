#!/usr/bin/env node
// Smoke test: all twelve Unique bosses can be fought on Judgement (ADR 0147). The setup of the Depth Trials offers them
// there with the planned hero; each one wakes, attacks, hurts, reaches its second phase and falls. A normal run on
// Judgement meets one of the three on depths 2, 4, 6 and 8.
//   node tools/regress/judgement-bosses.mjs [shot_dir]   (ROOT = another tree, ONLY=moth,herald)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2], only = process.env.ONLY?.split(',');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const ownPhase = ['rootwife', 'concord']; // these change with their sap-hearts and their two halves, not at half life: the Lab bot plays that
let fail = 0;
page.on('pageerror', (e) => { fail++; console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 120000) => page.waitForFunction(f, arg, { timeout: t, polling: 150 });
const setup = async () => {
  if (!(await page.$('#trial [data-act=tier]'))) await page.evaluate(() => window.__trial.open());
  await page.click('#trial [data-act=tier][data-v="2"]'); await until(() => /Judgement/.test(document.querySelector('#trial').innerText));
};
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&nosave`);
  await until(() => window.__G?.mode === 'title' && window.__trial);
  await setup(); if (shots) await page.screenshot({ path: path.join(shots, 'judgement-bosses-setup.png') });
  const all = await page.evaluate(async () => Object.entries((await import('./js/uniques.js')).UNIQUES).map(([id, u]) => [id, u.depth]));
  const buttons = await page.evaluate(() => [...document.querySelectorAll('#trial [data-act=boss]')].map((b) => b.dataset.v));
  check(all.every(([id]) => buttons.includes(id)) && buttons.includes('archon') && buttons.includes('seraphfall'), `the setup offers every boss on Judgement (${buttons.length})`);
  for (const [id, d] of all.filter(([id]) => !only || only.includes(id))) {
    await setup(); await page.selectOption(`.tbossSet[data-d="${d}"]`, 'planned'); await page.click(`#trial [data-act=boss][data-v=${id}]`);
    await until((id) => { const G = window.__G; return G.mode === 'play' && G.trial?.boss === id && G.trial.t0 != null && G.enemies.some((e) => e.unique === id); }, id);
    // a hero healed all the time stands in front of the boss; counted: attacks begun and life lost
    const start = await page.evaluate(async () => {
      const D = await import('./js/data.js'), G = window.__G, p = G.player, e = G.enemies.find((x) => x.unique), w = window.__watch = { attacks: 0, lost: 0, phase: 1, co: null };
      p.pos.set(e.pos.x, 0, e.pos.z + 4);
      w.id = setInterval(() => { if (e.S.co && e.S.co !== w.co) w.attacks++; w.co = e.S.co; w.phase = Math.max(w.phase, e.S.phase); w.lost += Math.max(0, p.stats.maxHp - p.hp); p.hp = p.stats.maxHp; }, 30);
      return { tier: D.RUN.tier, set: G.trial.setLabel, lvl: p.lvl, hp: Math.round(e.maxHp), foes: G.enemies.length };
    });
    await until(() => window.__watch.attacks >= 3 && window.__watch.lost > 0, null, 180000).catch(() => {});
    if (shots) await page.screenshot({ path: path.join(shots, `judgement-bosses-${id}.png`) });
    const wound = (k) => page.evaluate(async (k) => { const E = await import('./js/entities.js'), e = window.__G.enemies.find((x) => x.unique); for (let i = 0; i < 9 && e && !e.dead && e.hp > e.maxHp * k; i++) { e.active = true; e.invuln = false; if (k) e.hp = e.maxHp * k; else E.damageEnemy(e, 1e8, 'myth'); } }, k);
    await wound(0.45); await until(() => window.__watch.phase === 2, null, 60000).catch(() => {});
    await page.waitForTimeout(3000);
    for (let i = 0; i < 20 && !(await page.evaluate(() => !!window.__G.trial?.ended)); i++) { await wound(0); await page.waitForTimeout(1000); }
    const r = await page.evaluate(() => { clearInterval(window.__watch.id); const w = window.__watch, r = window.__trial.results().at(-1); return { attacks: w.attacks, lost: Math.round(w.lost), phase: w.phase, out: r?.outcome, boss: r?.boss, tier: r?.tierI }; });
    check(start.tier === 2 && start.set.startsWith('Planned hero') && start.foes === 1 && r.attacks >= 3 && r.lost > 0 && (r.phase === 2 || ownPhase.includes(id)) && r.out === 'slain' && r.boss === id && r.tier === 2, `${id}: ${JSON.stringify({ ...start, ...r })}`);
    await page.click('#trial [data-act=setup] >> nth=0');
  }
  // a normal run on Judgement
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&nosave&run`); await until(() => window.__G?.mode === 'title' && window.__dbg);
  await page.evaluate(() => window.__dbg.run('bow', 'archer')); await until(() => window.__G.mode === 'play');
  const met = await page.evaluate(async () => {
    const D = await import('./js/data.js'), U = await import('./js/uniques.js'), G = window.__G, out = [];
    D.RUN.tier = 2; D.RUN.diff = D.DIFFICULTIES[2];
    for (let d = 1; d <= 8; d++) { window.__dbg.goto(d); const e = G.enemies.find((x) => x.unique && !x.dead); out.push([d, e?.unique || null, e ? Math.round(e.maxHp) : 0, !!U.lairOf(G.map)]); }
    return out;
  });
  check(met.every(([d, id, , lair]) => (d % 2 ? !id && !lair : id && lair)), `a run on Judgement: ${JSON.stringify(met)}`);
} catch (e) { fail++; console.log('FAIL', e.message); }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
