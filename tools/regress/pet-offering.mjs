#!/usr/bin/env node
// Smoke test: what the companion takes to town is sacrificed at once (ADR 0099). The dust arrives with the button
// press at the altar's price; upgrades, locked items, gems and gear holding a gem stay in the bag; a save from before
// the change turns what waited at the altar into dust exactly once and puts gems left in it into the pouch.
//   node tools/regress/pet-offering.mjs [shot_dir]   (serves the repo itself; needs playwright)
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
const enterUntilPlay = async (page) => {
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 10000 });
  await page.evaluate(() => { window.__dbg.god(); for (const e of [...window.__G.enemies]) { e.active = false; e.pos.x += 200; } });
};
try {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.message); fail++; });
  await page.goto(url + '?wisp=off');
  await page.waitForFunction(() => window.__G && window.__save && window.__G.mode === 'title', null, { timeout: 90000 });
  await enterUntilPlay(page);
  await page.waitForFunction(() => window.__dbg.pet(), null, { timeout: 120000 });

  const st = await page.evaluate(async () => {
    const G = window.__G, D = await import('./js/data.js'), inv = await import('./js/inventory.js'), p = G.player;
    p.bag.length = 0;
    const off = p.path === 'magic' ? 'axe' : 'wand';
    const junk = [D.makeWeapon(off, 1), D.makeWeapon(off, 3)];
    const locked = Object.assign(D.makeWeapon(off, 2), { locked: true });
    const holds = D.makeWeapon(off, 2); holds.gems[0] = D.makeLegendaryGem(1, 1);
    const gem = D.makeGem(1, 1);
    p.eq.main.gems = p.eq.main.gems.map(() => D.makeGem(1, 4)); // no socket left that the gem would improve
    p.bag.push(...junk, locked, holds, gem);
    window.__keep = [locked, holds, gem]; window.__junk = junk;
    const items = inv.errandItems();
    return { right: items.length === 2 && junk.every((j) => items.includes(j)), dust0: G.run.dust, worth: junk.reduce((s, it) => s + D.dustValue(it), 0) };
  });
  check(st.right, 'only the spare gear goes: not the locked piece, the gem or the gear holding a gem');
  await page.keyboard.press('KeyI'); await page.waitForTimeout(800);
  const hint = await page.evaluate(() => document.getElementById('invHints').textContent);
  check(hint.includes(`sacrifice 2 for ✦ ${st.worth}`), `the inventory names the price beforehand (✦ ${st.worth})`);
  await shot(page, 'pet-offer-inventory.png');
  // toasts live 3 s of wall clock, which a slow machine can miss: collect them
  await page.evaluate(() => { window.__toasts = ''; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) window.__toasts += `${n.textContent}\n`; }).observe(document.getElementById('toasts'), { childList: true }); });
  await page.keyboard.press('KeyG');
  const now = await page.evaluate(() => ({ dust: window.__G.run.dust, kept: window.__keep.every((it) => window.__G.player.bag.includes(it)), gone: window.__junk.every((it) => !window.__G.player.bag.includes(it)) }));
  check(now.dust === st.dust0 + st.worth && now.gone, `the dust counts at once (+${now.dust - st.dust0})`);
  check(now.kept, 'locked piece, gem and gear with a legendary gem are still in the bag');
  if (await page.evaluate(() => window.__G.mode !== 'play')) await page.keyboard.press('KeyI');
  await page.waitForFunction(() => window.__dbg.pet().state === 'away', null, { timeout: 40000 });
  await page.waitForTimeout(300);
  const t = await page.evaluate(() => ({ toasts: window.__toasts, hud: document.getElementById('dust').textContent }));
  check(t.toasts.includes(`+${st.worth} magic dust`) && t.hud.includes(String(now.dust)), `the toast and the HUD show it (${t.hud}; ${t.toasts.trim().replaceAll('\n', ' | ')})`);
  await shot(page, 'pet-offer-away.png');
  await page.evaluate(() => window.__dbg.petHurry(0.2));
  await page.waitForFunction(() => window.__dbg.pet().state !== 'away', null, { timeout: 40000 });
  check(await page.evaluate((d) => window.__G.run.dust === d, now.dust), 'coming back pays nothing a second time');

  // a save from before: two pieces wait at the altar, one with a gem in it
  const old = await page.evaluate(async () => {
    const D = await import('./js/data.js'), S = await import('./js/save.js');
    window.__save.now();
    const key = Object.keys(localStorage).find((k) => { try { const s = JSON.parse(localStorage.getItem(k)); return s?.player && s.depth; } catch (e) { return false; } });
    const s = window.__save.load(), a = D.makeWeapon('axe', 2), b = D.makeWeapon('sword', 2); b.gems[0] = D.makeGem(1, 2);
    s.player.stash = [a, b];
    S.suspendSave(true);
    for (const k of Object.keys(localStorage)) if (k !== key && /run|save|cp|check/i.test(k)) { try { if (JSON.parse(localStorage.getItem(k))?.player) localStorage.setItem(k, JSON.stringify(s)); } catch (e) { /* not a run */ } }
    localStorage.setItem(key, JSON.stringify(s));
    const gems = (bag) => bag.filter((x) => x.kind === 'gem').reduce((n, x) => n + D.stackCount(x), 0);
    return { dust: s.run.dust, worth: D.dustValue(a) + D.dustValue(b), gems: gems(s.player.bag) };
  });
  for (let round = 1; round <= 2; round++) {
    await page.reload();
    // a live run resumes by itself after a reload
    await page.waitForFunction(() => window.__G && window.__G.player && ['pause', 'play'].includes(window.__G.mode), null, { timeout: 90000 });
    const r = await page.evaluate(() => { const p = window.__G.player; window.__save.now(); return { dust: window.__G.run.dust, stash: 'stash' in window.__save.load().player, gems: p.bag.filter((x) => x.kind === 'gem').reduce((n, x) => n + (x.n || 1), 0) }; });
    check(r.dust === old.dust + old.worth && r.gems === old.gems + 1 && !r.stash, `old save, load ${round}: +${r.dust - old.dust} dust of ${old.worth}, ${r.gems - old.gems} gem saved`);
  }
} catch (e) { console.log('FAIL', e.message); fail++; }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all ok');
process.exit(fail ? 1 : 0);
