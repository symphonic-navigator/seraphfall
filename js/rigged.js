// Rigged, animated enemy models: generated mesh (Tripo) -> Rigify rig + keyframed clips in Blender
// (tools/models/rig_humanoid.py) -> skinned GLB packed as base64 JSON like every other model.
// See docs/adr/0006-rigged-monsters.md and tools/models/README.md.
//
// A rigged model stands in for an archetype's procedural one in one biome (RIGGED_SKINS). The AI
// does not change: updateRig() reads the enemy's state and plays the matching clip. Until (or
// unless) the GLB loads, the procedural model is used as before.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { toon } from './gfx.js';
import { parseGlb } from './assets.js';
import { lodReady, lodIndex, addShadowLod } from './lod.js';
import { retire } from './gpufree.js';

// Per rig: game height, the moment the attack clip lands its blow (seconds, clip time), the
// walk clip's ground speed at timeScale 1 (units/s), where a guardian's crown sits on the head bone.
export const RIGS = {
  skeleton_cellar: { height: 2.0, hitAt: 14 / 30, walkSpeed: 2.6, headBone: /spine\.?006$/, crown: [0, 0.27, 0.01, 1.5] },
  bone_mage_cellar: { height: 2.0, hitAt: 14 / 30, walkSpeed: 2.5, headBone: /spine\.?006$/, crown: [0, 0.31, 0, 1.5] },
  demon_hell: { height: 2.3, hitAt: 14 / 30, walkSpeed: 2.6, headBone: /spine\.?006$/, crown: [0, 0.34, 0, 1.8] },
  seraph_heaven: { height: 2.3, hitAt: 14 / 30, walkSpeed: 2.8, headBone: /spine\.?006$/, crown: [0, 0.42, 0.01, 1.5] },
  // Tripo dropped the orb that floats over the oracle's left palm in the concept: a glowing sphere on the hand bone
  oracle_heaven: { height: 2.3, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.5, 0, 1.5],
    orb: { bone: /hand\.L$/, at: [0, 0.16, -0.06], r: 0.075, color: 0xe27aff } },
  shadow_hell: { height: 2.2, hitAt: 14 / 30, walkSpeed: 2.8, headBone: /spine\.?006$/, crown: [0, 0.3, 0.02, 1.5], float: true },
  pit_fiend_hell: { height: 2.6, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.4, 0.02, 2.4] },
  colossus_heaven: { height: 2.7, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.34, 0.03, 1.8] },
  ghoul_brute_cellar: { height: 2.6, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.43, 0, 1.8] },
  cherub_heaven: { height: 1.2, hitAt: 14 / 30, walkSpeed: 0.9, headBone: /spine\.?006$/, crown: [0, 0.29, 0, 1.6] },
  wraith_cellar: { height: 2.1, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.35, 0, 1.5], float: true },
  // quadrupeds (tools/models/rig_q.sh): head_top is a non-deforming bone on the skull, y up; short legs need a faster walk clip
  rat_cellar: { height: 0.85, hitAt: 14 / 30, walkSpeed: 1.16, headBone: /head_top$/, crown: [0, 0.005, 0, 1.0], maxRate: 4.5 },
  hound_hell: { height: 1.3, hitAt: 14 / 30, walkSpeed: 1.79, headBone: /head_top$/, crown: [0, 0.005, 0, 1.6], maxRate: 3 },
  // Tripo dropped the violet halo of the concept too: a glowing ring floats above the hood (halo, on the head bone)
  void_angel_heaven: { height: 2.2, hitAt: 14 / 30, walkSpeed: 2.8, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.6], float: true,
    halo: { at: [0, 0.4, 0], r: 0.17, color: 0xb070ff } },
  imp_hell: { height: 1.4, hitAt: 14 / 30, walkSpeed: 1.4, headBone: /spine\.?006$/, crown: [0, 0.33, 0, 1.3] },
  // forest (depths 1-2)
  woodsman_forest: { height: 2.1, hitAt: 14 / 30, walkSpeed: 2.6, headBone: /spine\.?006$/, crown: [0, 0.27, 0, 1.5] },
  sporecaller_forest: { height: 1.9, hitAt: 14 / 30, walkSpeed: 2.3, headBone: /spine\.?006$/, crown: [0, 0.46, 0, 1.7] },
  antlered_forest: { height: 2.7, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.8] },
  dryad_forest: { height: 2.2, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], float: true },
  // townsfolk (js/town.js NPCS): only the idle clip plays; `rest` clips keep the mesh's own pose (tools/models/anims_humanoid.py)
  npc_priest: { height: 1.8, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5] },
  npc_wisewoman: { height: 1.65, hitAt: 14 / 30, walkSpeed: 2.0, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5] },
  npc_gambler: { height: 1.85, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5] },
  briar_wolf_forest: { height: 1.3, hitAt: 14 / 30, walkSpeed: 1.79, headBone: /head_top$/, crown: [0, 0.005, 0, 1.6], maxRate: 3 },
  // the Fallen Archon (js/archon.js drives these itself; not in RIGGED_SKINS): robed forms 1-2, and the Seraphfall crawl.
  // Same rig height, so the crawler is the same creature with everything torn away.
  archon: { height: 3.3, hitAt: 14 / 30, walkSpeed: 2.0, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], float: true },
  seraphfall: { height: 3.3, hitAt: 14 / 30, walkSpeed: 3.2, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5] },
  // the Unique bosses (js/uniques.js, ADR 0088). `lazy`: fetched with loadRig() when one is about to appear, never ahead
  unique_sexton: { height: 2.5, glow: 0.9, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_rootwife: { height: 3.0, glow: 0.6, hitAt: 14 / 30, walkSpeed: 2.8, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_moth: { height: 2.5, glow: 0.3, hitAt: 14 / 30, walkSpeed: 2.8, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
  unique_bell: { height: 2.7, glow: 0.8, hitAt: 14 / 30, walkSpeed: 2.0, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_abbot: { height: 2.9, glow: 0.3, hitAt: 14 / 30, walkSpeed: 1.8, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
  unique_tithe: { height: 2.6, glow: 0.8, hitAt: 14 / 30, walkSpeed: 2.6, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_concord: { height: 2.7, glow: 0.35, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
  unique_warden: { height: 2.9, glow: 0.9, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_pilgrim: { height: 2.8, glow: 0.7, hitAt: 14 / 30, walkSpeed: 1.9, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true },
  unique_recorder: { height: 3.0, glow: 0.15, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
  unique_nurse: { height: 2.8, glow: 0.15, hitAt: 14 / 30, walkSpeed: 2.4, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
  unique_herald: { height: 3.3, glow: 0.7, hitAt: 14 / 30, walkSpeed: 2.2, headBone: /spine\.?006$/, crown: [0, 0.3, 0, 1.5], lazy: true, float: true },
};
// biome -> archetype -> rig
export const RIGGED_SKINS = {
  forest: { warrior: 'woodsman_forest', caster: 'sporecaller_forest', brute: 'antlered_forest', shade: 'dryad_forest', swarmer: 'briar_wolf_forest' },
  cellar: { warrior: 'skeleton_cellar', caster: 'bone_mage_cellar', brute: 'ghoul_brute_cellar', shade: 'wraith_cellar', swarmer: 'rat_cellar' },
  hell: { warrior: 'demon_hell', caster: 'imp_hell', shade: 'shadow_hell', brute: 'pit_fiend_hell', swarmer: 'hound_hell' },
  heaven: { warrior: 'seraph_heaven', caster: 'oracle_heaven', brute: 'colossus_heaven', swarmer: 'cherub_heaven', shade: 'void_angel_heaven' },
};
export const riggedFor = (biome, type) => {
  const n = RIGGED_SKINS[biome]?.[type];
  return n && templates.has(n) ? n : null;
};

const templates = new Map();
export const hasRig = (name) => templates.has(name);
const outlineMat = new THREE.MeshBasicMaterial({ color: 0x120a10, side: THREE.BackSide });
const FADE = 0.15;

// Inverted-hull outline for a skinned mesh: pushed copy of the geometry, same skin attributes,
// bound to the same skeleton, so the outline follows the animation.
function skinnedHull(mesh, push) {
  const src = mesh.geometry, g = new THREE.BufferGeometry();
  const pos = src.attributes.position, nrm = src.attributes.normal;
  const out = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    out[i * 3] = pos.getX(i) + nrm.getX(i) * push;
    out[i * 3 + 1] = pos.getY(i) + nrm.getY(i) * push;
    out[i * 3 + 2] = pos.getZ(i) + nrm.getZ(i) * push;
  }
  g.setAttribute('position', new THREE.BufferAttribute(out, 3));
  g.setAttribute('skinIndex', src.attributes.skinIndex);
  g.setAttribute('skinWeight', src.attributes.skinWeight);
  // the outline is a silhouette: the lo triangle list is plenty (lod.js, ADR 0083)
  const lo = lodIndex(src);
  if (lo) g.setIndex(new THREE.BufferAttribute(pos.count < 65536 ? Uint16Array.from(lo) : lo, 1));
  else if (src.index) g.setIndex(src.index);
  const hull = new THREE.SkinnedMesh(g, outlineMat);
  hull.bind(mesh.skeleton, mesh.bindMatrix);
  hull.userData.hull = true; poseBounds(hull, mesh.geometry);
  return hull;
}

// Skinned meshes used to skip culling (three's bounds are the bind pose), so every foe was drawn into all
// six faces of every torch shadow, wherever it stood. A bind-pose sphere grown by POSE_PAD covers swings
// and leans; with it the main pass and each shadow face cull foes they can't see (ADR 0083).
const POSE_PAD = 1.6;
function poseBounds(o, geo) {
  if (!geo.boundingSphere) geo.computeBoundingSphere();
  o.boundingSphere = geo.boundingSphere.clone();
  o.boundingSphere.radius *= POSE_PAD;
  o.frustumCulled = true;
}

// Toon materials, outline hulls and the scale to `height` for a loaded skinned GLB (also used by js/heroes.js).
export function prepSkinned(gltf, height, foe = false) {
  const scene = gltf.scene;
  const skinned = [];
  scene.traverse((o) => { if (o.isSkinnedMesh) skinned.push(o); });
  // height from the bind-pose geometry (Box3.setFromObject would skin it with unposed bones)
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3();
  for (const o of skinned) { o.geometry.computeBoundingBox(); box.union(o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld)); }
  const k = height / (box.max.y - box.min.y);
  for (const o of skinned) {
    const src = o.material;
    o.material = toon(0xffffff, { map: src.map || null });
    o.castShadow = true; poseBounds(o, o.geometry);
    o.parent.add(skinnedHull(o, 0.012 / k));
    addShadowLod(o.geometry, foe); // shadows from a 20 % stand-in, monsters themselves from a 30 % one (lod.js)
  }
  const clips = {};
  for (const c of gltf.animations) clips[c.name] = c;
  return { scene, k, clips };
}
function prep(name, gltf) {
  const t = prepSkinned(gltf, RIGS[name].height, true), k = RIGS[name].glow;
  // glow: the texture shines a little by itself, so a dark figure stands out from a dark hall
  if (k) t.scene.traverse((o) => { if (o.isSkinnedMesh && !o.userData.hull && o.material.map) { o.material.emissive = new THREE.Color(0xffffff); o.material.emissiveMap = o.material.map; o.material.emissiveIntensity = k; o.material.needsUpdate = true; } });
  templates.set(name, t);
}

// `which` picks the rigs to load (the game waits only for the cellar's, the rest stream in behind).
export function loadRigs(base = 'assets/models/', which = () => true) {
  return Promise.all(Object.keys(RIGS).filter((n) => !RIGS[n].lazy && which(n)).map((n) => loadRig(n, base)));
}
const loading = new Map();
export function loadRig(n, base = 'assets/models/') {
  if (!loading.has(n)) {
    loading.set(n, fetch(`${base}${n}.json`).then((r) => r.json())
      .then((j) => parseGlb(new GLTFLoader(), Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)).buffer, true))
      .then((g) => lodReady.then(() => prep(n, g)))
      .catch((e) => { loading.delete(n); console.warn(`rig ${n} not loaded:`, e); }));
  }
  return loading.get(n);
}

const orbGeo = new THREE.SphereGeometry(1, 16, 12);
const haloGeo = new THREE.TorusGeometry(1, 0.09, 8, 32);
const orbMats = new Map();
const orbMat = (c, halo = false) => {
  const k = `${c}|${halo}`;
  if (!orbMats.has(k)) orbMats.set(k, new THREE.MeshBasicMaterial(halo
    ? { color: c, transparent: true, opacity: 0.28, blending: THREE.AdditiveBlending, depthWrite: false }
    : { color: new THREE.Color(c).lerp(new THREE.Color(0xffffff), 0.45) }));
  return orbMats.get(k);
};
const tintCache = new Map();
// Same shape as makeEnemyModel()'s result, plus `rig`. `tint` (e.g. the keybearer's gold) recolours.
export function makeRiggedModel(name, tint = null) {
  const t = templates.get(name), cfg = RIGS[name];
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const inst = SkeletonUtils.clone(t.scene);
  inst.scale.setScalar(t.k);
  body.add(inst);
  let head = null, orbBone = null;
  inst.traverse((o) => {
    if (o.isBone && cfg.headBone.test(o.name)) head = o;
    if (o.isBone && cfg.orb?.bone.test(o.name)) orbBone = o;
    if (tint != null && o.isSkinnedMesh && !o.userData.hull) {
      const key = `${o.material.uuid}|${tint}`;
      if (!tintCache.has(key)) {
        const m = o.material.clone();
        m.color = new THREE.Color(tint).lerp(new THREE.Color(0xffffff), 0.35);
        m.emissive = new THREE.Color(tint); m.emissiveIntensity = 0.12;
        tintCache.set(key, m);
      }
      o.material = tintCache.get(key);
    }
  });
  if (orbBone) { // in bone space (metres of the rig; the instance scale applies on top)
    const o = cfg.orb, orb = new THREE.Mesh(orbGeo, orbMat(o.color));
    orb.position.set(...o.at); orb.scale.setScalar(o.r);
    const glow = new THREE.Mesh(orbGeo, orbMat(o.color, true)); glow.scale.setScalar(1.8); orb.add(glow);
    orbBone.add(orb);
  }
  if (cfg.halo && head) { // a flat glowing ring in head-bone space (bone y = up the neck)
    const o = cfg.halo, ring = new THREE.Mesh(haloGeo, orbMat(o.color));
    ring.position.set(...o.at); ring.scale.setScalar(o.r); ring.rotation.x = Math.PI / 2;
    const glow = new THREE.Mesh(haloGeo, orbMat(o.color, true)); glow.scale.set(1.15, 1.15, 3); ring.add(glow);
    head.add(ring);
  }
  const mixer = new THREE.AnimationMixer(inst);
  const actions = {};
  for (const [n, clip] of Object.entries(t.clips)) {
    const a = mixer.clipAction(clip);
    if (n !== 'idle' && n !== 'walk') { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[n] = a;
  }
  const rig = { name, cfg, mixer, actions, cur: null, head, lastX: null, lastZ: null, spd: 0, hitT: 0, flash: 0, atk: null };
  play(rig, 'idle', 0);
  actions.idle.time = Math.random() * actions.idle.getClip().duration; // don't breathe in lockstep
  return { group: g, body, weapon: null, rig };
}

export function play(rig, name, fade = FADE, timeScale = 1) {
  const a = rig.actions[name];
  if (!a) return null;
  a.timeScale = timeScale;
  if (rig.cur === name) return a;
  const prev = rig.actions[rig.cur];
  a.reset().play();
  if (prev && fade > 0) a.crossFadeFrom(prev, fade, false);
  else if (prev) prev.stop();
  rig.cur = name;
  return a;
}

// Guardian crown on the head bone (so it rides the animation). Returns false without a head bone.
export function crownRigged(model, crown) {
  const r = model.rig;
  if (!r?.head) return false;
  const [x, y, z, s] = r.cfg.crown;
  crown.position.set(x, y, z); crown.scale.setScalar(s); // bone space already carries the model scale
  r.head.add(crown);
  return true;
}

// Per frame, after the AI moved the enemy. Picks the clip from the enemy's state.
export function updateRig(e, dt) {
  const m = e.model, r = m.rig;
  // the procedural models lean and hop via `body`; the clips do that here
  m.body.rotation.set(0, 0, 0);
  if (!(e.alertT > 0) && !r.cfg.float) m.body.position.y = 0; // floaters keep the AI's hover bob
  const moved = r.lastX == null ? 0 : Math.hypot(e.pos.x - r.lastX, e.pos.z - r.lastZ);
  r.lastX = e.pos.x; r.lastZ = e.pos.z;
  r.spd += ((dt > 0 ? moved / dt : 0) - r.spd) * Math.min(1, dt * 10);
  // a fresh hit: flinch (unless mid-swing, the blow comes anyway)
  if (e.flash > r.flash + 0.01 && e.state !== 'windup' && e.state !== 'recover') r.hitT = r.actions.hit.getClip().duration;
  r.flash = e.flash;
  if (e.state === 'windup' && e.active) {
    if (r.atk !== 'windup') { r.atk = 'windup'; const a = play(r, 'attack', 0.08, r.cfg.hitAt / Math.max(0.1, e.windupLen ?? e.def.windup)); a.reset(); }
  } else if (e.state === 'recover' && e.active) {
    if (r.atk !== 'recover') {
      r.atk = 'recover';
      const a = r.actions.attack, rest = a.getClip().duration - r.cfg.hitAt;
      if (r.cur === 'attack') a.timeScale = rest / 0.35; // aiStep: recover lasts 0.35 s else play(r, 'attack', 0, 1);
    }
  } else {
    r.atk = null;
    if (r.hitT > 0) { r.hitT -= dt; play(r, 'hit', 0.05); }
    else if (r.spd > 0.25) play(r, 'walk', FADE, THREE.MathUtils.clamp(r.spd / r.cfg.walkSpeed, 0.45, r.cfg.maxRate ?? 1.7));
    else play(r, 'idle', 0.25);
  }
  if (m.group._parked) { r.owed = (r.owed || 0) + dt; return; } // nobody sees it (parkfoes.js): catch up later
  r.mixer.update(dt + (r.owed || 0)); r.owed = 0;
}

// ---------------------------------------------------------------- corpses
// A rigged enemy does not pop on death: its body plays the death clip, lies a while and sinks
// into the floor. The game entity is gone at once as before (loot, room clear, XP unchanged).
const corpses = [];
export const CORPSE = { lie: 3.5, sink: 1.6 };
export function leaveCorpse(e) {
  const m = e.model, r = m.rig;
  m.group.scale.setScalar(e._bs ?? e.scale ?? 1);
  m.body.rotation.set(0, 0, 0); m.body.position.y = 0;
  m.group.traverse((o) => { if (o.isMesh && o.userData.mat) o.material = o.userData.mat; }); // un-flash
  if (e.crown) e.crown.visible = false;
  if (e.keyMesh) e.keyMesh.visible = false;
  if (e.eliteRing) e.eliteRing.visible = false;
  if (e.aura) e.aura.visible = false;
  play(r, 'death', 0.06);
  corpses.push({ g: m.group, r, t: 0 });
}
export function updateCorpses(dt) {
  for (let i = corpses.length - 1; i >= 0; i--) {
    const c = corpses[i];
    c.t += dt;
    if (!c.g.parent) { corpses.splice(i, 1); continue; } // level was torn down
    if (!c.still) { c.r.mixer.update(dt); c.still = c.r.actions.death.paused; } // the fall is over: the body lies still
    if (c.t > CORPSE.lie) c.g.position.y = -Math.min(1, (c.t - CORPSE.lie) / CORPSE.sink) * 0.7;
    if (c.t > CORPSE.lie + CORPSE.sink) { c.g.parent.remove(c.g); retire(c.g); corpses.splice(i, 1); }
  }
}
