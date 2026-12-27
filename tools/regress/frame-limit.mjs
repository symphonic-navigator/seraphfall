#!/usr/bin/env node
// Frame rate limit (ADR 0137): pacing on simulated screens, defaults on phone and computer, the pause row, remembered
//   node tools/regress/frame-limit.mjs [root] [shot.png]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = () => `http://localhost:${server.address().port}/?wisp=off`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const label = (page) => page.evaluate(() => document.getElementById('optFrame').textContent);
const title = (page) => page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 60000 });
const pause = async (page) => {
  await page.keyboard.down('Enter'); await page.waitForTimeout(120); await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.__G.mode === 'class', null, { timeout: 30000 });
  await page.keyboard.down('Enter'); await page.waitForTimeout(120); await page.keyboard.up('Enter');
  await page.waitForFunction(() => window.__G.mode === 'play', null, { timeout: 60000 });
  await page.keyboard.down('Escape'); await page.waitForTimeout(150); await page.keyboard.up('Escape');
  await page.waitForFunction(() => window.__G.mode === 'pause', null, { timeout: 30000 });
};
async function desktop() {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(url()); await title(page);
  // pacing, on a second copy of the module: the running game asks the first one
  const runs = await page.evaluate(async () => {
    const m = await import('./js/resscale.js?copy'), out = []; let start = 1000;
    for (const [hz, limit] of [[60, 60], [60.2, 60], [59.94, 60], [75, 60], [90, 60], [120, 60], [144, 60], [60, 30], [120, 30], [120, 0]]) {
      m.FRAME.limit = limit; const shown = []; start += 1e6;
      for (let i = 0; i < hz * 20; i++) { const t = start + i * 1000 / hz + Math.sin(i * 7.3) * 0.4; if (m.frameDue(t)) shown.push(t); }
      let longest = 0; for (let i = 5; i < shown.length; i++) longest = Math.max(longest, shown[i] - shown[i - 1]);
      out.push({ hz, limit, fps: shown.length / 20, longest });
    }
    return out;
  });
  for (const r of runs) {
    const want = r.limit ? Math.min(r.limit, r.hz) : r.hz, most = 1000 / want + (r.hz % want > 1 ? 1000 / r.hz : 0) + 1;
    check(Math.abs(r.fps - want) < 0.6 && r.longest <= most, `${r.hz} Hz screen, limit ${r.limit || 'off'}: ${r.fps.toFixed(1)} fps, longest gap ${r.longest.toFixed(1)} ms`);
  }
  await pause(page);
  check(/Unlimited/.test(await label(page)), `computer starts unlimited (${await label(page)})`);
  const box = await page.locator('#optFrame').boundingBox(), click = (x) => page.mouse.click(box.x + box.width * x, box.y + box.height / 2);
  await click(0.2); await page.waitForTimeout(150); check(/60 fps/.test(await label(page)), 'left half: 60');
  await click(0.2); await page.waitForTimeout(150); check(/30 fps/.test(await label(page)), 'left half again: 30');
  await click(0.8); await click(0.8); await page.waitForTimeout(150); check(/Unlimited/.test(await label(page)), 'right half: back up to Unlimited');
  await click(0.2); await click(0.2);
  await page.evaluate(() => [...document.querySelectorAll('#pause .opt')].find((o) => /Compendium/.test(o.textContent)).click());
  check(await page.evaluate(() => window.__G.mode === 'codex'), 'the row below still opens the Compendium');
  await page.reload(); await page.waitForFunction(() => window.__G && window.__G.mode !== 'loading', null, { timeout: 60000 }); // straight back into the run
  console.log('     after the reload:', await page.evaluate(() => window.__G.mode));
  check(await page.evaluate(async () => (await import('./js/resscale.js')).FRAME.limit) === 30, 'remembered after a reload');
}
async function phone() {
  const page = await (await browser.newContext({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true })).newPage();
  await page.goto(url()); await title(page); await pause(page);
  check(/60 fps/.test(await label(page)), `phone starts at 60 (${await label(page)})`);
  await page.touchscreen.tap(422, 6); await page.waitForTimeout(300); // the keys above switched the menu to its keyboard texts
  await page.locator('#optFrame').scrollIntoViewIfNeeded();
  const box = await page.locator('#optFrame').boundingBox();
  await page.touchscreen.tap(box.x + box.width * 0.8, box.y + box.height / 2); await page.waitForTimeout(200);
  check(/Unlimited/.test(await label(page)), 'a tap on the right side lifts the limit');
  if (process.argv[3]) await page.screenshot({ path: process.argv[3] });
}
try { await Promise.all([desktop(), phone()]); } catch (e) { fail++; console.log('FAIL', e.message); } finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} failed` : 'all ok');
process.exit(fail ? 1 : 0);
