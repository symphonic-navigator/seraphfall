#!/usr/bin/env node
// The game is played front to back (ADR 0134): a new hero starts on Normal even where harder tiers were unlocked before;
// whoever beats the Archon waits in the slot at the start of the next tier, through a reload and beside a new hero;
// saved Nightmare runs resume; Judgement's winner leaves the slot; dev mode picks any tier, starting from Normal.
//   node tools/regress/front-to-back.mjs [shot_dir]   (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/?wisp=off&opening=off`; // opening=off: no credits either
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0; const errors = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
const until = (f, arg) => page.waitForFunction(f, arg, { timeout: 90000 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
const press = async (k) => { await page.keyboard.press(k); await page.waitForTimeout(700); };
const open = async (q = '') => { await page.goto(url + q); await until(() => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode)); await page.waitForTimeout(500); };
const pick = async (label) => { // walk a menu until the entry is chosen, then confirm
  for (let i = 0; i < 8 && !(await page.evaluate((l) => [...document.querySelectorAll('.screen.show .opt.sel')].some((e) => e.textContent.includes(l)), label)); i++) await press('ArrowDown');
  await press('Enter');
};
const now = () => page.evaluate(async () => { const { RUN } = await import('./js/data.js'), G = window.__G, p = G.player; return { mode: G.mode, tier: RUN.tier, L: G.level, slot: window.__save.SAVE.slot, lvl: p?.lvl, xp: p?.xp, bow: p?.eq.main.name, il: p?.eq.main.il, bag: p?.bag.length, dust: G.run?.dust, hc: !!G.run?.hardcore, uniques: G.run?.uniques, hp: p && p.hp === p.stats.maxHp, elites: [G.run?.elites || 0, G.run?.eliteTotal, G.levelSig?.named] }; });
const slot = (n) => page.evaluate((k) => { const s = window.__save.load(k); return s && { tier: s.tier, L: s.level, ascend: !!s.ascend, lvl: s.player.lvl, dust: s.run.dust, cp: window.__save.cpDepth(k) }; }, n);
const diff = () => page.evaluate(() => ({ shown: getComputedStyle(document.getElementById('diffSel')).display !== 'none', text: document.getElementById('diffSel').textContent }));
try {
  // a player whose browser unlocked everything in the old days
  await open(); await page.evaluate(() => { localStorage.setItem('seraphfall.unlocked', '2'); window.__dbg.diff(2); });
  await pick('New hero'); await until(() => window.__G.mode === 'class');
  await shot('class-player');
  for (const k of ['ArrowUp', 'ArrowDown', 'ArrowDown']) await press(k);
  await page.click('#diffSel'); await page.waitForTimeout(300);
  const d = await diff();
  check(d.shown && /Normal/.test(d.text) && /ascend/.test(d.text) && !/◀/.test(d.text), `the hero screen has no choice and says how to get further (${d.text})`);
  await press('Enter'); await until(() => window.__G.mode === 'play' && window.__G.player);
  check((await now()).tier === 0, 'a new hero starts on Normal although Judgement was unlocked');

  // the win: the hero is in the slot before anything is pressed
  await page.evaluate(() => { const G = window.__G, p = G.player; window.__dbg.dust(321); p.lvl = 4; p.xp = 9000; p.eq.main.name = 'Proof'; G.run.uniques = { seen: { 2: ['x'] }, dead: {}, loot: [] }; p.hp = 1; window.__save.now(); window.__dbg.win(); });
  await until(() => window.__G.mode === 'win'); await page.waitForTimeout(400); await shot('win');
  const won = await now(), kept = await slot(1);
  check(kept?.ascend && kept.tier === 1 && kept.L === 1 && kept.lvl === 4 && kept.dust === won.dust, `the winner waits in the slot ${JSON.stringify(kept)}`);
  await page.waitForTimeout(2500); check((await slot(1)).ascend, 'the win screen does not save over it');

  // begin anew: another slot, on Normal
  await pick('Begin anew'); await until(() => window.__G.mode === 'class'); await press('Enter'); await until(() => window.__G.mode === 'play' && window.__G.player);
  const second = await now(); check(second.tier === 0 && second.slot === 2 && second.lvl === 1, `a new hero goes to slot 2, on Normal ${JSON.stringify([second.slot, second.tier])}`);
  check((await slot(1))?.ascend, 'the winner still waits in slot 1');

  // back in from the slot: Nightmare depth 1 with everything
  await page.evaluate(() => { window.__G.mode = 'win'; window.__save.clear(2); window.__save.use(1); sessionStorage.setItem('seraphfall.live', '1'); }); // as on the win screen: nothing autosaves
  await open(); const up = await now();
  check(up.mode === 'pause' && up.tier === 1 && up.L === 1, `a reload lands on Nightmare depth 1 ${JSON.stringify([up.mode, up.tier, up.L])}`);
  check(up.lvl === 4 && up.xp === 9000 && up.bow === 'Proof' && up.bag === won.bag && up.dust === won.dust && up.uniques?.seen?.[2]?.[0] === 'x' && up.hp, 'level, gear, bag, dust and the old ones met came along, rested');
  check(up.elites[0] === 0 && up.elites[1] === up.elites[2], `the elites count anew ${up.elites}`);
  const s1 = await slot(1); check(s1.tier === 1 && !s1.ascend && s1.cp === 1, `from here it is a normal run with its checkpoint ${JSON.stringify(s1)}`);
  await open(); const again = await now(); check(again.mode === 'pause' && again.tier === 1 && again.bow === 'Proof', 'a saved Nightmare run resumes for a player');

  // ascend from the win screen, in Hardcore, felled in the same moment; then the end of Judgement
  await press('Enter'); await until(() => window.__G.mode === 'play');
  await page.evaluate(() => { const G = window.__G; G.run.hardcore = true; G.player.deathHandled = 0; G.player.dead = true; window.__dbg.win(); }); await until(() => window.__G.mode === 'win');
  const h = await slot(1); check(h?.tier === 2 && h.ascend, 'fallen together with the Archon: still kept');
  await pick('Ascend into Judgement'); await until(() => window.__G.mode === 'play'); const j = await now();
  check(j.tier === 2 && j.L === 1 && j.hc && j.bow === 'Proof' && !(await slot(1)).ascend, 'ascending from the win screen works as before, Hardcore included');
  await page.evaluate(() => window.__dbg.win()); await until(() => window.__G.mode === 'win');
  check(!(await slot(1)), "Judgement's winner leaves the slot");

  // dev mode
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); window.__save.SAVE.slot = 4; });
  await open('&dev=1'); await page.evaluate(() => window.__dbg.diff(2)); await pick('New hero'); await until(() => window.__G.mode === 'class');
  const d0 = await diff(); await press('ArrowDown'); const d1 = await diff(); await press('ArrowDown'); const d2 = await diff(); await shot('class-dev'); await press('ArrowUp');
  check(/◀ Normal/.test(d0.text) && /◀ Nightmare/.test(d1.text) && /◀ Judgement/.test(d2.text), 'dev mode picks any tier without unlocking, starting from Normal');
  await press('Enter'); await until(() => window.__G.mode === 'play' && window.__G.player); const dv = await now();
  check(dv.tier === 1 && dv.lvl === 1, `a starter hero on Nightmare in dev mode ${JSON.stringify([dv.tier, dv.lvl])}`);
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} catch (e) { console.log('FAIL', e.message.split('\n')[0], JSON.stringify(await now().catch(() => 0))); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
