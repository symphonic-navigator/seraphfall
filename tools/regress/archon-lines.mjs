#!/usr/bin/env node
// Regression: the heroes' lines to the Archon (barks.js barkScene, ADR 0108). Each hero says the line as the camera comes
// home in the opening, watched in full every time; skipped, it comes only if the hero hasn't said it yet. The second
// moment, in the dark of the change, stays silent for a hero without a `seraphfall` line. In a trial (the boss test) both
// speak too, in the Lab neither.
//   node tools/regress/archon-lines.mjs [root] [hero,hero]     (serves the repo itself; needs playwright, see tools/lab)
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--autoplay-policy=no-user-gesture-required'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
async function play(hero, full) {
  const page = await (await browser.newContext({ viewport: { width: 480, height: 270 } })).newPage(), errors = [];
  page.on('pageerror', (e) => { errors.push(e.message); console.log('pageerror', e.stack); });
  const until = (f, arg, t = 90000) => page.waitForFunction(f, arg, { timeout: t, polling: 50 });
  const arena = async () => { await page.evaluate(() => { window.__spoke = null; window.__dbg.arena(); }); await until(() => window.__G.mode === 'opening'); };
  const spoke = () => page.evaluate(() => window.__spoke);
  try {
    await page.goto(`http://localhost:${server.address().port}/?dev=1&wisp=off&pet=off`);
    await until(() => window.__G?.mode === 'title' && window.__dbg);
    await page.evaluate(async (h) => {
      const D = await import('./js/data.js'); window.B = await import('./js/barks.js'); window.A = await import('./js/audio.js');
      window.__dbg.run(D.HEROES[h].path, h); document.getElementById('title').classList.remove('show');
    }, hero);
    await until(() => window.__G.mode === 'play' && window.__G.run.barks);
    // the clip is there once the line can be said; then forget that it was
    await until(() => { const ok = window.B.barkScene('archon') > 0; if (ok) window.__G.run.barks.said = {}; return ok; });
    // notes the second of the scene at which a line is said
    await page.evaluate(() => { setInterval(() => { const s = window.__G.run?.barks?.said || {}, k = Object.keys(s).find((x) => /^(archon|seraphfall)\./.test(x) && s[x] === 1); if (k) { s[k] = 2; window.__spoke = { k, open: window.__opening.state()?.t, scene: window.__scene.state()?.t, busy: window.A.voiceBusy() }; } }, 5); });
    await arena(); await until(() => window.__G.mode === 'play' && window.__G.boss.active);
    const at = await page.evaluate(() => window.__opening.OPENING.light + window.__opening.OPENING.hero), a = await spoke();
    check(a?.k === 'archon.0' && a.open >= at && a.open < at + 0.8 && a.busy, `${hero}: speaks to the Archon as the camera comes home (${JSON.stringify(a)})`);
    if (full) {
      const skip = async () => { await arena(); for (let i = 0; i < 40 && await page.evaluate(() => window.__G.mode === 'opening'); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(200); } await until(() => window.__G.mode === 'play' && window.__G.boss.active && window.__G.boss.model.rigged); };
      await skip(); check(!await spoke(), 'skipped, and said before: silent');
      await page.evaluate(() => { window.__G.run.barks.said = {}; }); await skip(); check((await spoke())?.k === 'archon.0', 'skipped, but new to this hero: said as the fight begins');
      const kill = () => page.evaluate(async () => { window.__spoke = null; const E = await import('./js/entities.js'), b = window.__G.boss; window.__G.player.iframes = 1e9; b.shield = 0; b.invuln = false; E.damageEnemy(b, 1e9, 'melee'); });
      // the change, with a stand-in for the second line
      await page.evaluate((h) => { const L = window.B.LINES[h]; window.__own = L.seraphfall; L.seraphfall = [['archon', 'stand-in']]; }, hero);
      await kill(); await until(() => window.__scene.state()?.t > 1); await until(() => !window.__scene.state());
      const c = await spoke(), t2 = await page.evaluate(() => window.__scene.CHANGE.hero);
      check(c?.k === 'seraphfall.0' && c.scene >= t2 && c.scene < t2 + 0.8, `the second line comes in the dark of the change (${JSON.stringify(c)})`);
      const r = await page.evaluate((h) => {
        const G = window.__G, L = window.B.LINES[h], r = {}, n = JSON.stringify(G.run.barks.said);
        delete L.seraphfall; r.none = window.B.barkScene('seraphfall');
        const t = G.trial; G.trial = {}; r.trial = window.B.barkScene('archon', true); r.again = window.B.barkScene('archon', true); r.watched = window.B.barkScene('archon'); G.trial = t;
        const l = G.lab; G.lab = {}; r.lab = window.B.barkScene('archon'); G.lab = l;
        window.A.setMuted(true); r.muted = window.B.barkScene('archon'); window.A.setMuted(false);
        r.same = n === JSON.stringify(G.run.barks.said); if (window.__own) L.seraphfall = window.__own; return r;
      }, hero);
      check(!r.none && r.trial && !r.again && r.watched && !r.lab && !r.muted && r.same, `no line, no word; trials speak, the Lab and a muted game don't ${JSON.stringify(r)}`);
    }
    check(!errors.length, `${hero}: no page errors ${errors.join(' | ')}`);
  } catch (e) { console.log('FAIL', hero, e.message.split('\n')[0]); fail++; }
  await page.close();
}
const heroes = (process.argv[3] || 'archer,ranger,mage,witch,warrior,valkyrie').split(',');
for (let i = 0; i < heroes.length; i += 2) await Promise.all(heroes.slice(i, i + 2).map((h, j) => play(h, i + j === 0)));
await browser.close(); server.close();
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
