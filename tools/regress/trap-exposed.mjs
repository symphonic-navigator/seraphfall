#!/usr/bin/env node
// Smoke test: how long the Hunter's snare trap exposes an elite (ADR 0045): the full hold on a plain snap and on an
// emergency throw, for a named elite, an Uber Elite and a Unique, also when a second trap lies under the same foe.
//   node tools/regress/trap-exposed.mjs   (serves the repo itself; needs playwright)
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
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const url = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const open = async (q, wait) => {
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  page.on('pageerror', (e) => { console.log('pageerror', e.stack); fail++; });
  await page.goto(url + q); await page.waitForFunction(wait, null, { timeout: 90000 });
  return page;
};

const page = await open('?wisp=off', () => window.__G && window.__G.mode === 'title');
const res = await page.evaluate(async () => {
  const { updateTraps, placeTrap } = await import('./js/trap.js'), { TRAP } = await import('./js/data.js');
  const { Group } = await import('three');
  const G = window.__G, keep = { player: G.player, enemies: G.enemies, traps: G.traps, levelGroup: G.levelGroup };
  const dt = 1 / 60, out = [];
  // a foe that stands still; its snare runs down the way updateEnemies does it, before the traps
  const run = (kind, { windup = false, traps = 1 } = {}) => {
    G.levelGroup = new Group(); G.traps = [];
    G.player = { pos: { x: 0, z: 0 }, stats: {}, mana: 999, trapCd: 0 };
    const e = { pos: { x: 0.2, y: 0, z: 0 }, r: 0.6, hp: 1, state: windup ? 'windup' : 'chase', [kind]: true };
    G.enemies = [];
    for (let i = 0; i < traps; i++) { if (i === traps - 1 && windup) G.enemies = [e]; G.player.trapCd = 0; placeTrap(); }
    G.enemies = [e];
    let t = 0, first = 0, ended = false, snared = 0;
    for (; t < 8; t += dt) {
      const held = e.snareT > 0; if (held) { e.snareT -= dt; e.state = 'chase'; snared += dt; }
      updateTraps(dt);
      if (e.exposedT > 0) { if (!ended) first += dt; } else if (first) ended = true;
    }
    return { kind, windup, traps, first: +first.toFixed(2), snared: +snared.toFixed(2) };
  };
  for (const k of ['named', 'elite', 'unique']) out.push(run(k), run(k, { windup: true }));
  out.push(run('named', { traps: 2 }), run('named', { windup: true, traps: 2 }));
  Object.assign(G, keep);
  return { out, elite: TRAP.eliteHold, broke: TRAP.breakHold };
});
for (const r of res.out) {
  // two traps under one foe bite one after the other: exposed for as long as it is held
  const want = r.traps === 1 ? (r.windup ? res.broke : res.elite) : r.snared;
  check(Math.abs(r.first - want) < 0.06, `${r.kind}${r.windup ? ', emergency throw' : ''}${r.traps > 1 ? ', two traps' : ''}: exposed ${r.first} s, want ${want} s (held ${r.snared} s)`);
}
await browser.close(); server.close();
console.log(fail ? `${fail} failed` : 'all passed'); process.exit(fail ? 1 : 0);
