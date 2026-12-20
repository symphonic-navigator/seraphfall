#!/usr/bin/env node
// Gear simulator check (ADR 0051): the sheet of a typical hero per path and the gem study, with sanity checks.
//   node tools/regress/gearsim.mjs [depth=5] [tier=3] [--json]   (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2), json = args.includes('--json');
const [depth = 5, tier = 3] = args.filter((a) => !a.startsWith('--')).map(Number);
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
const check = (ok, msg) => { if (!json) console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(`${url}?lab&nosave&mods=off`);
  await page.waitForFunction(() => !!window.__lab, null, { timeout: 60000 });
  await page.evaluate(() => window.__lab.ready());
  const out = await page.evaluate(({ depth, tier }) => {
    const L = window.__lab;
    const ch = { ...L.defaultCharacter('sword'), lvl: 4, picks: { life: 1, might: 2 }, gear: L.typicalGear('sword', depth, 0) };
    const chs = L.samePowerCharacters(ch);
    const res = {};
    for (const [p, c] of Object.entries(chs)) res[p] = { sheet: L.gearSheet(c), study: L.gemStudy(c, tier), elite: L.gemStudy(c, tier, { target: 'elite' }) };
    // determinism and no leak into the live hero
    const again = L.gearSheet(chs.sword);
    return { res, same: JSON.stringify(again) === JSON.stringify(res.sword.sheet) };
  }, { depth, tier });
  if (json) { console.log(JSON.stringify(out.res, null, 1)); }
  else {
    for (const [p, { sheet: s, study, elite }] of Object.entries(out.res)) {
      console.log(`\n== ${s.pathName} L${s.lvl}, depth ${depth} gear, no gems: DPS ${s.dps} (basic ${s.basicDps}), alpha ${s.alpha} (${s.alphaName}), life ${s.life}, EHP ${s.ehp}, sustain ${s.sustain}/s, mana in ${s.manaIn}/s spare ${s.manaSpare}`);
      for (const k of s.skills) console.log(`   ${k.name}: hit ${k.hit}, ${k.perMin}/min${k.onCd ? ' (on cd)' : ' (mana-limited)'}, ${k.dps} dps`);
      for (const g of study.groups) {
        console.log(`   ${g.label} x${g.n} tier ${tier}:`);
        const eg = elite.groups.find((x) => x.id === g.id);
        for (const r of g.rows) console.log(`     ${r.gem.c.padEnd(9)} dps ${String(r.d.dps).padStart(6)} %  vs elite ${String(eg.rows.find((x) => x.gem.c === r.gem.c).d.dps).padStart(6)} %  alpha ${String(r.d.alpha).padStart(6)} %  ehp ${String(r.d.ehp).padStart(6)} %  sustain +${r.d.sustain}/s  mana +${r.d.manaIn}/s  dodge ${r.d.dodge} %  speed ${r.d.speed} %`);
      }
    }
    const R = out.res;
    check(out.same, 'sheet is deterministic and the live hero is untouched');
    check(R.sword.sheet.dps > 0 && R.bow.sheet.dps > 0 && R.magic.sheet.dps > 0, 'every path deals damage');
    const ruby = (p, g) => R[p].study.groups.find((x) => x.id === g).rows.find((r) => r.gem.c === 'ruby').d;
    check(ruby('sword', 'main').dps > 0, 'a ruby in the Blade weapon raises DPS');
    check(ruby('magic', 'main').dps === 0, 'a ruby in the wand does nothing (wand bolts ignore weapon damage)');
    check(ruby('sword', 'armor').ehp > 0, 'rubies in armor raise effective life');
    // ADR 0052: amethyst in the weapon = boss hunter (elites and bosses only), ruby = pack clearing
    const row = (p, g, c, st = 'study') => R[p][st].groups.find((x) => x.id === g).rows.find((r) => r.gem.c === c).d;
    for (const p of ['sword', 'bow']) {
      check(row(p, 'main', 'amethyst').dps === 0, `${p}: an amethyst in the weapon adds nothing against packs`);
      check(row(p, 'main', 'amethyst', 'elite').dps > row(p, 'main', 'ruby', 'elite').dps, `${p}: against elites and bosses the amethyst beats the ruby`);
    }
    const tz = row('sword', 'armor', 'topaz');
    check(tz.dodge > 25 && tz.dodge < 60, `3 topaz in armor: rolls ${tz.dodge} % more often (was ~+196 %)`);
    check(tz.speed > 25 && tz.speed < 40, `3 topaz in armor: ${tz.speed} % faster (was +40.6 %, a gentle cut)`);
  }
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
