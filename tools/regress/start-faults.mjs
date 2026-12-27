#!/usr/bin/env node
// A start that fails says so, and no fault costs a hero (ADR 0142): no CDN needed, no WebGL, a file that does not arrive,
// blocked storage, full storage, a run that can't be restored, a run that can't be read. Also: HUD texts stay on one line.
//   node tools/regress/start-faults.mjs   (serves the repo itself; needs playwright; about a minute)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/?wisp=off&opening=off`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const wait = { timeout: 60000 };
async function open(init, block) {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  // every message the player gets, kept: they fade after three seconds, a slow machine would miss them
  await page.addInitScript(() => { window.__said = ''; new MutationObserver((l) => { for (const m of l) for (const n of m.addedNodes) if (n.classList?.contains('toast')) window.__said += `${n.textContent}\n`; }).observe(document, { childList: true, subtree: true }); });
  if (init) await page.addInitScript(init);
  if (block) await page.route(block, (r) => r.abort());
  await page.goto(url);
  return page;
}
const title = (page) => page.waitForFunction(() => window.__G?.mode === 'title', null, wait).then(() => page.waitForTimeout(400));
const press = async (page, k) => { await page.keyboard.press(k); await page.waitForTimeout(500); };
const start = async (page) => { await title(page); await press(page, 'Enter'); await press(page, 'Enter'); await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, wait); };
const said = (page, re) => page.waitForFunction((s) => new RegExp(s).test(window.__said), re, wait).then(() => true, () => false);
const failed = async (page) => { await page.waitForSelector('#loading.failed', wait).catch(() => {}); return page.textContent('#loading'); };

async function faults() {
  const a = await open(() => { const g = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...x) { return /webgl/.test(t) ? null : g.call(this, t, ...x); }; });
  check(/needs WebGL/.test(await failed(a)), 'without WebGL the loading screen says so'); await a.close();
  const b = await open(null, '**/js/combat*.js');
  check(/did not arrive/.test(await failed(b)), 'a module that does not arrive is named, with another try'); await b.close();
}
async function storage() {
  const c = await open(() => { for (const k of ['localStorage', 'sessionStorage']) Object.defineProperty(window, k, { configurable: true, get() { throw new DOMException('denied', 'SecurityError'); } }); }, /^https?:\/\/(?!localhost)/);
  await start(c); check(true, 'the game starts with storage blocked and no outside host at all');
  check(await said(c, 'blocks storage'), 'and says that the hero is not kept'); await c.close();
  const d = await open(() => { Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  await start(d); check(await said(d, 'could not be saved'), 'a full storage is said as well'); await d.close();
}
async function slots() {
  const p = await open(); await start(p);
  const hud = await p.evaluate(() => { const h = (id) => document.getElementById(id).getBoundingClientRect().height, b = [...document.querySelectorAll('#skills .sk b')].filter((e) => e.offsetWidth); return { badge: h('pathBadge'), dust: h('dust'), wide: b.filter((e) => e.offsetWidth > 60).map((e) => e.textContent) }; });
  check(hud.badge < 32 && hud.dust < 32 && !hud.wide.length, `badge, dust and skill names fit their places ${JSON.stringify(hud)}`);
  await press(p, 'KeyI');
  const inv = await p.evaluate(() => { const e = document.querySelector('.invp'); return [e.scrollHeight, e.clientHeight]; });
  check(inv[0] <= inv[1], `the inventory fits 1280 x 720 without scrolling (${inv})`); await press(p, 'KeyI');
  await press(p, 'Escape'); await p.evaluate(() => [...document.querySelectorAll('#pause .opt')].find((o) => /quit/i.test(o.textContent)).click()); await title(p);
  const edit = (f) => p.evaluate((src) => { const k = 'seraphfall.slot.1', s = JSON.parse(localStorage[k]); new Function('s', src)(s); localStorage[k] = JSON.stringify(s); }, f);
  const kept = () => p.evaluate(() => !!localStorage['seraphfall.slot.1']);
  await edit('s.keep = s.player.eq.main; s.player.eq.main = null'); await press(p, 'Enter'); await said(p, 'kept in its slot'); await title(p);
  check(await kept(), 'a run that fails to restore stays in its slot');
  await edit('s.player.eq.main = s.keep'); await press(p, 'Enter'); await p.waitForFunction(() => window.__G.mode === 'pause' && window.__G.player, null, wait);
  check(true, 'and resumes once the fault is gone');
  await p.evaluate(() => [...document.querySelectorAll('#pause .opt')].find((o) => /quit/i.test(o.textContent)).click()); await title(p);
  await edit('s.v = 99'); await p.reload(); await title(p);
  await press(p, 'Enter'); await p.waitForFunction(() => window.__G.mode === 'class', null, wait);
  check(await p.evaluate(() => window.__save.SAVE.slot) === 2 && await kept(), 'New hero leaves the run it cannot read alone');
  await press(p, 'Escape'); await title(p); await press(p, 'ArrowDown'); await press(p, 'Enter');
  check(/Unreadable run/.test(await p.textContent('#slotList')), 'the slot screen lists it');
  await press(p, 'Enter'); check(await p.evaluate(() => window.__G.mode) === 'slots' && await kept(), 'confirming does nothing to it');
  await press(p, 'KeyX'); await press(p, 'KeyX'); check(!await kept(), 'the player can abandon it');
  await p.close();
}
try { await Promise.all([faults(), storage(), slots()]); }
catch (e) { fail++; console.log('FAIL', e.message); }
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all good'); process.exit(fail ? 1 : 0);
