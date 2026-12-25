// The look of the Unique bosses' fights (ADR 0088): props they bring, shockwave rings, pools on the ground, the
// sinking edge of an arena, stand-in bodies until a rigged model has loaded, and the bar at the top of the screen.
// Only meshes and DOM live here; what they do is in uniques.js.
import * as THREE from 'three';
import { G } from './state.js';
import { GEO, part, toon, toonC, basicC } from './gfx.js';
import { makeHero } from './models.js';
import { loadModel, getModel } from './assets.js';
import { makeFire } from './fire.js';

const flat = (color, opacity, additive = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
export function dispose(o) {
  if (!o) return;
  o.parent?.remove(o);
  o.traverse?.((m) => { if (m.userData.own) { m.geometry?.dispose(); m.material?.dispose(); } if (m.isLight) m.dispose?.(); });
}
const own = (m) => { m.userData.own = true; return m; };

// a ring with one gap: world angle `gapA`, `gapW` wide; radius 1, scaled by the wave
export function ringMesh(color, gapA, gapW) {
  const g = new THREE.Group(), start = gapA - Math.PI / 2 + gapW / 2, len = Math.PI * 2 - gapW;
  const band = (a, b, o, add) => { const m = own(new THREE.Mesh(new THREE.RingGeometry(a, b, 72, 1, start, len).rotateX(-Math.PI / 2), flat(color, o, add))); g.add(m); return m; };
  band(0.84, 1.0, 0.35, true); band(0.95, 1.0, 0.95, true);
  g.position.y = 0.12;
  return g;
}
export function discMesh(color, r, opacity = 0.4, additive = false, rim = null) {
  const g = new THREE.Group();
  const d = new THREE.Mesh(GEO.circle, flat(color, opacity, additive)); d.scale.set(r, 1, r); d.userData.mat0 = opacity; g.add(d);
  if (rim !== null) { const m = new THREE.Mesh(GEO.ring, flat(rim, 0.6, true)); m.scale.set(r, 1, r); g.add(m); g.userData.rim = m; }
  for (const m of g.children) m.userData.still = true; // no white flash when its owner is hit
  g.userData.disc = d; g.position.y = 0.035;
  return g;
}
// a wedge of missing ground, opening along +x (turn it by angle - 90 degrees)
export function gapMesh(r0, r1, half, color, rimColor) {
  const g = new THREE.Group(), flatRing = (a, b, from, len) => new THREE.RingGeometry(a, b, 28, 1, from, len).rotateX(-Math.PI / 2);
  const fill = own(new THREE.Mesh(flatRing(r0, r1, -half, half * 2), flat(color, 0.2))); g.add(fill);
  for (const s of [-1, 1]) { const m = own(new THREE.Mesh(new THREE.PlaneGeometry(r1 - r0, 0.14).rotateX(-Math.PI / 2), flat(rimColor, 0.8, true))); m.position.set(Math.cos(half) * (r0 + r1) / 2, 0.01, -s * Math.sin(half) * (r0 + r1) / 2); m.rotation.y = s * half; g.add(m); }
  const inner = own(new THREE.Mesh(flatRing(r0 - 0.07, r0 + 0.07, -half, half * 2), flat(rimColor, 0.8, true))); inner.position.y = 0.01; g.add(inner);
  g.position.y = 0.05; g.userData.fill = fill; return g;
}
// everything of a room outside a circle: the ring trench, the broken island
export function edgeMesh(lair, R, color, opacity, rimColor) {
  const g = new THREE.Group(), s = new THREE.Shape();
  const hw = lair.w / 2, hh = lair.h / 2;
  s.moveTo(-hw, -hh); s.lineTo(hw, -hh); s.lineTo(hw, hh); s.lineTo(-hw, hh); s.closePath();
  const hole = new THREE.Path(); hole.absarc(0, 0, Math.min(R, Math.min(hw, hh) - 0.01), 0, Math.PI * 2, true); s.holes.push(hole);
  g.add(own(new THREE.Mesh(new THREE.ShapeGeometry(s, 48).rotateX(-Math.PI / 2), flat(color, opacity))));
  const rim = own(new THREE.Mesh(new THREE.RingGeometry(R - 0.12, R + 0.16, 72).rotateX(-Math.PI / 2), flat(rimColor, 0.8, true))); rim.position.y = 0.01; g.add(rim);
  g.position.set(lair.cx, 0.045, lair.cz);
  g.userData.fill = g.children[0]; g.userData.rim = rim;
  return g;
}
export function lineMesh(len, width, color, opacity = 0.5) {
  const m = new THREE.Mesh(GEO.plane, flat(color, opacity, true)); m.scale.set(width, 1, len); m.position.y = 0.07; return m;
}

// ---------------------------------------------------------------- props
const ball = (r, color, em = 0.9) => { const m = new THREE.Mesh(GEO.sphere, toonC(color, color, em)); m.scale.setScalar(r); return m; };

const OVAL = [0.52, 0.7], SAP_BEAT = 2.4; // half width and half height; seconds from dark to dark
const SAP_DARK = new THREE.Color(0x2c0d05), SAP_GLOW = new THREE.Color(0xff6a10), SAP_HOT = new THREE.Color(0xffdc84);
const HALF = new THREE.SphereGeometry(1, 18, 8, 0, Math.PI * 2, Math.PI * 0.5, Math.PI * 0.5);
let dot = null;
function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), f = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.45, 'rgba(255,255,255,.35)'); f.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = f; x.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(c));
}
// Hexagon plates around an oval: the dual of a finely split icosahedron (12 of its 92 cells are pentagons, one sits on
// top and one below). `burst` keeps the lower half, its rim bent open. Built once, shared by all hearts.
const hexCache = {};
function hexOval(burst) {
  if (hexCache[burst]) return hexCache[burst];
  const src = new THREE.IcosahedronGeometry(1, 2).attributes.position, cells = new Map(), v = [0, 1, 2].map(() => new THREE.Vector3());
  const turn = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, (1 + Math.sqrt(5)) / 2).normalize(), new THREE.Vector3(0, 1, 0));
  for (let i = 0; i < src.count; i += 3) {
    v.forEach((p, j) => p.fromBufferAttribute(src, i + j).applyQuaternion(turn).normalize());
    const mid = v[0].clone().add(v[1]).add(v[2]).normalize();
    for (const p of v) { const k = p.toArray().map((n) => Math.round(n * 1e3)).join(); if (!cells.has(k)) cells.set(k, { c: p.clone(), ring: [] }); cells.get(k).ring.push(mid); }
  }
  const out = [], put = (p) => out.push(p.x * OVAL[0], p.y * OVAL[1], p.z * OVAL[0]), tri = (a, b, c) => { put(a); put(b); put(c); };
  for (const { c, ring } of cells.values()) {
    if (burst && c.y > 0.2) continue;
    const ax = new THREE.Vector3(0, 1, 0).cross(c); if (ax.lengthSq() < 1e-6) ax.set(1, 0, 0); ax.normalize();
    const ay = c.clone().cross(ax), at = (p) => Math.atan2(p.dot(ay), p.dot(ax));
    ring.sort((a, b) => at(a) - at(b));
    const open = burst && c.y > -0.25 ? 1.16 : 1; // torn plates stand off the core
    const lay = (inset, r) => ring.map((p) => p.clone().lerp(c, inset).multiplyScalar(r * open));
    const low = lay(0.19, 0.94), edge = lay(0.21, 1.0), top = lay(0.4, 1.045), tip = c.clone().multiplyScalar(1.055 * open);
    for (let i = 0; i < ring.length; i++) {
      const j = (i + 1) % ring.length;
      tri(low[i], low[j], edge[j]); tri(low[i], edge[j], edge[i]);
      tri(edge[i], edge[j], top[j]); tri(edge[i], top[j], top[i]); tri(top[i], top[j], tip);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3)); g.computeVertexNormals();
  return (hexCache[burst] = g);
}
const DEBTOR_SIZE = 1.75; // metres, with the slab he kneels on
// The generated models each boss brings along (ADR 0127): fetched with its rig, when it is about to appear.
const BOSS_PROPS = {
  sexton: ['prop_lantern', 'boss_grave', 'boss_mound'], rootwife: ['boss_pod'], moth: ['boss_candles'], bell: ['boss_quench'], abbot: ['boss_candles'],
  tithe: ['unique_debtor'], warden: ['boss_angel_lantern'], nurse: ['boss_cradle'],
};
export const fetchBossProps = (id) => (BOSS_PROPS[id] || []).forEach((n) => loadModel(n));
// `plain` (simple shapes) stands in g until the model `name` is here; `fit` turns, squeezes or lifts the model
function dressed(g, plain, name, size, fit) {
  g.add(plain);
  const dress = () => { const m = getModel(name, size); if (!m) return false; fit?.(m); plain.removeFromParent(); g.add(m); return true; };
  if (!dress()) loadModel(name).then(dress);
  return g;
}
const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g; };
// a soft, round shine around something that glows
function shine(size, color, opacity) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size); return s;
}
// wick ends of boss_candles, in parts of its height
const WICKS = [[0, 1, 0], [-0.008, 0.937, -0.091], [-0.024, 0.934, 0.082], [0.076, 0.896, 0.078], [0.095, 0.896, -0.019]], STAND = 1.75;
export const PROPS = {
  lantern(color = 0xffb040) {
    const g = new THREE.Group(), angel = color !== 0xffb040, iron = toonC(0x2a2422);
    const plain = group(ball(0.17, color), part(GEO.cyl, iron, 0.2, 0.05, 0.2, 0, -0.24, 0), part(GEO.cone, iron, 0.22, 0.16, 0.22, 0, 0.28, 0));
    for (let i = 0; i < 4; i++) plain.add(part(GEO.cyl, iron, 0.02, 0.46, 0.02, Math.cos(i * 1.57) * 0.18, 0, Math.sin(i * 1.57) * 0.18, false));
    dressed(g, plain, angel ? 'boss_angel_lantern' : 'prop_lantern', angel ? 0.95 : 0.85, (m) => { m.position.y = -0.5; });
    g.add(shine(angel ? 2.1 : 1.8, color, 0.5));
    g.position.y = 1.15; return g;
  },
  // A Sap-heart (Chris, 2026-12-22): an oval of hexagon plates over a molten core. The seams between them glow: slowly up
  // and down while the heart is alive, in their darkest state while it sleeps or is burst. `beat(t, on, hit)` drives it.
  heart(burst = false) {
    const g = new THREE.Group(), bark = toonC(0x4a3322), body = new THREE.Group(); body.position.y = 1.12; g.add(body);
    const plateM = toon(0x5e2c12, { emissive: 0xff5a10, emissiveIntensity: 0 }), coreM = new THREE.MeshBasicMaterial({ color: SAP_DARK }), haloM = new THREE.SpriteMaterial({ map: softDot(), color: 0xff7a18, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    if (burst) plateM.side = coreM.side = THREE.DoubleSide; // one looks into it
    const plates = new THREE.Mesh(hexOval(burst), plateM); plates.castShadow = true;
    const core = new THREE.Mesh(burst ? HALF : GEO.sphere, coreM); core.scale.set(OVAL[0], OVAL[1], OVAL[0]).multiplyScalar(0.96);
    const halo = new THREE.Sprite(haloM); halo.scale.set(OVAL[0] * 4.6, OVAL[1] * 4.2, 1);
    body.add(core, plates, halo);
    for (let i = 0; i < 6; i++) { const a = i * 1.047, r = part(GEO.cone, bark, 0.13, 1.5, 0.13, Math.cos(a) * 0.52, 0.5, Math.sin(a) * 0.52, false); r.rotation.set(-Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5); g.add(r); }
    g.traverse((m) => { if (m.isMesh) m.userData.still = true; }); // a hit flares the seams instead of a white flash
    g.userData.beat = (t, on = 1, hit = 0) => {
      const k = Math.max(on * (0.5 - 0.5 * Math.cos((t / SAP_BEAT) * Math.PI * 2)), hit);
      coreM.color.copy(SAP_DARK).lerp(SAP_GLOW, Math.min(1, k * 1.6)).lerp(SAP_HOT, Math.max(0, k * 1.6 - 1));
      plateM.emissiveIntensity = k * 0.14; haloM.opacity = k * 0.55; halo.visible = k > 0.01; body.scale.setScalar(1 + k * 0.07);
    };
    g.userData.beat(0, 0); return g;
  },
  wick() { const g = new THREE.Group(), f = makeFire(0.24, 0.85, 'gold'); f.position.y = 0.35; g.add(f, shine(2.2, 0xff8a1a, 0.4)); g.userData.pulse = f; return g; },
  // the Tithe-Taker's debtor: an old man on his knees in chains; the plain shapes stand in until his model is here.
  // `owe(on)`: golden light around him while a gem can be won back
  debtor() {
    const g = new THREE.Group(), man = new THREE.Group(), skin = toonC(0x9a9088), rag = toonC(0x4a4038), iron = toonC(0x6a6058);
    man.add(part(GEO.cone, rag, 0.42, 0.8, 0.42, 0, 0.4, 0), part(GEO.sphereLo, skin, 0.2, 0.24, 0.2, 0, 0.98, 0.14));
    for (let i = 0; i < 7; i++) man.add(part(GEO.torus, iron, 0.1, 0.1, 0.1, Math.cos(i) * 0.46, 0.25 + i * 0.09, Math.sin(i) * 0.46, false));
    const light = discMesh(0xffd24a, 1.05, 0.28, true, 0xffd24a), halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xffc040, transparent: true, opacity: 0.4, depthWrite: false, blending: THREE.AdditiveBlending })); halo.scale.setScalar(3.4); halo.position.y = 0.8; light.add(halo);
    g.add(light); dressed(g, man, 'unique_debtor', DEBTOR_SIZE);
    g.userData.owe = (on) => { light.visible = on; }; g.userData.owe(false); return g;
  },
  // the Lullaby Nurse's cradle: porcelain and gold, a faceless cherub asleep in it. Its head end points away from the
  // camera so that the sleeper is seen; uniques.js rocks it about its long axis (`rock`)
  cradle() {
    const g = new THREE.Group(), por = toonC(0xeee8f4), gold = toonC(0xd8a840, 0x6a4a10, 0.4);
    dressed(g, group(part(GEO.sphereLo, por, 0.62, 0.36, 0.9, 0, 0.42, 0), part(GEO.torus, gold, 0.62, 0.9, 0.3, 0, 0.5, 0, false)), 'boss_cradle', 1.75, (m) => { m.rotation.y = Math.PI; });
    const pool = discMesh(0xffa8e0, 1.05, 0.2, true, 0xffa8e0), s = shine(2.6, 0xff9ad8, 0.42); s.position.y = 0.85;
    g.add(pool, s); g.userData.rock = true; return g;
  },
  // a church candle stand with five candles; `flame` is shown while they burn
  candle(lit) {
    const g = new THREE.Group(), iron = toonC(0x3a3230), wax = toonC(0xf0e6cc);
    const plain = group(part(GEO.cyl, iron, 0.06, 1.4, 0.06, 0, 0.7, 0), part(GEO.cyl, iron, 0.32, 0.05, 0.32, 0, 1.4, 0), part(GEO.cone, iron, 0.3, 0.2, 0.3, 0, 0.1, 0));
    const f = new THREE.Group();
    for (const [x, y, z] of WICKS) {
      plain.add(part(GEO.cyl, wax, 0.05, y * STAND - 1.4, 0.05, x * STAND, (y * STAND + 1.4) / 2, z * STAND, false));
      const m = makeFire(0.05, 0.17, 'gold'); m.position.set(x * STAND, y * STAND + 0.07, z * STAND); f.add(m);
    }
    dressed(g, plain, 'boss_candles', STAND);
    const s = shine(1.7, 0xffb040, 0.45); s.position.y = STAND; f.add(s);
    const pool = discMesh(0xffb040, 4, 0.1, true, 0xffb040); pool.position.y = 0.04; f.add(pool);
    f.visible = lit; g.add(f); g.userData.flame = f; return g;
  },
  quench() {
    const water = new THREE.Mesh(GEO.circle, basicC(0x3a8ab0, 0.9)); water.scale.set(1.3, 1, 1.3); water.position.y = 0.37;
    return dressed(new THREE.Group(), group(part(GEO.cyl, toonC(0x4a4446), 1.5, 0.35, 1.5, 0, 0.17, 0), water), 'boss_quench', 3, (m) => { m.scale.y *= 0.45; }); // he wades in: a low rim
  },
  shaft() {
    const g = new THREE.Group();
    const c = own(new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 9, 24, 1, true), flat(0xfff0b8, 0.22, true))); c.position.y = 4.5; g.add(c, discMesh(0xfff0b8, 1.5, 0.45, true, 0xffffff)); return g;
  },
  grave() {
    const earth = toonC(0x4a3a2a), wood = toonC(0x6a5238);
    return dressed(new THREE.Group(), group(part(GEO.sphereLo, earth, 0.55, 0.22, 0.95, 0, 0.04, 0), part(GEO.box, wood, 0.09, 0.9, 0.07, 0, 0.5, -0.85), part(GEO.box, wood, 0.5, 0.09, 0.07, 0, 0.7, -0.85)),
      'boss_grave', 2.1, (m) => { m.rotation.y = -Math.PI / 2; });
  },
  egg(color = 0xa8ff5a) { const b = ball(0.3, color, 0.4), g = new THREE.Group(), s = shine(1.7, color, 0.45); b.position.y = 0.3; s.position.y = 0.45; dressed(g, b, 'boss_pod', 0.95); g.add(s); return g; },
  mound() { return dressed(new THREE.Group(), part(GEO.sphereLo, toonC(0x4a3a2a), 0.8, 0.4, 0.8, 0, 0.05, 0), 'boss_mound', 1.8); },
};

// the hero as light: the Recording Angel's echo
export function echoMesh(p) {
  const m = makeHero(p.path, p.hero).group;
  const mat = flat(0xbfd8ff, 0.42, true);
  m.traverse((o) => { if (o.isMesh) { o.material = mat; o.castShadow = false; } });
  return m;
}

// ---------------------------------------------------------------- stand-in body
export function standIn(U) {
  const g = new THREE.Group(), body = new THREE.Group(); g.add(body);
  const h = U.height, cloth = toonC(U.look[0]), skin = toonC(U.look[1]), em = toonC(U.look[2], U.look[2], 0.8);
  body.add(part(GEO.cone, cloth, h * 0.27, h * 0.78, h * 0.27, 0, h * 0.39, 0), part(GEO.sphere, skin, h * 0.1, h * 0.12, h * 0.1, 0, h * 0.86, 0.04));
  for (const s of [-1, 1]) { const a = part(GEO.capsule, skin, h * 0.05, h * 0.2, h * 0.05, s * h * 0.23, h * 0.52, 0); a.rotation.z = s * 0.5; body.add(a); body.add(part(GEO.sphereLo, em, 0.05, 0.05, 0.05, s * h * 0.035, h * 0.88, h * 0.1, false)); }
  return { group: g, body, weapon: null };
}
// the ember ring every Unique stands in
export function emberRing(r) { const g = discMesh(0xff6a2a, r, 0.16, true, 0xff6a2a); g.position.y = 0.05; return g; }

// ---------------------------------------------------------------- the bar
let hud = null;
function build() {
  const css = document.createElement('style');
  css.textContent = `
#uniqueBar{position:absolute;top:44px;left:50%;transform:translateX(-50%);width:min(600px,46cqw);display:none;text-align:center;zoom:var(--ui,1);pointer-events:none}
#uniqueBar.show{display:block}
#uniqueBar .un{white-space:nowrap;font-family:Cinzel,serif;font-weight:800;font-size:19px;color:#ffb07a;text-shadow:0 2px 4px #000}
#uniqueBar .un small{font-weight:400;font-size:13px;color:#e8c8b0;margin-left:8px}
#uniqueBar .ub{display:flex;gap:4px;margin-top:3px}
#uniqueBar .ub div{flex:1;height:14px;border-radius:7px;background:#000a;border:2px solid #ff6a2a99;overflow:hidden}
#uniqueBar .ub i,#uniqueBar .um i{display:block;height:100%;transition:width .15s}
#uniqueBar .um{position:relative;margin:5px auto 0;width:62%;height:11px;border-radius:6px;background:#000a;border:1px solid #fff5;overflow:hidden}
#uniqueBar .um span{position:absolute;inset:0;font-size:10px;line-height:10px;color:#fff;text-shadow:0 1px 2px #000,0 0 2px #000}
#uniqueBar .uh{margin-top:4px;font-size:14px;color:#ffe6c8;text-shadow:0 1px 3px #000,0 0 6px #000}`;
  document.head.appendChild(css);
  hud = document.createElement('div'); hud.id = 'uniqueBar';
  hud.innerHTML = '<div class="un"><b></b><small></small></div><div class="ub"></div><div class="um"><i></i><span></span></div><div class="uh"></div>';
  (document.getElementById('hud') || document.body).appendChild(hud);
}
// v: { name, epithet, bars: [{ k, color }], meter: { k, label, color } | null, hint }
export function drawBar(v) {
  if (typeof document === 'undefined') return;
  if (!v) { hud?.classList.remove('show'); return; }
  if (!hud) build();
  hud.classList.add('show');
  const set = (sel, t) => { const el = hud.querySelector(sel); if (el.textContent !== t) el.textContent = t; };
  set('.un b', v.name); set('.un small', v.epithet); set('.uh', v.hint || '');
  const ub = hud.querySelector('.ub');
  if (ub.children.length !== v.bars.length) ub.innerHTML = v.bars.map(() => '<div><i></i></div>').join('');
  v.bars.forEach((b, i) => { const el = ub.children[i].firstChild; el.style.width = `${Math.max(0, Math.min(1, b.k)) * 100}%`; el.style.background = b.color; });
  const um = hud.querySelector('.um'); um.style.display = v.meter ? '' : 'none';
  if (v.meter) { um.firstChild.style.width = `${Math.max(0, Math.min(1, v.meter.k)) * 100}%`; um.firstChild.style.background = v.meter.color; set('.um span', v.meter.label); }
}
export const barShown = () => !!hud?.classList.contains('show');
