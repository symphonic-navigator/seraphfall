#!/usr/bin/env node
// Regression: the looks and sounds of Judgement (ADR 0141). They belong to Judgement alone and replace Nightmare's,
// change nothing the seed describes, have a switch each, rest in town and in the Archon's fight, spare red warnings,
// and the voice reads the run's true numbers with clips that exist.
//   node tools/regress/judgement.mjs [root]          (about a minute; serves the repo itself, or another build; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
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
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
const until = async (f, arg, t = 25000) => { try { await page.waitForFunction(f, arg, { timeout: t, polling: 50 }); return true; } catch { return false; } };
const info = (set) => page.evaluate((s) => window.__dbg.judgement(s), set);
const depth = async (L, tier) => {
  await page.evaluate(([L, tier]) => { window.__dbg.diff(tier); window.__dbg.goto(L, 4242); window.__G.god = true; for (const e of window.__G.enemies) e.passive = true; }, [L, tier]);
  await page.waitForTimeout(400);
};
// everything the seed stands for, as one string
const layout = () => page.evaluate(() => {
  const G = window.__G, r = (v) => Math.round(v * 100);
  return JSON.stringify([[...G.map.grid].join(''), G.enemies.map((e) => [e.type, r(e.home?.x ?? 0), r(e.home?.z ?? 0)]), G.chests.map((c) => [r(c.x), r(c.z)]), (G.built.breakables || []).map((b) => [r(b.x), r(b.z)])]);
});
const clearFoes = () => page.evaluate(() => { const G = window.__G; for (const e of G.enemies) { const o = e.group || e.obj || e.mesh; o?.parent?.remove(o); } G.enemies.length = 0; G.player.lastHurtT = null; });

const now = (js, t) => until(new Function(`const j = window.__dbg.judgement(); return ${js}`), null, t);

try {
  const pack = await readFile(path.join(root, 'sfx/judgement.mp3')), n = pack.readUInt32LE(pack.length - 4), index = JSON.parse(pack.subarray(pack.length - 4 - n, pack.length - 4));
  let at = 0; const joined = Object.values(index).every(([o, len]) => { const ok = o === at && pack[o] === 0xff && (pack[o + 1] & 0xe0) === 0xe0; at += len; return ok; });
  check(joined && at === pack.length - 4 - n, `the ${Object.keys(index).length} joined sounds fit their index`);
  await page.addInitScript(() => localStorage.removeItem('seraphfall.judgement'));
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&pet=off&nosave`);
  await page.waitForFunction(() => window.__G?.mode === 'title' && window.__dbg, null, { timeout: 60000 });
  const bad = await page.evaluate(async (names) => {
    const { numberClips, DEEDS } = await import('./js/judgement.js'), has = new Set(names), bad = [];
    const worth = (c) => +c.slice(1); // n400 -> 400, a12 -> 12
    for (let n = 1; n <= 9999; n++) { const c = numberClips(n); if (!c.every((k) => has.has(k)) || c.reduce((a, k) => a + worth(k), 0) !== n) bad.push(n); }
    for (const k of [...DEEDS.flatMap((d) => [d.id, ...(d.one ? [d.one[0]] : []), ...d.tails.flatMap((t) => [t[0], ...(t[2] ? [t[2]] : [])])]), 'see', 'still', 'step', 'light', 'session', 'enter', 'choir1', 'choir2', 'horn1', 'horn2', 'gaze1', 'gaze2']) if (!has.has(k)) bad.push(k);
    return bad;
  }, Object.keys(index));
  check(!bad.length, `every number from 1 to 9999 and every phrase has its clips ${bad.slice(0, 5)}`);
  await page.evaluate(() => { window.__dbg.run('bow', 'archer'); for (const el of document.querySelectorAll('.screen.show')) el.classList.remove('show'); });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(300); }
  await page.evaluate(() => { const r = window.__G.renderer; r.render = () => {}; }); // nothing here reads the picture

  await depth(3, 1); await clearFoes(); await page.waitForTimeout(600);
  let i = await info();
  check(!i.on && i.gold === 0 && i.heat === 0 && !i.ash && !i.statues.length && (await page.evaluate(() => window.__dbg.nightmare().on)), 'Nightmare: nothing of it, its own look stays');
  await info({ mode: 'off' }); await depth(3, 2); const plain = await layout();
  check(!(await info()).on, 'switched off as a whole');
  await info({ mode: 'auto' }); await depth(3, 2);
  check((await layout()) === plain, 'Judgement: the depth its seed describes stays the same');
  await info({ eye: 99, verdict: 99 }); await page.waitForTimeout(200); i = await info();
  check(i.on && i.ash && i.statues.length >= 3 && !(await page.evaluate(() => window.__dbg.nightmare().on)), `Judgement: effects on, ${i.statues.length} statues, nothing of Nightmare`);

  // colours turn in peace, the Eye searches and finds the hero
  await clearFoes(); await info({ eye: 0 });
  check(await now("j.eye.phase === 'search' && j.eye.lid > 0.9", 6000), 'the Eye opens and searches');
  check(await now('j.gold > 0.8'), 'peace: the world turns to gold'); check((await info()).heat === 0, 'peace: no white heat');

  // the verdict: true numbers, in words on the screen as well
  await page.evaluate(() => { const r = window.__G.run; r.kills = 412; r.deaths = 1; });
  await info({ verdict: 'slain' }); i = await info();
  check(i.verdict.last.parts.slice(0, 3).map((p) => p[0]).join() === 'n400,a12,slain', `the voice counts: ${i.verdict.last.parts.map((p) => p[0]).join(' ')}`);
  check(await now("j.eye.phase === 'hero' && Math.hypot(j.eye.x - __G.player.pos.x, j.eye.z - __G.player.pos.z) < 0.5", 9000), 'the Eye rests on the hero while it speaks');
  check(await now("j.verdict.shown.length === 2 && j.verdict.shown[0] === '412 slain.'", 15000), 'its words stand on the screen');
  check(await now('!j.verdict.shown.length', 9000), 'and go again');
  await info({ verdict: 'deaths' }); i = await info();
  check(i.verdict.last.lines[0][0] === 'One death of your own.' && i.verdict.last.lines[1][0] !== 'They paid for nothing.', `one death is one: ${i.verdict.last.lines.map((l) => l[0]).join(' ')}`);
  await now('!j.verdict.speaking && !j.verdict.shown.length', 15000);

  // a fight
  await page.evaluate(() => { const e = window.__dbg.foe('warrior', 3, 0); e.passive = true; });
  check(await now("j.eye.phase === 'hero'", 3000), 'fight: the Eye is on the hero'); await page.waitForTimeout(2500);
  check(await now("j.heat > 0.25 && j.gold < 0.6 && j.eye.phase === 'hero'", 9000), 'fight: it stays, the edges glow, the colours ease');
  check((await info()).heat < 0.45, 'white heat stays faint'); await clearFoes();
  check(await now('j.heat === 0', 8000), 'after it: the edges cool down');

  // the statues point
  await page.evaluate(async () => {
    const { W, T } = await import('./js/dungeon.js'), G = window.__G, floor = (x, z) => G.map.grid[Math.round(z) * W + Math.round(x)] === T.FLOOR;
    for (const [k, s] of window.__dbg.judgement().statues.entries()) for (const a of [0.8, -0.8, 0.5]) { const x = s.x + Math.cos(s.rot + a) * 3, z = s.z - Math.sin(s.rot + a) * 3; if (floor(x, z)) { window.__dbg.tp(x, z); window.__st = [k, s.turn]; return; } }
  });
  check(await now('(() => { const s = j.statues[window.__st[0]], p = __G.player.pos, b = Math.atan2(-(p.z - s.z), p.x - s.x) + 0.5 - s.rot - s.turn; return Math.abs(Math.atan2(Math.sin(b), Math.cos(b))) < 0.15 && s.turn !== window.__st[1]; })()', 12000), 'a statue turns and points at the hero');

  // each switch
  await info({ off: ['gold', 'ash', 'statues', 'eye', 'verdict', 'heat'], verdict: 0 });
  check(await now("j.gold === 0 && !j.ash && j.statues.every((s) => !s.shown) && j.eye.lid === 0"), 'all six switched off one by one: nothing is left');
  i = await info({ off: ['gold', 'statues'] }); check(await now('j.ash && j.gold === 0 && !j.statues[0].shown', 3000), 'two switched off, the others stay'); await info({ off: [] });

  await page.evaluate(() => window.__dbg.town());
  await until(() => window.__G.map.isTown && window.__G.mode === 'play'); await page.waitForTimeout(300);
  i = await info(); check(!i.on && i.gold === 0 && !i.ash && i.eye.light === 0, 'town: nothing of it');
  await depth(8, 2); await clearFoes(); await info({ verdict: 0 });
  check(await now("j.verdict.last?.id === 'enter'", 15000), "depth 8: 'Enter. The sentence is already written.'"); await now('j.gold > 0.3');
  await page.evaluate(() => { window.__G.bossActive = true; });
  check(await now('j.gold === 0 && j.heat === 0 && !j.ash && j.eye.lid === 0', 5000), "the Archon's fight: his own colours, no Eye, no ash");

  // the grade itself
  const px = await page.evaluate(async () => {
    const { GRADE_GLSL } = await import('./js/grade.js');
    const c = document.createElement('canvas'); c.width = c.height = 1; const gl = c.getContext('webgl', { preserveDrawingBuffer: true }), pr = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=4.;}'], [gl.FRAGMENT_SHADER, `precision highp float;${GRADE_GLSL}uniform vec3 uC;uniform vec2 uSt;void main(){gl_FragColor=vec4(nmGrade(uC,uSt),1.);}`]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(pr, sh); }
    gl.linkProgram(pr); gl.useProgram(pr); const u = (n) => gl.getUniformLocation(pr, n);
    const run = (col, st, gold, heat) => { gl.uniform3f(u('uC'), ...col.map((v) => v / 255)); gl.uniform2f(u('uSt'), ...st); gl.uniform1f(u('uGold'), gold); gl.uniform1f(u('uHeat'), heat); gl.drawArrays(gl.POINTS, 0, 1); const o = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); return [...o].slice(0, 3); };
    const mid = [0.5, 0.5], edge = [0.02, 0.02];
    return { moss: run([70, 92, 48], mid, 0.86, 0), midHeat: run([70, 92, 48], mid, 0, 0.39), edge: run([70, 92, 48], edge, 0, 0.39), rim: run([214, 38, 38], edge, 0.86, 0.39), area: run([120, 34, 30], edge, 0.86, 0.39) };
  });
  check(px.moss[0] > px.moss[1] && px.moss[1] > px.moss[2] * 1.3, `moss turns to gold (${px.moss})`);
  check(px.midHeat.join() === '70,92,48', 'the middle of the picture stays clear of the white heat');
  check(px.edge[0] > 90 && px.edge[0] < 235, `the corners glow and are not blown out (${px.edge})`);
  check(px.rim[0] > 175 && px.rim[1] < 70 && px.area[0] - px.area[1] > 60, `red warnings stay red in the very corner (${px.rim} / ${px.area})`);
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
