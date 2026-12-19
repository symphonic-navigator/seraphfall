const { chromium } = require('playwright');
// Close-up pose sheet of a rigged hero in the running game (needs `python3 -m http.server 8123` in the repo).
//   node tools/models/hero_poses.cjs <hero id> <out dir> [main weapon kind] [off hand kind]   -> <out dir>/NN.png, one per pose
//   then: ffmpeg -pattern_type glob -i '<out dir>/*.png' -vf tile=6x3 -frames:v 1 sheet.png
const hero = process.argv[2] || 'warrior', out = process.argv[3] || '/tmp/hero-poses';
const main = process.argv[4] || null, off = process.argv[5] || null;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const pg = await b.newPage({ viewport: { width: 600, height: 600 } });
  const errs = []; pg.on('pageerror', (e) => errs.push('PAGEERR ' + e.message));
  await pg.goto('http://localhost:8123/', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.__G && window.__G.mode === 'title', null, { timeout: 60000 });
  await pg.evaluate(() => localStorage.clear());
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(500);
  // pick the hero by clicking twice on its card
  await pg.evaluate((h) => { const el = document.querySelector(`.hero[data-hero="${h}"]`); el.click(); el.click(); }, hero);
  await pg.waitForFunction(() => window.__G.player && window.__G.player.model.rig, null, { timeout: 60000 });
  await pg.waitForTimeout(800);
  await pg.evaluate(([k, o]) => { const p = window.__G.player; if (k) p.eq.main.kind = k; if (o) p.eq.off.kind = o; p.model.setWeapons(p.eq.main.kind, p.eq.off.kind); }, [main, off]);
  // SHOTS='[["shoot",0.14,0],...]' renders only those poses ([clip, time, facing])
  const shots = process.env.SHOTS ? JSON.parse(process.env.SHOTS) : [['idle', 0.5, 0], ['idle', 0.5, 1.2], ['run', 0.2, 0], ['slash1', 0.1, 0], ['slash1', 0.24, 0], ['slash2', 0.1, 0], ['slash2', 0.24, 0], ['slash3', 0.17, 0], ['slash3', 0.3, 0], ['shoot', 0.14, 1.2], ['aim', 0.12, 1.2], ['throw', 0.1, 0.9], ['throw', 0.2, 0.9], ['nova', 0.14, 0], ['nova', 0.3, 0], ['heal', 0.3, 0], ['hit', 0.1, 0], ['death', 1.2, 1.2]];
  const imgs = [];
  for (const [n, t, face] of shots) {
    await pg.evaluate(([n, t, face]) => {
      const G = window.__G, p = G.player, m = p.model, r = m.rig;
      G.mode = 'freeze';
      p.iframes = 0; m.group.visible = true; // the spawn blink can freeze on an invisible frame
      for (const a of Object.values(r.actions)) a.setEffectiveWeight(0);
      const a = r.actions[n]; a.reset(); a.play(); a.setEffectiveWeight(1); a.time = t; a.timeScale = 1;
      m.bow.visible = n === 'shoot'; m.sword.visible = n !== 'shoot'; m.orb.visible = n === 'throw' || n === 'nova';
      r.mixer.update(0);
      m.group.rotation.y = face;
      G.camera.zoom = 3.2; G.camera.updateProjectionMatrix();
    }, [n, t, face]);
    await pg.waitForTimeout(250);
    imgs.push(await pg.screenshot({ clip: { x: 150, y: 120, width: 300, height: 330 } }));
  }
  require('fs').mkdirSync(out, { recursive: true });
  imgs.forEach((b, i) => require('fs').writeFileSync(`${out}/${String(i).padStart(2, '0')}.png`, b));
  console.log(errs.join('\n') || 'no page errors');
  await b.close();
})();
