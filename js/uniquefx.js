// The look of the Unique bosses' fights (ADR 0088): props they bring, pools on the ground, the
// burning edge of an arena, stand-in bodies until a rigged model has loaded, and the bar at the top of the screen.
// Only meshes and DOM live here; what they do is in uniques.js.
import * as THREE from 'three';
import { G } from './state.js';
import { GEO, part, toonC } from './gfx.js';
import { makeHero } from './models.js';
import { loadModel, getModel } from './assets.js';

const flat = (color, opacity, additive = false) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide, blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending });
export function dispose(o) {
  if (!o) return;
  o.parent?.remove(o);
  o.traverse?.((m) => { if (m.userData.own) { m.geometry?.dispose(); m.material?.dispose(); } if (m.isLight) m.dispose?.(); });
}
const own = (m) => { m.userData.own = true; return m; };

export function discMesh(color, r, opacity = 0.4, additive = false, rim = null) {
  const g = new THREE.Group();
  const d = new THREE.Mesh(GEO.circle, flat(color, opacity, additive)); d.scale.set(r, 1, r); d.userData.mat0 = opacity; g.add(d);
  if (rim !== null) { const m = new THREE.Mesh(GEO.ring, flat(rim, 0.6, true)); m.scale.set(r, 1, r); g.add(m); g.userData.rim = m; }
  for (const m of g.children) m.userData.still = true; // no white flash when its owner is hit
  g.userData.disc = d; g.position.y = 0.035;
  return g;
}
// everything of a room outside a circle: the ring trench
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

let dot = null;
function softDot() {
  if (dot) return dot;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const x = c.getContext('2d'), f = x.createRadialGradient(32, 32, 4, 32, 32, 32);
  f.addColorStop(0, 'rgba(255,255,255,1)'); f.addColorStop(0.45, 'rgba(255,255,255,.35)'); f.addColorStop(1, 'rgba(255,255,255,0)');
  x.fillStyle = f; x.fillRect(0, 0, 64, 64);
  return (dot = new THREE.CanvasTexture(c));
}
const DEBTOR_SIZE = 1.75; // metres, with the slab he kneels on
// The generated models each boss brings along (ADR 0127): fetched with its rig, when it is about to appear.
const BOSS_PROPS = {
  sexton: ['prop_lantern', 'boss_grave', 'boss_mound'], tithe: ['unique_debtor'],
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
export const PROPS = {
  lantern() {
    const g = new THREE.Group(), color = 0xffb040, iron = toonC(0x2a2422);
    const plain = group(ball(0.17, color), part(GEO.cyl, iron, 0.2, 0.05, 0.2, 0, -0.24, 0), part(GEO.cone, iron, 0.22, 0.16, 0.22, 0, 0.28, 0));
    for (let i = 0; i < 4; i++) plain.add(part(GEO.cyl, iron, 0.02, 0.46, 0.02, Math.cos(i * 1.57) * 0.18, 0, Math.sin(i * 1.57) * 0.18, false));
    dressed(g, plain, 'prop_lantern', 0.85, (m) => { m.position.y = -0.5; });
    g.add(shine(1.8, color, 0.5));
    g.position.y = 1.15; return g;
  },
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
  grave() {
    const earth = toonC(0x4a3a2a), wood = toonC(0x6a5238);
    return dressed(new THREE.Group(), group(part(GEO.sphereLo, earth, 0.55, 0.22, 0.95, 0, 0.04, 0), part(GEO.box, wood, 0.09, 0.9, 0.07, 0, 0.5, -0.85), part(GEO.box, wood, 0.5, 0.09, 0.07, 0, 0.7, -0.85)),
      'boss_grave', 2.1, (m) => { m.rotation.y = -Math.PI / 2; });
  },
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
