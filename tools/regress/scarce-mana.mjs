#!/usr/bin/env node
// Regression: the Hunter's mana rules (ADR 0121). A normal shot (Triple Shot arrows included) pays mana on hit once,
// however many foes it goes through; Multishot pays nothing and costs 12; the Blade is still paid per foe. Fight log and
// trial result say so, and neither panel has the old switch any more.
//   node tools/regress/scarce-mana.mjs [shot_dir]   (~1 min; serves the repo itself; ROOT = another tree)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), shots = process.argv[2];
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
try {
  await page.goto(`${url}?dev=1&wisp=off`); await until(() => window.__G?.mode === 'title' && window.__trial);
  await page.evaluate(() => { localStorage.setItem('seraphfall.scarcemana', '1'); window.__dbg.run('bow'); }); await until(() => window.__G.mode === 'play'); await page.evaluate(() => window.__dbg.goto(2)); await until(() => window.__G.mode === 'play' && window.__G.level === 2);
  let r = await shoot('KeyJ'); check(r.hit === 3 && r.mana === 4, `a shot through three foes pays once ${JSON.stringify(r)}`);
  r = await shoot('KeyJ', true); check(r.hit === 3 && r.mana === 4, `a Triple Shot is one shot ${JSON.stringify(r)}`);
  r = await shoot('KeyK'); check(r.hit >= 1 && r.mana === -12, `Multishot costs 12 and pays nothing ${JSON.stringify(r)}`); await shot('scarce-hud');
  await page.evaluate(() => { document.getElementById('runTools').scrollTop = 0; window.__tools.open(); });
  check(!/scarce/i.test(await page.locator('#runTools').innerText()), 'no switch in F7'); await page.evaluate(() => window.__tools.close());
  // the boss test: log and result
  await page.evaluate(async () => { (await import('./js/fightrec.js')).endFight('cleared'); window.__G.god = false; window.__trial.panel(); }); // the shots above were a fight of their own
  await page.click('#trial [data-act=setup]'); await until(() => document.querySelector('#trial [data-act=boss]'));
  check(!/scarce/i.test(await page.locator('#trial').innerText()), 'no switch on the setup screen');
  await page.evaluate(() => window.__trial.boss(document.querySelector('.tbossSet[data-d="2"]').parentElement.querySelector('[data-act=boss]').dataset.v));
  await until(() => { const G = window.__G; return G.mode === 'play' && G.trial?.boss && G.trial.t0 != null && !G.trial.ended && G.enemies.length; }); await page.waitForTimeout(500);
  await page.evaluate(async () => { const E = await import('./js/entities.js'), e = window.__G.enemies.find((x) => x.unique); for (let i = 0; i < 5; i++) { e.active = true; e.invuln = false; E.damageEnemy(e, 2, 'myth'); } });
  await page.waitForTimeout(800); await page.evaluate(() => window.__trial.end('given up'));
  const f = await page.evaluate(() => { const l = window.__rec.last(), t = window.__trial.results().at(-1); return { depth: l.depth, boss: l.boss, log: l.scarceMana, res: t.scarceMana, rb: t.boss }; });
  check(f.depth === 2 && f.boss && f.rb && f.log === true && f.res === true, `log and result name the rules ${JSON.stringify(f)}`);
  // the Blade: every foe of a swing pays
  await page.evaluate(() => window.__trial.start({ path: 'sword', tier: 0, depth: 2, set: 'default' })); await until(() => window.__G.mode === 'play' && window.__G.player.path === 'sword' && window.__G.trial?.t0 != null);
  const blade = await page.evaluate(async () => {
    const G = window.__G, p = G.player; for (const e of G.enemies) { e.active = false; e.pos.x += 500; }
    G.god = true; p.stats.manaRegen = 0; p.stats.manaOnHit.main = 4; p.stats.maxMana = 200; p.mana = 50; p.stats.j.pass = 0; p.atkT = 0;
    window.__line = [-0.5, 0, 0.5].map((b) => { const e = window.__dbg.monster(undefined, 'warrior', false, 0, 0); e.pos.set(p.pos.x + Math.sin(p.face + b) * 1.3, 0, p.pos.z + Math.cos(p.face + b) * 1.3); e.hp = e.maxHp = 1e6; e.speed = 0; e.active = false; return e; });
  }).then(async () => { await page.keyboard.press('KeyJ', { delay: 200 }); await until(() => window.__line.some((e) => e.hp < e.maxHp)); await page.waitForTimeout(300); return page.evaluate(() => ({ mana: Math.round(window.__G.player.mana - 50), hit: window.__line.filter((e) => e.hp < e.maxHp).length })); });
  check(blade.hit >= 2 && blade.mana >= 4 * blade.hit, `the Blade is paid for every foe ${JSON.stringify(blade)}`);
} catch (e) { check(false, `stopped: ${e.message.slice(0, 600)}`); }
check(!errors.length, 'no page errors');
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
