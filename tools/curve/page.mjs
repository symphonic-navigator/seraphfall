// Opens the game headless (Lab, no save, no omens, dev mode) and hands back { page, close }.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const root = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.mp3': 'audio/mpeg' };

export async function openGame() {
  const srv = await new Promise((ok) => {
    const s = createServer(async (req, res) => {
      try {
        const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        const file = path.join(root, p.endsWith('/') ? `${p}index.html` : p);
        if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
        const body = await readFile(file); // first, so a missing file still gets its 404
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(body);
      } catch (e) { res.writeHead(404).end(); }
    });
    s.listen(0, '127.0.0.1', () => ok(s));
  });
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // three.js from tools/balance (pnpm install there) when it is installed: the CDN answers without a CORS header now and then
  await page.route('https://cdn.jsdelivr.net/npm/three@*/**', async (route) => {
    try {
      const body = await readFile(path.join(root, 'tools/balance/node_modules/three', new URL(route.request().url()).pathname.replace(/^\/npm\/three@[^/]+\//, '')));
      await route.fulfill({ body, contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' } });
    } catch (e) { await route.continue(); }
  });
  await page.goto(`http://127.0.0.1:${srv.address().port}/?lab&nosave&mods=off&dev=1`);
  await page.waitForFunction(() => !!window.__lab, null, { timeout: 90000 });
  await page.evaluate(() => window.__lab.ready?.());
  return { page, errors, close: async () => { await browser.close(); srv.close(); } };
}
