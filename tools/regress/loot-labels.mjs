#!/usr/bin/env node
// Smoke test: ground labels with icons, faceted SVG gems and the three beam grades (ADR 0081).
//   node tools/regress/loot-labels.mjs [shot.png]   (needs playwright; ~3 min on SwiftShader)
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


const shot = process.argv[2];
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: shot ? 2 : 1 });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?dev=1&nosave&wisp=off');
  await page.waitForFunction(() => window.__G && window.__dbg && window.__G.mode === 'title', null, { timeout: 90000 });
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });

  // grades by rule, without dropping anything
  const rule = await page.evaluate(async () => {
    const data = await import('./js/data.js'), { dropGrade } = await import('./js/juice.js'), G = window.__G;
    const at = (L) => { G.level = L; return data.gemTopTier(data.lootLevel(L)); };
    const out = { tops: [1, 2, 3, 4, 5, 6, 7, 8].map(at) };
    const deep = out.tops.findIndex((t) => t >= 3) + 1;
    G.level = 1; const t1 = out.tops[0];
    out.shallowTop = dropGrade({ kind: 'gem', gem: 'ruby', t: t1, il: 1 });
    G.level = deep; const td = out.tops[deep - 1];
    out.deepTop = dropGrade({ kind: 'gem', gem: 'ruby', t: td, il: deep });
    out.deepBelow = dropGrade({ kind: 'gem', gem: 'ruby', t: td - 1, il: deep });
    out.leg = dropGrade({ kind: 'gem', gem: 'ruby', gem2: 'topaz', t: 1, il: 1 });
    out.deep = deep;
    return out;
  });
  check(rule.shallowTop === 0, `top gem before Perfect can drop: no beam (tops ${rule.tops})`);
  check(rule.deepTop === 2, `top gem once Perfect can drop (depth ${rule.deep}): medium beam`);
  check(rule.deepBelow <= 1, 'a gem below the top tier: no medium beam');
  check(rule.leg === 3, 'legendary gem: full beam');

  await page.evaluate((L) => window.__dbg.goto(L), rule.deep);
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player && window.__G.map, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { window.__dbg.god(); window.__dbg.drops(); });
  // pets fetch gems and drops scatter, so wait for at least three labels rather than a fixed time
  await page.waitForFunction(() => document.querySelectorAll('#lootLabels .llab').length >= 3, null, { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(1500);
  const seen = await page.evaluate(() => {
    const G = window.__G;
    const pk = G.pickups.filter((p) => p.kind === 'item');
    const labs = [...document.querySelectorAll('#lootLabels .llab')];
    return {
      grades: pk.map((p) => p.fx?.grade ?? -1),
      labels: labs.length,
      withIcon: labs.filter((l) => l.querySelector('.ic')).length,
      gemSvgs: labs.filter((l) => l.querySelector('svg.gemsvg')).length,
      fontPx: labs[0] ? parseFloat(getComputedStyle(labs[0]).fontSize) : 0,
    };
  });
  check(seen.grades.length === 5, `debug drops: five items (${seen.grades})`);
  check(seen.grades[2] === 2 && seen.grades[4] === 3, 'top gem = medium beam, legendary = full beam');
  check(seen.grades.filter((g) => g === 3).length === 1, 'only the legendary gets the full beam');
  check(seen.labels >= 3 && seen.withIcon === seen.labels, `every ground label has an icon (${seen.withIcon}/${seen.labels})`);
  check(seen.gemSvgs >= 1, `gem labels show the faceted SVG (${seen.gemSvgs})`);
  check(seen.fontPx >= 16, `labels are bigger (${seen.fontPx}px)`);
  if (shot) await page.screenshot({ path: shot });
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
