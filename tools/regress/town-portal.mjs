#!/usr/bin/env node
// Regression: the town portal stands off the path (ADR 0095). Arriving in town and walking up leads to the townsfolk,
// not back into the portal; no straight way between the arrival spot, the fountain and the townsfolk crosses its
// trigger; walking into it on purpose still leads back to the depth.
//   node tools/regress/town-portal.mjs [shot_dir] [root]   (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.argv[3] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const shots = process.argv[2];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;

const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const sleep = (ms) => page.waitForTimeout(ms);
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 60 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    if (await page.evaluate(() => ['title', 'class'].includes(window.__G.mode))) await page.keyboard.press('Enter');
    await sleep(2000);
  }
  await page.evaluate(() => window.__dbg.town());
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.map?.isTown, null, { timeout: 60000 });
  await sleep(3000);
  if (shots) await page.screenshot({ path: `${shots}/town-portal.png` });
  const at = () => page.evaluate(() => ({ x: window.__G.player.pos.x, z: window.__G.player.pos.z, zone: window.__G.zone }));
  const a = await at();
  const { portal, stops } = await page.evaluate(() => { const t = window.__G.built.town; return { portal: t.spots.portal, stops: t.interact.map((o) => ({ id: o.id, x: o.x, z: o.z })) }; });
  check(portal[0] < a.x && portal[1] > a.z, `the portal (${portal}) is south-west of the arrival spot (${a.x.toFixed(1)},${a.z.toFixed(1)})`);
  const gap = (p, q) => { const dx = q.x - p.x, dz = q.z - p.z, t = Math.max(0, Math.min(1, ((portal[0] - p.x) * dx + (portal[1] - p.z) * dz) / (dx * dx + dz * dz))); return Math.hypot(p.x + dx * t - portal[0], p.z + dz * t - portal[1]); };
  const all = [{ id: 'arrival', x: a.x, z: a.z }, ...stops];
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) { const g = gap(all[i], all[j]); check(g > 1.6, `${all[i].id} to ${all[j].id} stays ${g.toFixed(1)} from the portal`); }

  await page.keyboard.down('w');
  await page.waitForFunction((z) => window.__G.zone !== 'town' || window.__G.mode !== 'play' || window.__G.player.pos.z < z - 4, a.z, { timeout: 60000 }).catch(() => {});
  await page.keyboard.up('w');
  const b = await at();
  check(b.zone === 'town' && b.z < a.z - 4, `walking up from the arrival spot leads north, still in town (${b.zone}, z ${a.z.toFixed(1)} -> ${b.z.toFixed(1)})`);

  // on purpose: from east of the portal walk left into it
  await page.evaluate(([x, z]) => window.__G.player.pos.set(x + 2.5, 0, z), portal);
  await sleep(500);
  await page.keyboard.down('a');
  await page.waitForFunction(() => window.__G.zone === 'dungeon', null, { timeout: 60000 }).catch(() => {});
  await page.keyboard.up('a');
  check((await at()).zone === 'dungeon', 'walking into the portal leads back to the depth');
  check(!errors.length, `no page errors ${errors.join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(fail ? 1 : 0);
