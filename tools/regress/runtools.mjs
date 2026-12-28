#!/usr/bin/env node
// Smoke test: the playtest tools (ADR 0087). F7 in a normal dev run: life graph row, foe multipliers live (damage at
// once, life rescaled), omens live, pack size on restart, a reload keeps the depth's progress, restart from the
// checkpoint, back to an earlier depth, a death keeps the values, the build is saved, players never see any of it.
//   node tools/regress/runtools.mjs [shot_dir] [part]   (part 1: live values, reload, restart; 2: depths, death, build;
// default both. Run the parts side by side to save time. Serves the repo itself; needs playwright.)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2], part = +(process.argv[3] || 0);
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
const inPlay = (page, L) => page.waitForFunction((l) => window.__G.mode === 'play' && window.__G.level === l && window.__G.player && !window.__G.player.dead, L, { timeout: 60000 });
const calm = (page) => page.evaluate(() => { for (const e of window.__G.enemies) e.active = false; window.__G.player.iframes = 1e9; });
const foe = (page) => page.evaluate(async () => {
  const tm = await import('./js/trialmul.js'), G = window.__G, e = G.enemies.find((x) => !x.dead && !x.isBoss && !tm.trialElite(x));
  return { n: G.enemies.filter((x) => !x.dead).length, hp: e.maxHp, speed: e.speed, dmg: tm.trialDmgMul(e), mods: [...G.mods] };
});
const row = (page, re) => page.evaluate((r) => { const o = [...document.querySelectorAll('#runTools .rt')].find((x) => new RegExp(r).test(x.textContent)); o?.click(); return o?.textContent || null; }, re);
try {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
  // players: no key, no pause row
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 });
  if (part !== 2) {
  await startRun(page);
  await page.keyboard.press('F7'); await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__G.mode === 'play' && getComputedStyle([...document.querySelectorAll("#pause .opt")].find((o) => /Playtest tools/.test(o.textContent))).display === 'none'), 'without dev mode F7 does nothing and the pause row is hidden');
  }
  // dev mode, a fresh run
  await page.evaluate(() => localStorage.clear());
  await page.goto(url + '?wisp=off&dev=1&mods=');
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__save && ['title', 'pause'].includes(window.__G.mode), null, { timeout: 90000 });
  await page.evaluate(() => { document.getElementById('pause').classList.remove('show'); window.__dbg.run('bow', 'archer'); });
  await inPlay(page, 1); await calm(page); await page.waitForTimeout(1200);
  const a = await foe(page);
  if (part !== 2) {
  await page.keyboard.press('F7'); await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__G.mode === 'tools' && /Restart depth 1/.test(document.getElementById('runTools').innerText)), 'F7 opens the panel in a normal run');
  await row(page, '^Life graph');
  check(await page.evaluate(() => window.__hpgraph.state.on), 'the life graph row switches the graph on');
  // keys: down to "Foes · damage", right twice
  for (let i = 0; i < 12 && !(await page.evaluate(() => /^Foes · damage/.test(document.querySelector('#runTools .sel').textContent))); i++) { await page.keyboard.press('ArrowDown', { delay: 120 }); await page.waitForTimeout(200); }
  const v0 = await page.evaluate(() => window.__tools.value('nd'));
  await page.keyboard.press('ArrowRight', { delay: 120 }); await page.waitForTimeout(300);
  const v1 = await page.evaluate(() => window.__tools.value('nd'));
  check(v1 > v0, `right raises the foes' damage (x${v0} -> x${v1})`);
  await page.evaluate((h) => { window.__tools.knob('nd', 2); window.__tools.knob('nh', h * 2); }, await page.evaluate(() => window.__tools.value('nh')));
  const had = a.mods.includes('frenzy'), f = had ? 1 / 1.3 : 1.3; // Frenzy goes on, or off when the depth rolled it
  await row(page, 'Frenzy');
  await page.waitForTimeout(200);
  await shot(page, 'tools-panel.png');
  await page.keyboard.press('F7'); await page.waitForTimeout(1500);
  const b = await foe(page);
  check(b.dmg === 2 && Math.abs(b.hp / a.hp - 2) < 0.1, `damage and life act at once (dmg x${b.dmg}, life ${a.hp} -> ${b.hp})`);
  check(b.mods.includes('frenzy') !== had && Math.abs(b.speed / a.speed - f) < 0.02, `Frenzy ${had ? 'leaves' : 'joins'} live (speed ${a.speed.toFixed(2)} -> ${b.speed.toFixed(2)})`);
  check(await page.evaluate(() => window.__G.run.cheat === true && /TUNED/.test(document.getElementById('tuneBadge').textContent)), 'the run is marked and the HUD says TUNED');
  await shot(page, 'tools-badge.png');
  // pack size waits for the restart; a reload in between keeps the depth as it is
  await page.evaluate(() => { const G = window.__G; window.__tools.knob('pk', 2); const e = G.enemies.find((x) => !x.isBoss && x.sid !== undefined); e.dead = true; G.enemies.splice(G.enemies.indexOf(e), 1); window.__dbg.dust(500); window.__save.now(); });
  await page.reload();
  await page.waitForFunction(() => window.__G?.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 });
  if (await page.evaluate(() => window.__G.mode === 'pause')) await page.keyboard.press('Enter');
  await inPlay(page, 1); await calm(page); await page.waitForTimeout(1500);
  const c = await foe(page);
  check(c.n === a.n - 1 && c.dmg === 2 && c.mods.includes('frenzy') !== had, `a reload keeps the slain foe, the values and the omen (${a.n} -> ${c.n} foes, speed ${c.speed.toFixed(2)})`);
  const dust = await page.evaluate(() => window.__G.run.dust);
  // restart: asks once, then the depth starts over with the bigger packs and the omen
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  await row(page, '^Restart depth 1');
  check(await page.evaluate(() => window.__G.mode === 'tools' && /Press again/.test(document.getElementById('runTools').innerText)), 'restart asks once more');
  await row(page, '^Restart depth 1');
  await inPlay(page, 1); await calm(page); await page.waitForTimeout(1200);
  const d = await foe(page);
  check(d.n > a.n * 1.4 && d.dmg === 2 && (await page.evaluate(() => window.__G.run.dust)) < dust, `restarted: ${a.n} -> ${d.n} foes, dust back, values kept`);
  check(d.mods.includes('frenzy') !== had, 'the chosen omens hold on the restart');
  }
  if (part !== 1) {
  await page.evaluate(() => window.__tools.knob('nd', 2));
  // next depth as shipped, then back to depth 1
  await page.evaluate(() => window.__dbg.down());
  await inPlay(page, 2); await calm(page); await page.waitForTimeout(1200);
  check(await page.evaluate(() => !document.getElementById('tuneBadge').classList.contains('show')), 'depth 2 plays as shipped');
  await page.evaluate(() => { const p = window.__G.player; p.xp += 5; window.__tools.knob('eh', 3); });
  check(await page.evaluate(() => window.__tools.checkpoints().map((x) => x.L).join() === '1,2'), 'both depths can be started again');
  // a death on depth 2 keeps the values
  await page.evaluate(() => { const p = window.__G.player; p.hp = 0; p.dead = true; p.deadT = 1.7; });
  await page.waitForFunction(() => window.__G.mode === 'dead', null, { timeout: 30000 });
  await page.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 60000 }); // the post mortem is through
  await page.keyboard.press('Enter');
  await inPlay(page, 2); await calm(page);
  check(await page.evaluate(() => window.__G.run.deaths === 1 && window.__tools.value('eh') === 3 && window.__G.run.cheat === true), 'a death keeps the values and the cheat mark');
  await page.keyboard.press('Escape'); await page.waitForTimeout(400);
  await page.evaluate(() => [...document.querySelectorAll("#pause .opt")].find((o) => /Playtest tools/.test(o.textContent)).click()); await page.waitForTimeout(400);
  check(await page.evaluate(() => window.__G.mode === 'tools'), 'the pause menu opens the panel too');
  await row(page, 'start of depth'); await shot(page, 'tools-back.png'); await row(page, 'start of depth');
  await inPlay(page, 1); await calm(page); await page.waitForTimeout(800);
  const e = await page.evaluate(() => ({ L: window.__G.level, deaths: window.__G.run.deaths, nd: window.__tools.value('nd'), cps: window.__tools.checkpoints().map((x) => x.L).join(), depths: Object.keys(window.__G.depths).length }));
  check(e.L === 1 && e.deaths === 1 && e.nd === 2 && e.cps === '1,2' && e.depths === 0, `back at the start of depth 1 (${JSON.stringify(e)})`);
  // omens back to the roll, everything as shipped
  await page.evaluate(() => window.__tools.shipped()); await page.waitForTimeout(1200);
  const g = await foe(page);
  check(g.dmg === a.dmg && Math.abs(g.hp - a.hp) <= Math.max(2, a.hp * 0.03) && g.mods.join() === a.mods.join() && Math.abs(g.speed - a.speed) < 0.02, `as shipped again (dmg x${g.dmg}, life ${g.hp}, omens ${g.mods.join()})`);
  // the build, typed name, and a section from another module
  await page.evaluate(() => window.__tools.addSection({ id: 'x', title: 'Unique boss', rows: () => [{ label: () => 'Spawn it', run: () => { window.__hit = 1; } }] }));
  await page.keyboard.press('F7'); await page.waitForTimeout(400);
  await row(page, 'Spawn it');
  check(await page.evaluate(() => window.__hit === 1), 'another module can add rows');
  await page.evaluate(() => document.getElementById('rtName').focus());
  await page.keyboard.type('F7 mood wasd'); await page.keyboard.press('Enter'); await page.waitForTimeout(400);
  const lib = await page.evaluate(() => ({ ch: window.__lab.getLib?.('characters', 'F7 mood wasd') ?? JSON.parse(localStorage.getItem('seraphfall.lab')).characters['F7 mood wasd'], mode: window.__G.mode }));
  check(lib.ch?.path === 'bow' && lib.ch.gear.main.item && lib.mode === 'tools', 'the build is saved under the typed name');
  }
} catch (e) {
  console.log('FAIL', e.stack); fail++;
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
