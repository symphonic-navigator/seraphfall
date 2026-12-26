#!/usr/bin/env node
// Regression: the looks and sounds of Nightmare (ADR 0135). They belong to Nightmare alone, change nothing the seed
// describes, let go in fights what has to let go, rest in town and in the Archon's fight, and never dim a red warning.
//   node tools/regress/nightmare.mjs [root]          (about a minute; serves the repo itself, or another build; needs playwright)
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
const info = (set) => page.evaluate((s) => window.__dbg.nightmare(s), set);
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

try {
  { const src = await readFile(path.join(root, 'js/audio.js'), 'utf8'), sizes = [...src.match(/DREAD_BYTES = \{([^}]*)\}/)[1].matchAll(/: (\d+)/g)].map((m) => +m[1]); check(sizes.reduce((a, b) => a + b, 0) === (await readFile(path.join(root, 'sfx/nightmare.mp3'))).length, `the ${sizes.length} joined sounds fit their table`); }
  await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&pet=off&nosave`);
  await page.waitForFunction(() => window.__G?.mode === 'title' && window.__dbg, null, { timeout: 60000 });
  await page.evaluate(() => { window.__dbg.run('bow', 'archer'); for (const el of document.querySelectorAll('.screen.show')) el.classList.remove('show'); });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(300); }
  // software drawing is slow and nothing here reads the picture
  await page.evaluate(() => { const r = window.__G.renderer; r.render = () => {}; });

  await depth(3, 0); await clearFoes(); await page.waitForTimeout(1200);
  let i = await info();
  check(!i.on && i.drain === 0 && i.vig === 0 && i.fog === 0 && !i.statues.length, 'Normal: nothing of it');
  await info({ mode: 'off' }); await depth(3, 1); const plain = await layout();
  await info({ mode: 'auto' }); await depth(3, 1);
  check((await layout()) === plain, 'Nightmare: the depth its seed describes stays the same');
  i = await info();
  check(i.on && i.statues.length >= 3, `Nightmare: effects on, ${i.statues.length} statues`);
  check(await page.evaluate(async () => { const { W, T } = await import('./js/dungeon.js'), G = window.__G; return window.__dbg.nightmare().statues.every((s) => G.map.grid[Math.round(s.z) * W + Math.round(s.x)] === T.FLOOR); }), 'every statue stands on the floor of a hall');

  // the breath: colours leave in peace and come back in a fight, the edges close and open
  await clearFoes(); await info({ fog: 0 });
  check(await until(() => window.__dbg.nightmare().drain > 0.75), 'peace: the colours leave');
  check((await info()).vig === 0, 'peace: the edges are open');
  check(await until(() => window.__dbg.nightmare().fog > 0.7), 'the fog rises');
  await info({ eyes: 0 });
  check(await until(() => window.__dbg.nightmare().eyes.length > 0, null, 5000), 'eyes open');
  check((await info()).eyes.every((e) => e.sight < 0.13), 'they open only in the dark');
  await page.evaluate(() => { const e = window.__dbg.foe('warrior', 4, 0); e.passive = true; });
  check(await until(() => window.__dbg.nightmare().drain === 0, null, 4000), 'fight: the colours are back');
  check(await until(() => !window.__dbg.nightmare().eyes.length, null, 3000), 'fight: the eyes shut');
  check(await until(() => window.__dbg.nightmare().vig > 0.6, null, 9000), 'fight: the edges close in');
  check(await until(() => window.__dbg.nightmare().fog <= 0.401, null, 5000), 'fight: the fog thins out');
  await clearFoes();
  check(await until(() => window.__dbg.nightmare().vig === 0, null, 8000), 'after it: the edges open again');

  // the edges belong to combat alone: an awake foe behind a wall doesn't close them, though it counts as a fight elsewhere
  const hid = await page.evaluate(async () => {
    const { W, T } = await import('./js/dungeon.js'), { sightAt } = await import('./js/lighting.js'), G = window.__G, p = G.player.pos;
    for (let r = 5; r < 15; r++) for (let a = 0; a < 48; a++) {
      const dx = Math.sin(a / 48 * 6.283) * r, dz = Math.cos(a / 48 * 6.283) * r, x = p.x + dx, z = p.z + dz;
      if (G.map.grid[Math.round(z) * W + Math.round(x)] !== T.FLOOR || sightAt(x, z) > 0.01) continue;
      const e = window.__dbg.foe('warrior', dx, dz); e.passive = true; clearInterval(window.__pin); window.__pin = setInterval(() => { e.pos.x = x; e.pos.z = z; e.active = true; }, 4);
      return r;
    }
    return 0;
  });
  await page.waitForTimeout(3000);
  check(hid > 0 && (await page.evaluate(() => window.__G.inCombat)) && (await info()).vig === 0, `a foe awake behind a wall (${hid} m): the edges stay open`);
  await page.evaluate(() => { window.__G.player.lastHitT = window.__G.time; });
  check(await until(() => window.__dbg.nightmare().vig > 0, null, 3000), 'the hero strikes: they close');
  await page.evaluate(() => clearInterval(window.__pin)); await clearFoes(); await until(() => window.__dbg.nightmare().vig === 0);

  // a statue: still while the hero looks at it, turning once he looks away
  await page.evaluate(async () => {
    const { W, T } = await import('./js/dungeon.js'), G = window.__G, s = window.__dbg.nightmare().statues[0], floor = (x, z) => G.map.grid[Math.round(z) * W + Math.round(x)] === T.FLOOR;
    let at; for (let a = 0; a < 24 && !at; a++) for (const d of [4, 3]) { const x = s.x + Math.sin(a / 24 * 6.283) * d, z = s.z + Math.cos(a / 24 * 6.283) * d; if (!at && [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]].every(([i, j]) => floor(x + i, z + j))) at = [x, z]; }
    window.__dbg.tp(at[0], at[1]); window.__to = Math.atan2(s.x - at[0], s.z - at[1]);
    clearInterval(window.__look); window.__look = setInterval(() => { G.player.face = window.__to; }, 4);
  });
  await page.waitForTimeout(2500);
  check((await info()).statues[0].turn === 0, 'a statue the hero looks at stands still');
  await page.evaluate(() => { window.__to += Math.PI; });
  check(await until(() => window.__dbg.nightmare().statues[0].turn !== 0, null, 8000), 'behind his back it turns its head');
  await page.evaluate(() => clearInterval(window.__look));

  // steps behind the hero: they take one more when he stops
  await page.waitForTimeout(600); await info({ steps: 0, whisper: 99 });
  await page.evaluate(() => { const p = window.__G.player.pos, x = p.x, z = p.z, t0 = performance.now(); window.__walk = setInterval(() => { const a = (performance.now() - t0) / 300; p.x = x + Math.cos(a) * 1.2 - 1.2; p.z = z + Math.sin(a) * 1.2; }, 4); });
  check(await until(() => window.__dbg.nightmare().walk?.n >= 4, null, 12000), 'steps follow the walking hero');
  await page.evaluate(() => clearInterval(window.__walk));
  await until(() => window.__dbg.nightmare().walk?.end, null, 3000);
  const steps = (await info()).heard.steps;
  await page.waitForTimeout(2500);
  i = await info();
  check(i.heard.steps === steps + 1 && !i.walk, `he stops, they take one more (${i.heard.steps - steps})`);
  await info({ whisper: 0 });
  check(await until(() => window.__dbg.nightmare().heard.whispers > 0, null, 10000), 'a whisper');

  // it rests in town and in the Archon's fight
  await page.evaluate(() => window.__dbg.town());
  await until(() => window.__G.map.isTown && window.__G.mode === 'play'); await page.waitForTimeout(300);
  i = await info(); check(!i.on && i.drain === 0 && i.fog === 0, 'town: nothing of it');
  await depth(8, 1); await clearFoes(); await info({ fog: 0 }); await until(() => window.__dbg.nightmare().drain > 0.5);
  check((await info()).on, 'depth 8 before his gate: effects on');
  await page.evaluate(() => { window.__G.bossActive = true; });
  check(await until(() => { const n = window.__dbg.nightmare(); return n.drain === 0 && n.vig === 0; }, null, 4000), "the Archon's fight: his own colours, no edges");

  // the grade itself: stone goes grey, red ground warnings and fire stay, at the edge as in the middle
  const px = await page.evaluate(async () => {
    const { GRADE_GLSL } = await import('./js/grade.js');
    const c = document.createElement('canvas'); c.width = c.height = 1; const gl = c.getContext('webgl', { preserveDrawingBuffer: true }), pr = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, 'void main(){gl_Position=vec4(0.,0.,0.,1.);gl_PointSize=4.;}'], [gl.FRAGMENT_SHADER, `precision highp float;${GRADE_GLSL}uniform vec3 uC;uniform vec2 uSt;void main(){gl_FragColor=vec4(nmGrade(uC,uSt),1.);}`]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(pr, sh); }
    gl.linkProgram(pr); gl.useProgram(pr); const u = (n) => gl.getUniformLocation(pr, n);
    const run = (col, st, drain, vig) => { gl.uniform3f(u('uC'), ...col.map((v) => v / 255)); gl.uniform2f(u('uSt'), ...st); gl.uniform1f(u('uDrain'), drain); gl.uniform1f(u('uVig'), vig); gl.drawArrays(gl.POINTS, 0, 1); const o = new Uint8Array(4); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, o); return [...o].slice(0, 3); };
    const rim = [214, 38, 38], area = [120, 34, 30], fire = [255, 130, 40], moss = [70, 92, 48], mid = [0.5, 0.5], edge = [0.03, 0.5];
    return { moss: run(moss, mid, 0.88, 0), mossMid: run(moss, mid, 0, 0.82), mossEdge: run(moss, edge, 0, 0.82), rim: run(rim, edge, 0.88, 0.82), area: run(area, edge, 0.88, 0.82), fire: run(fire, mid, 0.88, 0) };
  });
  const span = (c) => Math.max(...c) - Math.min(...c);
  check(span(px.moss) < 16, `stone and moss lose their colour (${px.moss})`);
  check(px.mossMid.join() === '70,92,48', 'the middle of the picture stays clear of the vignette');
  check(px.mossEdge[1] < 92 * 0.7, `the edges darken (${px.mossEdge})`);
  check(px.rim[0] > 175 && px.rim[1] < 60 && px.area[0] > 95 && px.area[0] - px.area[1] > 60, `red warnings stay red at the very edge (${px.rim} / ${px.area})`);
  check(px.fire[0] > 240 && span(px.fire) > 180, `fire keeps its glow (${px.fire})`);
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
