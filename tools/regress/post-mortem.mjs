#!/usr/bin/env node
// Post mortem (ADR 0092): the death screen lists what mattered in the last fight, one point after the other with a
// sound; the first press shows the rest at once, only the next one rises. Points that did not matter stay away.
//   node tools/regress/post-mortem.mjs [shot_dir]   (serves the repo itself; needs playwright)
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
let fail = 0; const T0 = Date.now();
const check = (ok, msg) => { console.log(`${((Date.now() - T0) / 1000).toFixed(0)}s ${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: shots ? 2 : 1 })).newPage();
page.on('pageerror', (e) => { if (fail++ < 5) console.log('pageerror', e.message, e.stack?.split('\n')[1] || ''); });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, n) }); };
const mode = (m, t = 60000) => page.waitForFunction((x) => window.__G.mode === x && (x !== 'play' || (window.__G.player && !window.__G.player.dead)), m, { timeout: t });

// A scripted fight on a fake clock, through the real hooks: foe `name` with the given life, hits every `every`
// seconds, mana held at `mana`, for `T` seconds, then a killing blow. The hero really dies through damagePlayer.
const fight = (o) => page.evaluate(async (o) => {
  const G = window.__G, p = G.player, E = await import('./js/entities.js'), R = await import('./js/recap.js'), P = await import('./js/postmortem.js');
  P.clearPostMortem(); R.clearRecap();
  for (const e of [...G.enemies]) { e.active = false; e.pos.x += 300; }
  const foes = Array.from({ length: o.foes || 1 }, (_, i) => {
    const e = window.__dbg.skeleton(true);
    if (o.boss) Object.assign(e, { name: 'The Mattock', elite: true }); // a keybearer, the simplest tough foe
    e.maxHp = 1000; e.hp = 1000; e.pos.x = p.pos.x + 2 + i * 0.1; e.active = o.foes > 1; e.def = { ...e.def, resPhys: 0 };
    return e;
  });
  const e = foes[0], max = p.stats.maxHp;
  p.hp = max; p.healCd = 0; p.dodgeT = 0; p.levelUps = 0;
  E.damageEnemy(e, 10, 'phys', { noMod: true });
  let next = o.every;
  for (let t = 0; t < o.T; t += 0.1) {
    p.mana = o.mana; G.time += 0.1; p.iframes = 0;
    if (o.lifeAt) { const l = o.lifeAt(t); p.hp = l * max; }
    if (o.low) p.hp = max * (t < o.T - o.low ? 0.9 : 0.4);
    if (o.dodge) P.pmCast('dodge', 0);
    if (o.used) { P.pmCast('trap', 0); P.pmCast('multishot', 0); }
    P.tickPostMortem(0.1);
    if ((next -= 0.1) <= 0) { next = o.every; E.damageEnemy(e, 40, 'phys', { noMod: true }); const h = p.hp; E.damagePlayer(o.hit, undefined, undefined, R.foeSrc(e, 'Hammer swing')); if (o.sustain) p.hp = Math.max(p.hp, h * 0.98); }
  }
  p.iframes = 0; p.mana = o.mana;
  if (o.killAt) p.hp = max * o.killAt;
  if (o.spend) { P.pmCast('multishot', 96); P.pmCast('trap', 40); P.pmHealDenied(); P.pmHealDenied(); }
  E.damagePlayer(p.hp * 1.1 * (1 + p.stats.armor / 60) + 1, undefined, undefined, R.foeSrc(e, 'Ground slam'));
  for (const x of foes) { x.active = false; x.pos.x += 300; }
  p.deadT = 1.7; // skip the fall
  return { dead: p.dead, max, points: P.postMortem({}).map((x) => ({ id: x.id, w: x.w, val: x.val, text: x.text.replace(/<[^>]+>/g, ''), sub: x.sub })) };
}, o);
const ids = (r) => r.points.map((x) => x.id);
const say = (r) => { for (const x of r.points) console.log(`       ${x.val.padStart(6)}  ${x.text}${x.sub ? ` | ${x.sub}` : ''}`); };

try {
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await mode('play');

  // underleveled active gems: measured against what could be made during the depth before (no fight needed)
  const lag = await page.evaluate(async () => {
    const { laggingGems } = await import('./js/postmortem.js'), D = await import('./js/data.js'), t0 = D.RUN.tier, out = {};
    const g = (t, x = {}) => ({ kind: 'gem', gem: 'ruby', t, ...x }), leg = (t) => g(t, { gem2: 'topaz' });
    const hero = (gems, jewel = [], resonant = false) => ({ stats: { resonant }, eq: { main: { gems: gems.slice(0, 1) }, off: { gems: gems.slice(1, 3) }, armor: { gems: gems.slice(3) }, ring1: { gems: jewel } } });
    const at = (tier, L, p) => { D.RUN.tier = tier; D.RUN.diff = D.DIFFICULTIES[tier]; return laggingGems(p, L).n; };
    const caps = []; for (let L = 1; L <= 8; L++) caps.push([1, 2, 3, 4].map((t) => at(0, L, hero([g(t)]))).join(''));
    out.normal = caps.join(' ');
    out.mixed = at(0, 8, hero([g(2), g(4), null, g(3), leg(3), leg(4)]));
    out.closed = at(0, 8, hero([g(4)], [g(1)])); out.open = at(0, 8, hero([g(4)], [g(1)], true));
    out.nm = [at(1, 1, hero([g(3), g(4)])), at(1, 2, hero([g(4), leg(4)])), at(2, 1, hero([g(4), g(5)]))].join();
    D.RUN.tier = t0; D.RUN.diff = D.DIFFICULTIES[t0]; return out;
  });
  check(lag.normal === '0000 1000 1000 1100 1100 1100 1100 1110', `Normal: which tiers I-IV lag on depths 1-8 (${lag.normal})`);
  check(lag.mixed === 3, `empty sockets and gems up to date don't count, legendaries do (${lag.mixed})`);
  check(lag.closed === 0 && lag.open === 1, 'jewellery gems count only while their sockets are open');
  check(lag.nm === '1,1,1', `harder difficulties: arrival is measured by the difficulty before (${lag.nm})`);

  // 1. a boss, no mana for a heal: the starved death
  const a = await fight({ boss: true, T: 30, every: 5, hit: 12, mana: 9, dodge: true, spend: true });
  say(a);
  check(a.dead, 'the hero fell');
  check(ids(a)[0] === 'killer' && ids(a)[1] === 'fight', `who killed you first, then how the fight stood (${ids(a)})`);
  check(/The Mattock still had [78]\d%/.test(a.points[1].text), 'the boss is named with the life it had left');
  check(ids(a)[2] === 'noheal' && a.points[2].val === '100%', 'no mana for a heal is the weightiest point');
  check(/twice in vain/.test(a.points[2].sub), 'and counts the vain attempts');
  check(ids(a)[3] === 'mana' && /Multishot 96, Snare trap 40/.test(a.points[3].text), 'where the mana went follows');
  check(!ids(a).includes('healready') && !ids(a).includes('crowd'), 'nothing about a ready heal or a crowd');
  check(a.points.length <= 7, `at most seven points (${a.points.length})`);

  // the presentation
  await mode('dead');
  const on = () => page.evaluate(() => document.querySelectorAll('#deadPm .pm-row.on').length);
  const n0 = await on(), total = await page.evaluate(() => document.querySelectorAll('#deadPm .pm-row').length);
  check(n0 < total, `the points are not all there at once (${n0} of ${total})`);
  check(/show everything/.test(await page.evaluate(() => document.getElementById('deadHint').textContent)), 'the hint offers to show everything');
  await page.waitForFunction((n) => document.querySelectorAll('#deadPm .pm-row.on').length > n, n0, { timeout: 15000 });
  await shot('pm-1-reveal.png');
  await page.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 30000 });
  await page.waitForTimeout(900); await shot('pm-2-boss.png');
  check(await on() === total && await page.evaluate(() => document.getElementById('deadHits').classList.contains('on')), 'all points and the last hits are in');
  check(/rise again at the start of depth 1/.test(await page.evaluate(() => document.getElementById('deadHint').textContent)), 'then the hint offers to rise');
  const over = await page.evaluate(() => { const m = document.querySelector('#dead .menu'); return m.scrollHeight - m.clientHeight; });
  check(over <= 1, `everything fits without scrolling (${over}px over)`);
  await page.keyboard.press('Enter'); await mode('play');

  // 2. a pack, plenty of mana, a heal unused: other points, and the first press only shows the rest
  const b = await fight({ foes: 6, T: 14, every: 4, hit: 5, mana: 60, low: 3, used: true, dodge: true });
  say(b);
  check(ids(b).includes('healready') && !ids(b).includes('noheal') && !ids(b).includes('mana'), `a ready heal is named, mana is not (${ids(b)})`);
  await mode('dead');
  await page.keyboard.press('Enter'); await page.waitForTimeout(500);
  check(await page.evaluate(() => window.__G.mode === 'dead' && !window.__pm.revealing()), 'the first press shows everything and stays');
  await page.waitForTimeout(700); await shot('pm-3-pack.png');
  await page.keyboard.press('Enter'); await mode('play');

  // 3. one blow from full life in a short fight: little to say, except that two of three gems lag behind on depth 4
  await page.evaluate(() => { const G = window.__G, e = G.player.eq, g = (t) => ({ kind: 'gem', gem: 'ruby', t }); G.level = 4; e.main.gems = [g(1)]; e.armor = { ...e.main, kind: 'armor', gems: [g(2), g(3)] }; if (e.off) e.off.gems = []; });
  const c = await fight({ T: 1, every: 50, hit: 5, mana: 60, used: true, dodge: true });
  say(c);
  check(!ids(c).some((x) => ['noheal', 'mana', 'healready', 'healed', 'unused', 'crowd', 'attack', 'armor'].includes(x)), `a one-blow death stays short (${ids(c)})`);
  const gem = c.points.find((x) => x.id === 'gemtier');
  check(gem?.val === '2' && gem.text === 'underleveled active gems' && !gem.sub, 'underleveled active gems: a bare count, no advice');
  check(![...ids(a), ...ids(b)].includes('gemtier'), 'and nothing about gems on depth 1');
  await mode('dead'); await page.waitForFunction(() => !window.__pm.revealing(), null, { timeout: 30000 }); await page.waitForTimeout(700);
  check(/2\s*underleveled active gems/i.test(await page.evaluate(() => document.getElementById('deadPm').textContent)), 'the death screen shows it');
  await shot('pm-4-gems.png');
} catch (e) { console.log('FAIL', e.message); fail++; } finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
