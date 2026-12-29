#!/usr/bin/env node
// Smoke test: the secret ending (ADR 0106) asks for every named elite and every Unique boss ("old one") the run has met
// on this difficulty. Checks the rule itself, that a kill survives a reload, and the Archon's real death on Normal
// and Judgement with an old one left alive, with all slain, and in a run from before the bosses existed.
//   node tools/regress/secret-ending.mjs [shot_dir] [part]   (1 rule and reload, 2 Normal, 3 Judgement, 4 a run from before the bosses; default all, run them side by side to save time; serves the repo itself; needs playwright; ROOT=dir serves another copy)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2] || '', part = +(process.argv[3] || 0);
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
  const page = await (await browser.newContext({ viewport: { width: shots ? 1280 : 640, height: shots ? 720 : 360 } })).newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
  const load = async () => { await page.goto(url + '?wisp=off&dev=1'); await page.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 }); };
  const play = async () => {
    for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
    await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
  };
  await load(); await play();

  if (!part || part === 1) {
  const rule = await page.evaluate(async () => {
    const E = await import('./js/entities.js'), { RUN } = await import('./js/data.js'), G = window.__G, was = G.run, tier = RUN.tier, out = {};
    const t = (elites, uniques, on = 0) => { G.run = { elites, eliteTotal: 5, uniques }; RUN.tier = on; return E.earnedSecretEnding(); };
    const seen = { 2: ['sexton'], 4: ['tithe'], 6: ['concord'], 8: ['recorder'] }, all = { '0:2': 'sexton', '0:4': 'tithe', '0:6': 'concord', '0:8': 'recorder' };
    out.all = t(5, { seen, dead: all });
    out.three = t(5, { seen, dead: { '0:2': 'sexton', '0:4': 'tithe', '0:8': 'recorder' } });
    out.elite = t(4, { seen, dead: all });
    out.before = t(5, undefined);
    out.dropped = t(5, { seen: { 2: ['moth'], 4: ['tithe'] }, dead: { '0:2': 'moth', '0:4': 'tithe' } }); // slain before that boss left the game (ADR 0151): it counts
    out.late = t(5, { seen: { 4: ['tithe'] }, dead: { '0:4': 'tithe' } }); // depth 2 was passed before its bosses were released
    out.nextTier = t(5, { seen: { 2: ['sexton', 'sexton'] }, dead: { '0:2': 'sexton' } }, 1); // Normal's kill does not count on Nightmare
    out.normalMissed = t(5, { seen: { 2: ['sexton', 'sexton'] }, dead: { '1:2': 'sexton' } }, 1); // nor does Normal's miss
    G.run = was; RUN.tier = tier; return out;
  });
  check(JSON.stringify(rule) === JSON.stringify({ all: true, three: false, elite: false, before: true, dropped: true, late: true, nextTier: false, normalMissed: true }), `the rule (${JSON.stringify(rule)})`);

  // a real depth 2: its boss counts from the moment the depth is built, its death survives a reload
  await page.evaluate(() => { window.__G.player.iframes = 1e9; window.__dbg.down(); });
  await page.waitForFunction(() => window.__G.level === 2 && window.__G.mode === 'play', null, { timeout: 60000 });
  const tally = () => page.evaluate(async () => (await import('./js/entities.js')).oldOnes());
  const a = await tally(); check(a.met === 1 && a.slain === 0, `depth 2 brings one old one (${JSON.stringify(a)})`);
  await page.evaluate(async () => { const E = await import('./js/entities.js'), G = window.__G; const e = G.enemies.find((x) => x.unique); e.active = true; e.invuln = false; E.damageEnemy(e, 1e7, 'melee'); return e.dead; });
  await page.waitForTimeout(500);
  const b = await tally(); check(b.met === 1 && b.slain === 1, `its death counts (${JSON.stringify(b)})`);
  await page.evaluate(() => window.__save.now()); await page.reload(); // a reload resumes the run, paused
  await page.waitForFunction(() => window.__G?.level === 2 && window.__G.player && window.__G.run?.eliteTotal, null, { timeout: 60000 });
  const c = await tally(); check(c.met === 1 && c.slain === 1, `and still does after a reload (${JSON.stringify(c)})`);

  }

  // the Archon's real death. left: one old one alive
  const fight = async (tier, uniques, name) => {
    await page.evaluate(({ tier, uniques }) => {
      const G = window.__G; for (const id of ['win', 'dead']) document.getElementById(id).classList.remove('show');
      window.__dbg.diff(tier); window.__dbg.arena(); G.run.uniques = uniques; window.__dbg.thorough(); G.player.iframes = 1e9; G.player.hp = G.player.stats.maxHp;
      window.__said = []; new MutationObserver(() => { for (const t of [document.getElementById('banner')?.textContent, [...document.querySelectorAll('#opening .oq span')].map((x) => x.textContent).join(' ')]) if (t && !window.__said.includes(t)) window.__said.push(t); }).observe(document.body, { subtree: true, childList: true, characterData: true });
    }, { tier, uniques });
    await page.waitForFunction(() => window.__G.boss?.active, null, { timeout: 60000 });
    if (shots) { await page.waitForTimeout(800); await page.screenshot({ path: path.join(shots, `secret-${name}-meet.png`) }); }
    await page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; b.form = 2; b.act = 3; b.invuln = false; b.shield = 0; E.damageEnemy(b, 1e9, 'melee'); });
    await page.waitForFunction(() => window.__credits.state()?.t > 1.8, null, { timeout: 300000 }); await page.keyboard.press('Enter'); // the credits (ADR 0124)
    await page.waitForFunction(() => window.__G.mode === 'win', null, { timeout: 180000 });
    if (shots) { await page.waitForTimeout(1500); await page.screenshot({ path: path.join(shots, `secret-${name}-win.png`) }); }
    return page.evaluate(() => { const b = window.__G.boss; return { thorough: b.thorough, secret: b.secret, apo: !!b.apotheosis, said: window.__said.join(' | '), win: document.getElementById('winText').textContent, stats: document.getElementById('winStats').textContent }; });
  };
  const met = (t, dead) => ({ seen: { 2: [0, 1, 2].map((i) => (i === t ? 'sexton' : null)), 4: [0, 1, 2].map((i) => (i === t ? 'tithe' : null)) }, dead });
  if (!part || part === 2) {
  const n1 = await fight(0, met(0, { '0:2': 'sexton' }), 'normal-one-left');
  check(n1.thorough && !n1.secret && /something old still breathes/.test(n1.said) && !/so much more/.test(n1.said) && /last words/.test(n1.win), `Normal, one left: no whisper, and it says why (${JSON.stringify(n1)})`);
  const n2 = await fight(0, met(0, { '0:2': 'sexton', '0:4': 'tithe' }), 'normal-all');
  check(n2.secret && !n2.apo && /so much more/.test(n2.said) && !/last words/.test(n2.win), `Normal, all slain: the whisper (${JSON.stringify(n2)})`);
  }
  if (!part || part === 3) {
  const j1 = await fight(2, met(2, { '2:2': 'sexton' }), 'judgement-one-left');
  check(!j1.secret && !j1.apo && !/symmetry/.test(j1.said) && /last words/.test(j1.win), `Judgement, one left: no Apotheosis (${JSON.stringify(j1)})`);
  const j2 = await fight(2, met(2, { '2:2': 'sexton', '2:4': 'tithe' }), 'judgement-all');
  check(j2.secret && j2.apo && /symmetry/.test(j2.said), `Judgement, all slain: the last words and the Apotheosis (${JSON.stringify(j2)})`);
  }
  if (!part || part === 4) {
  const old = await fight(0, undefined, 'old-save');
  check(old.secret && !/Old ones/.test(old.stats), `a run without old ones needs the elites only (${JSON.stringify(old)})`);
  }
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
