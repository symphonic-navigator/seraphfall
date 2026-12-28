#!/usr/bin/env node
// Smoke test: loading in steps (ADR 0143), as a player gets it (?load=need).
//   the bar before the title only grows and reports to window.__load; a new hero then starts without a wait; the title waits
//   for an intro; the way down shows the bar when the line is slow;
//   every depth's pack holds all the models that depth asks for; a line that goes dead does not hold the game for ever
//   node tools/regress/loading.mjs [part]   part: start | stairs | depths (or depths1, depths2: half of them each) | stall   (all: about 2 minutes)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'), part = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const slow = { rate: 0, dead: null, models: 0, bytes: 0 }; // rate: bytes per second and file
const server = createServer(async (req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname), p = path.join(root, url.replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  const model = url.startsWith('/assets/models/'); if (model) { slow.models++; slow.bytes += body.length; }
  if (model && slow.dead?.test(url)) return; // never answers
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream', 'content-length': body.length });
  if (!model || !slow.rate) { res.end(body); return; }
  const step = slow.rate / 20;
  for (let i = 0; i < body.length && !res.destroyed; i += step) { res.write(body.subarray(i, i + step)); await new Promise((r) => setTimeout(r, 50)); }
  res.end();
}).listen(0);
const url = `http://localhost:${server.address().port}/?load=need&wisp=off&pet=off&mods=off`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const open = async (q = '', prepare = null, mode = 'title') => {
  const ctx = await browser.newContext({ viewport: { width: 640, height: 360 } }), page = await ctx.newPage();
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.stack); });
  await prepare?.(page); await page.goto(url + q); await page.waitForFunction((m) => window.__G?.mode === m && window.__packs, mode, { timeout: 60000 });
  return page;
};
try {
  if (!part || part === 'start') {
    slow.rate = 1.5e6;
    const watch = (page) => page.addInitScript(() => {
      window.__seen = []; const bar = () => document.querySelector('#wait.on i, #loading .bar i');
      const go = () => { const b = bar(); if (b) window.__seen.push([b.closest('#wait') ? 'wait' : 'loading', new DOMMatrix(getComputedStyle(b).transform).a, window.__load?.share]); setTimeout(go, 50); }; go();
    });
    const grows = (v) => v.length > 5 && v.every((x, i) => !i || x >= v[i - 1] - 1e-3) && v[0] < 0.5 && v.at(-1) > 0.8;
    const t0 = Date.now(), page = await open('', watch), took = (Date.now() - t0) / 1000;
    let seen = (await page.evaluate(() => window.__seen.splice(0))).filter((s) => s[0] === 'loading');
    check(grows(seen.map((s) => s[1])) && grows(seen.map((s) => s[2] || 0)), `the bar before the title only grows, so does __load (${seen.length} looks, title after ${took.toFixed(1)} s)`);
    check(await page.evaluate(() => window.__load.ready && window.__load.share === 1), 'then __load is ready');
    check(slow.models < 60, `files asked for by then: ${slow.models}, ${(slow.bytes / 1e6).toFixed(0)} MB`);
    check(await page.evaluate(() => { window.__dbg.run('bow', 'archer'); return window.__G.mode; }) === 'play', 'a new hero starts without a wait');
    // the next depth is not here yet: the bar comes on the way down, and the depth after it
    slow.rate = 1e6;
    check(await page.evaluate(async () => {
      const P = await import('./js/packs.js'), G = window.__G; let done = false; G.mode = 'loading';
      P.whenReady(P.depthPack(3), () => { done = true; }, 'Descending'); await new Promise((r) => setTimeout(r, 700));
      const on = document.getElementById('wait').classList.contains('on'); while (!done) await new Promise((r) => setTimeout(r, 50)); G.mode = 'play';
      return on && !document.getElementById('wait').classList.contains('on');
    }), 'a place that is not here yet shows the bar until it is');
    seen = (await page.evaluate(() => window.__seen.splice(0))).filter((s) => s[0] === 'wait').map((s) => s[1]);
    check(grows(seen), `it only grows too: ${seen[0]?.toFixed(2)} to ${seen.at(-1)?.toFixed(2)}`);
    // building waits until nobody fights: what comes next arrives as files only, and is built in the pause menu
    slow.rate = 0;
    await page.waitForTimeout(3000);
    check(!(await page.evaluate(() => window.__packs.ready(window.__packs.townPack()))), 'the town is not built while the hero plays');
    await page.evaluate(() => { window.__G.mode = 'pause'; });
    check(await page.waitForFunction(() => window.__packs.ready([...window.__packs.townPack(), ...window.__packs.depthPack(2)]), null, { timeout: 60000 }).then(() => true, () => false), 'but in the pause menu, and so is the next depth');
    await page.context().close();
    // an intro over the loading screen: the title waits for its end
    const intro = await open('', (p) => p.addInitScript(() => { window.__intro = {}; window.__intro.finished = new Promise((r) => { window.__end = r; }); }), 'loading');
    await intro.waitForFunction(() => window.__load.ready, null, { timeout: 60000 }); await intro.waitForTimeout(500);
    const held = await intro.evaluate(() => window.__G.mode === 'loading' && !!document.getElementById('loading')); await intro.evaluate(() => window.__end());
    check(held && await intro.waitForFunction(() => window.__G.mode === 'title' && !document.getElementById('loading'), null, { timeout: 5000 }).then(() => true, () => false), 'the title waits for the end of an intro');
    await intro.context().close();
  }
  if (!part || part === 'stairs') {
    slow.rate = 0; const page = await open(); await page.evaluate(() => window.__dbg.run('bow', 'archer'));
    // the real stairs: down to depth 2 and on to the next one, whose props are not built yet
    const down = await page.evaluate(async () => {
      const G = window.__G, A = await import('./js/assets.js'), out = []; G.mode = 'play'; window.__dbg.god();
      for (let k = 0; k < 2; k++) {
        const L = G.level, sd = G.map.stairsDown; for (const e of G.enemies) if (!e.isBoss) e.dead = true;
        G.map.doorsOpen = true; for (const d of G.doors) d.open = 1; A.MISSED.clear(); G.stairsArmed = true;
        for (let i = 0; i < 300 && G.level === L; i++) { if (G.mode === 'play') { G.map.rooms[G.map.stairs].cleared = true; G.player.pos.x = sd.x; G.player.pos.z = sd.z; } await new Promise((r) => setTimeout(r, 50)); }
        for (let i = 0; i < 200 && G.mode !== 'play'; i++) await new Promise((r) => setTimeout(r, 50));
        out.push([G.level, G.mode, A.MISSED.size, G.enemies.filter((e) => !e.model.rig && !e.unique).length]);
      }
      return out;
    });
    check(JSON.stringify(down) === '[[2,"play",0,0],[3,"play",0,0]]', `two flights of stairs down: ${JSON.stringify(down)}`);
    await page.context().close();
  }
  if (!part || part.startsWith('depths')) {
    const one = async (L, tier) => {
      const page = await open('&dev=1&nosave');
      await page.evaluate(async ([L, tier]) => { const P = await import('./js/packs.js'); window.__run = null; P.whenReady([...P.depthPack(L, tier), ...P.heroPack('bow', 'archer')], () => { window.__run = 1; }); }, [L, tier]);
      await page.waitForFunction(() => window.__run, null, { timeout: 60000 });
      const r = await page.evaluate(async ([L, tier]) => {
        const A = await import('./js/assets.js'), D = await import('./js/data.js'), G = window.__G;
        window.__dbg.run('bow', 'archer'); for (let i = 0; i < 300 && G.mode !== 'play'; i++) await new Promise((q) => setTimeout(q, 50));
        A.MISSED.clear(); Object.assign(D.RUN, { tier, diff: D.DIFFICULTIES[tier] }); window.__dbg.god();
        const plain = new Set();
        for (const seed of [11, 222, 3333]) { window.__dbg.goto(L, seed); for (const e of G.enemies) if (!e.model.rig && !e.model.rigged && !e.unique) plain.add(`${e.type} ${e.name}`); await new Promise((q) => setTimeout(q, 300)); }
        return { missed: [...A.MISSED], plain: [...plain] };
      }, [L, tier]);
      check(!r.missed.length && !r.plain.length, `depth ${L}, tier ${tier}: ${r.missed.length + r.plain.length ? JSON.stringify(r) : 'no model missing'}`);
      await page.context().close();
    };
    const all = [[1, 0], [2, 0], [3, 0], [4, 0], [5, 0], [6, 0], [7, 0], [8, 0], [1, 1], [1, 2]].filter((_, i) => !(part > 'depths') || i % 2 === part.at(-1) - 1);
    for (let i = 0; i < all.length; i += 3) await Promise.all(all.slice(i, i + 3).map((a) => one(...a)));
  }
  if (!part || part === 'stall') {
    slow.dead = /dryad_forest/;
    const t0 = Date.now(), page = await open();
    check(await page.evaluate(() => { window.__dbg.run('bow', 'archer'); return window.__G.mode; }) !== 'title', `a file that never comes: the title stands without it after ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} failed` : 'all ok'); process.exit(fail ? 1 : 0);
