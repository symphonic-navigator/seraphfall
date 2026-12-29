#!/usr/bin/env node
// Screenshots for the itch.io page: a Hunter in his planned gear in the middle of a fight, one place after the other. Takes several
// frames of each, because no two moments look the same; pick by eye.
//   node tools/itch/shots.mjs <out dir> [place ...]     places: d1 ... d8, town, bag, boss:<unique id>, archon, seraphfall, title
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const [out = '.', ...want] = process.argv.slice(2);
const places = want.length ? want : ['title', 'd1', 'd3', 'd5', 'd7', 'town', 'bag'];
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });

async function shoot(place) {
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.setDefaultTimeout(90000);
  page.on('pageerror', (e) => console.log(place, 'pageerror', e.message));
  // the loop stands still while a picture is taken: the software renderer needs seconds for a frame
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); let held = []; window.__hold = (on) => { window.__held = on; if (!on) { const l = held; held = []; l.forEach((f) => raf(f)); } }; window.requestAnimationFrame = (f) => (window.__held ? (held.push(f), 0) : raf(f)); });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&mods=off&intro=off&opening=off`);
  await page.waitForFunction(() => window.__G?.mode === 'title' && document.fonts.status === 'loaded');
  await page.addStyleTag({ content: '#trialBadge,#kbIntro,#soundHint,#toasts,#fightRec,#cross,#prompt{display:none!important}' });
  const snap = async (n) => {
    await page.evaluate(() => window.__hold(true)); await page.waitForTimeout(100);
    await page.screenshot({ path: path.join(out, `${place.replace(':', '-')}${n}.png`) });
    await page.evaluate(() => window.__hold(false));
  };
  if (place === 'title') { await page.waitForTimeout(1500); await snap(''); await page.close(); return; }
  const boss = place.startsWith('boss:') ? place.slice(5) : ['archon', 'seraphfall'].includes(place) ? place : '';
  if (boss) await page.evaluate((b) => window.__trial.boss(b), boss);
  else await page.evaluate((d) => window.__trial.start({ path: 'bow', hero: d % 2 ? 'ranger' : 'archer', tier: 0, depth: d, set: 'planned' }), place === 'town' || place === 'bag' ? 3 : +place.slice(1));
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player);
  if (place === 'town') { await page.evaluate(() => window.__dbg.town()); await page.waitForFunction(() => window.__G.map?.isTown && window.__G.mode === 'play'); await page.waitForTimeout(20000); await snap(''); await page.close(); return; }
  if (place === 'bag') { await page.evaluate(() => { window.__dbg.loot(12); }); await page.waitForTimeout(6000); await page.keyboard.press('KeyI', { delay: 150 }); await page.waitForTimeout(3000); await snap(''); await page.close(); return; }
  // into the fullest hall; everyone awake and hard to kill, the hero in god mode, so that the fight lasts for the camera
  await page.evaluate(async (boss) => {
    const D = await import('/js/dungeon.js'); const G = window.__G, p = G.player; G.god = true; setInterval(() => { p.hp = p.stats.maxHp * 0.8; p.mana = p.stats.maxMana * 0.7; }, 100);
    if (boss) return;
    const E = G.enemies.filter((e) => !e.dead), near = (a) => E.filter((e) => Math.hypot(e.pos.x - a.pos.x, e.pos.z - a.pos.z) < 7);
    const best = E.reduce((b, e) => (near(e).length > near(b).length ? e : b)), pack = near(best);
    // the hero a few steps in front of the pack, with a clear view of it
    let spot = null, top = -1;
    const room = (x, z) => { let n = 0; for (let i = -7; i <= 7; i++) for (let k = -7; k <= 7; k++) if (D.walkable(x + i, z + k)) n++; return n; };
    for (let r = 6; r > 3.5; r -= 0.5) for (let k = 0; k < 24; k++) {
      const a = Math.PI * k / 12, x = best.pos.x + Math.sin(a) * r, z = best.pos.z + Math.cos(a) * r;
      if (!D.walkable(x, z) || !D.lineClear(best.pos.x, best.pos.z, x, z)) continue;
      const n = room((x + best.pos.x) / 2, (z + best.pos.z) / 2) + room(x, z); if (n > top) { top = n; spot = { x, z }; }
    }
    spot ||= best.pos; window.__dbg.tp(spot.x, spot.z); 
    for (const e of pack) { e.active = true; e.hp *= 6; e.maxHp *= 6; e.speed *= 0.45; }
    window.__aim = () => { const l = pack.filter((e) => !e.dead); const e = l[0] || best, v = p.pos.clone(); v.x = e.pos.x; v.z = e.pos.z; v.y = 0.6; v.project(G.camera); return { x: (v.x + 1) * 960, y: (1 - v.y) * 540 }; };
  }, boss);
  const aim = async () => { const a = await page.evaluate(() => { if (window.__aim) return window.__aim(); const b = window.__G.boss || window.__G.enemies.find((e) => e.unique), v = window.__G.player.pos.clone(); if (!b) return { x: 1250, y: 380 }; v.copy(b.pos); v.y = 1; v.project(window.__G.camera); return { x: (v.x + 1) * 960, y: (1 - v.y) * 540 }; }); await page.mouse.move(Math.max(40, Math.min(1880, a.x)), Math.max(40, Math.min(1000, a.y))); };
  await page.waitForTimeout(1500); await aim();
  await page.waitForTimeout(500);
  await page.mouse.down();
  for (let i = 0; i < 5; i++) {
    await aim();
    if (i % 2 === 0) await page.keyboard.press('Digit1', { delay: 60 });
    await page.mouse.down({ button: 'right' }); await page.waitForTimeout(350); await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(300 + i * 60); await snap(i);
  }
  await page.close();
}
const queue = [...places];
await Promise.all([0, 1, 2].map(async () => { while (queue.length) { const p = queue.shift(); try { await shoot(p); console.log('ok', p); } catch (e) { console.log('FAIL', p, e.message.split('\n')[0]); } } }));
await browser.close(); server.close();
