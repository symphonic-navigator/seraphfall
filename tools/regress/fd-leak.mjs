#!/usr/bin/env node
// The page must not pile up shared memory (ADR 0119): every region is an open file, a Chromium tab has 1024 of them,
// and at the limit picture and sound stop. Plays the HUD effects of a long fight and counts the tab's regions in /proc.
//   node tools/regress/fd-leak.mjs [root]        (Linux, headless; needs a GPU compositor, llvmpipe is enough)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(process.argv[2] || new URL('../..', import.meta.url).pathname);
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.css': 'text/css' };
const server = createServer(async (q, r) => {
  const p = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  try { const b = await readFile(p); r.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); r.end(b); } catch { r.writeHead(404); r.end(); }
}).listen(0);
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
// The leak only shows with GPU compositing, which Playwright's defaults switch off.
const srv = await chromium.launchServer({ channel: 'chromium', ignoreDefaultArgs: ['--use-angle=swiftshader-webgl'], args: ['--use-angle=gl-egl', '--ignore-gpu-blocklist', '--mute-audio'] });
const br = await chromium.connect(srv.wsEndpoint());
const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
const regions = () => { // the most shared memory regions any renderer of this browser holds
  const kids = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) (kids[read(`/proc/${d}/stat`).replace(/^.*\) /, '').split(' ')[1]] ||= []).push(d);
  const all = []; const walk = (p) => { all.push(p); (kids[p] || []).forEach(walk); }; walk(String(srv.process().pid));
  return Math.max(0, ...all.filter((p) => /--type=renderer/.test(read(`/proc/${p}/cmdline`))).map((p) => { try { return fs.readdirSync(`/proc/${p}/fd`).filter((f) => { try { return /memfd|shm/.test(fs.readlinkSync(`/proc/${p}/fd/${f}`)); } catch { return false; } }).length; } catch { return 0; } }));
};
const page = await (await br.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
page.on('pageerror', (e) => check(false, `page error: ${e.message}`));
await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off`);
await page.waitForFunction(() => window.__G?.mode === 'title', null, { timeout: 90000 });
await page.evaluate(() => __dbg.run('bow', 'ranger'));
await page.waitForFunction(() => __G.mode === 'play' && __G.time > 0.5, null, { timeout: 60000 });
await page.evaluate(async () => { __G.mode = 'pause'; window.__ui = await import('/js/ui.js'); window.__gains = await import('/js/gains.js'); });
const at = 'const p = __G.player.pos, w = { x: p.x + Math.random() * 4, y: 1, z: p.z }, n = (Math.random() * 999) | 0;';
const effects = {
  'crit numbers and their stars': `${at} __ui.critNum(w, n, '#ffe14a', n % 3 === 0); __ui.updateNums(0.04);`,
  'damage numbers': `${at} for (let i = 0; i < 4; i++) __ui.dmgNum(w, String(n + i), '#fff', n % 3 === 0); __ui.updateNums(0.04);`,
  'life, mana and the hero ring': 'const p = __G.player; p.hp = 1 + Math.random() * p.stats.maxHp; p.mana = Math.random() * p.stats.maxMana; __ui.updateHud(); __ui.updateRing();',
  'upgrade floaters': 'if (++window.__k % 12 === 0) { const s = __gains.gainSnapshot(); for (const k in s) if (typeof s[k] === "number") s[k] *= 0.9; __gains.popGains(s); }',
  'the quotation of the opening': 'const q = document.querySelector("#opening .oq"), k = ++window.__k; if (k === 1) { q.innerHTML = "“It is older than you can even imagine, mortal.”".split(" ").map((w) => `<span>${w}</span>`).join(" "); q.classList.add("shine"); } [...q.children].forEach((w, i) => { w.style.opacity = Math.min(1, (k % 60) / 30); w.style.backgroundPosition = `${(k * 9) % 900 - i * 60}px 0,0 0`; });',
};
await page.waitForTimeout(3000);
for (const [name, body] of Object.entries(effects)) {
  const run = async (s) => { await page.evaluate((b) => { window.__k = 0; window.__err = ''; const f = new Function(b); window.__iv = setInterval(() => { try { f(); } catch (e) { window.__err = e.message; } }, 40); }, body); await page.waitForTimeout(s * 1000); await page.evaluate(() => clearInterval(window.__iv)); await page.waitForTimeout(1500); return regions(); };
  const warm = await run(4), end = await run(20), err = await page.evaluate(() => window.__err);
  check(!err && end - warm <= 4, `${name}: ${warm} -> ${end} shared memory regions${err ? ` (${err})` : ''}`);
}
await srv.close(); server.close();
console.log(fail ? `${fail} FAILED` : 'all ok'); process.exit(fail ? 1 : 0);
