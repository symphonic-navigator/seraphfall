// The Fallen Archon, horror edition: the model and its staged reveal.
// Concept: https://claude.ai/artifact/WquQoMoQnf6TZLbGX7czSM
//   The Serene Mask (porcelain mask with black tears, a halo of human fingers, closed eyes in the wings)
//   -> The Choir Within (the mask cracks, every wing eye opens, the ribcage opens like cathedral doors)
//   -> Seraphfall (wings torn off, halo shattered, it crawls on four bent-back limbs).
//
// The real model (tools/models/rigs/archon.json, seraphfall.json, archon_parts.py; ADR 0018): a rigged robed
// body for forms 1-2 and a rigged crawler for the Seraphfall, with the wings and the porcelain mask as
// separate meshes hung on bones. The animated horror details (wing eyes, choir faces, ribcage doors, finger
// halo, maw) stay procedural and ride the bones too. Until the GLBs load, the primitive model stands in.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { GEO, part, toonC, basicC, toon } from './gfx.js';
import { parseGlb } from './assets.js';
import { modelBytes, dropBytes } from './modelfile.js';
import { hasRig, makeRiggedModel, play, RIGS } from './rigged.js';

const SKIN = 0x8f8a86, ROBE = 0xe6dfd0, ICHOR = 0x5a0c14, PORCELAIN = 0xf4f0e8;

function finger(mat) {
  // two curled segments, base at the origin, pointing up (+y)
  const f = new THREE.Group();
  f.add(part(GEO.cyl, mat, 0.035, 0.22, 0.035, 0, 0.11, 0, false));
  const tip = new THREE.Group(); tip.position.y = 0.22; tip.rotation.x = 0.7; f.add(tip);
  tip.add(part(GEO.cyl, mat, 0.03, 0.18, 0.03, 0, 0.09, 0, false));
  tip.add(part(GEO.sphereLo, toonC(0x2a2224), 0.032, 0.02, 0.032, 0, 0.18, 0, false)); // dark nail
  return f;
}

// an eye: sclera, iris on a pivot that can look at a world point, and a lid that closes over it
function eye(r) {
  const g = new THREE.Group();
  const sclera = new THREE.Mesh(GEO.sphereLo, basicC(0xf2eadc)); sclera.scale.setScalar(r); g.add(sclera);
  const look = new THREE.Group(); g.add(look);
  const iris = new THREE.Mesh(GEO.sphereLo, basicC(0x3a1010)); iris.scale.set(r * 0.55, r * 0.55, r * 0.3); iris.position.z = r * 0.8; look.add(iris);
  const pupil = new THREE.Mesh(GEO.sphereLo, basicC(0x000000)); pupil.scale.set(r * 0.25, r * 0.25, r * 0.2); pupil.position.z = r * 1.0; look.add(pupil);
  const lid = new THREE.Mesh(GEO.sphereLo, toonC(SKIN)); lid.scale.setScalar(r * 1.08); g.add(lid);
  g.userData = { look, lid, r, open: 0 };
  return g;
}
function setEyeOpen(e, k) {
  const { lid, r } = e.userData; e.userData.open = k;
  // the lid slides up and thins out as the eye opens
  lid.scale.set(r * 1.08, r * 1.08 * (1 - k * 0.9), r * 1.08);
  lid.position.y = k * r * 0.95;
  lid.visible = k < 0.98;
  if (e.userData.hideShut) e.visible = k > 0.04;
}

// true once both bodies and the wings/mask are in: the rigged Archon can be built
export const archonRigReady = () => hasRig('archon') && hasRig('seraphfall') && parts.size === 2;

export function makeArchonModel() {
  if (archonRigReady()) return makeRiggedArchon();
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const skin = toonC(SKIN), robe = toonC(ROBE), stain = toonC(ICHOR), gold = toonC(0xc9a54a, 0x604010, 0.3);
  // tattered vestments, ichor soaking up from the hem
  const robeG = new THREE.Group(); body.add(robeG);
  robeG.add(part(GEO.cone, robe, 0.85, 2.1, 0.85, 0, 1.15, 0));
  robeG.add(part(GEO.cone, stain, 0.88, 0.45, 0.88, 0, 0.3, 0, false));
  const torso = new THREE.Group(); torso.position.y = 2.3; body.add(torso);
  torso.add(part(GEO.capsule, skin, 0.42, 0.55, 0.34, 0, 0, 0));
  torso.add(part(GEO.box, gold, 1.0, 0.1, 0.62, 0, -0.28, 0, false));
  // the choir inside the chest: a dark cavity full of small pale faces
  const cavity = new THREE.Group(); cavity.position.set(0, 0.02, 0.18); torso.add(cavity);
  cavity.add(part(GEO.sphere, basicC(0x120408), 0.3, 0.36, 0.16, 0, 0, 0, false));
  const faces = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.Mesh(GEO.sphereLo, basicC(0xd8d0c4)); f.scale.set(0.055, 0.07, 0.04);
    f.position.set((i % 3 - 1) * 0.13 + (Math.random() - 0.5) * 0.03, (Math.floor(i / 3) - 1) * 0.15, 0.1 + Math.random() * 0.04);
    const mouth = new THREE.Mesh(GEO.sphereLo, basicC(0x000000)); mouth.scale.set(0.5, 0.45, 0.4); mouth.position.set(0, -0.35, 0.8); f.add(mouth);
    cavity.add(f); faces.push(f);
  }
  cavity.visible = false;
  // ribcage doors, hinged at the sides of the chest
  const doors = [];
  for (const side of [-1, 1]) {
    const d = new THREE.Group(); d.position.set(side * 0.34, 0, 0.26); torso.add(d);
    for (let i = 0; i < 4; i++) d.add(part(GEO.box, toonC(0xb8b0a4), 0.34, 0.05, 0.06, -side * 0.17, 0.22 - i * 0.14, 0, false));
    d.add(part(GEO.box, skin, 0.34, 0.6, 0.05, -side * 0.17, 0, -0.03, false));
    doors.push(d);
  }
  // head and the porcelain mask (two halves so it can crack)
  const head = new THREE.Group(); head.position.y = 3.05; body.add(head);
  head.add(part(GEO.sphere, skin, 0.27, 0.32, 0.27, 0, 0, -0.03));
  const maskHalves = [];
  const porcelain = toonC(PORCELAIN, 0x202020, 0.2);
  for (const side of [-1, 1]) {
    const half = new THREE.Group(); head.add(half);
    const geo = new THREE.SphereGeometry(1, 14, 10, side < 0 ? Math.PI / 2 : -Math.PI / 2, Math.PI);
    const shell = new THREE.Mesh(geo, porcelain); shell.scale.set(0.29, 0.35, 0.29); shell.position.z = 0.04; half.add(shell);
    // eye slit and the black tear running from it
    half.add(part(GEO.box, basicC(0x000000), 0.09, 0.022, 0.02, side * 0.1, 0.05, 0.31, false));
    half.add(part(GEO.box, basicC(0x08000a), 0.022, 0.22, 0.02, side * 0.1, -0.07, 0.3, false));
    // a serene closed mouth
    half.add(part(GEO.box, basicC(0x3a3030), 0.06, 0.012, 0.02, side * 0.03, -0.15, 0.29, false));
    maskHalves.push(half);
  }
  // lipless mouth behind the mask, visible once it cracks
  const maw = part(GEO.sphereLo, basicC(0x1a0006), 0.12, 0.07, 0.05, 0, -0.14, 0.24, false); head.add(maw); maw.visible = false;
  // the halo of fingers, behind the head, facing forward
  const halo = new THREE.Group(); halo.position.set(0, 3.15, -0.3); body.add(halo);
  const haloFingers = [];
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const f = finger(skin); f.position.set(Math.sin(a) * 0.55, Math.cos(a) * 0.55, 0); f.rotation.z = -a; halo.add(f); haloFingers.push(f);
  }
  const glow = new THREE.Mesh(GEO.torus, basicC(0xffe8a0, 0.35, true)); glow.scale.setScalar(0.55); halo.add(glow);
  // wings: pale, heavy feathers with rows of human eyes, closed at first
  const wings = new THREE.Group(); wings.position.set(0, 2.55, -0.35); body.add(wings);
  const eyes = [];
  const featherA = toonC(0x5e5654), featherB = toonC(0x48403f), tipM = toonC(0x1a0c0e);
  for (const side of [-1, 1]) {
    const w = new THREE.Group(); w.rotation.y = side * 0.35; wings.add(w);
    for (let i = 0; i < 6; i++) {
      const f = part(GEO.box, i % 2 ? featherA : featherB, 0.08, 0.38, 1.8 - i * 0.2, 0, 0, 0);
      f.position.set(side * (0.6 + i * 0.32), 0.45 - i * 0.22, -0.2);
      f.rotation.set(0, side * 1.25, side * (0.45 - i * 0.16));
      w.add(f);
      const tip = part(GEO.box, tipM, 0.085, 0.2, 0.3, 0, -0.1, -(1.8 - i * 0.2) / 2 + 0.1, false); f.add(tip);
      tip.scale.set(1.05, 0.6, 0.18);
      // one or two eyes per feather, on the side facing the camera
      for (let k = 0; k < (i < 4 ? 2 : 1); k++) {
        const e = eye(0.12 - i * 0.008);
        e.position.set(side * (0.62 + i * 0.32) + side * k * 0.05, 0.5 - i * 0.22 + k * 0.12, 0.1 + k * 0.05);
        w.add(e); eyes.push(e); setEyeOpen(e, 0);
      }
    }
  }
  // the right arm, raised in blessing, with fingers far too long
  const arm = new THREE.Group(); arm.position.set(0.5, 2.45, 0.15); arm.rotation.set(-1.2, 0, -0.35); body.add(arm);
  arm.add(part(GEO.cyl, skin, 0.07, 1.1, 0.07, 0, 0.55, 0));
  for (let i = 0; i < 4; i++) { const f = finger(skin); f.position.set((i - 1.5) * 0.05, 1.1, 0); f.scale.setScalar(1.6); f.rotation.z = (i - 1.5) * 0.12; arm.add(f); }
  // crawling limbs, hidden until the Seraphfall
  const limbs = [];
  const limbGroup = new THREE.Group(); limbGroup.visible = false; g.add(limbGroup);
  for (let i = 0; i < 4; i++) {
    const side = i % 2 ? 1 : -1, front = i < 2 ? 1 : -1;
    const hip = new THREE.Group(); hip.position.set(side * 0.35, 1.1, front * 0.45); limbGroup.add(hip);
    const upper = new THREE.Group(); upper.rotation.z = side * -2.2; hip.add(upper);
    upper.add(part(GEO.cyl, skin, 0.08, 1.2, 0.08, 0, 0.6, 0));
    const knee = new THREE.Group(); knee.position.y = 1.2; knee.rotation.z = side * 2.3; upper.add(knee);
    knee.add(part(GEO.cyl, skin, 0.06, 1.35, 0.06, 0, 0.67, 0));
    for (let k = 0; k < 4; k++) { const f = finger(skin); f.position.set((k - 1.5) * 0.04, 1.35, 0); f.scale.setScalar(1.3); knee.add(f); }
    limbs.push({ hip, upper, knee, side, front, phase: i * 1.6 });
  }
  return {
    group: g, body, robe: robeG, torso, head, wings, halo, arm, eyes, doors, cavity, faces, maskHalves, maw, haloFingers, limbs, limbGroup,
    // the interface the old model offered (updateBoss rotates halo.rotation.z)
    stage: 0, crack: 0, doorOpen: 0, eyeOpen: 0,
  };
}

const tmpV = new THREE.Vector3();
// per-frame animation of the horror details. stage: 0 mask, 1 choir, 2 seraphfall
export function animateArchon(m, dt, t, target, b = null) {
  // eyes follow the player at all times
  const want = m.stage === 3 ? 0 : m.stage >= 1 ? 1 : 0.06 + Math.max(0, Math.sin(t * 0.7)) * 0.1; // a few twitch half-open in phase 1
  m.eyeOpen += (want - m.eyeOpen) * Math.min(1, dt * (m.stage >= 1 ? 8 : 2));
  if (m.wings.visible) {
    for (const e of m.eyes) {
      setEyeOpen(e, Math.min(1, m.eyeOpen * (0.7 + 0.3 * Math.sin(e.id * 3.1 + t))));
      e.userData.look.lookAt(tmpV.set(target.x, 1.2, target.z));
    }
  }
  // mask crack
  const crackW = m.crack * (m.crackW ?? 0.05);
  m.maskHalves[0].position.x = -crackW; m.maskHalves[1].position.x = crackW;
  m.maskHalves[0].rotation.z = m.crack * 0.12; m.maskHalves[1].rotation.z = -m.crack * 0.12;
  m.maw.visible = m.crack > 0.3;
  if (m.maw.visible) m.maw.scale.y = 0.07 + Math.abs(Math.sin(t * 5)) * 0.05;
  // chest doors
  const want2 = m.stage === 1 ? 1 : 0;
  m.doorOpen += (want2 - m.doorOpen) * Math.min(1, dt * 1.6);
  m.doors[0].rotation.y = -m.doorOpen * 1.9; m.doors[1].rotation.y = m.doorOpen * 1.9;
  m.cavity.visible = m.doorOpen > 0.05;
  if (m.rigged) m.doors.forEach((d) => { d.visible = m.doorOpen > 0.05; });
  if (m.cavity.visible) m.faces.forEach((f, i) => { f.children[0].scale.y = 0.3 + Math.abs(Math.sin(t * 9 + i * 1.7)) * 0.5; });
  // the halo's fingers curl and uncurl
  m.haloFingers.forEach((f, i) => { f.children[1].rotation.x = 0.5 + Math.sin(t * 3 + i) * 0.35; });
  if (m.rigged) { animateRigs(m, dt, t, b); return; }
  // crawling limbs
  if (m.limbGroup.visible) {
    for (const L of m.limbs) {
      const s = Math.sin(t * 9 + L.phase);
      L.hip.rotation.x = s * 0.45 * L.front;
      L.knee.rotation.z = L.side * (2.3 + Math.max(0, s) * 0.3);
    }
  }
}

// the Seraphfall: wings and halo come off and the body drops into the crawl
export function fallArchon(m) {
  if (m.rigged) {
    m.stage = 2; m.crack = 1;
    m.wings.visible = false; m.halo.visible = false;
    m.form1.visible = false; m.form2.visible = true;
    play(m.crawl.rig, 'idle', 0);
    return;
  }
  m.stage = 2;
  m.wings.visible = false; m.halo.visible = false; m.arm.visible = false;
  m.limbGroup.visible = true; m.robe.visible = false;
  // pitch the body forward so the torso hangs between the limbs and the head leads
  m.body.rotation.x = 1.3; m.body.position.set(0, 0.5, -1.6);
  m.crack = 1;
}
// in death the mask reforms, whole and serene
export function mendArchon(m) {
  if (m.rigged) {
    m.crack = 0; m.stage = 3;
    m.form1.visible = true; m.form2.visible = false; m.halo.visible = m.wings.visible = true;
    m.body.rotation.set(0, 0, 0); m.body.position.set(0, 0, 0);
    play(m.robe.rig, 'ascend', 0.2);
    return;
  }
  m.crack = 0; m.stage = 3;
  m.robe.visible = true; m.limbGroup.visible = false;
  m.body.rotation.x = 0.2; m.body.position.set(0, 0, 0);
}

// ---------------------------------------------------------------- the rigged model
const parts = new Map(); // 'wings' | 'mask' -> gltf scene
// Wings and mask (tools/models/archon_parts.py), GLBs like every model, loaded with depth 8 (packs.js); without them the
// primitive Archon stands in.
const pending = new Map();
export function loadArchonPart(n, base = 'assets/models/') { // 'wings' | 'mask'
  const file = `archon_${n}`;
  if (!pending.has(n)) pending.set(n, modelBytes(file, base)
    .then((bin) => parseGlb(new GLTFLoader(), bin))
    .then((gl) => {
      gl.scene.traverse((o) => { if (o.isMesh) { o.material = toon(0xffffff, { map: o.material.map || null }); o.castShadow = true; } });
      parts.set(n, gl.scene); dropBytes(file);
    })
    .catch((e) => { pending.delete(n); console.warn(`archon ${n} not loaded:`, e); }));
  return pending.get(n);
}

// rig metres (Blender: -Y front, Z up) -> model space of the instance (three: +Z front, Y up), times k
const rigPt = (k, x, y, z) => new THREE.Vector3(x * k, z * k, -y * k);
function boneOf(root, re) { let b = null; root.traverse((o) => { if (!b && o.isBone && re.test(o.name)) b = o; }); return b; }

function makeRiggedArchon() {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const robe = makeRiggedModel('archon'), crawl = makeRiggedModel('seraphfall');
  const k = RIGS.archon.height / 2.0; // rig files are 2.0 m tall
  const form1 = robe.group, form2 = crawl.group;
  body.add(form1, form2); form2.visible = false;
  // hang a part on a bone where it sits in the rest pose (attach keeps the world transform)
  g.updateMatrixWorld(true);
  const hang = (bone, obj, at) => {
    const holder = new THREE.Group(); holder.position.copy(at); form1.add(holder); holder.add(obj);
    g.updateMatrixWorld(true); bone.attach(obj); form1.remove(holder);
    return obj;
  };
  const chest = boneOf(form1, /spine\.?003$/), head = boneOf(form1, /spine\.?006$/);

  // wings: two pivots on the chest, with eyes where archon_parts.py found front-facing feathers
  const wings = new THREE.Group(); const eyes = [];
  const wsrc = parts.get('wings').clone(true);
  const pivots = [];
  for (const side of ['R', 'L']) { // children[0] = the character's right, as in the primitive model
    const w = wsrc.getObjectByName(`wing${side}`) || wsrc.getObjectByName(`wing.${side}`);
    if (!w) continue;
    const pivot = new THREE.Group(); pivot.position.copy(w.position).multiplyScalar(k);
    w.position.set(0, 0, 0); w.scale.multiplyScalar(k); pivot.add(w);
    w.traverse((o) => {
      if (!/^eye/.test(o.name) || o.isMesh) return;
      const e = eye(0.05); e.userData.hideShut = true; // in the wing's frame: rig metres, scaled by k with it
      o.add(e); eyes.push(e); setEyeOpen(e, 0);
    });
    pivot.userData.side = side === 'L' ? 1 : -1;
    pivots.push(pivot);
  }
  for (const p of pivots) { wings.add(p); }
  hang(chest, wings, new THREE.Vector3());

  // the mask, in two halves on the head bone; the maw shows between them when they crack apart
  const msrc = parts.get('mask').clone(true);
  const maskHalves = [];
  for (const side of ['R', 'L']) {
    const h = msrc.getObjectByName(`mask${side}`) || msrc.getObjectByName(`mask.${side}`);
    const holder = new THREE.Group(); holder.position.copy(h.position).multiplyScalar(k);
    h.position.set(0, 0, 0); h.scale.multiplyScalar(k); holder.add(h);
    maskHalves.push(hang(head, holder, new THREE.Vector3()));
  }
  const maw = part(GEO.sphereLo, basicC(0x1a0006), 0.07 * k, 0.045 * k, 0.03 * k, 0, 0, 0, false); maw.visible = false;
  hang(head, maw, rigPt(k, 0, -0.1, 1.82));

  // the finger halo behind the head
  // (the primitive model is as tall as the scaled rig, so its halo and chest parts keep their sizes)
  const halo = new THREE.Group(); halo.scale.setScalar(0.85);
  const haloFingers = [];
  const skin = toonC(SKIN);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const f = finger(skin); f.position.set(Math.sin(a) * 0.55, Math.cos(a) * 0.55, 0); f.rotation.z = -a; halo.add(f); haloFingers.push(f);
  }
  const glow = new THREE.Mesh(GEO.torus, basicC(0xffe8a0, 0.35, true)); glow.scale.setScalar(0.55); halo.add(glow);
  hang(head, halo, rigPt(k, 0, 0.2, 1.98));

  // the ribcage doors and the choir behind them, on the chest; only seen while they stand open
  const torso = new THREE.Group(); torso.scale.setScalar(0.8);
  const cavity = new THREE.Group(); cavity.position.set(0, 0.02, 0.18); torso.add(cavity);
  cavity.add(part(GEO.sphere, basicC(0x120408), 0.3, 0.36, 0.16, 0, 0, 0, false));
  const faces = [];
  for (let i = 0; i < 9; i++) {
    const f = new THREE.Mesh(GEO.sphereLo, basicC(0xd8d0c4)); f.scale.set(0.055, 0.07, 0.04);
    f.position.set((i % 3 - 1) * 0.13, (Math.floor(i / 3) - 1) * 0.15, 0.1 + (i % 2) * 0.03);
    const mouth = new THREE.Mesh(GEO.sphereLo, basicC(0x000000)); mouth.scale.set(0.5, 0.45, 0.4); mouth.position.set(0, -0.35, 0.8); f.add(mouth);
    cavity.add(f); faces.push(f);
  }
  cavity.visible = false;
  const doors = [];
  for (const side of [-1, 1]) {
    const d = new THREE.Group(); d.position.set(side * 0.34, 0, 0.26); torso.add(d);
    for (let i = 0; i < 4; i++) d.add(part(GEO.box, toonC(0xb8b0a4), 0.34, 0.05, 0.06, -side * 0.17, 0.22 - i * 0.14, 0, false));
    d.add(part(GEO.box, skin, 0.34, 0.6, 0.05, -side * 0.17, 0, -0.03, false));
    d.visible = false; doors.push(d);
  }
  hang(chest, torso, rigPt(k, 0, -0.12, 1.42));

  const none = new THREE.Group();
  return {
    rigged: true, group: g, body, robe, crawl, form1, form2, torso, head, wings, halo, arm: none, eyes, doors, cavity, faces,
    maskHalves, maw, haloFingers, limbs: [], limbGroup: none, crackW: 0.022 * k,
    stage: 0, crack: 0, doorOpen: 0, eyeOpen: 0, cue: null, cuePt: 0, cueT: 0, lastX: null, lastZ: null, spd: 0,
  };
}

// which clip each boss pattern plays (form 1: the robed body; form 2: the crawler)
const CAST = new Set(['burst', 'rain', 'lances', 'cross', 'summon']);
function animateRigs(m, dt, t, b) {
  // wings beat slowly, sweeping forward around the body
  const beat = Math.sin(t * 3);
  for (const p of m.wings.children) p.rotation.y = -p.userData.side * (0.12 + beat * 0.14);
  m.halo.rotation.z += dt * (m.stage >= 1 ? 2.6 : 1.2);
  const rig = m.stage === 2 ? m.crawl.rig : m.robe.rig;
  if (b && !b.dead) {
    // ground speed from the boss's own movement
    const moved = m.lastX == null ? 0 : Math.hypot(b.pos.x - m.lastX, b.pos.z - m.lastZ);
    m.lastX = b.pos.x; m.lastZ = b.pos.z;
    m.spd += ((dt > 0 ? moved / dt : 0) - m.spd) * Math.min(1, dt * 8);
    const P = b.ai?.pat;
    const fresh = P !== m.cue || b.ai.pt < m.cuePt; // a new pattern (the same one twice restarts its clock)
    m.cue = P; m.cuePt = b.ai?.pt ?? 0;
    if (m.stage === 2) {
      if (P === 'lunge') {
        if (fresh) { m.cueT = 0; play(rig, 'attack', 0.06, 1.4)?.reset(); }
        m.cueT += dt;
        if (m.cueT > 0.75) play(rig, m.spd > 0.4 ? 'walk' : 'idle', 0.15, Math.max(0.6, Math.min(3, m.spd / rig.cfg.walkSpeed)));
      } else {
        if (m.spd > 0.4) play(rig, 'walk', 0.15, Math.max(0.6, Math.min(3, m.spd / rig.cfg.walkSpeed)));
        else play(rig, 'idle', 0.25);
      }
    } else if (b.transT !== undefined) play(rig, 'hymn', 0.2, 2.2); // it screams with every mouth
    else if (P === 'hymn' || P === 'spiral') play(rig, 'hymn', 0.3);
    else if (CAST.has(P)) {
      if (fresh) play(rig, 'attack', 0.1)?.reset();
    } else play(rig, m.spd > 0.5 ? 'walk' : 'idle', 0.3);
  }
  rig.mixer.update(dt);
}
