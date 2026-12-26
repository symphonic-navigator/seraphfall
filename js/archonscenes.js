// The Archon's two changes, staged with Chris on 2026-12-25 (docs/adr/0123-archon-changes.md). The opening is opening.js.
//   change   at 0 life of his first form: three flames of heaven flare up around him, each stronger than the last. The
//            first burns the robe, the second takes the wings, the third breaks the mask, and behind its glare the
//            robed body becomes the thing that crawls. Then it is dark, and its song begins.
//   death    the other way around. Seraphfall lies still in the dark, a quiet light takes it and he stands there once more,
//            the shards of the mask rise and it mends, he speaks, he dissolves into gold.
// Both run inside the fight (mode 'play'): the hero is held (heroHeld, read by updatePlayer and damagePlayer), the
// camera comes closer and is back in the play view at the end. entities.js owns the fight and hands in what the scenes
// need of it. The Lab, and pages opened with ?opening=off, take the same steps in the old 4.2 s without holding anyone.
import * as THREE from 'three';
import { G } from './state.js';
import { toon, spawnParticles, FX } from './gfx.js';
import { makeFire } from './fire.js';
import { makeColumn, drawColumn, burnRing, PAL } from './archonfx.js';
import { play } from './rigged.js';
import { kindle } from './pyro.js';
import { fallArchon, mendArchon } from './archon.js';
import { sfx, setTrack } from './audio.js';
import { barkScene } from './barks.js';
import { ARCHON_LAST_WORDS } from './data.js';
import { CAM_YAW } from './input.js';
import { glyph } from './ui.js';
import { quoteOf, setNum } from './quote.js';

export const CHANGE = {
  flames: [1.7, 3.7, 6.0],        // the three flare up
  lead: [0, 0, 0.8],              // how long before its flame a sound begins (the third draws breath)
  song: 6.9,                      // Seraphfall's song, from its first note
  hero: 7.7,                      // the hero's line into the dark (barks.js), while the song is still quiet
  back: [7.7, 9.3],               // the camera goes home
  end: 9.4,                       // the fight goes on
  zoom: 1.75, skipAfter: 1.2,
};
export const DEATH = {
  mend: 1.7,                      // the sound of the shards; its last click is 3.25 s in
  light: [1.9, 2.8, 4.6],         // the quiet flame: begins, is full, is gone
  swap: 2.75,                     // the crawler is him again
  shards: [3.1, 4.95], whole: [4.9, 5.1],
  words: 6.6, zoom: 1.7,          // he looks at us first; after the words he stands there in silence until ARCHON_FADE
  whisper: 2.6,                   // after the dissolve, the line of the secret ending
  away: 2.7,                      // the camera stays with the gold, then slowly leaves before the win (archonWinAt in data.js)
};
// the last words (data.js), with the second of the voice at which each word begins (sfx/thanks, lastWords*)
const line = (text, at, len) => { const w = text.split(' '); w[0] = `“${w[0]}`; w[w.length - 1] += '”'; return { q: w.map((x, i) => [x, at[i]]), len }; };
const WORDS = {
  thanks: line('Thank you.', [0.1, 1.55], 2.6),
  lastWords: line(ARCHON_LAST_WORDS.default, [0.15, 0.5, 1.6, 1.95, 2.35], 3.2),
  lastWordsJudgement: line(ARCHON_LAST_WORDS.judgement, [0.1, 0.35, 1.2, 2.95, 4.2, 5.35], 6.3),
};
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
const rand = (a, b) => a + Math.random() * (b - a);
const $ = (id) => (typeof document === 'undefined' ? null : document.getElementById(id));
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search || '').get('opening') === 'off'; // tests
const KEY = 'seraphfall.archonChange';
const seen = (k) => { try { return localStorage.getItem(KEY + k) === '1'; } catch { return false; } };
const setSeen = (k) => { try { localStorage.setItem(KEY + k, '1'); } catch { /* private mode */ } };
const HOLY = [0xffffff, 0xfff2c8, 0xffd27a];

let S = null; // the running scene

export const heroHeld = () => !!S?.held;
/** updatePlayer hands over what is pressed while the hero is held: a press may skip a scene already seen. */
export function heldPress(pressed) { if (S && (pressed.confirm || pressed.back)) S.press = true; }

function begin(kind, b) {
  dropScene();
  const quick = OFF || !!G.lab || !$('opening');
  S = { kind, b, t: 0, quick, held: !quick, seen: seen(kind), fires: [], own: [], w: 0, hemi: G.hemi.intensity, sun: G.sun.intensity, rad: G._radiant || 0 };
  if (!S.held) return;
  document.body.classList.add('opening'); G.bigmap = false;
  const el = $('opening'); S.el = { dark: el.querySelector('.od'), flash: el.querySelector('.of'), skip: el.querySelector('.osk') }; S.quoteEl = el.querySelector('.oq');
  S.el.skip.innerHTML = `${glyph('confirm')} Skip`;
}
function letGo() { // the hero is free again
  if (!S) return;
  if (S.held) { S.held = false; document.body.classList.remove('opening'); for (const e of Object.values(S.el)) setNum(e, 'opacity', 0); }
  S.w = 0; G.skyTurn = 0;
}
/** Tidies up, at the end of a scene or when the depth is torn down in the middle of one. */
export function dropScene() {
  if (!S) return;
  letGo(); S.quote?.end(); $('opening')?.classList.remove('low');
  for (const o of S.own) { o.removeFromParent(); o.traverse((x) => { if (x.userData.own) x.material.dispose(); if (x.userData.ownGeo) x.geometry.dispose(); }); }
  for (const [m, c] of S.char || []) m.color.copy(c);
  for (const { mm, e, i } of S.lit || []) { mm.emissive.copy(e); mm.emissiveIntensity = i; }
  S = null;
}
const own = (c) => { S.own.push(c.g); return c; };
const flash = (v) => { if (S.held) setNum(S.el.flash, 'opacity', v); };

// ---------------------------------------------------------------- the camera
const view = { x: 0, z: 0, yaw: 0, zoom: 1, back: 0 };
/** The camera of a running scene for updateVisuals (as openingView), null while there is none. */
export function sceneView() {
  if (!S?.held || S.w <= 0) return null;
  const p = G.player.pos, b = S.b.pos, w = S.w, up = S.up ?? 2.4; // the middle of his body: up in the picture = away from the camera
  const x = b.x - Math.sin(CAM_YAW) * up, z = b.z - Math.cos(CAM_YAW) * up;
  view.x = p.x + (x - p.x) * w; view.z = p.z + (z - p.z) * w;
  view.zoom = Math.exp(Math.log(S.zoom) * w); view.yaw = G.skyTurn = (S.yaw || 0) * w;
  return view;
}

const flare = (t) => (t < 0 ? 0 : t < 0.14 ? sm(t / 0.14) : Math.exp(-(t - 0.14) * 1.9) * (1 - sm((t - 1.1) / 0.7))); // up at once, then it burns out

// ---------------------------------------------------------------- Archon -> Seraphfall
/** hooks: dark() the lights go out, hands() the fingers fall, done() the second form begins. */
export function startChange(b, hooks) {
  begin('change', b);
  Object.assign(S, { hooks, n: 0, col: own(makeColumn(b.pos)), zoom: CHANGE.zoom, yaw: 0.16, face0: b.model.group.rotation.y, up: 3 });
  b.trans = { tore: false, fell: false };
  b.model.group.traverse((o) => { if (o.userData.mat) o.material = o.userData.mat; }); b._fl = false; // not white from the last blow
  if (b.model.rigged) { // the robe chars: its own colours, put back when he returns
    const mats = new Set(); b.model.form1.traverse((o) => { if (o.isSkinnedMesh && o.material?.color && o.material.side !== THREE.BackSide) mats.add(o.material); });
    b.charred = [...mats].map((m) => [m, m.color.clone()]); S.char = b.charred;
  }
  setTrack(null);
}
export const changeRuns = () => S?.kind === 'change';
function burn(b, n) { // small fires that stay on him
  const at = n === 1 ? [[0.35, 0.7, 0.25], [-0.4, 0.9, 0.1], [0.1, 0.45, 0.4], [-0.15, 1.5, 0.3], [0.45, 1.6, 0]] : [[-0.45, 0.4, -0.1], [0.3, 1.15, 0.35], [0, 2.0, 0.25], [-0.3, 2.1, 0], [0.35, 2.3, 0.05]];
  for (const [x, y, z] of at) { const f = makeFire(0.2, 0.95, 'heaven'); f.position.set(x, y + 0.3, z); f.scale.setScalar(0.01); b.model.body.add(f); S.own.push(f); S.fires.push({ f, s: rand(0.8, 1.25), t0: S.t, off: null }); }
}
function firesTick(k = 1) { for (const q of S.fires) { const s = q.s * sm((S.t - q.t0) / 0.35) * k * (q.off ? 1 - sm((S.t - q.off) / q.fade) : 1); q.f.scale.setScalar(Math.max(0.001, s)); q.f.visible = s > 0.01; } }
function tearWings(b, fxAt) {
  const m = b.model; b.trans.tore = true;
  if (m.rigged) {
    b.wings = m.wings.children.map((w) => ({ w, p: w.position.clone(), q: w.quaternion.clone(), s: w.scale.clone() }));
    for (const { w } of b.wings) {
      if (S.quick) { w.removeFromParent(); continue; }
      const side = w.userData.side; G.levelGroup.attach(w); S.own.push(w);
      for (let i = 0; i < 3; i++) { const f = makeFire(0.16, 0.8, 'heaven'); f.position.set(side * (0.35 + i * 0.4), 0.3 - i * 0.12, 0); w.add(f); S.own.push(f); S.fires.push({ f, s: 0.8, t0: S.t, off: null }); }
      const v = { x: side * Math.cos(CAM_YAW) * 3.4, z: -side * Math.sin(CAM_YAW) * 3.4, y: 3.2 };
      (S.fly ??= []).push({ w, v, side, t: 0 });
    }
  }
  m.wings.visible = m.rigged; // the pivots are gone, the group is kept for his return
  if (fxAt) { const y = 3.2; spawnParticles(b.pos.x, y, b.pos.z, 46, [0xf4eee2, 0xd6d0c6, 0xffe2a0], { tex: 'mote', speed: 5, up: 3, grav: 1.6, drag: 1.4, life: 2.2, size: 0.13, spread: 1.6 }); }
}
function flyWings(dt) {
  for (const q of S.fly || []) {
    q.t += dt; q.v.y -= 7 * dt; const p = q.w.position;
    p.x += q.v.x * dt; p.z += q.v.z * dt; p.y = Math.max(0.25, p.y + q.v.y * dt);
    if (p.y <= 0.26) { q.v.x *= 0.9; q.v.z *= 0.9; } else { q.w.rotation.z += q.side * dt * 1.6; q.w.rotation.x += dt * 0.7; }
    if (q.t > 2 && q.w.visible) { const k = 1 - sm((q.t - 2) / 0.8); q.w.scale.setScalar(Math.max(0.01, k) * (q.s0 ??= q.w.scale.x)); if (k <= 0) q.w.visible = false; }
    if (Math.random() < dt * 22 && q.w.visible) spawnParticles(p.x, p.y + 0.3, p.z, 1, HOLY, { tex: 'ember', speed: 0.8, up: 1.4, grav: -0.8, life: 1.1, size: 0.07, spread: 0.9 });
  }
}
function flameFx(b, n) { // everything one flame throws
  const x = b.pos.x, z = b.pos.z, k = [1, 1.35, 2][n - 1];
  G.shake = Math.max(G.shake, [0.45, 0.65, 1][n - 1]);
  burnRing(x, z, 6 + n * 2, PAL.holy, 0.8 + n * 0.15);
  spawnParticles(x, 0.4, z, Math.round(38 * k), HOLY, { tex: 'spark', speed: 7 + n * 2, up: 9, grav: 9, life: 0.9, size: 0.11, spread: 1.6 });
  spawnParticles(x, 1.5, z, Math.round(46 * k), HOLY, { tex: 'ember', speed: 2.4, up: 6, grav: -1.2, drag: 0.8, life: 2, size: 0.09, spread: 2.4 });
  spawnParticles(x, 2, z, 1, 0xffffff, { tex: 'flare', speed: 0, up: 0, life: 0.5, size: 3.2 * k, spread: 0 });
  spawnParticles(x, 0.5, z, Math.round(12 * k), [0x6a5a4c, 0x8a7864, 0x3c3230], { tex: 'smoke', speed: 3.2, up: 1.6, life: 1.7, size: 0.75, spread: 2 });
}
function becomeCrawler(b, fxAt) {
  const m = b.model; b.trans.fell = true;
  if (b.charred) for (const [mm, c] of b.charred) mm.color.copy(c);
  S.char = null;
  G.hemi.intensity = S.hemi; G.sun.intensity = S.sun; // goDark remembers the light of the place
  fallArchon(m); m.group.position.y = 0; m.body.rotation.x = m.rigged ? 0 : m.body.rotation.x; m.body.rotation.z = 0;
  for (const q of S.fires) q.off ??= S.t + 0.3, q.fade = 1.6;
  S.hooks.dark(); S.hooks.hands(); G._radiant = 0;
  if (!fxAt) return;
  spawnParticles(b.pos.x, 3.4, b.pos.z, 34, [0xf4f0e8, 0xffffff, 0xd8d0c4], { tex: 'shard', speed: 6, up: 5, life: 1.6, size: 0.15 }); // the mask
  spawnParticles(b.pos.x, 2.4, b.pos.z, 40, [0x1a1210, 0x4a3a30, 0x8a7a68], { tex: 'smoke', speed: 3, up: 1, life: 2.4, size: 0.9, spread: 2 });
}
/** Every frame of the change; b.transT is the fight's own clock. Ends itself with hooks.done(). */
export function changeTick(b, dt) {
  if (S?.kind !== 'change') return;
  const C = CHANGE, m = b.model, q = S.quick;
  if (S.press && S.seen && S.t > C.skipAfter && !q) S.skipped = true;
  S.press = false;
  S.t = S.hold ?? S.t + dt * (q ? C.end / 4.2 : 1);
  if (S.skipped) S.t = C.end;
  const t = S.t, loud = !S.skipped;
  // the beats
  while (S.n < 3 && t >= C.flames[S.n] - C.lead[S.n]) { S.n++; if (loud) sfx(`archonFlame${S.n}`); }
  const hit = (S.hit ??= 0); let now = 0; for (const f of C.flames) if (t >= f) now++;
  for (let n = hit + 1; n <= now; n++) {
    S.hit = n; if (loud) { flameFx(b, n); kindle(b, n); }
    if (n === 1 && loud) burn(b, 1);
    if (n === 2) { tearWings(b, loud); if (loud) { sfx('wingTear'); burn(b, 2); } }
    if (n === 3) { if (!b.trans.tore) tearWings(b, false); becomeCrawler(b, loud); if (loud) sfx('slam'); }
  }
  if (t >= C.song && !S.song) { S.song = true; setTrack('bossdark', true); }
  if (t >= C.hero && !S.spoke) { S.spoke = true; barkScene('seraphfall', !loud); }
  // the flame, the light and the glare over the picture
  const last = C.flames[Math.max(0, Math.min(2, now - 1))], f = now ? flare(t - last) : 0, big = now === 3;
  drawColumn(S.col, t, now ? f * [0.9, 1.05, 1.5][now - 1] : 0, 0.25 + 0.95 * sm((t - last) / 0.22), [1.75, 2.15, 2.9][Math.max(0, now - 1)], [11, 14, 18][Math.max(0, now - 1)], sm((t - last) / 0.9) * [0.5, 0.62, 0.95][Math.max(0, now - 1)], big ? 1 : 0);
  flash(big ? 0.97 * (t - last < 0.35 ? 1 : 1 - sm((t - last - 0.35) / 1.1)) : f * 0.16);
  if (!b.trans.fell) {
    const e = now + sm((t - last) / 1.6) * (now ? 1 : 0), dim = 1 - 0.16 * Math.min(2.4, e);
    G.hemi.intensity = S.hemi * (dim + 0.9 * f); G.sun.intensity = S.sun * (dim + 1.1 * f);
    if (S.rad) G._radiant = Math.max(0.001, S.rad * (1 - 0.34 * Math.min(2.4, e)) + 0.3 * f);
    const char = now === 0 ? 0 : now === 1 ? 0.55 * sm((t - last) / 0.5) : 0.55 + 0.35 * sm((t - last) / 0.5);
    for (const [mm, c] of S.char || []) mm.color.copy(c).lerp(ASH, char);
    // held up by the fire, bent back, shaking; he turns his face to us
    const face = sm(t / 1.4), lift = sm(t / 2.2) * 1.1 + 0.35 * sm((t - C.flames[1]) / 0.8) + 0.45 * sm((t - C.flames[2] + 0.8) / 0.8), shiver = 0.012 + 0.05 * f + 0.05 * sm((t - C.flames[2] + 0.8) / 0.8);
    m.group.position.set(b.pos.x, lift, b.pos.z);
    m.group.rotation.y = b.face = S.face0 + turn(CAM_YAW + 0.15 - S.face0) * face;
    m.body.rotation.x = -0.1 * sm(t / 2) - 0.14 * f; m.body.rotation.z = Math.sin(t * 38) * shiver;
  } else {
    m.group.position.set(b.pos.x, 0, b.pos.z); m.body.rotation.z = 0;
    const g = t - C.flames[2]; if (g > 1.5 && !S.sound) { S.sound = true; if (loud) sfx('crawl'); }
    if (loud && Math.random() < dt * 26 * (1 - sm((g - 1.5) / 1.6))) spawnParticles(b.pos.x + rand(-4, 4), rand(3, 6), b.pos.z + rand(-4, 4), 1, [0xffc060, 0xff8a3a, 0xfff0c0], { tex: 'ember', speed: 0.5, up: -0.6, grav: 0.5, life: 2.2, size: 0.07 });
  }
  if (loud && now && now < 3 && Math.random() < dt * 30) spawnParticles(b.pos.x + rand(-0.7, 0.7), rand(1, 4), b.pos.z + rand(-0.7, 0.7), 1, HOLY, { tex: 'ember', speed: 0.5, up: 2.4, grav: -1, life: 1.3, size: 0.08 });
  flyWings(dt); firesTick();
  S.up = 3 + 1.5 * sm((t - 0.6) / 2) - 3.1 * sm((t - C.flames[2] - 0.1) / 0.4); // with him as he is lifted, down with him behind the glare
  S.zoom = C.zoom - 0.3 * sm((t - C.flames[1]) / 0.5) * (1 - sm((t - C.flames[1] - 0.9) / 1)) + 0.12 * sm((t - C.flames[2]) / 0.3);
  S.w = sm(t / 1.5) * (1 - sm((t - C.back[0]) / (C.back[1] - C.back[0])));
  if (S.held) setNum(S.el.skip, 'opacity', S.seen ? 0.75 * sm((t - C.skipAfter) / 0.4) * (1 - sm((t - C.back[0]) / 0.4)) : 0);
  if (t < C.end) return;
  if (S.held) setSeen('change');
  const done = S.hooks.done;
  dropScene(); done();
}
const ASH = new THREE.Color(0x3a2a24);
const turn = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---------------------------------------------------------------- Seraphfall -> the Archon, and his end
/** voice: 'thanks' or a last-words clip; whisper: a line after he is gone (the secret ending); fade: when he dissolves. */
export function startDeath(b, { voice, whisper, fade, win }) {
  begin('death', b);
  Object.assign(S, { voice, whisper, fade, win, zoom: DEATH.zoom, yaw: -0.14, up: 1.3, face0: b.model.group.rotation.y, col: own(makeColumn(b.pos)), rad0: G._radiant || 0 });
  const m = b.model;
  m.group.visible = true; m.group.traverse((o) => { if (o.userData.mat) o.material = o.userData.mat; }); b._fl = false;
  if (m.rigged && m.stage === 2) play(m.crawl.rig, 'death', 0.12, 0.8);
  setTrack(null); sfx('scream'); G.shake = 0.7;
  spawnParticles(b.pos.x, 0.8, b.pos.z, 40, [0xff2a3a, 0x8a0a18, 0xff7a4a], { tex: 'ember', speed: 4, up: 3, grav: -0.3, drag: 1.4, life: 1.8, size: 0.09, spread: 1.2 });
  spawnParticles(b.pos.x, 0.5, b.pos.z, 14, [0x1a0408, 0x3a0a12], { tex: 'smoke', speed: 2, up: 0.8, life: 2, size: 0.8, spread: 1.6 });
}
function heroOfOld(b) { // he stands there again: whole, but for the mask
  const m = b.model;
  if (b.wings) { for (const { w, p, q, s } of b.wings) { w.visible = true; m.wings.add(w); w.position.copy(p); w.quaternion.copy(q); w.scale.copy(s); } }
  if (b.charred) for (const [mm, c] of b.charred) mm.color.copy(c);
  mendArchon(m); m.crack = 1; S.mended = b.risen = true;
  const lit = new Set(); m.group.traverse((o) => { if (o.isMesh && o.visible && o.material?.emissive && o.material.map) lit.add(o.material); }); // light from within, taken back in dropScene
  S.lit = [...lit].map((mm) => ({ mm, e: mm.emissive.clone(), i: mm.emissiveIntensity, em: mm.emissiveMap })); for (const { mm } of S.lit) mm.emissive.set(0xffe6b8);
  const mat = toon(0xf4f0e8, { emissive: 0xfff0d0, emissiveIntensity: 0.35, side: THREE.DoubleSide });
  const g = new THREE.Group(); G.levelGroup.add(g); S.own.push(g); S.shards = [];
  for (let i = 0; i < 18; i++) {
    const geo = new THREE.BufferGeometry(), r = () => rand(0.06, 0.16); // a thin, three-cornered piece
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-r(), 0, -r(), r(), 0.02, -r() * 0.4, rand(-0.05, 0.05), 0, r() * 1.3], 3)); geo.computeVertexNormals();
    const s = new THREE.Mesh(geo, mat), a = i * 2.4, d = 0.7 + 1.9 * Math.sqrt(i / 18); s.userData.own = s.userData.ownGeo = true;
    s.position.set(b.pos.x + Math.sin(a) * d, 0.06, b.pos.z + Math.cos(a) * d); s.rotation.y = a * 3; g.add(s);
    S.shards.push({ s, p: s.position.clone(), k: rand(0, 0.25), spin: rand(-5, 5) });
  }
}
const _h = new THREE.Vector3();
function speak(name, at, low, until = 0) { // until: the second at which the text has to begin to go
  const W = WORDS[name]; sfx(name);
  if (!S.quoteEl || S.quick) return;
  $('opening').classList.toggle('low', low);
  S.quote?.end(); const last = W.q.at(-1)[1] + at;
  S.quote = quoteOf(S.quoteEl, W.q, { voice: at, shine: [last + 0.45, 0.95], out: [Math.max(last + 1.3, until), 0.9] });
}
/** Every frame of his death; b.deathT is its clock and also decides when the run is won (main.js). */
export function deathTick(b, dt) {
  const D = DEATH, m = b.model, t = b.deathT;
  if (S?.kind !== 'death') return;
  S.t = t;
  if (S.press && S.seen && S.held && !S.whisper && t > 1.2 && t < S.win) { b.deathT = t < S.fade ? S.fade : S.win; if (!S.mended) heroOfOld(b); } // to the dissolve, then on to the credits
  S.press = false;
  if (t > D.mend && !S.snd) { S.snd = true; if (b.deathT === t) sfx('archonMend'); }
  if (t > D.swap && !S.mended) heroOfOld(b);
  // the quiet flame, and the light of heaven coming back with it
  const [a, f, e] = D.light, k = sm((t - a) / (f - a)) * (1 - sm((t - f) / (e - f)));
  drawColumn(S.col, t, k * 0.75, 0.2 + 0.9 * sm((t - a) / 1.1), 1.7, 13, 0.55 * k, 0.6);
  flash(0.5 * Math.exp(-Math.pow((t - D.swap) * 3.4, 2)));
  G._radiant = S.rad0 + (0.86 - S.rad0) * sm((t - a) / 2.2);
  const lift = S.mended ? sm((t - D.swap) / 2.6) * 0.75 + Math.sin(Math.max(0, t - D.swap) * 1.3) * 0.06 : 0;
  m.group.position.set(b.pos.x, lift, b.pos.z);
  if (S.mended) {
    m.group.rotation.y = b.face = CAM_YAW + 0.12; m.body.rotation.x *= Math.exp(-dt * 3); m.body.rotation.z = 0;
    for (const { mm } of S.lit) mm.emissiveIntensity = 0.16 + 0.5 * k + 0.45 * sm((t - S.fade + 1.2) / 1.2);
    const un = sm((t - D.swap) / 1.7); if (m.rigged) for (const w of m.wings.children) { const s0 = b.wings?.find((x) => x.w === w)?.s.x ?? 1; w.scale.setScalar(s0 * (0.15 + 0.85 * un)); }
    m.crack = 1 - sm((t - D.whole[0]) / (D.whole[1] - D.whole[0]));
    m.head.getWorldPosition(_h); _h.x += Math.sin(m.group.rotation.y) * 0.3; _h.z += Math.cos(m.group.rotation.y) * 0.3; _h.y += 0.15;
    for (const q of S.shards) {
      const j = cl((t - D.shards[0] - q.k) / (D.shards[1] - D.shards[0] - 0.25)), up = sm(j / 0.55) * 0.9, go = Math.pow(cl((j - 0.45) / 0.55), 2.4);
      q.s.position.copy(q.p); q.s.position.y += up; q.s.position.lerp(_h, go); q.s.rotation.x = q.spin * j; q.s.rotation.z = q.spin * 0.6 * j;
      q.s.scale.setScalar(1 - 0.5 * go); q.s.visible = j < 1 && t > D.swap;
    }
    if (t > D.whole[1] && !S.whole) { S.whole = true; spawnParticles(_h.x, _h.y, _h.z, 1, 0xfff6e0, { tex: 'flare', speed: 0, up: 0, life: 0.6, size: 1.3, spread: 0 }); spawnParticles(_h.x, _h.y, _h.z, 16, HOLY, { tex: 'star', speed: 1.4, up: 0.8, grav: 0.3, life: 1, size: 0.12 }); }
    // gold begins to leave him while he speaks, and more of it the closer the end is
    const gold = sm((t - D.words) / Math.max(1, S.fade - D.words));
    if (t < S.fade && Math.random() < dt * (10 + 70 * gold)) FX.rise(b.pos.x, b.pos.z, HOLY, 1, 1.3);
    if (t < S.fade && Math.random() < dt * 60 * gold) spawnParticles(b.pos.x + rand(-1, 1), lift + rand(0.6, 4.4), b.pos.z + rand(-0.6, 0.6), 1, [0xffd860, 0xfff2a0, 0xffffff], { tex: 'ember', speed: 0.6, up: 1.6, grav: -1.2, life: 1.8, size: 0.09 });
  }
  S.up = 1.2 + 2.7 * sm((t - D.swap + 0.3) / 1.2);
  if (t > D.words && !S.said) { S.said = true; if (t < S.fade) speak(S.voice, D.words, true, S.fade - 1.1); }
  if (t > S.fade && !S.gone) { S.gone = true; m.group.visible = false; dissolve(b, lift); }
  if (S.whisper && t > S.fade + D.whisper && !S.whispered) { S.whispered = true; speak(S.whisper, S.fade + D.whisper, false, S.fade + D.whisper + 4.2); }
  S.quote?.update(t);
  if (S.held && !S.whispered) setNum(S.el.dark, 'opacity', S.said ? sm((t - D.words + 0.3) / 0.6) * (1 - sm((t - S.fade + 0.5) / 0.7)) : 0);
  // the last of the gold drifts up from where he stood, thinning out
  if (S.gone && !b.apotheosis) { const g = 1 - sm((t - S.fade) / 6); if (Math.random() < dt * 34 * g) spawnParticles(b.pos.x + rand(-1.6, 1.6), rand(0.2, 4), b.pos.z + rand(-1.2, 1.2), 1, [0xffd860, 0xfff2a0, 0xffffff], { tex: 'ember', speed: 0.3, up: 0.9, grav: -0.5, life: 2.6, size: 0.08 }); }
  // home again: once the gold is thin and the whisper is over; the Apotheosis belongs to the hero at once
  const home = b.apotheosis ? S.fade + 0.25 : S.win - D.away - 0.05, away = b.apotheosis ? 0.9 : D.away;
  S.w = sm(t / 1.6) * (1 - sm((t - home) / away));
  if (S.held) setNum(S.el.skip, 'opacity', S.seen && !S.whisper ? 0.6 * sm((t - 1.2) / 0.4) * (1 - sm((t - home) / 0.5)) : 0);
  if (t > home + away && S.held) { setSeen('death'); letGo(); }
  if (t > home + away + 1.3) dropScene();
}
function dissolve(b, y) {
  const x = b.pos.x, z = b.pos.z, gold = [0xffffff, 0xfff2a0, 0xffd860];
  for (let i = 0; i < 9; i++) spawnParticles(x, y + 0.5 + i * 0.45, z, 14, gold, { tex: 'ember', speed: 2.2, up: 2.6, grav: -1.4, drag: 1.2, life: 2.6, size: 0.11, spread: 1.1 });
  spawnParticles(x, y + 2.4, z, 26, gold, { tex: 'star', speed: 4, up: 2.5, grav: -0.4, drag: 1.5, life: 2, size: 0.2, spread: 1.6 });
  spawnParticles(x, y + 2.4, z, 2, 0xfff2d0, { tex: 'soft', speed: 0, up: 0, life: 0.9, size: 2.6, spread: 0 });
  spawnParticles(x, y + 1.6, z, 60, [0xf4eee2, 0xfff6da], { tex: 'mote', speed: 2.6, up: 1.6, grav: 0.5, drag: 1.2, life: 3, size: 0.12, spread: 2.4 }); // the last feathers
  burnRing(x, z, 9, PAL.holy, 1.4); G.shake = 0.35;
}
if (typeof window !== 'undefined') window.__scene = { state: () => S && { kind: S.kind, t: S.t, held: S.held, seen: S.seen }, hold: (t) => { if (S) S.hold = t; }, CHANGE, DEATH, view: sceneView }; // tests
