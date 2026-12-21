#!/usr/bin/env node
// Regression: Mother Wenna's Fuse tab vs the tier cap (ADR 0019, fix 2026-12-20).
// Bug: after ascending to Nightmare (deepest depth back to 2) a stack of 6 Perfect rubies was hidden and the
// tab claimed "no stack of 3". Now: Nightmare fuses up to V and Judgement up to VI at any depth (fuseTo),
// Normal keeps the depth cap, and a stack above the cap shows with the real reason.
//   node tools/regress/fuse-cap.mjs          (serves the repo itself; needs playwright, see tools/lab)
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
  await page.goto(url + '?nosave');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  // press Enter until the run starts (a fixed two presses races the title screen on a busy machine)
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });

  const res = await page.evaluate(async () => {
    const G = window.__G, town = await import('./js/town.js'), data = await import('./js/data.js');
    const gem = (gm, t, n) => ({ id: 900000 + t * 10 + gm.length, kind: 'gem', gem: gm, t, il: 10, n, name: `${data.GEM_TIERS[t - 1]} ${data.GEMS[gm].name}` });
    const tabText = () => document.querySelector('#altar, .altar, [id*="altar"]')?.innerText || document.body.innerText;
    const out = {};
    // Normal, deepest 2: Perfect is above the cap -> visible row with the reason, no "stack of 3" claim
    window.__dbg.diff(0); G.deepest = 2;
    G.player.bag = G.player.bag.filter((it) => it.kind !== 'gem');
    G.player.bag.push(gem('ruby', 3, 6), gem('emerald', 2, 3));
    town.openNpc(town.NPCS.find((n) => n.id === 'wisewoman'));
    await new Promise((r) => setTimeout(r, 300));
    out.normal = tabText();
    town.fuseStack(G.player.bag.find((it) => it.gem === 'ruby'));
    out.normalRubyAfter = data.stackCount(G.player.bag.find((it) => it.gem === 'ruby' && it.t === 3));
    // Nightmare, deepest 2 (after ascending): Perfect drops here, so Perfect -> Seraphic is allowed
    window.__dbg.diff(1); G.dust = 0; G.run.dust = 5000;
    out.nmCap = data.altarGemCap(2);
    out.nmCan = data.canFuse(G.player.bag.find((it) => it.gem === 'ruby'), G.deepest);
    town.fuseStack(G.player.bag.find((it) => it.gem === 'ruby' && it.t === 3));
    out.nmRubyAfter = data.stackCount(G.player.bag.find((it) => it.gem === 'ruby' && it.t === 3));
    out.nmSeraphic = !!G.player.bag.find((it) => it.gem === 'ruby' && it.t === 4);
    out.nmFuseCap = data.fuseCap(1);
    G.player.bag.push(gem('topaz', 4, 3));
    town.fuseStack(G.player.bag.find((it) => it.gem === 'topaz' && it.t === 4));
    out.nmHalcyonic = !!G.player.bag.find((it) => it.gem === 'topaz' && it.t === 5);
    window.__dbg.diff(2); out.jFuseCap = data.fuseCap(1);
    out.normalCap1 = (window.__dbg.diff(0), data.altarGemCap(2));
    return out;
  });
  check(!/No gem you carry comes in a stack/.test(res.normal), 'Normal depth 2: no false "no stack of 3" message');
  check(/Ruby ×6/.test(res.normal) && /Reach depth \d+ on Normal to fuse into Seraphic/.test(res.normal), 'Normal depth 2: capped ruby stack shown with the real reason');
  check(/Emerald ×3/.test(res.normal) && /fuse into Perfect/.test(res.normal), 'Normal depth 2: capped emerald II stack shown too');
  check(res.normalRubyAfter === 6, 'Normal depth 2: capped stack is not fused');
  check(res.normalCap1 === 2, 'Normal depth 2: cap stays Flawless (unchanged rule)');
  check(res.nmCap === 4 && res.nmCan, 'Nightmare depth 2: cap Seraphic, ruby III can fuse');
  check(res.nmRubyAfter === 3 && res.nmSeraphic, 'Nightmare depth 2: 6 -> 3 Perfect + 1 Seraphic');
  check(res.nmFuseCap === 5 && res.nmHalcyonic, 'Nightmare depth 1: fuses up to Halcyonic (IV -> V works)');
  check(res.jFuseCap === 6, 'Judgement depth 1: fuses up to Empyrean');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
