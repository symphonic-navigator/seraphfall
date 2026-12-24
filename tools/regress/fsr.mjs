#!/usr/bin/env node
// FSR 1 upscaling (ADR 0113): one frozen frame of a fight, drawn at several render scales and with both upscalers,
// compared with the same frame at 100 %. Checks that
//   - 100 % looks like a plain render straight to the canvas (same colours, same blending),
//   - FSR is closer to the full picture than plain smoothing, and sharper, at every scale,
//   - the canvas keeps its size when the scale changes, nothing leaks, and WebGL reports no error.
//   node tools/regress/fsr.mjs [shot_dir] [depth] [seed]
import { createServer } from 'node:http';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const dir = process.argv[2], depth = +(process.argv[3] ?? 7), seed = +(process.argv[4] ?? 99);
if (dir) await mkdir(dir, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 270 } }); // small while it loads
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/GL_INVALID|WebGL.*error|THREE\.WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&mods=off&res=full&up=fsr`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); }
  await page.evaluate(([L, s]) => { window.__dbg.goto(L, s); window.__dbg.god(); window.__G.god = true; }, [depth, seed]);
  await page.waitForTimeout(4000);
  await page.evaluate(() => { const d = window.__dbg; d.killRoom(); for (let i = 0; i < 8; i++) { const a = -0.3 + i * 0.7; d.foe(['warrior', 'brute', 'caster', 'swarmer'][i % 4], Math.cos(a) * 4, -Math.sin(a) * 3); } });
  await page.waitForTimeout(3000);
  // freeze the game loop, then an ultrawide window (stage cut left and right, like the player's)
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.waitForTimeout(500);
  await page.setViewportSize({ width: 2100, height: 900 });
  await page.waitForTimeout(500);
  const out = await page.evaluate(async () => {
    const G = window.__G, r = G.renderer, c = r.domElement, gl = r.getContext();
    const [bd, rs, fsr] = await Promise.all(['backdrop', 'resscale', 'fsr'].map((m) => import(`/js/${m}.js`)));
    bd.updateBackdrop(r, G.camera, G.player.pos, 0); // measures the window
    const setKind = (k) => { while (!fsr.upscalerLabel().toLowerCase().startsWith(k)) fsr.cycleUpscaler(); };
    const grab = () => { const a = new Uint8Array(c.width * c.height * 4); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
    const draw = (scale, k) => { rs.setResMode(scale, false); setKind(k); bd.renderFrame(r, G.scene, G.camera); const px = grab(); return { px, url: c.toDataURL('image/png'), info: { ...rs.resInfo } }; };
    // only the middle of the stage: outside it nothing is upscaled
    const x0 = Math.round(c.width * 0.2), x1 = Math.round(c.width * 0.8), W = c.width;
    const L = (a, i) => a[i] * 0.299 + a[i + 1] * 0.587 + a[i + 2] * 0.114;
    const cmp = (a, b) => { let s = 0, n = 0, g = 0, g0 = 0, big = 0; for (let y = 60; y < c.height - 60; y++) for (let x = x0; x < x1; x++) { const i = (y * W + x) * 4, d = L(a, i) - L(b, i); s += d * d; if (Math.abs(d) > 12) big++; n++; g += Math.abs(L(a, i) - L(a, i + 4)); g0 += Math.abs(L(b, i) - L(b, i + 4)); } return { psnr: +(10 * Math.log10(65025 / Math.max(1e-6, s / n))).toFixed(2), sharp: +(g / g0).toFixed(3), big: +(big / n).toFixed(4) }; };
    const full = draw(1, 'fsr'), size0 = `${c.width}x${c.height}`;
    // the old way: straight to the canvas (without antialiasing, so edges differ, but surfaces must not)
    r.setRenderTarget(null); r.setViewport(0, 0, innerWidth, innerHeight);
    const s = document.body.getBoundingClientRect(); r.setViewport(s.left, innerHeight - s.bottom, s.width, s.height);
    r.autoClear = true; r.render(G.scene, G.camera);
    const plain = cmp(grab(), full.px);
    const res = { size0, full: { url: full.url, info: full.info }, plain, runs: [] };
    for (const scale of [0.85, 0.7, 0.6]) for (const k of ['smooth', 'fsr']) { const d = draw(scale, k); res.runs.push({ scale, k, url: d.url, ...cmp(d.px, full.px), scene: d.info.scene, up: d.info.up }); }
    const t0 = r.info.memory.textures;
    for (let i = 0; i < 12; i++) { rs.setResMode([0.6, 0.8, 1][i % 3], false); setKind('fsr'); bd.renderFrame(r, G.scene, G.camera); }
    rs.setResMode(1, false); bd.renderFrame(r, G.scene, G.camera);
    return { ...res, size1: `${c.width}x${c.height}`, texGrowth: r.info.memory.textures - t0, err: gl.getError(), stage: full.info.scene };
  });
  const rows = out.runs.map(({ url, ...x }) => x);
  console.table(rows); console.log('plain canvas vs. 100 %:', out.plain, 'stage', out.stage, 'canvas', out.size0);
  if (dir) { const save = (n, u) => writeFile(path.join(dir, n), Buffer.from(u.split(',')[1], 'base64')); await save('full.png', out.full.url); for (const x of out.runs) await save(`${x.k}-${Math.round(x.scale * 100)}.png`, x.url); }
  check(out.plain.big < 0.05, '100 % has the colours of a plain render (only edges differ)');
  check(out.full.info.up === 'native', 'at 100 % nothing is upscaled');
  for (const s of [0.85, 0.7, 0.6]) {
    const a = rows.find((x) => x.scale === s && x.k === 'smooth'), b = rows.find((x) => x.scale === s && x.k === 'fsr');
    check(b.up === 'fsr' && a.up === 'smooth', `${s * 100} %: the chosen upscaler ran (${b.scene})`);
    check(b.psnr >= a.psnr - 0.1, `${s * 100} %: FSR at least as close to the full picture (${b.psnr} vs ${a.psnr} dB)`);
    check(b.sharp > a.sharp + 0.02, `${s * 100} %: FSR is sharper (${b.sharp} vs ${a.sharp} of full)`);
  }
  check(out.size0 === out.size1, 'the canvas keeps its size'); check(out.texGrowth <= 0, `no textures left behind (${out.texGrowth})`);
  check(out.err === 0 && !errors.length, `no WebGL or page errors ${errors.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
