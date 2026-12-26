#!/usr/bin/env node
// Smoke test: depth checkpoints and Hardcore (ADR 0086). A run keeps a checkpoint at the start of every depth;
// death sends it back there (a reload can't skip the death), the death screen offers to rise again, and the hero
// rises on that depth as they arrived. A Hardcore run (toggled on the class screen) ends for good on death, empties
// its slot and earns the Hardcore achievements.
//   node tools/regress/checkpoints.mjs [shot_dir]   (serves the repo itself; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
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
const shot = async (page, name) => { if (shots) await page.screenshot({ path: path.join(shots, name) }); };
const startRun = async (page, hardcore = false) => {
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (hardcore && (await page.evaluate(() => window.__G.mode === 'class' && !document.getElementById('hcSel').classList.contains('on')))) {
      await page.keyboard.press('r'); await page.waitForTimeout(300);
      await shot(page, 'cp-class-hardcore.png');
    }
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 10000 });
  await page.evaluate(() => { for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } });
};
const die = (page) => page.evaluate(() => { const p = window.__G.player; p.hp = 0; p.dead = true; p.deadT = 0; });
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.message); fail++; });
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 });
  const total = await page.evaluate(() => window.__ach.list().length);
  check(total === 99, `99 achievements incl. 37 Hardcore ones (${total})`);

  // a normal run: depth 1 is a checkpoint, so is depth 2 after the stairs
  await startRun(page);
  check(await page.evaluate(() => window.__G.run.hardcore === false), 'a default run is not Hardcore');
  check(await page.evaluate(() => window.__save.cpDepth() === 1), 'checkpoint on depth 1 at the start');
  await page.evaluate(() => window.__dbg.down());
  await page.waitForFunction(() => window.__G.level === 2 && window.__G.mode === 'play', null, { timeout: 20000 });
  await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__save.cpDepth() === 2), 'the stairs set a checkpoint on depth 2');
  const before = await page.evaluate(() => ({ dust: window.__G.run.dust, xp: window.__G.player.xp, bag: window.__G.player.bag.length }));
  await page.evaluate(() => { window.__dbg.dust(777); window.__G.player.xp += 3; window.__save.now(); });
  check(await page.evaluate((d) => window.__save.load().run.dust === d + 777, before.dust), 'progress on the depth is autosaved as usual');

  // death: back to the checkpoint, even through a reload
  await page.evaluate(() => { for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } });
  await die(page);
  await page.waitForFunction(() => window.__G.mode === 'dead', null, { timeout: 60000 });
  await page.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 60000 }); // the post mortem is through
  await shot(page, 'cp-dead.png');
  const hint = await page.evaluate(() => document.getElementById('deadHint').textContent);
  check(/rise again at the start of depth 2/.test(hint), `the death screen offers to rise on depth 2 (${hint.slice(0, 90)})`);
  const saved = await page.evaluate(() => window.__save.load());
  check(saved && saved.level === 2 && saved.run.dust === before.dust && saved.run.deaths === 1, `the slot is back at the checkpoint (dust ${saved?.run?.dust}, deaths ${saved?.run?.deaths})`);
  const stats = await page.evaluate(() => document.getElementById('deadStats').textContent);
  check(/Deaths\s*1/.test(stats), 'run stats count the death');

  await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player && !window.__G.player.dead, null, { timeout: 30000 });
  const now = await page.evaluate(() => ({ L: window.__G.level, dust: window.__G.run.dust, xp: window.__G.player.xp, hp: window.__G.player.hp, max: window.__G.player.stats.maxHp, deaths: window.__G.run.deaths }));
  check(now.L === 2 && now.dust === before.dust && now.xp === before.xp, `risen on depth 2 as they arrived (dust ${now.dust}, xp ${now.xp})`);
  check(now.hp > 0 && now.deaths === 1, `alive again, one death on record (hp ${now.hp}/${now.max})`);
  await page.waitForTimeout(1200);
  await shot(page, 'cp-risen.png');

  // a reload right after a death resumes at the checkpoint, not where the hero fell
  await page.evaluate(() => { window.__dbg.dust(55); window.__save.now(); });
  await page.evaluate(() => { for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } });
  await die(page);
  await page.waitForTimeout(400); // tickSave sees the death before the death screen does
  await page.reload();
  await page.waitForFunction(() => window.__G && window.__G.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 });
  const rl = await page.evaluate(() => ({ L: window.__G.level, dust: window.__G.run.dust, deaths: window.__G.run.deaths, dead: window.__G.player.dead }));
  check(rl.L === 2 && rl.dust === before.dust && rl.deaths === 2 && !rl.dead, `reloading out of a death lands on the checkpoint (dust ${rl.dust}, deaths ${rl.deaths})`);

  // Hardcore: toggled on the class screen, one life (the first page closes: two games at once crawl on SwiftShader)
  await ctx.close();
  const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const hc = await ctx2.newPage();
  hc.on('pageerror', (e) => { console.log('pageerror', e.message); fail++; });
  await hc.goto(url + '?wisp=off');
  await hc.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 });
  await startRun(hc, true);
  check(await hc.evaluate(() => window.__G.run.hardcore === true), 'the class screen toggle starts a Hardcore run');
  check(await hc.evaluate(() => /Hardcore/.test(document.getElementById('diffBadge').textContent) && document.getElementById('diffBadge').classList.contains('show')), 'the HUD badge says Hardcore');
  await hc.waitForTimeout(1500);
  const got = await hc.evaluate(() => window.__ach.got());
  check(got.includes('depth.1') && got.includes('hc.depth.1'), `Hardcore earns depth 1 twice (${got.join(',')})`);
  await die(hc);
  await hc.waitForFunction(() => window.__G.mode === 'dead', null, { timeout: 40000 });
  await hc.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 60000 }); // the post mortem is through
  await shot(hc, 'cp-hardcore-dead.png');
  const h2 = await hc.evaluate(() => ({ hint: document.getElementById('deadHint').textContent, title: document.getElementById('deadTitle').textContent, save: window.__save.load(), cp: window.__save.hasCp() }));
  check(/new descent/.test(h2.hint) && /legend ends/.test(h2.title), `Hardcore death ends the run (${h2.title} / ${h2.hint.slice(0, 60)})`);
  check(!h2.save && !h2.cp, 'the Hardcore slot and its checkpoint are gone');
  await hc.keyboard.press('Enter');
  await hc.waitForFunction(() => window.__G.mode === 'class', null, { timeout: 10000 });
  check(true, 'confirm on a Hardcore death goes to the class screen');
} catch (e) {
  console.log('FAIL', e.message); fail++;
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
