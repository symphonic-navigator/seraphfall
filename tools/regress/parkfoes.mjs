#!/usr/bin/env node
// Parked foes (js/parkfoes.js, ADR 0113): foes far outside the picture are left out of drawing. Checks that
//   - the picture is the same with and without parking, at several places of a depth, every foe visible (fog off),
//   - most of a depth's foes are parked, and `visible` is untouched afterwards,
//   - a parked foe's animation catches up when it comes into the picture,
//   - a ghost's glide copies no textures (afterimages used to encode them as PNG in the middle of the fight), and
//   - the remembered stage size follows the window.
//   node tools/regress/parkfoes.mjs [depth] [seed]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.env.ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const depth = +(process.argv[2] ?? 7), seed = +(process.argv[3] ?? 99);
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body; try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let bad = 0;
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) bad++; };
try {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (/GL_INVALID|WebGL.*error|THREE\.WebGL/i.test(m.text())) errors.push(m.text()); });
  await page.addInitScript(() => { const P = HTMLCanvasElement.prototype, f = P.toDataURL; window.__png = 0; P.toDataURL = function (...a) { window.__png++; return f.apply(this, a); }; });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&mods=off&res=full&fow=off`);
  await page.waitForFunction(() => window.__G && window.__dbg, null, { timeout: 60000 });
  for (let i = 0; i < 40 && !(await page.evaluate(() => window.__G.mode === 'play' && !!window.__G.player)); i++) { await page.keyboard.press('Enter'); await page.waitForTimeout(400); }
  await page.evaluate(([L, s]) => { window.__dbg.goto(L, s); window.__G.god = true; }, [depth, seed]);
  await page.waitForTimeout(4000);

  // the stage size follows the window
  const size = () => page.evaluate(() => { const b = document.body; return { ok: window.__view.stageW() === b.clientWidth && window.__view.stageH() === b.clientHeight, w: b.clientWidth }; });
  const s0 = await size(); await page.setViewportSize({ width: 800, height: 360 }); await page.waitForTimeout(300);
  const s1 = await size(); await page.setViewportSize({ width: 480, height: 270 }); await page.waitForTimeout(300); const s2 = await size();
  check(s0.ok && s1.ok && s2.ok && s2.w !== s0.w, 'the stage size follows the window');

  // a parked foe: its pose stands still and the time is owed; in the picture it is paid back at once
  const owed = await page.evaluate(async () => {
    const G = window.__G, e = G.enemies.find((x) => x.model?.group._parked && x.model.rig && !x.unique), r = e.model.rig;
    const wait = (ms) => new Promise((f) => setTimeout(f, ms));
    await wait(1500); const before = r.owed, t0 = r.mixer.time;
    const p = G.player.pos; e.pos.x = p.x + 2; e.pos.z = p.z; await wait(800);
    return { before, after: r.owed, ran: r.mixer.time - t0, parked: e.model.group._parked };
  });
  check(owed.before > 0.2 && owed.after === 0 && !owed.parked && owed.ran >= owed.before, `a parked foe's animation catches up (${owed.before?.toFixed(2)} s owed, ${owed.ran?.toFixed(2)} s run)`);

  // a ghost glides: afterimages, but no texture is copied
  const ghost = await page.evaluate(async () => {
    const G = window.__G; window.__png = 0; let made = 0;
    const add = G.levelGroup.add; G.levelGroup.add = function (o) { if (/afterimage/.test(new Error().stack)) made++; return add.apply(this, arguments); };
    for (let i = 0; i < 4; i++) { window.__dbg.wraith(); await new Promise((f) => setTimeout(f, 2500)); }
    delete G.levelGroup.add; return { png: window.__png, made };
  });
  check(ghost.made > 0 && ghost.png === 0, `a glide copies no textures (${ghost.made} afterimages, ${ghost.png} encoded)`);

  // frozen loop: the same picture with and without parking
  await page.evaluate(() => { window.requestAnimationFrame = () => 0; });
  await page.waitForTimeout(400);
  const out = await page.evaluate(async () => {
    const G = window.__G, r = G.renderer, c = r.domElement, gl = r.getContext(), { PARK, parkInfo } = window.__park, runs = []; let info;
    const bd = await import('/js/backdrop.js'), cam = G.camera, off = cam.position.clone().sub(G.player.pos);
    G.scene.traverse((o) => { if (o.isLight && o.shadow) o.shadow.autoUpdate = true; });
    const seen = G.enemies.map((e) => e.model?.group.visible);
    const draw = (on) => { PARK.on = on; bd.updateBackdrop(r, cam, G.player.pos, 0); bd.renderFrame(r, G.scene, cam); if (on) info = { ...parkInfo }; const a = new Uint8Array(c.width * c.height * 4); gl.readPixels(0, 0, c.width, c.height, gl.RGBA, gl.UNSIGNED_BYTE, a); return a; };
    const spots = [G.player.pos.clone(), ...G.map.rooms.filter((q) => q.enemies?.length).slice(0, 5).map((q) => q.enemies[0].pos)];
    for (const at of spots) {
      cam.position.copy(at).add(off); G.sun.position.set(at.x + 7, 16, at.z + 3); G.sun.target.position.copy(at); G.sun.target.updateMatrixWorld();
      const q = [false, false, true, false].map(draw), lum = q[0].reduce((s, v, i) => s + (i % 4 === 1 ? v : 0), 0);
      const differ = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 1) n++; return n; };
      runs.push({ diff: Math.max(differ(q[1], q[2]), differ(q[2], q[3])), lum: Math.round(lum / q[0].length * 4), ...info, drawn: info.foes - info.parked });
    }
    return { runs, same: G.enemies.every((e, i) => e.model?.group.visible === seen[i]), err: gl.getError() };
  });
  console.table(out.runs);
  check(out.runs.every((x) => x.diff === 0), 'the picture is the same with and without parking');
  check(out.runs.some((x) => x.drawn > 3), 'foes are in some of the pictures');
  check(out.runs.every((x) => x.parked > x.foes / 3), 'a good part of the foes is parked everywhere');
  check(out.same, '`visible` is as the game left it');
  check(out.err === 0 && !errors.length, `no WebGL or page errors ${errors.slice(0, 3).join(' | ')}`);
} finally { await browser.close(); server.close(); }
process.exit(bad ? 1 : 0);
