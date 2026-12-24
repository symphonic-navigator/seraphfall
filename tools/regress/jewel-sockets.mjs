#!/usr/bin/env node
// Regression: jewellery sockets (ADR 0077). Every ring and amulet has one socket that opens only at Resonance 3/3;
// the amulet says how much, the rings how often; full against normal foes, JEWEL.eliteShare against tough ones.
//   node tools/regress/jewel-sockets.mjs     (serves the repo itself, or ROOT=<dir>; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = process.env.ROOT || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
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
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  await page.goto(url + '?nosave&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  // press Enter until the run starts (a fixed two presses races the title screen on a busy machine)
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(1500); }
  await page.waitForFunction(() => window.__G.mode === 'play' && window.__G.player, null, { timeout: 60000 });

  const res = await page.evaluate(async () => {
    const G = window.__G, data = await import('./js/data.js'), ent = await import('./js/entities.js'), inv = await import('./js/inventory.js');
    const p = G.player, path = p.path, out = {};
    const gem = (c, t) => ({ id: 800000 + Math.floor(Math.random() * 1e5), kind: 'gem', gem: c, t, il: 10, name: `${data.GEM_TIERS[t - 1]} ${data.GEMS[c].name}` });
    out.newRing = JSON.stringify(data.makeJewel('ring', 3, path).gems);
    out.migrated = JSON.stringify(data.ensureJewelSocket({ kind: 'amulet', power: 5 }).gems);
    // two of three: sockets locked, gems silent
    p.eq.amulet = data.makeJewel('amulet', 5, path); p.eq.ring1 = data.makeJewel('ring', 5, path);
    p.eq.ring2 = data.makeJewel('ring', 5, path === 'bow' ? 'sword' : 'bow');
    p.eq.amulet.gems[0] = gem('ruby', 3); p.eq.ring1.gems[0] = gem('amethyst', 3);
    ent.computeStats();
    out.lockedRes = p.stats.resonant; out.lockedJ = { ...p.stats.j };
    inv.openInventory(); await new Promise((r) => setTimeout(r, 200));
    out.lockedDom = { jlock: document.querySelectorAll('#inv .sock.jlock').length, open: document.querySelectorAll('#inv [data-key^="sock:amulet"], #inv [data-key^="sock:ring"]').length };
    inv.closeInventory();
    // three of three: open
    p.eq.ring2 = data.makeJewel('ring', 5, path); p.eq.ring2.gems[0] = gem('amethyst', 3);
    ent.computeStats();
    out.openRes = p.stats.resonant; out.openJ = { ...p.stats.j };
    inv.openInventory(); await new Promise((r) => setTimeout(r, 200));
    out.openDom = { jlock: document.querySelectorAll('#inv .sock.jlock').length, open: document.querySelectorAll('#inv [data-key^="sock:amulet"], #inv [data-key^="sock:ring"]').length };
    inv.closeInventory();
    // the stats on screen, the gear sheet and the upgrade floaters count the jewellery gems
    { const keep = p.eq.amulet.gems[0], sim = await import('./js/gearsim.js'), gains = await import('./js/gains.js');
      for (const k of ['ring1', 'ring2', 'amulet']) p.eq[k].gems[0] = null; ent.computeStats(); const bare = sim.liveSheet();
      for (const k of ['ring1', 'ring2', 'amulet']) p.eq[k].gems[0] = gem('amethyst', 2); ent.computeStats();
      const j = p.stats.j, base = { c: p.stats.critChance, m: p.stats.critMul };
      out.sheet = sim.liveSheet(); out.tough = sim.liveSheet({ target: 'tough' }); out.want = [base.c + j.critChance, base.m + j.critMul, base.c + j.critChance / 3, base.m + j.critMul / 3];
      out.lines = gains.gainLines(bare, out.sheet).map((l) => l.text);
      inv.openInventory(); await new Promise((r) => setTimeout(r, 200));
      out.critRows = [...document.querySelectorAll('#stats .crit b')].map((x) => x.textContent); inv.closeInventory();
      p.eq.amulet.gems[0] = keep; ent.computeStats(); }
    // share per foe
    out.shareNormal = ent.jewelShare({}); out.shareNamed = ent.jewelShare({ named: true }); out.shareBoss = ent.jewelShare({ isBoss: true });
    // sapphire amulet: kill takes time off running cooldowns
    p.eq.amulet.gems[0] = gem('sapphire', 4); ent.computeStats();
    out.cdKill = p.stats.j.cdKill;
    // a real kill: the cooldown drops, nothing throws (normal foe = full effect)
    const foe = G.enemies.find((e) => !e.dead && !e.isBoss && !e.named && !e.elite && !e.guardian && !e.keybearer);
    if (foe) { p.multiCd = 3; p.trapCd = 3; ent.damageEnemy(foe, 1e6, 'phys'); out.cdAfter = [p.multiCd, p.trapCd]; }
    // the compendium and gem text know the jewellery kinds
    out.text = data.GEMS.ruby.am(3) + ' | ' + data.GEMS.ruby.rg(3);
    return out;
  });
  if (process.env.SHOT) { await page.evaluate(async () => { const p = window.__G.player; p.eq.amulet.gems[0] = { id: 1, kind: 'gem', gem: 'amethyst', t: 2, il: 1, name: 'Flawless Amethyst' }; (await import('./js/entities.js')).computeStats(); (await import('./js/inventory.js')).openInventory(); }); await page.waitForTimeout(600); await page.screenshot({ path: process.env.SHOT }); }
  check(res.newRing === '[null]', `new ring has one empty socket (${res.newRing})`);
  check(res.migrated === '[null]', 'old amulet gets its socket on load');
  check(res.lockedRes === false && Object.values(res.lockedJ).every((v) => v === 0), 'Resonance 2/3: jewellery gems are silent');
  check(res.lockedDom.jlock === 3 && res.lockedDom.open === 0, `Resonance 2/3: three greyed locked sockets, none selectable (${JSON.stringify(res.lockedDom)})`);
  check(res.openRes === true && Math.abs(res.openJ.dmg - 0.18) < 1e-9 && Math.abs(res.openJ.critChance - 0.12) < 1e-9, `Resonance 3/3: ruby amulet +18 % damage, two amethyst rings +12 pts crit (${JSON.stringify(res.openJ)})`);
  check(res.openDom.jlock === 0 && res.openDom.open === 3, `Resonance 3/3: three open sockets (${JSON.stringify(res.openDom)})`);
  const near = (a, b) => Math.abs(a - b) < 0.0051;
  check(near(res.sheet.critChance, res.want[0]) && near(res.sheet.critMul, res.want[1]) && near(res.tough.critChance, res.want[2]) && near(res.tough.critMul, res.want[3]) && res.sheet.dps > res.tough.dps, `gear sheet counts them, a third against tough foes (${res.sheet.critChance} x${res.sheet.critMul}, ${res.tough.critChance} x${res.tough.critMul})`);
  check(res.critRows.join() === '13% × 1.55 damage · elites, bosses: 7.7% × 1.28', `the stats show both (${res.critRows.join(' / ')})`);
  check(res.lines.some((l) => l === '+8.0% Crit chance') && res.lines.some((l) => l === '+40% Crit damage'), `the upgrade floaters name them (${res.lines.join(', ')})`);
  check(res.shareNormal === 1 && Math.abs(res.shareNamed - 1 / 3) < 1e-9 && Math.abs(res.shareBoss - 1 / 3) < 1e-9, 'full vs normal foes, a third vs named elites and bosses');
  check(Math.abs(res.cdKill - 0.2) < 1e-9, `Seraphic sapphire amulet: 0.2 s off cooldowns per kill (${res.cdKill})`);
  check(!res.cdAfter || (Math.abs(res.cdAfter[0] - 2.8) < 1e-6 && Math.abs(res.cdAfter[1] - 2.8) < 1e-6), `a kill takes 0.2 s off Multishot and trap (${res.cdAfter})`);
  check(/18% damage/.test(res.text) && /12% chance a hit carries on/.test(res.text), `gem text: ${res.text}`);
  check(errors.length === 0, `no page errors${errors.length ? ': ' + errors.join(' | ') : ''}`);
} catch (e) { console.error(e); fail++; }
await browser.close(); server.close();
process.exit(fail ? 1 : 0);
