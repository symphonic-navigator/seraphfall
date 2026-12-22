#!/usr/bin/env node
// Every gem description fits its box without scrolling (ADR 0089): all colours, pairs and tiers, with and without locks,
// for every path, resonant or not, at 100 to 130 % interface size.
//   node tools/regress/gem-sheet.mjs [shot_dir]   (needs playwright; PATHS=bow,sword,magic picks the paths)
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
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 800 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  await page.goto(url + '?nosave&wisp=off&dev=1');
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 90000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) {
    await page.keyboard.press('Enter'); await page.waitForTimeout(1500);
  }
  await page.setViewportSize({ width: 1920, height: 1080 });
  const shots = process.argv[2];
  await page.evaluate(() => { window.__raf = window.requestAnimationFrame; });
  for (const path of (process.env.PATHS || 'bow,sword,magic').split(',')) {
    await page.evaluate(() => { window.requestAnimationFrame = window.__raf; });
    await page.evaluate((p) => window.__dbg.run(p), path);
    await page.waitForFunction((p) => window.__G.mode === 'play' && window.__G.player?.path === p, path, { timeout: 60000 });
    await page.evaluate(() => { window.requestAnimationFrame = () => 0; }); // no 3D needed from here on
    for (const resonant of [true, false]) {
      const r = await page.evaluate(async ([path, resonant]) => {
        const G = window.__G, d = await import('./js/data.js'), inv = await import('./js/inventory.js'), v = await import('./js/view.js');
        const { computeStats } = await import('./js/entities.js'), { noteEverSeen } = await import('./js/seen.js'), { cellName } = await import('./js/pouch.js');
        const p = G.player, e = p.eq, $ = (q) => document.querySelector(q);
        const click = (q) => $(q)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        const gem = (t, a, b) => { const g = b ? Object.assign(d.makeLegendaryGem(5, t), { gem: a, gem2: b }) : Object.assign(d.makeGem(5, t), { gem: a }); g.name = cellName(d.gemKind(g), t); return g; };
        window.__dbg.diff(2);
        // a hero whose sockets hold different gems, legendaries among them: the most lines the right side can have
        const jewel = (kind, g) => ({ id: d.nextId?.() ?? Math.random(), kind, school: path, power: 20, il: 5, name: kind, gems: [g] });
        e.main.gems = [gem(3, 'ruby', 'topaz')]; e.off.gems = e.off.gems.map((_, i) => (i ? gem(3, 'emerald', 'amethyst') : gem(2, 'emerald')));
        e.armor.gems = [gem(2, 'topaz'), gem(2, 'topaz'), gem(3, 'ruby', 'amethyst')];
        e.amulet = resonant ? jewel('amulet', gem(3, 'emerald', 'amethyst')) : null;
        e.ring1 = resonant ? jewel('ring', gem(3, 'ruby', 'sapphire')) : null; e.ring2 = resonant ? jewel('ring', null) : null;
        p.bag = p.bag.filter((it) => it.kind !== 'gem'); p.gemLocks = [];
        const C = d.GEM_COLOURS, kinds = [...C.map((a) => [a]), ...C.flatMap((a, i) => C.slice(i + 1).map((b) => [a, b]))];
        for (const [a, b] of kinds) for (let t = b ? 3 : 1; t <= 6; t++) p.bag.push(Object.assign(gem(t, a, b), { n: 12 }));
        noteEverSeen(p); computeStats(); await document.fonts.ready;
        const bad = []; let n = 0;
        for (const ui of [1, 1.15, 1.3]) for (const locks of [[], ['ruby:*', 'emerald+topaz:*', 'ruby+sapphire:*']]) {
          p.gemLocks = [...locks]; v.setUiScale(ui); if (G.mode === 'inv') inv.closeInventory();
          inv.onInventoryChanged(); inv.openInventory(); click('#filters .flt[data-f="2"]');
          for (const [a, b] of kinds) {
            const kind = b ? [a, b].sort().join('+') : a;
            click(`.ppage[data-page="${b ? 'legendary' : 'normal'}"]`);
            const keys = [`${b ? 'gempair' : 'gemrow'}:${kind}`, ...(b ? [3, 4, 5, 6] : [1, 4, 6]).map((t) => `gem:${kind}:${t}`)];
            for (const key of keys) {
              if ($('#inv .focus')?.dataset.key !== key) click(`#gemGrid [data-key="${key}"]`);
              const el = $('#detail'), box = el.getBoundingClientRect(); n++;
              const wide = [...el.querySelectorAll('.gsn span, .gsg div, .gsf span, td, h4')].some((x) => x.getBoundingClientRect().right > box.right);
              if ($('#inv .focus')?.dataset.key !== key) bad.push(`${key}: no focus`);
              else if (el.scrollHeight > el.clientHeight || el.scrollWidth > el.clientWidth || wide) bad.push(`${key} at ${ui}${locks.length ? ' locked' : ''}: ${el.scrollHeight}/${el.clientHeight}${wide ? ' too wide' : ''}`);
            }
          }
          const st = $('#gemGrid .pstrip').getBoundingClientRect(), py = $('#gemGrid .pyr').getBoundingClientRect(), col = $('#inv .bagcol').getBoundingClientRect();
          if (st.left < py.right || st.top > py.top + 5 || [...document.querySelectorAll('#gemGrid .pst .cell')].at(-1).getBoundingClientRect().right > col.right + 1) bad.push(`strip not beside the pyramid at ${ui}`);
        }
        return { n, bad: bad.slice(0, 12), bads: bad.length };
      }, [path, resonant]);
      check(!r.bads, `${path}${resonant ? ', resonant' : ''}: ${r.n} descriptions fit ${r.bads ? `(${r.bads} do not) ${JSON.stringify(r.bad)}` : ''}`);
      // Hunter: the words and numbers of one known gem
      const s = await page.evaluate(() => {
        const click = (q) => document.querySelector(q)?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
        if (document.querySelector('#inv .focus')?.dataset.key !== 'gem:ruby+sapphire:4') { click('#gemGrid [data-key="gempair:ruby+sapphire"]'); click('#gemGrid [data-key="gem:ruby+sapphire:4"]'); }
        return { text: document.querySelector('#detail').innerText.replace(/\s+/g, ' '), icons: document.querySelectorAll('#detail .gsi .gi').length, stars: document.querySelectorAll('#detail .star').length };
      });
      if (path === 'bow') check(s.icons === 5 && s.stars === 1 && /weapon damage/.test(s.text) && /-0\.\d\d s skill cooldowns per kill/.test(s.text) && /mana on hit/.test(s.text) && !/no use/.test(s.text)
        && (resonant ? /empty socket: all gain/.test(s.text) && !/opens at/.test(s.text) : (s.text.match(/opens at Resonance 3\/3/g) || []).length === 2), `Ruby-Sapphire reads right: ${s.text}`);
      if (shots) await page.screenshot({ path: `${shots}/${path}-${resonant ? 'res' : 'nores'}.png` });
    }
  }
} finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all good');
process.exit(fail ? 1 : 0);
