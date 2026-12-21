#!/usr/bin/env node
// Frame-cost benchmark: loads a depth, then measures a few fixed scenes (idle in a hall, a swarm of awake
// rigged foes, gliding wraiths) and prints per-frame draw calls, triangles, shadow-pass calls and JS time.
// three.js resets renderer.info after the shadow pass, so info.render is the main pass alone.
// SwiftShader frame times are not GPU times, so the GPU side is judged by the work submitted (calls,
// triangles, shadow passes); the CPU side (update + render submission) is real.
//   node tools/perf/bench.mjs [depth=3] [seed=4242] [--json]      (serves the repo; needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const args = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const depth = +(args[0] ?? 3), seed = +(args[1] ?? 4242), asJson = process.argv.includes('--json');
const query = process.argv.find((a) => a.startsWith('--q='))?.slice(4) ?? '';
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const out = {};
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(url + `?nosave&wisp=off&mods=off${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.waitForTimeout(8000); // later rigs stream in
  await page.evaluate(([L, s]) => { window.__dbg.goto(L, s); window.__dbg.god(); window.__G.god = true; }, [depth, seed]);
  await page.waitForTimeout(3000);
  // instrument: per-frame JS time of renderer.render and of the whole rAF callback, calls/triangles, shadow calls
  await page.evaluate(() => {
    const G = window.__G, r = G.renderer, sm = r.shadowMap;
    const S = window.__perfS = { frames: [], on: false };
    const realRender = r.render.bind(r);
    let shadowCalls = 0, shadowTris = 0;
    const realSm = sm.render.bind(sm);
    sm.render = (...a) => { const c0 = r.info.render.calls, t0 = r.info.render.triangles; realSm(...a); shadowCalls += r.info.render.calls - c0; shadowTris += r.info.render.triangles - t0; };
    r.render = (scene, cam) => {
      if (scene !== G.scene) return realRender(scene, cam);
      shadowCalls = 0; shadowTris = 0;
      const t0 = performance.now(); realRender(scene, cam); const t1 = performance.now();
      if (S.on) S.frames.push({ render: t1 - t0, calls: r.info.render.calls, tris: r.info.render.triangles, shCalls: shadowCalls, shTris: shadowTris, programs: r.info.programs.length, tex: r.info.memory.textures, geo: r.info.memory.geometries });
    };
    // shadow work by light: sun, hero light, torches (the camera passed to renderBufferDirect names the light)
    const camKind = new Map();
    const kindOf = (cam) => { let k = camKind.get(cam); if (k) return k; G.scene.traverse((o) => { if (o.isLight && o.shadow?.camera === cam) k = o === G.sun ? 'sun' : o === G.plight ? 'hero' : 'torch'; }); camKind.set(cam, k || 'other'); return k || 'other'; };
    const rbd = r.renderBufferDirect.bind(r);
    S.by = {};
    r.renderBufferDirect = (cam, sc, geo, mat, obj, grp) => {
      if (S.on && sc === null) { const k = kindOf(cam); const b = S.by[k] ??= { calls: 0, tris: 0 }; b.calls++; b.tris += Math.min(geo.index ? geo.index.count : geo.attributes.position.count, geo.drawRange.count) / 3 * (obj.count || 1); }
      return rbd(cam, sc, geo, mat, obj, grp);
    };
    const raf = window.requestAnimationFrame.bind(window);
    window.requestAnimationFrame = (cb) => raf((now) => { const t0 = performance.now(); cb(now); if (S.on && S.frames.length) S.frames.at(-1).cb ??= performance.now() - t0; });
  });
  const profile = process.argv.includes('--profile');
  const cdp = profile ? await page.context().newCDPSession(page) : null;
  if (cdp) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 200 }); }
  const measure = async (name, setup, secs = 6) => {
    await page.evaluate(setup);
    await page.waitForTimeout(1500);
    if (cdp) await cdp.send('Profiler.start');
    await page.evaluate(() => { window.__perfS.frames = []; window.__perfS.by = {}; window.__perfS.on = true; window.__perfS.t0 = performance.now(); });
    await page.waitForTimeout(secs * 1000);
    const f = await page.evaluate(() => { const S = window.__perfS; S.on = false; return { by: S.by, frames: S.frames, wall: performance.now() - S.t0, enemies: window.__G.enemies.filter((e) => !e.dead && e.model?.group.visible).length }; });
    if (cdp) {
      // self time per function (url:line), top entries
      const { profile: pr } = await cdp.send('Profiler.stop');
      const dt = pr.timeDeltas, self = new Map(), byId = new Map(pr.nodes.map((n) => [n.id, n]));
      pr.samples.forEach((id, i) => { const n = byId.get(id), c = n.callFrame; const k = `${c.functionName || '(anon)'} ${c.url.split('/').pop()}:${c.lineNumber + 1}`; self.set(k, (self.get(k) || 0) + (dt[i] || 0)); });
      const total = [...self.values()].reduce((a, b) => a + b, 0);
      console.log(`\n${name}: top self time`);
      [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25).forEach(([k, v]) => console.log(`${(100 * v / total).toFixed(1).padStart(5)}%  ${k}`));
    }
    const med = (k) => { const v = f.frames.map((x) => x[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : null; };
    const mean = (k) => f.frames.reduce((a, x) => a + (x[k] || 0), 0) / Math.max(1, f.frames.length);
    const n = Math.max(1, f.frames.length);
    const per = (k) => (f.by[k] ? `${Math.round(f.by[k].calls / n)}c ${Math.round(f.by[k].tris / n / 1000)}k` : '-');
    const p95 = (k) => { const v = f.frames.map((x) => x[k]).filter((x) => x != null).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length * 0.95)] : null; };
    out[name] = {
      fps: +(f.frames.length / (f.wall / 1000)).toFixed(1), visibleFoes: f.enemies,
      mainCalls: Math.round(mean('calls')), shadowCalls: Math.round(mean('shCalls')),
      kMainTris: Math.round(mean('tris') / 1000), kShadowTris: Math.round(mean('shTris') / 1000),
      sun: per('sun'), hero: per('hero'), torches: per('torch'),
      renderJsMs: +med('render').toFixed(2), frameJsMs: +med('cb').toFixed(2), frameJsP95: +p95('cb').toFixed(2),
      programs: f.frames.at(-1)?.programs, textures: f.frames.at(-1)?.tex, texGrowth: (f.frames.at(-1)?.tex ?? 0) - (f.frames[0]?.tex ?? 0),
    };
  };
  await measure('idle', () => { window.__dbg.killRoom(); });
  await measure('swarm12', () => { const d = window.__dbg; for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; d.foe(i % 3 ? 'warrior' : 'brute', Math.cos(a) * 4, Math.sin(a) * 4); } });
  await measure('glide4', () => { const d = window.__dbg; d.killRoom(); for (let i = 0; i < 4; i++) { const e = d.wraith(); e.tpCd = 0.2; } });
} finally { await browser.close(); server.close(); }
if (asJson) console.log(JSON.stringify(out));
else console.table(out);
