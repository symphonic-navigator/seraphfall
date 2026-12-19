// Rigged, animated player heroes (the six figures of ADR 0003): a generated mesh (Tripo multiview from the
// approved turnaround) -> Rigify rig + the hero clip set (tools/models/anims_hero.py) -> skinned GLB as
// base64 JSON. See docs/adr/0016-rigged-heroes.md.
//
// The hero model keeps the procedural hero's interface ({ group, body, arm, sword, bow, orb, cape,
// setWeapons }) so js/entities.js drives it the same way; the swappable gear (sword, axe, wand, crossbow,
// bow, quiver, tome, shield) is the procedural gear, hung on the hand bones. A small blend tree picks the clips:
// idle or run when free, an action clip for the whole body when standing, and its upper half over the
// running legs when the hero acts on the move. Until a hero's GLB has loaded the procedural hero stands in
// and is swapped out when it arrives.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from './state.js';
import { parseGlb } from './assets.js';
import { prepSkinned } from './rigged.js';
import { makeHeroGear } from './models.js';

// Per hero: game height, run clip ground speed at timeScale 1 (units/s), the bones, and what is baked into
// the mesh (a quiver on the back) so the game does not add its own.
export const HERO_RIGS = {
  warrior: { file: 'hero_warrior', height: 1.95, runSpeed: 4.6 },
  valkyrie: { file: 'hero_valkyrie', height: 1.88, runSpeed: 4.6 },
  archer: { file: 'hero_archer', height: 1.86, runSpeed: 4.6, quiverBaked: true },
  ranger: { file: 'hero_ranger', height: 1.78, runSpeed: 4.4, quiverBaked: true },
  mage: { file: 'hero_mage', height: 1.98, runSpeed: 4.6, floatingTome: true },
  witch: { file: 'hero_witch', height: 1.84, runSpeed: 4.5, floatingTome: true },
};
// clip timing (anims_hero.py): blow frames of the combo, release frames of the shots
const FPS = 30;
const BLOW = { slash1: 7 / FPS, slash2: 7 / FPS, slash3: 8 / FPS };
const UPPER = /spine\.?00[3-6]|shoulder|upper_arm|forearm|hand|breast/;
const FADE = 12; // weight change per second

const templates = new Map();
const pending = new Map();

// Loads one hero (once). Resolves with true when its template is ready.
export function loadHero(id, base = 'assets/models/') {
  const cfg = HERO_RIGS[id];
  if (!cfg) return Promise.resolve(false);
  if (templates.has(id)) return Promise.resolve(true);
  if (pending.has(id)) return pending.get(id);
  const pr = fetch(`${base}${cfg.file}.json`)
    .then((r) => r.json())
    .then((j) => parseGlb(new GLTFLoader(), Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)).buffer))
    .then((g) => { templates.set(id, prepHero(prepSkinned(g, cfg.height))); return true; })
    .catch((e) => { console.warn(`hero ${id} not loaded:`, e); return false; });
  pending.set(id, pr);
  return pr;
}
export const heroReady = (id) => templates.has(id);

// split every action clip into a whole-body and an upper-body version; the run also gets a legs-only one
function prepHero(t) {
  // track names are '<bone>.<property>' (three strips the dots out of bone names)
  const split = (clip, keep, name) => new THREE.AnimationClip(name, clip.duration,
    clip.tracks.filter((tr) => keep(UPPER.test(tr.name.slice(0, tr.name.lastIndexOf('.'))))));
  const clips = { ...t.clips };
  for (const [n, c] of Object.entries(t.clips)) {
    if (n === 'idle' || n === 'run') continue;
    clips[`${n}_up`] = split(c, (u) => u, `${n}_up`);
  }
  if (t.clips.run) clips.runLegs = split(t.clips.run, (u) => !u, 'runLegs');
  t.clips = clips;
  return t;
}

const findBone = (root, re) => { let b = null; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b; };
const _q = new THREE.Quaternion(), _s = new THREE.Vector3(), _p = new THREE.Vector3();

// Hangs `obj` on `bone` so that, in the pose the skeleton is in now, it sits at `pos` (model space, game
// units) with model-space orientation `rot` and world size `size`.
function socket(bone, obj, model, pos, rot, size = 1) {
  model.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(model.matrixWorld).invert();
  const bm = new THREE.Matrix4().multiplyMatrices(inv, bone.matrixWorld); // bone in model space
  bm.decompose(_p, _q, _s);
  const s = new THREE.Object3D();
  s.quaternion.copy(_q).invert().multiply(rot);
  s.position.copy(pos).sub(_p).applyQuaternion(_q.clone().invert()).divide(_s);
  s.scale.setScalar(size).divide(_s);
  s.add(obj);
  bone.add(s);
  return s;
}

// The rigged hero model. Same shape as makeHero()'s result, plus `rig`.
export function makeRiggedHero(id) {
  const t = templates.get(id), cfg = HERO_RIGS[id];
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const inst = SkeletonUtils.clone(t.scene);
  inst.scale.setScalar(t.k);
  body.add(inst);
  const handR = findBone(inst, /hand\.?R$/), handL = findBone(inst, /hand\.?L$/), chest = findBone(inst, /spine\.?003$/);
  const head = findBone(inst, /spine\.?006$/);
  const gear = makeHeroGear();
  const H = cfg.height;
  const mixer = new THREE.AnimationMixer(inst);
  const actions = {};
  for (const [n, clip] of Object.entries(t.clips)) {
    const a = mixer.clipAction(clip);
    if (n !== 'idle' && n !== 'run' && n !== 'runLegs') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    a.enabled = true; a.setEffectiveWeight(0); a.play();
    actions[n] = a;
  }
  // grips are measured in the poses that use them: the sword in the idle stance, the bow at full draw
  const pose = (clip, time) => { mixer.stopAllAction(); const a = mixer.clipAction(clip); a.reset().play(); a.time = time; a.weight = 1; mixer.update(0); inst.updateMatrixWorld(true); a.stop(); };
  const gripAt = (bone) => { g.updateMatrixWorld(true); const v = new THREE.Vector3(0, 0.08, 0).applyMatrix4(bone.matrixWorld); return g.worldToLocal(v); };
  pose(t.clips.idle, 0);
  // the weapon hand: blade forward, tipped down a little
  socket(handR, gear.sword, g, gripAt(handR), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.55, 0, 0)), 1.15);
  // the Blade's shield on the left forearm, its face turned out to the side and a little forward
  const foreL = findBone(inst, /forearm\.?L$/);
  if (foreL) {
    g.updateMatrixWorld(true);
    const a = g.worldToLocal(new THREE.Vector3().setFromMatrixPosition(foreL.matrixWorld));
    const b = g.worldToLocal(new THREE.Vector3().setFromMatrixPosition(handL.matrixWorld));
    const mid = a.add(b).multiplyScalar(0.5), sx = Math.sign(mid.x) || 1;
    mid.x += sx * 0.07;
    const turn = sx > 0 ? Math.PI - 0.45 : 0.45; // the shield's face looks along -X
    socket(foreL, gear.shield, g, mid, new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), 1.0);
  }
  gear.orb.position.set(0, 0.12, 0); handL.add(gear.orb); gear.orb.scale.setScalar(0.16 / t.k);
  pose(t.clips.shoot, 4.2 / FPS);
  // the bow: limbs up and down, bulging forward, its grip in the left fist
  const bowRot = new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, -Math.PI / 2, 0, 'XYZ'));
  const bowGrip = gripAt(handL).add(new THREE.Vector3(0, 0, -0.42 * 1.15));
  socket(handL, gear.bow, g, bowGrip, bowRot, 1.15);
  pose(t.clips.idle, 0);
  // quiver across the back, fletchings over the right shoulder (unless the mesh has its own)
  if (cfg.quiverBaked) gear.quiver.scale.setScalar(0);
  else socket(chest, gear.quiver, g, new THREE.Vector3(-0.12, 0.7 * H, -0.24), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.15, 0, -0.45)), 1.15);
  // the spellbook: at the left hip, or (Mage, Witch) floating at the left shoulder
  const tomeHolder = new THREE.Group(); body.add(tomeHolder);
  tomeHolder.add(gear.tome); gear.tome.scale.setScalar(1.15);
  if (cfg.floatingTome) {
    tomeHolder.position.set(0.48, 0.78 * H, -0.1); gear.tome.rotation.set(0.9, -0.5, 0.2);
    // a violet shimmer around the hovering grimoire (shown with it)
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.26, 12, 8), new THREE.MeshBasicMaterial({ color: 0xb070ff, transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
    gear.tome.add(glow); glow.scale.setScalar(1 / 1.15);
  }
  else { tomeHolder.position.set(0.3, 0.5 * H, 0.04); gear.tome.rotation.set(0, -0.3, -0.15); }
  mixer.stopAllAction();
  for (const a of Object.values(actions)) { a.reset(); a.enabled = true; a.setEffectiveWeight(0); a.play(); }
  actions.idle.setEffectiveWeight(1);
  const rig = { id, cfg, mixer, actions, w: { idle: 1 }, act: null, actEnd: 0, seq: 0, hurt: 0, dead: false, head, tome: tomeHolder, t: Math.random() * 10 };
  const arm = new THREE.Object3D(), cape = new THREE.Object3D(); // the procedural hero animates these; here they do nothing
  return { group: g, body, arm, cape, sword: gear.sword, bow: gear.bow, orb: gear.orb, shield: gear.shield, setWeapons: gear.setWeapons, rig };
}

// ---------------------------------------------------------------- per frame
// entities.js calls heroAct(p, name, duration) when the hero does something; the rig plays it.
export function heroAct(p, name, dur = null) {
  const r = p.model.rig;
  if (!r || !r.actions[name]) return;
  const clip = r.actions[name].getClip();
  let ts = 1;
  if (dur != null) ts = BLOW[name] ? BLOW[name] / (0.45 * dur) : clip.duration / dur;
  for (const n of [name, `${name}_up`]) { const a = r.actions[n]; if (a) { a.reset(); a.timeScale = ts; a.play(); } }
  r.act = name; r.actEnd = clip.duration / ts;
}

export function updateHeroRig(p, dt, moving) {
  const m = p.model, r = m.rig, A = r.actions;
  r.t += dt;
  // a fresh hurt: flinch unless busy
  if (p.hurtT > 0 && r.hurt <= 0 && !r.act && !p.dead) heroAct(p, 'hit');
  r.hurt = p.hurtT;
  if (r.act) { r.actEnd -= dt; if (r.actEnd <= 0) r.act = null; }
  const tgt = {};
  if (p.dead) {
    if (!r.dead) { r.dead = true; heroAct(p, 'death'); }
    tgt.death = 1;
  } else {
    r.dead = false;
    if (r.act && moving) { tgt.runLegs = 1; tgt[`${r.act}_up`] = 1; }
    else if (r.act) tgt[r.act] = 1;
    else if (moving) tgt.run = 1;
    else tgt.idle = 1;
  }
  const run = A.run, legs = A.runLegs;
  const sp = Math.max(0.5, Math.min(1.8, (moving || 0) / r.cfg.runSpeed));
  run.timeScale = legs.timeScale = sp;
  if (!(r.w.run > 0)) legs.time = run.time; else if (!(r.w.runLegs > 0)) run.time = legs.time;
  for (const n of new Set([...Object.keys(r.w), ...Object.keys(tgt)])) {
    const cur = r.w[n] || 0, to = tgt[n] || 0;
    const w = cur < to ? Math.min(to, cur + FADE * dt) : Math.max(to, cur - FADE * dt);
    if (w <= 0) { delete r.w[n]; A[n].setEffectiveWeight(0); } else { r.w[n] = w; A[n].setEffectiveWeight(w); }
  }
  // the floating grimoire bobs and turns a little
  if (r.cfg.floatingTome) { r.tome.position.y = 0.78 * r.cfg.height + Math.sin(r.t * 2.2) * 0.06; r.tome.rotation.y = Math.sin(r.t * 0.9) * 0.25; }
  r.mixer.update(dt);
}

// Swap the procedural stand-in for the rigged hero once its GLB is in (or at once when it already is).
export function ensureHeroModel(p) {
  if (!p?.hero || !HERO_RIGS[p.hero]) return;
  const swap = () => {
    if (G.player !== p || p.model.rig) return;
    const old = p.model, m = makeRiggedHero(p.hero);
    m.group.position.copy(old.group.position); m.group.rotation.copy(old.group.rotation);
    if (old.group.parent) { old.group.parent.add(m.group); old.group.parent.remove(old.group); }
    p.model = m;
    m.setWeapons(p.eq.main.kind, p.eq.off.kind);
  };
  if (heroReady(p.hero)) swap(); else loadHero(p.hero).then((ok) => ok && swap());
}
