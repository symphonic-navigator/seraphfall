#!/usr/bin/env node
// Regression: named elites and Uber Elites drop legendary gems (ADR 0065).
//   node tools/regress/elite-legendary.mjs          (serves the repo itself; needs playwright, see tools/lab)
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
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?dev=1&nosave&wisp=off');
  await page.goto(url + '?dev=1&nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg && window.__G.mode === 'title', null, { timeout: 90000 });
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });

  const res = await page.evaluate(async () => {
    const G = window.__G, el = await import('./js/elites.js'), data = await import('./js/data.js');
    const { ELITES, onEliteDeath, eliteLegendaryChance } = el;
    const base = { n: ELITES.legendary, u: ELITES.uber.legendary };
    const legs = () => G.pickups.filter((pk) => pk.item && pk.item.gem2);
    const kill = (uber) => { const e = window.__dbg.elite(); if (uber) e.uber = true; const before = legs().length; onEliteDeath(e); e.hp = 0; return legs().length - before; };
    const { KNOBS } = await import('./js/tuning.js');
    const out = { knobs: ['ELITES.legendary', 'ELITES.uber.legendary'].map((k) => KNOBS[k]?.group), base, chanceNamed: eliteLegendaryChance({}), chanceUber: eliteLegendaryChance({ uber: true }) };
    localStorage.setItem('seraphfall.uniques', '1'); // the Unique bosses in the run (ADR 0090)
    out.bossNamed = eliteLegendaryChance({}); out.bossUber = eliteLegendaryChance({ uber: true });
    localStorage.removeItem('seraphfall.uniques');
    ELITES.legendary = 1; ELITES.uber.legendary = 0;
    out.namedAlways = kill(false); out.uberNever = kill(true);
    ELITES.legendary = 0; ELITES.uber.legendary = 1;
    out.namedNever = kill(false); out.uberAlways = kill(true);
    const gm = legs().at(-1).item;
    out.tier = gm.t; out.tierWant = data.legendaryTierFor(G.deepest);
    data.LOOT_CAP.il = 3; out.resetDepth = kill(true); data.LOOT_CAP.il = 0;
    G.lab = true; out.lab = kill(true); G.lab = null;
    ELITES.legendary = base.n; ELITES.uber.legendary = base.u;
    return out;
  });
  check(res.knobs.every((g) => g === 'Elites'), `both chances are Lab knobs (${res.knobs})`);
  check(res.base.n === 0.02 && res.base.u === 0.09, 'shipped chances: named 2 %, Uber 9 %');
  check(res.chanceNamed === 0.02 && res.chanceUber === 0.09, 'eliteLegendaryChance picks the right knob');
  check(res.bossNamed === 0.005 && res.bossUber === 0.02, 'with the Unique bosses in the run: named 0.5 %, Uber 2 %');
  check(res.namedAlways === 1 && res.uberNever === 0, 'named elite uses ELITES.legendary');
  check(res.uberAlways === 1 && res.namedNever === 0, 'Uber Elite uses ELITES.uber.legendary');
  check(res.tier === res.tierWant && res.tier >= 3, `legendary tier follows legendaryTierFor (${res.tier})`);
  check(res.resetDepth === 0, 'no legendary on a reset depth');
  check(res.lab === 0, 'no legendary roll in Lab fights');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
