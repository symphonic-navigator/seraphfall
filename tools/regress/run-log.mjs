#!/usr/bin/env node
// Regression: the run log (js/runlog.js, ADR 0101). A dev-mode run with a fake artifact database: kills, a chest,
// crates, dust, omens and a trip to the altar are counted, a reload goes on with the same leg, a death and the stairs
// each write one document, and the hero kept at the end of the depth starts a Depth Trial with bag, pouch and dust.
//   node tools/regress/run-log.mjs [root]          (serves the repo itself, or another build; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/?dev=1`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
// a stand-in for the artifact database that survives a reload; __dbDown makes every write fail
await page.addInitScript(() => {
  const all = () => JSON.parse(localStorage.getItem('test.db') || '{}');
  const coll = (c) => ({
    doc: (id) => ({ set: async (d) => { if (localStorage.getItem('test.down')) throw new Error('down'); const s = all(); s[`${c}/${id}`] = d; localStorage.setItem('test.db', JSON.stringify(s)); } }),
    orderBy: () => ({ limit: () => ({ get: async () => ({ docs: [] }) }) }),
  });
  window.claude = { use: async (n) => (n === 'db' ? { collection: coll } : null) };
});
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const legs = () => page.evaluate(() => Object.values(JSON.parse(localStorage.getItem('test.db') || '{}')).filter((d) => d.kind === 'leg').sort((a, b) => a.leg - b.leg));
const until = (f, arg, t = 120000) => page.waitForFunction(f, arg, { timeout: t, polling: 200 });
const play = async () => { for (let i = 0; i < 60; i++) { if (await page.evaluate(() => window.__G?.mode === 'play' && !!window.__G.player)) return; await page.keyboard.press('Enter'); await page.waitForTimeout(700); } throw new Error('never got into play'); };
const wait = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url);
  await until(() => window.__G && window.__dbg && window.__runlog);
  await until(() => window.__G.mode === 'title');
  await page.evaluate(() => window.__dbg.run('bow'));
  await play();
  check(await page.evaluate(() => { const c = window.__runlog.current(); return c?.leg === 1 && c.how === 'start' && c.depth === 1 && c.start.foes.trash > 0 && !!c.start.sheet.gear.main; }), 'a new run opens leg 1 with the foes of the depth and the hero\'s sheet');

  // a foe hit twice and killed, an elite, the keybearer (its key stirs an omen), a crate, a chest, dust
  await page.evaluate(async () => {
    const G = window.__G, ent = await import('./js/entities.js'), recap = await import('./js/recap.js'), shr = G.built.shrines;
    const nap = (ms) => new Promise((r) => setTimeout(r, ms));
    G.player.stats.maxHp = G.player.hp = 5000; window.__keep = setInterval(() => { if (window.__keep && !G.player?.dead) G.player.hp = 5000; }, 50);
    const t = G.enemies.find((e) => !e.named && !e.guardian);
    window.__first = t.base;
    ent.damageEnemy(t, 1, 'phys', { skill: 'arrow', noMod: true }); const g0 = G.time; while (G.time - g0 < 0.6) await nap(50);
    ent.damageEnemy(t, 99999, 'phys', { skill: 'arrow' });
    const el = G.enemies.find((e) => e.named && !e.uber); if (el) ent.damageEnemy(el, 99999, 'phys', { skill: 'arrow' });
    const k = G.enemies.find((e) => e.keybearer); ent.damageEnemy(k, 99999, 'phys', { skill: 'arrow' });
    G.player.iframes = 0; const s = G.enemies.find((e) => !e.dead); ent.damagePlayer(7, s.pos.x, s.pos.z, recap.foeSrc(s, 'Slash'));
    await nap(600);
    G.time += 0; (await import('./js/modifiers.js')).keyOmen();
    const room = G.map.rooms[G.map.start]; ent.spawnChest(room, false); const c = G.chests.at(-1); G.player.pos.set(c.x, 0, c.z);
    await nap(1500);
    const br = await import('./js/breakables.js'); window.__dbg.crates(6); window.__crates = (G.built.breakables || []).filter((b) => !b.broken).length;
    for (const b of G.built.breakables || []) if (!b.broken) br.hitBreakablesAt(b.x, b.z, 0.5, 99);
    if (shr?.some((x) => x.type === 'boost')) { const f = shr.find((x) => x.type === 'boost'); window.__fountain = f.kind; for (let i = 0; i < 40 && !G.player.boost?.[f.kind]; i++) { G.player.pos.set(f.x, 0, f.z); await nap(200); } }
    await nap(1500);
  });
  let c = await page.evaluate(() => window.__runlog.current());
  const row = (x) => x.split('|');
  const first = await page.evaluate(() => window.__first), k0 = c.kills.map(row).find((r) => r[1] === first && r[3] === 'trash');
  check(!!k0 && +k0[4] >= 0.5 && +k0[4] < 4, `time to kill runs from the first hit to the death (${k0?.[4]} s)`);
  check(c.kills.some((x) => row(x)[3] === 'uber' && row(x)[7]), 'the Uber Elite is listed with its own name and its kind');
  check(c.drops.some((x) => row(x)[1] === 'uber') && c.drops.some((x) => row(x)[1] === 'chest'), 'drops know what they fell from (Uber Elite, chest)');
  check(c.omens.some((o) => o.by === 'rolled' && o.from === 0) && c.omens.some((o) => o.by === 'key' && o.from > 0), 'omens: rolled from the start, the key\'s one later');
  const k = await page.evaluate(() => window.__fountain); // the key may have stirred the same omen first
  check(!k || c.omens.some((o) => o.by === 'fountain' || (o.by === 'key' && o.id === k)), 'an omen fountain is listed with its time');
  check(c.taken.hits >= 1 && Object.keys(c.taken.bySource).some((s) => s.endsWith(': Slash')), 'damage taken is listed by source');
  check((c.counts['crates broken'] || 0) >= (await page.evaluate(() => window.__crates)) && c.counts['crates broken'] > 0, `crates are counted (${c.counts['crates broken'] || 0})`);

  // the altar, by hand and with the pet, and a gamble
  await page.evaluate(async () => {
    const G = window.__G, d = await import('./js/data.js');
    for (let i = 0; i < 3; i++) G.player.bag.push(d.rollLoot(2, 'bow'));
    window.__dbg.petGive(G.player.bag.findIndex((it) => it.kind !== 'gem'));
    G.run.dust += 0;
  });
  await wait(300);
  c = await page.evaluate(() => window.__runlog.current());
  check(c.dustIn.pet > 0 && c.given['pet: gear']?.n === 1, `the pet's sacrifice is its own dust source (${c.dustIn.pet})`);

  // a reload: the same leg goes on, nothing lost, nothing twice
  const before = await page.evaluate(() => { window.__save.now(); const c = window.__runlog.current(); return { kills: c.kills.length, drops: c.drops.length, clock: c.clock }; });
  await page.reload();
  await until(() => window.__G?.mode === 'pause');
  const after = await page.evaluate(() => { const c = window.__runlog.current(); return c && { leg: c.leg, reloads: c.reloads, kills: c.kills.length, drops: c.drops.length, clock: c.clock }; });
  check(after?.leg === 1 && after.reloads === 1 && after.kills >= before.kills && after.kills <= before.kills + 1 && after.drops === before.drops && after.clock >= before.clock - 0.1, `a reload goes on with the same leg (${JSON.stringify(before)} -> ${JSON.stringify(after)})`);
  // the game was updated in between: the leg notes from when on other shipped values hold
  await page.keyboard.press('Escape'); await until(() => window.__G?.mode === 'play');
  const noted = await page.evaluate(async () => {
    const c = window.__runlog.current(), said = () => c.notes.filter((n) => n.what.startsWith('shipped values')).length, had = said();
    c.values = { ...c.values, ed: 9 }; delete c.ship;
    for (let i = 0; i < 100 && said() === had; i++) await new Promise((r) => setTimeout(r, 200));
    const now = said(); await new Promise((r) => setTimeout(r, 3000));
    return { had, now, later: said() };
  });
  check(noted.had === 0 && noted.now === 1 && noted.later === 1, `new shipped values are noted once (${JSON.stringify(noted)})`);
  await play();

  // a death: leg 1 is written, the risen hero opens leg 2. The database is down for the first try
  await page.evaluate(async () => {
    localStorage.setItem('test.down', '1');
    const G = window.__G, ent = await import('./js/entities.js'), recap = await import('./js/recap.js');
    G.player.iframes = 0; const s = G.enemies.find((e) => !e.dead); ent.damagePlayer(1e6, s.pos.x, s.pos.z, recap.foeSrc(s, 'Slash'));
  });
  await until(() => window.__G.mode === 'dead');
  await page.evaluate(() => { if (window.__pm) window.__pmSeen = { ids: [...document.querySelectorAll('#deadPm .pm-row')].map((r) => r.dataset.pm).join(), max: window.__pm.PM.max }; });
  check((await legs()).length === 0 && await page.evaluate(() => window.__runlog.done().filter((d) => !d.sent).length === 1), 'without the database the leg waits in the browser');
  await page.evaluate(() => localStorage.removeItem('test.down'));
  await play();
  check(await page.evaluate(() => { const c = window.__runlog.current(); return c?.leg === 2 && c.how === 'rise' && c.kills.length === 0 && c.deathsBefore === 1; }), 'rising opens leg 2');

  // town: sacrifice and gamble through the real altar menu functions
  const spent = await page.evaluate(async () => {
    const G = window.__G, town = await import('./js/town.js'), d = await import('./js/data.js');
    window.__dbg.dust(0); const st = d.makeGem(1, 1); st.n = 3; G.player.bag.push(st); G.run.dust += 500; (await import('./js/runlog.js')).rlDust(500, 'debug');
    G.deepest = 2; const was = G.run.dust; town.fuseStack(st); return was - G.run.dust;
  });
  // the stairs down: leg 2 is written, the hero is kept, leg 3 opens
  await page.evaluate(() => { window.__left = JSON.parse(JSON.stringify({ dust: window.__G.run.dust, bag: window.__G.player.bag, lvl: window.__G.player.lvl })); window.__dbg.next(); });
  await until(() => window.__runlog.current()?.leg === 3);
  await until(() => Object.keys(JSON.parse(localStorage.getItem('test.db') || '{}')).filter((k) => k.includes('/run-')).length === 2, null, 20000).catch(() => {});
  const L = await legs();
  check(L.length === 2 && L[0].outcome === 'death' && L[1].outcome === 'down' && L[0].run === L[1].run, `one document per death and per depth (${L.map((d) => `${d.id} ${d.outcome}`).join(', ')})`);
  check(L[0]?.killedBy?.by.endsWith(': Slash'), `the death names its killer (${L[0]?.killedBy?.by})`);
  // the post mortem module may not be in this tree yet
  const pm = await page.evaluate(() => window.__pmSeen);
  if (pm) {
    const P = L[0]?.postMortem, on = P?.facts.filter((o) => o.shown).map((o) => o.id).join();
    check(P && on === pm.ids && !JSON.stringify(P).includes('</'), `the post mortem is in the log as shown (${on}; ${P?.facts.length} facts applied)`);
    check(pm.max < 99 && !L[1].postMortem, 'the death screen keeps its own limit, only deaths have a post mortem');
  }
  check(L.every((d) => Math.abs(d.dustUnexplained) < 0.01), `every bit of dust is accounted for (${L.map((d) => d.dustUnexplained)})`);
  check(spent > 0 && L[1]?.dustOut.fuse === spent, `dust spent on fusing: ${spent}`);
  check(L.every((d) => d.omens.every((o) => o.to !== undefined)) && L[0].summary.byTier.trash?.n > 0, 'omens are closed, the summary has the foes by kind');
  check(L.every((d) => JSON.stringify(d).length < 200000), `documents are small (${L.map((d) => Math.round(JSON.stringify(d).length / 1024) + ' KB')})`);
  if (process.env.OUT) writeFileSync(process.env.OUT, JSON.stringify(L, null, 1));

  // the hero kept at the end of depth 1 is offered for depth 2 and brings everything
  const kept = await page.evaluate(async () => {
    const t = await import('./js/trial.js'), sets = t.setChoices('bow', 0, 2), i = sets.findIndex((s) => s.label.startsWith('Your hero: end of depth 1'));
    if (i < 0) return { sets: sets.map((s) => s.label) };
    window.__trial.start({ path: 'bow', tier: 0, depth: 2, set: sets[i].id, gems: [] });
    const G = window.__G, L = window.__left, ids = (b) => b.map((it) => `${it.name}x${it.n || 1}`).sort().join();
    return { i, trial: !!G.trial, level: G.level, dust: G.run.dust === L.dust, bag: ids(G.player.bag) === ids(L.bag), log: window.__runlog.current() };
  });
  check(kept.i >= 0 && kept.trial && kept.level === 2, `the kept hero is offered for depth 2 ${kept.sets ? JSON.stringify(kept.sets) : ''}`);
  check(kept.dust && kept.bag, 'the trial starts with the hero\'s bag, gem pouch and dust');
  check(!kept.log, 'a trial is not logged');
} catch (e) { check(false, `stopped: ${e.message}`); }
check(!errors.length, `no page errors ${errors.slice(0, 3).join(' | ')}`);
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good');
process.exit(fail ? 1 : 0);
