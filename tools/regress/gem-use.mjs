#!/usr/bin/env node
// Which gems a path has a use for (ADR 0094): mana gems count for every path, only the Mystic's wand ruby is dead.
//   node tools/regress/gem-use.mjs   (needs playwright)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&dev=1`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.evaluate(() => { window.__raf = window.requestAnimationFrame; });
  for (const path of ['bow', 'sword', 'magic']) {
    await page.evaluate(() => { window.requestAnimationFrame = window.__raf; });
    await page.evaluate((p) => window.__dbg.run(p), path);
    await page.waitForFunction((p) => window.__G.mode === 'play' && window.__G.player?.path === p, path, { timeout: 60000 });
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
    const r = await page.evaluate(async () => {
      const d = await import('./js/data.js'), inv = await import('./js/inventory.js'), { computeStats } = await import('./js/entities.js');
      const p = window.__G.player, gem = (c, t) => Object.assign(d.makeGem(5, t), { gem: c, name: `${c} ${t}` });
      const fill = (c, t) => { for (const k of ['main', 'off', 'armor']) if (p.eq[k]?.gems) p.eq[k].gems = p.eq[k].gems.map(() => gem(c, t)); };
      const ask = (g) => { p.bag = [g]; computeStats(); return { line: inv.deltaLine(g).text, up: inv.isBagUpgrade(g), n: inv.gemUpgradeCount(), text: inv.socketCompareLines(g).join(' ') }; };
      p.eq.ring1 = p.eq.ring2 = p.eq.amulet = null;
      const out = {};
      fill('sapphire', 1); out.over = ask(gem('emerald', 2)); out.same = ask(gem('emerald', 1));
      fill('emerald', 1); out.into = ask(gem('sapphire', 2));
      fill('emerald', 2); p.eq.main.gems = [gem('ruby', 2)]; out.ruby = ask(gem('emerald', 1));
      return out;
    });
    check(/stronger than your sapphire/.test(r.over.line) && r.over.up, `${path}: a better gem is "stronger than" a socketed sapphire (${r.over.line})`);
    check(!r.same.up && r.same.n === 0 && !/no use/.test(r.same.line), `${path}: a gem of the same tier does not push a sapphire out (${r.same.line})`);
    check(r.into.up && !/no use/.test(r.into.line + r.into.text), `${path}: a stronger sapphire is an upgrade, nothing greyed out (${r.into.line})`);
    const dead = path === 'magic';
    check(r.ruby.up === dead && /have no use for/.test(r.ruby.line) === dead, `${path}: ruby in the weapon ${dead ? 'still has no use' : 'counts'} (${r.ruby.line})`);
  }
} finally { await browser.close(); server.close(); }
console.log(fail ? `${fail} failed` : 'all good');
process.exit(fail ? 1 : 0);
