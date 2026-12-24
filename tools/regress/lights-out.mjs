#!/usr/bin/env node
// Regression: the forest, the cellars and hell are always dark, heaven only under the Lights Out omen (ADR 0107).
// Checks the light on every biome and in town, that no depth outside heaven draws the omen, that heaven can, that an
// omen list with Lights Out in it (an old save) loses it outside heaven, and that a depth built before ADR 0107 keeps
// its other omens.
//   node tools/regress/lights-out.mjs [shot_dir]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { mkdir, readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const shots = process.argv[2];
if (shots) await mkdir(shots, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
const light = () => page.evaluate(() => { const G = window.__G; return { L: G.level, dim: G.skyDim, dist: G.plight.distance, sun: G.sun.intensity, own: G.biome.sunI, mods: [...G.mods] }; });
const go = (L, seed = 4242) => page.evaluate(([l, s]) => { window.__dbg.goto(l, s); window.__G.god = true; }, [L, seed]);
const isDark = (s) => s.dim === 1 && s.dist === 15 && s.sun < s.own * 0.1;
const isLit = (s) => s.dim === 0 && s.dist === 12 && s.sun === s.own;
try {
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&pet=off`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  for (const L of [1, 2, 3, 4, 5, 6]) {
    await go(L); const s = await light();
    check(isDark(s) && !s.mods.includes('darkness'), `depth ${L} is dark without the omen (${s.mods.join(', ')})`);
    if (shots) { await page.waitForTimeout(3500); await page.screenshot({ path: path.join(shots, `depth${L}.png`) }); }
  }
  await go(8); check(isLit(await light()), 'the Archon’s Sanctum shines');
  await go(7);
  const heaven = await page.evaluate(() => { window.__dbg.mods(); return null; }).then(light);
  check(isLit(heaven), 'heaven shines without the omen');
  await page.evaluate(() => window.__dbg.mods('darkness'));
  check(isDark(await light()), 'heaven goes dark under Lights Out');
  if (shots) { await page.waitForTimeout(3500); await page.screenshot({ path: path.join(shots, 'depth7-omen.png') }); }

  const draws = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js'), { biomeFor } = await import('./js/data.js');
    const keep = [G.biome, G.level, G.levelBuild], out = {};
    for (const L of [1, 2, 3, 4, 5, 6, 7]) {
      G.biome = biomeFor(L); G.level = L; G.levelBuild = { dark: 1, nasty: 1 };
      let n = 0, key = 0;
      for (let i = 0; i < 400; i++) { if (m.rollModifiers(L, false).includes('darkness')) n++; }
      const free = Object.keys(m.MODIFIERS).filter((k) => k !== 'darkness' && k !== 'bloodless');
      m.setModifiers(free); if (m.keyOmen() === 'darkness') key++;
      out[L] = { n, key };
    }
    [G.biome, G.level, G.levelBuild] = keep;
    return out;
  });
  check([1, 2, 3, 4, 5, 6].every((L) => !draws[L].n && !draws[L].key), 'neither the arrival nor the key draws Lights Out on depths 1-6');
  check(draws[7].n > 20 && draws[7].key === 1, `heaven draws it on arrival (${draws[7].n} of 400) and from the key`);

  // a depth from before ADR 0107: same draws as then, only Lights Out itself falls away
  const old = await page.evaluate(async () => {
    const G = window.__G, m = await import('./js/modifiers.js'), { biomeFor } = await import('./js/data.js'), { seedRandom, unseedRandom } = await import('./js/save.js');
    const keep = [G.biome, G.level, G.levelBuild]; let short = 0, bad = 0;
    G.biome = biomeFor(5); G.level = 5; G.levelBuild = {};
    for (let s = 1; s <= 300; s++) { seedRandom(s); const r = m.rollModifiers(5, false); if (r.includes('darkness')) bad++; if (r.filter((k) => m.MODIFIERS[k].kind !== 'boon').length < 2) short++; }
    unseedRandom(); [G.biome, G.level, G.levelBuild] = keep;
    return { short, bad };
  });
  check(!old.bad && old.short > 20, `an old depth draws from its old pool, minus Lights Out (${old.short} of 300 lost it)`);
  await go(5);
  await page.evaluate(() => window.__dbg.mods('frenzy', 'darkness'));
  const s5 = await light();
  check(s5.mods.join() === 'frenzy' && isDark(s5), 'an old save’s Lights Out is dropped outside heaven, the dark stays');
  check(errors.length === 0, `no page errors (${errors.length})`);
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
