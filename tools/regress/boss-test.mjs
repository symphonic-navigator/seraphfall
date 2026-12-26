#!/usr/bin/env node
// Smoke test: the boss test of the Depth Trials (js/bosstest.js, ADR 0088). A dev run finishes depth 5 and 7, the heroes
// kept there are preselected for the bosses of depth 6 and 8; all six fights start with that hero, alone with the boss,
// in front of its chamber, and end as "slain" or "died"; a reload starts the same fight again; the run in the slot is
// byte for byte the same afterwards and resumes.   node tools/regress/boss-test.mjs [shot_dir]   (ROOT = another tree)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2], only = process.env.ONLY; // ONLY=archon: just the end boss
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let fail = 0, lastNo = null; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 240000) => page.waitForFunction(f, arg, { timeout: t, polling: 150 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };
const slots = () => page.evaluate(() => JSON.stringify(Object.keys(localStorage).filter((k) => /^seraphfall\.(slot|save|achievements)/.test(k)).sort().map((k) => [k, localStorage[k]])));
const fighting = (id) => until((id) => { const G = window.__G; return G.mode === 'play' && G.trial?.boss === id && G.trial.t0 != null && !G.trial.ended && G.enemies.some((e) => e.unique === id); }, id);
const facts = () => page.evaluate(async () => {
  const G = window.__G, p = G.player, U = await import('./js/uniques.js'), l = U.lairOf(G.map), e = G.enemies[0];
  return { level: G.level, foes: G.enemies.length, omens: (G.mods || []).length, set: G.trial.setLabel, bow: p.eq.main.name, dust: G.run.dust, awake: e.active, outside: p.pos.x < l.x || p.pos.x >= l.x + l.w || p.pos.z < l.y || p.pos.z >= l.y + l.h, far: Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) };
});
const kill = () => page.evaluate(async () => { const E = await import('./js/entities.js'), G = window.__G, e = G.enemies.find((x) => x.unique); for (let i = 0; i < 4; i++) { e.active = true; e.invuln = false; E.damageEnemy(e, 5, 'myth'); } /* the recorder drops fights of fewer than three hits */ for (let i = 0; i < 9 && !e.dead; i++) { e.active = true; e.invuln = false; if (e.S.side) e.S.side = e.S.light > 0 ? 'light' : 'dark'; E.damageEnemy(e, 1e7, 'myth'); } return e.dead; }); // Sister Concord has two halves
try {
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
  await until(() => window.__G?.mode === 'title' && window.__trial);
  // a dev run: down from depth 5 and from depth 7, each time with a bow that can be told apart
  await page.evaluate(() => window.__dbg.run('bow')); await until(() => window.__G.mode === 'play');
  const real = await page.evaluate(async () => {
    const G = window.__G, lab = await import('./js/lab.js'), wait = (ms) => new Promise((r) => setTimeout(r, ms));
    for (const L of [5, 7]) {
      window.__dbg.goto(L); G.player.eq.main.name = `Bow from depth ${L}`; G.run.dust = 1000 + L; window.__dbg.next(); await wait(1500);
      // a tree without the run log (ADR 0101): the entry it would have written
      if (!window.__runlog) lab.putLib('characters', `end of depth ${L} · Test`, { ...lab.characterFromHero(G.player), from: `end of depth ${L} · Test`, kept: { at: new Date().toISOString(), next: `0:${L + 1}` } });
    }
    return !!window.__runlog;
  });
  await until(() => window.__G.mode === 'play'); await page.evaluate(() => window.__save.now());
  // into the setup the way the F7 panel does it: the run is saved and left
  await page.evaluate(() => window.__trial.panel()); await page.click('#trial [data-act=setup]');
  await until(() => document.querySelector('#trial [data-act=boss]')); const before = await slots(); await shot('boss-test-setup');
  // without the run log's own list entries the kept heroes are ordinary named sets: pick them by hand
  if (!real) for (const d of [6, 8]) await page.selectOption(`.tbossSet[data-d="${d}"]`, `lib:end of depth ${d - 1} · Test`);
  const offer = await page.evaluate(() => [6, 8, 2].map((d) => document.querySelector(`.tbossSet[data-d="${d}"]`).selectedOptions[0].text));
  check(/^(Your hero|Set): end of depth 5/.test(offer[0]) && /^(Your hero|Set): end of depth 7/.test(offer[1]), `the heroes kept at the end of depth 5 and 7 are preselected (${offer.slice(0, 2).join(' | ')}${real ? '' : '; library entries, no run log here'})`);
  check(/^Reference set/.test(offer[2]), `without a kept hero the reference set is (${offer[2]})`);
  if (only !== 'archon') for (const [d, ids] of [[6, ['concord', 'warden', 'pilgrim']], [8, ['recorder', 'nurse', 'herald']]]) for (const [i, id] of ids.entries()) {
    await page.click(`#trial [data-act=${i ? 'bossnext' : 'boss'}][data-v=${id}]`); await fighting(id); await page.waitForTimeout(500);
    const f = await facts(); await shot(`boss-test-${id}`);
    check(f.level === d && f.foes === 1 && !f.omens && f.outside && !f.awake && f.far < 25 && f.bow === `Bow from depth ${d - 1}` && (!real || f.dust === 1000 + d - 1), `${id}: alone on depth ${d}, hero of depth ${d - 1} in front of its chamber ${JSON.stringify(f)}`);
    check(await kill(), `${id}: falls`); await until(() => window.__G.trial?.ended, null, 60000);
    const r = await page.evaluate(() => ({ r: window.__trial.results().at(-1), txt: document.querySelector('#trial h3').innerText }));
    check(r.r.outcome === 'slain' && r.r.boss === id && /slain/i.test(r.txt), `${id}: recorded as "${r.txt}"`);
    const log = await page.evaluate(() => { const l = window.__rec.last(); return l && { no: l.no, id: l.id, boss: l.boss, out: l.result.outcome, kills: l.result.kills, foes: l.foes.map((q) => q.name) }; });
    check(log && log.no !== lastNo && log.out === 'cleared' && log.kills >= 1 && /^[a-z-]+-\d{4}(-\d\d){5}$/.test(log.id) && r.txt.startsWith(log.boss), `${id}: the won fight is in the fight log at once ${JSON.stringify(log)}`); lastNo = log?.no;
    if (i === 0) await shot(`boss-test-${id}-end`);
    if (i === 2) { await page.click('#trial [data-act=setup] >> nth=0'); await until(() => document.querySelector('#trial [data-act=boss]')); }
  }
  // the end boss: the hero outside the gate with the key and nobody else about; Seraphfall starts with the fall itself
  for (const id of ['archon', 'seraphfall']) {
    await page.click(`#trial [data-act=${id === 'archon' ? 'boss' : 'bossnext'}][data-v=${id}]`); await until((id) => { const G = window.__G; return G.mode === 'play' && G.trial?.boss === id && G.trial.t0 != null && !G.trial.ended && !!G.boss; }, id); await page.waitForTimeout(500);
    const f = await page.evaluate(() => { const G = window.__G; return { level: G.level, foes: G.enemies.length, omens: (G.mods || []).length, key: G.keyHeld || G.map.doorsOpen, awake: G.boss.active, bow: G.player.eq.main.name, far: Math.hypot(G.player.pos.x - G.boss.pos.x, G.player.pos.z - G.boss.pos.z) }; });
    await shot(`boss-test-${id}`); check(f.level === 8 && f.foes === 1 && !f.omens && f.key && !f.awake && f.far < 22 && f.bow === 'Bow from depth 7', `${id}: alone, hero outside the gate with the key ${JSON.stringify(f)}`);
    await page.evaluate(() => { const G = window.__G, p = G.player; G.god = true; p.pos.set(G.boss.pos.x, 0, G.boss.pos.z + 6); });
    await until((two) => window.__G.boss.active && (!two || window.__G.boss.form === 2), id === 'seraphfall');
    const hit = () => page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; for (let i = 0; i < 4; i++) { b.shield = 0; E.damageEnemy(b, 5, 'myth'); } });
    await hit(); await page.waitForTimeout(800); await shot(`boss-test-${id}-fight`);
    if (id === 'archon') { await page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; b.shield = 0; E.damageEnemy(b, 1e7, 'myth'); }); await until(() => window.__G.boss.form === 2, null, 240000); } // the staged change takes its time on a software renderer
    // the first deadly blow only ends the act: the last act is always played (seraphfall.js)
    for (let i = 0; i < 2; i++) { await until(() => !window.__G.boss.invuln); await page.evaluate(async () => { const E = await import('./js/entities.js'), b = window.__G.boss; b.shield = 0; E.damageEnemy(b, 1e7, 'myth'); }); }
    check(await page.evaluate(() => window.__G.boss.dead && window.__G.boss.act === 3), `${id}: falls in its third act`);
    // his farewell, then the credits (archon-finale.mjs watches them): skipped here as a player would
    await until(() => window.__G.trial?.ended || window.__G.mode === 'credits', null, 300000);
    for (let i = 0; i < 60 && !(await page.evaluate(() => !!window.__G.trial?.ended)); i++) { await page.keyboard.press('Enter', { delay: 300 }); await page.waitForTimeout(1000); }
    await until(() => window.__G.trial?.ended, null, 30000);
    const r = await page.evaluate(() => { const l = window.__rec.last(); return { r: window.__trial.results().at(-1), txt: document.querySelector('#trial h3').innerText, id: l?.id, out: l?.result.outcome, kills: l?.result.kills }; });
    check(r.r.outcome === 'slain' && r.r.boss === id && /slain/i.test(r.txt) && r.id.startsWith(id === 'archon' ? 'the-fallen-archon-2' : 'seraphfall-2') && r.out === 'cleared', `${id}: recorded as "${r.txt}", log ${r.id}`);
    await page.evaluate(() => { window.__G.god = false; });
  }
  await page.click('#trial [data-act=setup] >> nth=0'); await until(() => document.querySelector('#trial [data-act=boss]'));
  // the reference set, a death, and the same fight after a reload
  await page.selectOption('.tbossSet[data-d="8"]', 'bossref'); await page.click('#trial [data-act=boss][data-v=nurse]'); await fighting('nurse');
  check((await page.evaluate(() => window.__G.trial.setLabel)).startsWith('Reference set'), 'depth 8 can be fought in the reference set');
  const seed = await page.evaluate(() => window.__G.levelSeed); await page.reload(); await fighting('nurse');
  check(await page.evaluate((s) => window.__G.levelSeed === s && window.__G.trial.setLabel.startsWith('Reference set') && window.__G.enemies.length === 1, seed), 'a reload starts the same fight again');
  const blows = () => page.evaluate(async () => { const E = await import('./js/entities.js'), e = window.__G.enemies.find((x) => x.unique); for (let i = 0; i < 4; i++) { e.active = true; e.invuln = false; E.damageEnemy(e, 5, 'myth'); } });
  // started over in the middle of the fight: the broken off try has its own log
  await blows(); await page.waitForTimeout(1500); await page.evaluate(() => window.__trial.replay()); await fighting('nurse');
  const off = await page.evaluate(() => { const l = window.__rec.last(); return l && { no: l.no, id: l.id, boss: l.boss, out: l.result.outcome }; });
  check(off && off.out === 'given up' && off.boss === 'The Lullaby Nurse' && off.no > lastNo, `a fight started over keeps its own log ${JSON.stringify(off)}`); lastNo = off?.no ?? lastNo;
  await blows(); await page.waitForTimeout(1500);
  await page.evaluate(async () => { const E = await import('./js/entities.js'), p = window.__G.player; p.iframes = 0; p.hp = 1; E.damagePlayer(1e6, p.pos.x, p.pos.z + 1); });
  await until(() => window.__G.trial?.ended); check(await page.evaluate((n) => { const l = window.__rec.last(); return l.no > n && l.boss === 'The Lullaby Nurse' && l.result.outcome === 'death'; }, lastNo), 'the lost fight has its own log'); check(await page.evaluate(() => window.__trial.results().at(-1).outcome === 'died' && window.__trial.results().at(-1).boss === 'nurse'), 'a death is recorded');
  await page.click('#trial [data-act=title]'); await until(() => window.__G.mode === 'title');
  check(await slots() === before, 'the saved run and the achievements are untouched');
  // an ordinary trial of the same depth: everybody lives there, the boss of the depth too (ADR 0130)
  await page.evaluate(() => window.__trial.start({ path: 'bow', tier: 0, depth: 6, set: 'default' })); await until(() => window.__G.mode === 'play' && window.__G.trial?.t0 != null);
  check(await page.evaluate(() => !window.__G.trial.boss && window.__G.enemies.length > 30 && window.__G.enemies.filter((e) => e.unique).length === 1), 'an ordinary trial has its foes and one boss');
} catch (e) { check(false, `stopped: ${e.message.split('\n')[0]}`); }
check(!errors.length, 'no page errors');
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
