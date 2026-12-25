#!/usr/bin/env node
// Regression: the dev switch "Scarce mana" (js/scarcemana.js, ADR 0120). Off by default and then nothing changes: every
// foe an arrow goes through pays, Multishot pays and costs 8. On: a normal shot (Triple Shot arrows included) pays once,
// Multishot pays nothing and costs 12. The F7 panel, the boss test's setup screen and the HUD show it; the fight log, the
// trial result and a switch in mid-fight are recorded; without dev mode it does nothing.
//   node tools/regress/scarce-mana.mjs [shot_dir] [part]   (part 1: the shots, 2: panels, logs, reload; default both,
// ~1-2 min each, run them side by side; serves the repo itself; ROOT = another tree)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2], part = +(process.argv[3] || 0);
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
let fail = 0; const errors = [];
page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 150 });
const shot = async (n) => { if (shots) await page.screenshot({ path: path.join(shots, `${n}.png`) }); };

// one real shot with the key through three foes in a line; returns the mana it cost and brought, and the foes hit
const shoot = async (key, triple = false) => {
  await page.evaluate(async (triple) => {
    const G = window.__G, p = G.player, ent = await import('./js/entities.js'), D = await import('./js/data.js');
    for (const e of G.enemies) { e.active = false; e.pos.x += 500; } // out of the way
    G.god = true; Object.assign(p.stats, { manaRegen: 0, pierce: 9, costMul: 1, resonant: triple }); p.stats.manaOnHit.main = 4; p.stats.maxMana = 200; p.mana = 50;
    p.stats.j.pass = 0; D.PLAYER.resonance.triple.chance = triple ? 1 : 0; for (const k of ['pierce', 'chain', 'detonate']) if (D.PLAYER.resonance[k]) D.PLAYER.resonance[k].chance = 0;
    p.bowCd = p.multiCd = 0; p.atkT = 0;
    const dun = await import('./js/dungeon.js');
    let a = 0; for (let i = 0; i < 32; i++) { const b = i * Math.PI / 16; if ([1, 2, 3, 4].every((r) => dun.lineClear(p.pos.x, p.pos.z, p.pos.x + Math.sin(b) * r, p.pos.z + Math.cos(b) * r))) { a = b; break; } }
    p.face = a;
    window.__line = [1.8, 2.7, 3.6].map((r) => { const e = window.__dbg.monster(undefined, 'warrior', false, 0, 0); e.pos.set(p.pos.x + Math.sin(a) * r, 0, p.pos.z + Math.cos(a) * r); e.hp = e.maxHp = 1e6; e.speed = 0; e.active = false; return e; });
    window.__fired = null; window.__low = p.mana;
    const watch = () => { window.__low = Math.min(window.__low, p.mana); if (p.bowCd > 0) p.bowCd = 9; if (p.multiCd > 0) p.multiCd = 9; if (p.bowCd > 0 || p.multiCd > 0) window.__fired ||= G.time; if (!window.__stop) requestAnimationFrame(watch); };
    window.__stop = false; watch();
  }, triple);
  await page.keyboard.down(key); await until(() => window.__fired); await page.keyboard.up(key);
  await until(() => window.__G.time > window.__fired + 1.2);
  return page.evaluate(() => { window.__stop = true; const G = window.__G, r = { mana: Math.round((G.player.mana - 50) * 10) / 10, hit: window.__line.filter((e) => e.hp < e.maxHp).length }; for (const e of window.__line) e.pos.x += 500; return r; });
};
const flipF7 = async () => { // the row in the F7 panel
  await page.evaluate(() => window.__tools.open());
  const row = page.locator('#runTools .rt', { hasText: 'Scarce mana' }); await row.click(); const txt = await row.innerText(); await shot('scarce-f7');
  await page.evaluate(() => window.__tools.close()); return txt;
};
try {
  await page.goto(`${url}?dev=1&wisp=off`); await until(() => window.__G?.mode === 'title' && window.__trial);
  check(!(await page.evaluate(() => window.__scarce.on())), 'off by default');
  await page.evaluate(() => window.__dbg.run('bow')); await until(() => window.__G.mode === 'play'); await page.evaluate(() => window.__dbg.goto(2)); await until(() => window.__G.mode === 'play' && window.__G.level === 2);
  let r;
  if (part !== 2) {
  r = await shoot('KeyJ'); check(r.hit === 3 && r.mana === 12, `off: a shot through three foes pays three times ${JSON.stringify(r)}`);
  r = await shoot('KeyK'); check(r.hit >= 1 && r.mana >= 4 * r.hit - 8, `off: Multishot costs 8 and its hits pay ${JSON.stringify(r)}`);
  }
  const txt = await flipF7(); check(/ON/.test(txt) && await page.evaluate(() => window.__scarce.active()), `F7 turns it on: ${txt}`);
  await until(() => /scarce mana/.test(document.getElementById('tuneBadge').innerText)); check(true, 'the HUD says so');
  if (part !== 2) {
  r = await shoot('KeyJ'); check(r.hit === 3 && r.mana === 4, `on: the same shot pays once ${JSON.stringify(r)}`);
  r = await shoot('KeyJ', true); check(r.hit === 3 && r.mana === 4, `on: a Triple Shot is one shot ${JSON.stringify(r)}`);
  r = await shoot('KeyK'); check(r.hit >= 1 && r.mana === -12, `on: Multishot costs 12 and pays nothing ${JSON.stringify(r)}`);
  const cost = await page.evaluate(async () => { const S = await import('./js/scarcemana.js'), G = window.__G; const c = [S.multishotCost({ costMul: 0.5 })]; G.lab = {}; c.push(S.multishotCost({ costMul: 1 })); G.lab = null; c.push(S.scarceMana('sword'), S.scarceMana('magic')); return c; });
  check(JSON.stringify(cost) === '[6,8,false,false]', `cost gems count; the Lab and the other paths play without it ${JSON.stringify(cost)}`);
  }
  if (part !== 1) {
  // the boss test: state on the setup screen, a fight, its log and result
  await page.evaluate(async () => { (await import('./js/fightrec.js')).endFight('cleared'); window.__G.god = false; window.__trial.panel(); }); // the shots above were a fight of their own
  await page.click('#trial [data-act=setup]'); await until(() => document.querySelector('#trial [data-act=boss]'));
  const bar = page.locator('#trial .tbar', { hasText: 'Scarce mana' }); check(/ON/.test(await bar.innerText()), 'the setup screen shows it is on'); await shot('scarce-setup');
  const blows = () => page.evaluate(async () => { const E = await import('./js/entities.js'), e = window.__G.enemies.find((x) => x.unique); for (let i = 0; i < 5; i++) { e.active = true; e.invuln = false; E.damageEnemy(e, 2, 'myth'); } });
  const fight = async (mid) => {
    await page.evaluate(() => window.__trial.boss(window.__first)); await until(() => { const G = window.__G; return G.mode === 'play' && G.trial?.boss && G.trial.t0 != null && !G.trial.ended && G.enemies.length; }); await page.waitForTimeout(500);
    await blows(); await until(() => window.__G.time > window.__G.trial.t0 + 0.6); await shot('scarce-boss'); if (mid) await page.evaluate(() => window.__scarce.set(!window.__scarce.on()));
    await blows(); await page.waitForTimeout(500); await page.evaluate(() => window.__trial.end('given up'));
    return page.evaluate(() => { const l = window.__rec.last(), t = window.__trial.results().at(-1); return { depth: l.depth, boss: l.boss, id: l.id, log: l.scarceMana, logSw: l.scarceManaSwitched, res: t.scarceMana, resSw: t.scarceManaSwitched, rb: t.boss }; });
  };
  await page.evaluate(() => { window.__first = document.querySelector('.tbossSet[data-d="2"]').parentElement.querySelector('[data-act=boss]').dataset.v; });
  let f = await fight(); check(f.depth === 2 && f.log === true && f.res === true && !f.logSw && !f.resSw && f.boss && f.id.startsWith(f.boss.toLowerCase().split(' ')[0]) && f.rb, `a depth 2 boss with it on: log and result say so ${JSON.stringify(f)}`);
  f = await fight(true); check(f.log === true && f.logSw === true && f.resSw === true && !f.res, `turned off in mid-fight: marked as switched ${JSON.stringify(f)}`);
  f = await fight(); check(f.log === undefined && f.res === undefined && !f.logSw && !f.resSw, `off: no mark at all ${JSON.stringify(f)}`);
  await page.click('#trial [data-act=scarce]'); check(await page.evaluate(() => window.__scarce.on()), 'the trial panel turns it on too');
  // kept over a reload in dev mode, without effect outside it
  await page.goto(`${url}?dev=1&wisp=off&nosave=1`); await until(() => window.__scarce); check(await page.evaluate(() => window.__scarce.on()), 'kept over a reload');
  await page.goto(`${url}?dev=0&wisp=off&nosave=1`); await until(() => window.__scarce); check(await page.evaluate(() => !window.__scarce.on() && !window.__scarce.active('bow')), 'no effect without dev mode');
  }
} catch (e) { check(false, `stopped: ${e.message.slice(0, 600)}`); }
check(!errors.length, 'no page errors');
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
