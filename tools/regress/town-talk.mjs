#!/usr/bin/env node
// Regression: the townsfolk's greetings and farewells (ADR 0111). Every line has its clip; each person greets when the
// window opens, the parrot answers Corvin; no line twice before all were heard; silence on a quick reopen; farewells
// only after a while; turning to someone else cuts the first voice short; nothing when muted or over the hero's voice.
//   node tools/regress/town-talk.mjs [root]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const base = `http://localhost:${server.address().port}`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  const errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.message); });
  await page.goto(`${base}/?wisp=off&pet=off&nosave`);
  await page.waitForFunction(() => window.__G && window.__dbg && window.__G.mode !== 'loading', null, { timeout: 90000 });
  await page.evaluate(() => {
    // every clip that starts, by a fingerprint of its samples (buffers carry no name; some are equally long), and when
    window.started = [];
    window.print = (b) => { const d = b.getChannelData(0); let s = 0; for (let i = 0; i < d.length; i += 101) s += Math.abs(d[i]); return `${b.length}:${s.toFixed(3)}`; };
    const start = AudioBufferSourceNode.prototype.start;
    AudioBufferSourceNode.prototype.start = function (t = 0) { window.started.push({ print: window.print(this.buffer), dur: this.buffer.duration, at: t || this.context.currentTime }); return start.apply(this, arguments); };
    window.__dbg.run('bow', 'archer');
  });
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });
  await page.evaluate(() => window.__dbg.town());
  await page.waitForFunction(() => window.__G.map.isTown && window.__G.mode === 'play', null, { timeout: 60000 });

  const names = await page.evaluate(async () => {
    const V = await import('./js/towntalk.js'), A = await import('./js/audio.js'), Town = await import('./js/town.js'), G = window.__G;
    G.run.barks = { said: { town: 1 } }; // the hero has seen the town: his own line stays out of the way
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const clock = performance.now.bind(performance); let skip = 0; performance.now = () => clock() + skip;
    const lens = {}, prints = {}, ctx = new AudioContext();
    const all = Object.values(V.TALK).flatMap((t) => [...t.hello, ...t.bye].flatMap(([n]) => [`${t.voice}_${n}`, ...(t.echo ? [`${t.echo}_${n}`] : [])]));
    for (const n of all) { const b = await ctx.decodeAudioData(await (await fetch(`sfx/town/${n}.mp3`)).arrayBuffer()); lens[n] = b.duration; prints[window.print(b)] = n; }
    window.T = {
      V, A, Town, sleep, lens, pass(s) { skip += s * 1000; },
      async hush() { A.stopTalk(); while (A.voiceBusy()) await sleep(30); },
      npc: (id) => Town.NPCS.find((n) => n.id === id),
      // runs fn and names the town clips that started within `ms`
      async hear(fn, ms = 200) {
        const from = window.started.length; fn(); await sleep(ms);
        return window.started.slice(from).map((s) => ({ ...s, name: prints[s.print] })).filter((s) => s.name);
      },
      open(id) { return this.hear(() => Town.openNpc(this.npc(id))); },
      close() { return this.hear(() => Town.closeAltar()); },
    };
    return all;
  });
  check(names.length === 28 && await page.evaluate(() => Object.values(T.lens).every((d) => d > 0.8 && d < 8)), `${names.length} clips, all there`);
  check(await page.evaluate(() => Object.values(T.V.TALK).filter((t) => t.echo).every((t) => [...t.hello, ...t.bye].every(([n]) => T.V.PARROT[n]))), 'the parrot has an answer to every line');
  await page.waitForFunction(async () => { const A = await import('./js/audio.js'); const n = Object.keys(T.lens); const ok = n.every((k) => A.playTalk([k]) > 0); await T.hush(); return ok; }, null, { timeout: 60000, polling: 1000 });

  const rounds = await page.evaluate(async () => {
    const out = {};
    for (const id of ['priest', 'wisewoman', 'gambler']) {
      out[id] = [];
      for (let i = 0; i < 10; i++) {
        T.pass(60); await T.hush(); out[id].push(await T.open(id)); await T.hush();
        T.V.TOWN_TALK.bye = 0; await T.close();
      }
    }
    return out;
  });
  for (const [id, r] of Object.entries(rounds)) {
    const said = r.map((h) => h[0]?.name);
    check(r.every((h) => h.length === (id === 'gambler' ? 2 : 1)) && new Set(said.slice(0, 5)).size === 5 && new Set(said.slice(5)).size === 5 && said.every((k, i) => k !== said[i - 1]), `${id}: greets each time, all five before any returns (${said.join(' ')})`);
  }
  check(rounds.gambler.every(([a, b]) => a && b && b.name === a.name.replace('corvin', 'parrot') && Math.abs(b.at - a.at - a.dur - 0.06) < 0.01), "Ha'penny answers right after Corvin, with the matching line");

  const r = await page.evaluate(async () => {
    const o = {}, S = T.V.TOWN_TALK; S.bye = 1;
    const count = async (p) => (await p).map((h) => h.name);
    T.pass(60); await T.hush(); o.hello = await count(T.open('priest')); o.over = T.A.voiceBusy();
    T.pass(20); o.running = await count(T.close()); o.runsOn = T.A.voiceBusy();   // closed while he still speaks
    await T.hush(); o.reopen = await count(T.open('priest'));                       // seconds later
    o.quick = await count(T.close());                                               // open for less than byeAfter
    T.pass(60); await T.open('priest'); await T.hush(); T.pass(10); o.bye = await count(T.close());
    await T.hush(); T.pass(60); await T.open('gambler'); await T.hush(); T.pass(10); o.byeParrot = await count(T.close());
    await T.hush(); T.pass(60); await T.open('gambler'); await T.close();
    o.swap = await count(T.hear(() => T.Town.openNpc(T.npc('wisewoman')), 1000));   // waits for the cut voice, then speaks
    await T.hush(); await T.close(); T.pass(60);
    T.A.setMuted(true); o.muted = await count(T.open('priest')); T.pass(10); o.mutedBye = await count(T.close()); T.A.setMuted(false);
    // the hero is speaking: the greeting waits for him
    T.A.loadVoice('archer', ['mana']); T.pass(60); while (!T.A.playVoice('archer', 'mana')) await T.sleep(50);
    o.overHero = await count(T.hear(() => T.Town.openNpc(T.npc('priest')), 100));
    const from = window.started.length; while (window.started.length === from) await T.sleep(50);
    o.afterHero = window.started.length > from; await T.hush(); await T.close();
    // an altar opened without a townsperson stays silent
    T.pass(60); o.plain = await count(T.hear(() => T.Town.openAltar('chance'))); T.pass(10); o.plainBye = await count(T.close());
    return o;
  });
  check(r.hello.length === 1 && r.over && !r.running.length && r.runsOn, 'closing the window lets a greeting finish, no farewell on top');
  check(!r.reopen.length && !r.quick.length, 'quick reopen and quick close stay silent');
  check(/^aldric_[67]$/.test(r.bye[0]) && r.bye.length === 1, `farewell after a while (${r.bye})`);
  check(/^corvin_[67]$/.test(r.byeParrot[0]) && r.byeParrot[1] === r.byeParrot[0].replace('corvin', 'parrot'), `farewell with the parrot (${r.byeParrot})`);
  check(r.swap.length === 1 && /^wenna/.test(r.swap[0]), `turning to someone else cuts the first voice short (${r.swap})`);
  check(!r.muted.length && !r.mutedBye.length, 'muted: nobody speaks');
  check(!r.overHero.length && r.afterHero, 'a greeting waits for the hero to finish');
  check(!r.plain.length && !r.plainBye.length, 'a window without a townsperson stays silent');
  check(!errors.length, 'no page errors');
} catch (e) { fail++; console.log('FAIL', e.message); } finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} failed` : 'all green');
process.exit(fail ? 1 : 0);
