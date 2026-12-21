#!/usr/bin/env node
// Screenshots of fixed scenes for a before/after look at graphics changes:
//   node tools/perf/shots.mjs <outdir> [query]   e.g.  node tools/perf/shots.mjs /tmp/after  lod=off
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const outDir = process.argv[2] || '/tmp/shots', query = process.argv[3] || '';
await mkdir(outDir, { recursive: true });
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log('pageerror', e.message));
  await page.goto(url + `?nosave&wisp=off&mods=off&res=full${query ? '&' + query : ''}`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForTimeout(8000);
  for (const [L, seed] of [[3, 4242], [5, 777], [7, 99]]) {
    await page.evaluate(([L, s]) => { window.__dbg.goto(L, s); window.__dbg.god(); window.__G.god = true; }, [L, seed]);
    await page.waitForTimeout(2500);
    await page.evaluate(() => { const d = window.__dbg; d.killRoom(); for (let i = 0; i < 6; i++) { const a = -0.3 + i * 0.55; d.monster(undefined, ['warrior', 'brute', 'caster', 'shade', 'swarmer', 'warrior'][i], true, Math.cos(a) * 3.4, -Math.sin(a) * 3.4); } });
    await page.waitForTimeout(3000);
    await page.screenshot({ path: path.join(outDir, `depth${L}.png`) });
  }
} finally { await browser.close(); server.close(); }
