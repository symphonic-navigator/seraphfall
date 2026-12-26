#!/usr/bin/env node
// Smoke test: the scaling test (ADR 0116). The fixed sets, the formula's values, that a change of the anchor carries over
// while values changed by hand stay, that the foes really carry them, and that normal runs keep the shipped values.
//   node tools/regress/scale-trials.mjs [shot_dir]   (needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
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
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
  await page.waitForFunction(() => window.__G && window.__trial && window.__G.mode === 'title', null, { timeout: 90000 });
  // old values of an earlier test and gems to bring must not leak into the prepared trials
  await page.evaluate(() => { window.__trial.setMults(0, 8, { nd: 3, nh: 3, ed: 3, eh: 3 }); window.__trial.open(); });
  check(await page.evaluate(() => document.querySelectorAll('#trial [data-act="scale"]').length === 4), 'four prepared trials in the setup');
  if (shots) await page.screenshot({ path: `${shots}/scale-setup.png` });
  const A = await page.evaluate(async () => (await import('./js/trialmul.js')).shipFor(0, 8)); // the anchor as it ships
  const prep = await page.evaluate(() => [1, 4, 8].map((d) => window.__trial.scalePrepared(1, d)));
  console.log('    ', JSON.stringify(prep.map(({ nd, nh, ed, eh, uh, pk }) => ({ nd, nh, ed, eh, uh, pk }))));
  check(prep.every((m) => m.nh / A.nh > 1.2 && m.nh / A.nh < 1.7 && m.nd / A.nd > 1.1 && m.nd / A.nd < 2.1 && Math.abs(m.eh / A.eh - m.nh / A.nh) < 0.02 && m.pk === 1.25 && m.om.length === 0), 'formula values for Nightmare 1, 4 and 8 from the shipped anchor');
  const start = async (t, d) => {
    await page.evaluate(([t, d]) => window.__trial.scale(t, d), [t, d]);
    await page.waitForFunction(([t, d]) => window.__G.mode === 'play' && window.__G.level === d && window.__G.trial?.tier === t, [t, d], { timeout: 40000 });
    await page.waitForTimeout(400);
    return page.evaluate(async () => {
      const G = window.__G, p = G.player, tm = await import('./js/trialmul.js');
      const foes = G.enemies.filter((e) => !e.dead && !e.isBoss);
      return { m: tm.TM.m, lvl: p.lvl, bow: p.eq.main.gems.map((g) => g.gem + g.t).join(), armor: p.eq.armor.gems.map((g) => g.gem + g.t).join(), il: p.eq.main.il, bag: p.bag.length, mods: G.mods.length,
        ok: foes.length > 0 && foes.every((e) => Math.abs(e._trialHp - tm.trialHpMul(e)) < 1e-6), n: foes.length };
    });
  };
  const a = await start(0, 8);
  check(a.m.nh === A.nh && a.m.nd === A.nd && a.bow === 'sapphire4' && a.il === 7 && a.bag === 0 && a.mods === 0 && a.ok, `Normal 8: shipped values, fixed set, no omens (${JSON.stringify({ ...a, m: a.m.nh })})`);
  const b = await start(1, 4);
  check(b.m.nh === prep[1].nh && b.m.eh === prep[1].eh && b.bow === 'sapphire5' && b.armor === 'ruby5,ruby5,ruby5' && b.il === 11 && b.ok, `Nightmare 4: formula values on ${b.n} foes, fixed set`);
  if (shots) { await page.keyboard.press('F7'); await page.waitForTimeout(300); await page.screenshot({ path: `${shots}/scale-panel.png` }); await page.keyboard.press('F7'); }
  // the anchor 20 % softer: Nightmare follows; a value changed by hand stays
  const f = await page.evaluate(() => {
    const t = window.__trial, m = t.mults(0, 8);
    t.setMults(0, 8, { ...m, nh: m.nh * 0.8 });
    const soft = t.scalePrepared(1, 1).nh;
    t.setMults(1, 4, { ...t.mults(1, 4), nh: 7 });
    return soft;
  });
  check(Math.abs(f / prep[0].nh - 0.8) < 0.01, `a softer anchor carries over (${prep[0].nh} -> ${f})`);
  check((await start(1, 1)).m.nh === f, 'Nightmare 1 starts with it');
  check((await start(1, 4)).m.nh === 7, 'a value changed by hand stays');
  await page.evaluate(() => { window.__trial.panel(); document.querySelector('#trial [data-act="setup"]').click(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => document.querySelector('#trial [data-act="scalereset"][data-tier="1"][data-d="4"]').click());
  check(await page.evaluate(() => Math.abs(window.__trial.mults(1, 4).nh - window.__trial.scalePrepared(1, 4).nh) < 1e-9), '"your values" goes back to the prepared ones');
  const ship = await page.evaluate(async () => { const tm = await import('./js/trialmul.js'); return [1, 4, 8].map((d) => tm.shipFor(1, d).nh).join(); });
  check(ship === '4.38,3.11,3.38', 'normal runs keep the shipped values');
  check(errors.length === 0, `no page errors (${errors.length})`);
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
