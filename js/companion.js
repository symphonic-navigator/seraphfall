// Seraphfall — animal companions (docs/adr/0045-animal-companions.md).
//
// Every hero has a pet that follows them through the depths and the town: the Hunter a grey wolf, the Blade
// a puma, the Mystic a small arcane owl. A pet never fights and nothing fights it. Its one job: it fetches
// gems. When a gem lies on the floor near the hero, the pet runs (or swoops) over it and the gem goes
// straight into the hero's pouch, as if the hero had walked over it. Gear stays where it fell.
// When the hero stands still for a moment, the pet settles next to them and does endearing things: the wolf
// sits, wags, tilts its head, bows to play, stretches or howls; the puma sits, grooms a paw, stretches and
// lies down; the owl lands, turns its head almost all the way round, tilts it, preens and ruffles its
// feathers. The clips are baked in Blender (tools/models/anims_quadruped.py companion clips, anims_bird.py).
//
// Walkers move straight when the way is free and otherwise down the BFS flow field towards the hero
// (G.flow, recomputed by the game every 0.25 s); the owl flies over everything. A pet that falls far
// behind (stairs, portal, a long dodge chain) blinks back to the hero's side in a puff.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from './state.js';
import { freeAt, flowStep, findPath } from './dungeon.js';
import { parseGlb } from './assets.js';
import { prepSkinned } from './rigged.js';
import { spawnParticles } from './gfx.js';
import { sfx } from './audio.js';
import { collectPickup } from './entities.js';

export const COMPANION = {
  fetchRange: 9,        // units from the hero: gems farther away are left alone
  leash: 15,            // farther than this from the hero: blink back
  stuck: 2.5,           // s without getting closer while following: blink back
  settleAfter: 1.2,     // s the hero must stand still before the pet settles beside them
  trickEvery: [3.5, 7], // s between idle tricks
  speedK: 1.18,         // follow speed vs the hero's run speed
  fetchK: 1.45,         // fetch speed vs the hero's run speed
};

// Per path: model, game height, the walk clip's ground speed at timeScale 1, the base loop when settled and
// the tricks it picks from. `fly`: the owl (hover height above the floor, perched drop of the feet).
export const PETS = {
  bow: { name: 'Wolf', file: 'companion_wolf', height: 1.0, walkSpeed: 1.79, maxRate: 3.4, r: 0.32,
    rests: ['sit', 'sit', 'lie'], tricks: ['tilt', 'wag', 'bow', 'stretch', 'howl'], voice: { howl: 'petHowl', wag: 'petYip', bow: 'petYip' } },
  sword: { name: 'Puma', file: 'companion_puma', height: 0.95, walkSpeed: 1.79, maxRate: 3.4, r: 0.32,
    rests: ['sit', 'lie', 'lie'], tricks: ['groom', 'stretch', 'tilt', 'groom', 'bow'], voice: { groom: 'petPurr', lie: 'petPurr', tilt: 'petChirp' } },
  magic: { name: 'Owl', file: 'companion_owl', height: 1.1, fly: { hover: 2.0, perchDrop: 0.15 }, r: 0.3,
    rests: ['idle'], tricks: ['swivel', 'tilt', 'preen', 'ruffle', 'hop', 'swivel'], voice: { swivel: 'petHoot', ruffle: 'petHoot' } },
};
// clips that start from sitting go back to sitting when they end; the others go back to the rest loop
const FROM_SIT = new Set(['howl', 'groom']);
const LOOPS = new Set(['idle', 'walk', 'sit', 'lie', 'wag', 'fly', 'glide']);

const OFF = new URLSearchParams(location.search).get('pet') === 'off';
const templates = new Map();
let scene = null;
let pet = null;

export function initCompanions(sc) { scene = sc; }

// Loads the three pets in the background; a pet whose model is missing just doesn't appear.
export function loadCompanions(base = 'assets/models/') {
  const loader = new GLTFLoader();
  return Promise.all(Object.entries(PETS).map(([path, cfg]) => fetch(`${base}${cfg.file}.json`)
    .then((r) => r.json())
    .then((j) => parseGlb(loader, Uint8Array.from(atob(j.data), (c) => c.charCodeAt(0)).buffer, true))
    .then((g) => { templates.set(path, prepSkinned(g, cfg.height)); })
    .catch((e) => console.warn(`companion ${cfg.file} not loaded:`, e))));
}

function makePet(path) {
  const t = templates.get(path), cfg = PETS[path];
  const group = new THREE.Group();
  const inst = SkeletonUtils.clone(t.scene);
  inst.scale.setScalar(t.k);
  group.add(inst);
  const mixer = new THREE.AnimationMixer(inst);
  const actions = {};
  for (const [n, clip] of Object.entries(t.clips)) {
    const a = mixer.clipAction(clip);
    if (!LOOPS.has(n)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; }
    actions[n] = a;
  }
  const p = G.player;
  const P = {
    path, cfg, group, inst, mixer, actions, cur: null, k: t.k, owner: p,
    pos: new THREE.Vector3(p.pos.x, 0, p.pos.z), face: p.face, y: cfg.fly ? cfg.fly.hover : 0,
    state: 'follow', still: 0, trickT: 2, rest: cfg.rests[0], target: null, stuckT: 0, best: 1e9,
    lastP: p.pos.clone(), trick: null, side: Math.random() < 0.5 ? 1 : -1, perched: false,
    skip: new WeakSet(), route: null, fetchT: 0,
  };
  placeNear(P, true);
  play(P, cfg.fly ? 'fly' : 'idle', 0);
  scene.add(group);
  return P;
}

function play(P, name, fade = 0.25, timeScale = 1) {
  const a = P.actions[name];
  if (!a) return null;
  a.timeScale = timeScale;
  if (P.cur === name) return a;
  const prev = P.actions[P.cur];
  a.reset().play();
  if (prev && fade > 0) a.crossFadeFrom(prev, fade, false); else if (prev) prev.stop();
  P.cur = name;
  return a;
}

// a free spot beside and a little behind the hero (owl: anywhere, it flies)
function spotBeside(P, back = 1.3, side = 1.1) {
  const o = P.owner, f = o.face;
  const fx = Math.sin(f), fz = Math.cos(f);
  for (const s of [P.side, -P.side]) {
    for (const k of [1, 0.6, 0.3]) {
      const x = o.pos.x - fx * back * k + fz * side * s * k, z = o.pos.z - fz * back * k - fx * side * s * k;
      if (P.cfg.fly || freeAt(x, z, 0.25)) { P.side = s; return { x, z }; }
    }
  }
  return { x: o.pos.x, z: o.pos.z };
}

function placeNear(P, quiet = false) {
  const s = spotBeside(P);
  P.pos.set(s.x, 0, s.z); P.stuckT = 0; P.best = 1e9;
  if (P.cfg.fly) { P.y = P.cfg.fly.hover; P.perched = false; }
  if (!quiet) spawnParticles(P.pos.x, 0.6, P.pos.z, 14, 0xe8e0ff, { speed: 2.4, life: 0.45, tex: 'smoke' });
}

// a gem worth fetching: on the floor, settled, not just dropped by the hero, close to the hero
function findGem(P) {
  const o = P.owner;
  let best = null, bd = COMPANION.fetchRange * COMPANION.fetchRange;
  for (const pk of G.pickups) {
    if (pk.kind !== 'item' || pk.item?.kind !== 'gem' || !pk.landed || pk.armed === false || pk.t < 0.6 || P.skip.has(pk)) continue;
    const gx = pk.mesh.position.x, gz = pk.mesh.position.z;
    const d = (gx - o.pos.x) ** 2 + (gz - o.pos.z) ** 2;
    if (d < bd) { bd = d; best = pk; }
  }
  if (best && !P.cfg.fly) { // walkers need a short way round the walls to it
    const path = findPath(P.pos.x, P.pos.z, best.mesh.position.x, best.mesh.position.z);
    if (!path || path.length > 18) { P.skip.add(best); return null; }
    P.route = path;
  }
  return best;
}
const clearLine = (x0, z0, x1, z1) => {
  const d = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(d / 0.4);
  for (let i = 1; i <= n; i++) if (!freeAt(x0 + (x1 - x0) * i / n, z0 + (z1 - z0) * i / n, 0.22)) return false;
  return true;
};

// one step towards (tx, tz): straight when free, else down the flow field (it leads to the hero)
function walkTowards(P, tx, tz, speed, dt) {
  const dx = tx - P.pos.x, dz = tz - P.pos.z, d = Math.hypot(dx, dz);
  if (d < 1e-3) return 0;
  const st = Math.min(d, speed * dt);
  let mx = dx / d, mz = dz / d;
  if (!P.cfg.fly) {
    const r = 0.22;
    const ahead = Math.min(d, 0.9);
    if (!freeAt(P.pos.x + mx * ahead, P.pos.z + mz * ahead, r)) {
      const fs = flowStep(P.pos.x, P.pos.z);
      if (fs) { const fx = fs[0] - P.pos.x, fz = fs[1] - P.pos.z, fl = Math.hypot(fx, fz) || 1; mx = fx / fl; mz = fz / fl; }
    }
    const nx = P.pos.x + mx * st, nz = P.pos.z + mz * st;
    if (freeAt(nx, P.pos.z, r)) P.pos.x = nx;
    if (freeAt(P.pos.x, nz, r)) P.pos.z = nz;
  } else {
    P.pos.x += mx * st; P.pos.z += mz * st;
  }
  turnTo(P, mx, mz, dt, 12);
  return st;
}
function turnTo(P, x, z, dt, rate) {
  const want = Math.atan2(x, z);
  let a = want - P.face;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  P.face += a * Math.min(1, dt * rate);
}

function voice(P, clip) {
  const v = P.cfg.voice?.[clip];
  if (v && Math.random() < 0.7) sfx(v);
}

export function updateCompanion(dt) {
  const o = G.player;
  if (OFF || !o || !scene) { if (pet && (!o || pet.owner !== o)) removeCompanion(); return; }
  if (pet && pet.owner !== o) removeCompanion();
  if (!pet) { if (!templates.has(o.path)) return; pet = makePet(o.path); }
  const P = pet, cfg = P.cfg;
  P.group.visible = !o.dead || o.deadT < 1;
  // the hero jumped (stairs, portal, new depth, resume): follow at once
  if (o.pos.distanceTo(P.lastP) > 4) placeNear(P, true);
  const heroMove = o.pos.distanceTo(P.lastP) / Math.max(dt, 1e-4);
  P.lastP.copy(o.pos);
  P.still = heroMove < 0.3 ? P.still + dt : 0;
  const run = (o.stats?.speed ?? 5.4);
  const dHero = Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z);
  if (dHero > COMPANION.leash) placeNear(P);

  // ---- choose what to do
  let gem = P.target && G.pickups.includes(P.target) ? P.target : null;
  if (!gem) { gem = findGem(P); P.fetchT = 0; }
  P.target = gem;
  if (gem && (P.fetchT += dt) > 7) { P.skip.add(gem); P.target = gem = null; } // can't get to it: leave it
  let moved = 0, speed = 0;
  if (gem) {
    if (P.state !== 'fetch') { P.state = 'fetch'; P.trick = null; P.perched = false; }
    const gx = gem.mesh.position.x, gz = gem.mesh.position.z;
    speed = run * COMPANION.fetchK;
    let tx = gx, tz = gz;
    if (!cfg.fly && P.route?.length && !clearLine(P.pos.x, P.pos.z, gx, gz)) { // round the corner along the path
      while (P.route.length > 1 && Math.hypot(P.route[0][0] - P.pos.x, P.route[0][1] - P.pos.z) < 0.6) P.route.shift();
      [tx, tz] = P.route[0];
    }
    moved = walkTowards(P, tx, tz, speed, dt);
    const dg = Math.hypot(gx - P.pos.x, gz - P.pos.z);
    if (cfg.fly) P.y += ((dg < 2.5 ? 0.45 : cfg.fly.hover * 0.7) - P.y) * Math.min(1, dt * 5); // swoop down on it
    if (dg < 0.55 + cfg.r) {
      collectPickup(gem); P.target = null;
      spawnParticles(P.pos.x, 0.7, P.pos.z, 10, 0xfff2c0, { speed: 1.6, life: 0.4, tex: 'flare' });
      voice(P, Object.keys(cfg.voice)[0]);
    }
  } else if (P.still > COMPANION.settleAfter && dHero < 3.2) {
    // ---- settled beside the resting hero: face them, do tricks
    if (P.state !== 'settle') { P.state = 'settle'; P.trickT = 1.2; P.trick = null; P.rest = cfg.rests[(Math.random() * cfg.rests.length) | 0]; }
    const s = P.spot || (P.spot = spotBeside(P, 0.2, 1.35));
    const ds = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
    if (ds > 0.25) { speed = run * 0.5; moved = walkTowards(P, s.x, s.z, speed, dt); }
    else {
      turnTo(P, o.pos.x - P.pos.x, o.pos.z - P.pos.z, dt, 3);
      if (cfg.fly && !P.perched) { P.y += (0 - P.y) * Math.min(1, dt * 4); if (P.y < 0.05) { P.y = 0; P.perched = true; } }
      P.trickT -= dt;
      if (P.trick) {
        const a = P.actions[P.trick];
        if (!a || !a.isRunning()) { P.trick = null; P.trickT = rand(...COMPANION.trickEvery); }
      } else if (P.trickT <= 0 && (!cfg.fly || P.perched)) {
        const t = cfg.tricks[(Math.random() * cfg.tricks.length) | 0];
        if (t === 'lie' || cfg.rests.includes(t)) P.rest = t;
        else if (P.actions[t]) { P.trick = t; play(P, t, FROM_SIT.has(t) && P.rest === 'sit' ? 0.2 : 0.4); voice(P, t); }
        P.trickT = rand(...COMPANION.trickEvery);
        if (Math.random() < 0.3) P.rest = cfg.rests[(Math.random() * cfg.rests.length) | 0];
      }
    }
  } else {
    // ---- follow: keep to a spot beside and behind the hero, hurry when far
    if (P.state !== 'follow') { P.state = 'follow'; P.trick = null; P.perched = false; }
    P.spot = null;
    const s = spotBeside(P);
    const ds = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
    if (ds > 0.4) {
      speed = run * (ds > 4 ? COMPANION.fetchK : ds > 1.5 ? COMPANION.speedK : 0.8);
      moved = walkTowards(P, s.x, s.z, speed, dt);
    } else turnTo(P, Math.sin(o.face), Math.cos(o.face), dt, 4);
    if (cfg.fly) P.y += (cfg.fly.hover + 0.12 * Math.sin(G.time * 2.2) - P.y) * Math.min(1, dt * 3);
    // stuck behind something it can't path round: blink back after a while
    if (dHero < P.best - 0.2) { P.best = dHero; P.stuckT = 0; } else if (dHero > 3) P.stuckT += dt;
    if (dHero < 2) P.best = dHero;
    if (P.stuckT > COMPANION.stuck) placeNear(P);
  }

  // ---- clip
  const gs = moved / Math.max(dt, 1e-4);
  if (cfg.fly) {
    if (P.perched && P.state === 'settle') { if (!P.trick) play(P, 'idle', 0.35); }
    else play(P, gs > 1.2 || P.y < cfg.fly.hover * 0.8 ? 'fly' : 'glide', 0.3, gs > 3 ? 1.25 : 1);
  } else if (gs > 0.3) play(P, 'walk', 0.2, THREE.MathUtils.clamp(gs / cfg.walkSpeed, 0.6, cfg.maxRate));
  else if (P.state === 'settle') { if (!P.trick) play(P, P.rest, 0.5); }
  else play(P, 'idle', 0.3);
  P.mixer.update(dt);

  // ---- place the model
  const drop = cfg.fly && P.perched ? -cfg.fly.perchDrop * cfg.height : 0;
  P.group.position.set(P.pos.x, P.y + drop + (cfg.fly && !P.perched ? -0.35 : 0), P.pos.z);
  P.group.rotation.y = P.face;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function removeCompanion() {
  if (pet) { pet.group.parent?.remove(pet.group); pet.mixer.stopAllAction(); }
  pet = null;
}
// debug / tests
export const companionState = () => pet && { path: pet.path, state: pet.state, clip: pet.cur, trick: pet.trick, x: pet.pos.x, z: pet.pos.z, y: pet.y };
