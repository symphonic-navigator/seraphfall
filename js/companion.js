// Seraphfall — animal companions (docs/adr/0054-animal-companions.md).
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
import { walkSpeed } from './stride.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { G } from './state.js';
import { rlGiven } from './runlog.js';
import { freeAt, flowStep, findPath, roomAt } from './dungeon.js';
import { parseGlb } from './assets.js';
import { modelBytes, dropBytes } from './modelfile.js';
import { prepSkinned } from './rigged.js';
import { lodReady } from './lod.js';
import { spawnParticles } from './gfx.js';
import { sfx } from './audio.js';
import { collectPickup } from './entities.js';
import { toast } from './ui.js';
import { dustValue } from './data.js';

export const COMPANION = {
  fetchRange: 9,        // units from the hero: gems farther away are left alone
  leash: 15,            // farther than this from the hero: blink back
  stuck: 2.5,           // s without getting closer while following: blink back
  settleAfter: 1.2,     // s the hero must stand still before the pet settles beside them
  trickEvery: [3.5, 7], // s between idle tricks
  speedK: 1.18,         // follow speed vs the hero's run speed
  fetchK: 1.45,         // fetch speed vs the hero's run speed
  // in a fight the pet steps out of the way and turns see-through, so it never reads as a foe (Chris, 2026-12-20)
  shy: {
    range: 12,          // an awake foe this close to the hero means: fight
    calm: 1.5,          // s without a fight before the pet comes back to full colour
    opacity: 0.3,       // how solid it is while it keeps out of the way
    fade: 4,            // fade speed (1/s)
    back: 2.6,          // keeps this far from the hero, on the side away from the foes
  },
  // errand: items handed over in the inventory are carried to town and offered at the Altar of Sacrifice at once
  // (Chris, 2026-12-23, ADR 0099): the dust counts right away, so the hero sees in the depths when a town trip pays
  // off. Spending it (fuse, refine, gamble) still needs that trip. One button in the inventory sends everything that
  // is not an upgrade, not locked, not a gem and holds no gem. The pet is gone for `time` s.
  errand: {
    time: 60,           // s away
  },
  // secret walls (Chris, 2026-12-20): in the room in front of an unbroken crumbling wall the pet runs to it, faces
  // it and gives tongue (wolf barks, puma chirps, owl hoots), with a glint over its head
  sniff: {
    near: 7,            // or this close to the wall, also from a corridor
    time: 2.6,          // s it stands at the wall
    again: 25,          // s before it reminds you again while you're still in that room
    off: false,         // tests switch it off while they watch other things
  },
};

// Per path: model, game height, the walk clip's ground speed at timeScale 1, the base loop when settled and
// the tricks it picks from. `fly`: the owl (hover height above the floor, perched drop of the feet).
export const PETS = {
  bow: { name: 'Wolf', icon: '🐺', sniff: { clip: 'tilt', voice: 'petYip' }, file: 'companion_wolf', height: 1.0, walkSpeed: 1.79, maxRate: 3.4, r: 0.32,
    rests: ['sit', 'sit', 'lie'], tricks: ['tilt', 'wag', 'bow', 'stretch', 'howl'], voice: { howl: 'petHowl', wag: 'petYip', bow: 'petYip' } },
  sword: { name: 'Puma', icon: '🐆', sniff: { clip: 'tilt', voice: 'petChirp' }, file: 'companion_puma', height: 0.95, walkSpeed: 1.79, maxRate: 3.4, r: 0.32,
    rests: ['sit', 'lie', 'lie'], tricks: ['groom', 'stretch', 'tilt', 'groom', 'bow'], voice: { groom: 'petPurr', lie: 'petPurr', tilt: 'petChirp' } },
  magic: { name: 'Owl', icon: '🦉', sniff: { clip: 'swivel', voice: 'petHoot' }, file: 'companion_owl', height: 1.1, fly: { hover: 2.0, perchDrop: 0.15 }, r: 0.3,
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

// Loads one path's pet (packs.js); a pet whose model is missing just doesn't appear.
const pending = new Map();
export function loadCompanion(path, base = 'assets/models/') {
  const cfg = PETS[path];
  if (!pending.has(path)) pending.set(path, modelBytes(cfg.file, base)
    .then((bin) => parseGlb(new GLTFLoader(), bin))
    .then((g) => lodReady.then(() => { templates.set(path, prepSkinned(g, cfg.height)); dropBytes(cfg.file); }))
    .catch((e) => { pending.delete(path); console.warn(`companion ${cfg.file} not loaded:`, e); }));
  return pending.get(path);
}

function makePet(path) {
  const t = templates.get(path), cfg = PETS[path];
  const group = new THREE.Group();
  const inst = SkeletonUtils.clone(t.scene);
  inst.scale.setScalar(t.k);
  group.add(inst);
  // own copies of the materials (also the shared outline), so the pet can fade on its own
  const mats = [];
  inst.traverse((m) => {
    if (!m.material) return;
    m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
    for (const x of [m.material].flat()) { x.transparent = true; mats.push({ m: x, base: x.opacity ?? 1 }); }
  });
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
    mats, alpha: 1, calmT: 99, parcel: null, awayT: 0,
    sniffT: 0, sniffAt: null, sniffed: new Map(), // crack -> time of its last alert
  };
  placeNear(P, true);
  play(P, cfg.fly ? 'fly' : 'idle', 0);
  scene.add(group);
  return P;
}

// one of them outside the game: the parade of the end credits (parade.js)
export function petFigure(path) {
  const t = templates.get(path); if (!t) return null;
  const group = new THREE.Group(), inst = SkeletonUtils.clone(t.scene); inst.scale.setScalar(t.k); group.add(inst);
  const mixer = new THREE.AnimationMixer(inst), actions = {};
  for (const [n, clip] of Object.entries(t.clips)) { const a = mixer.clipAction(clip); if (!LOOPS.has(n)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } actions[n] = a; }
  return { group, mixer, actions };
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

function voice(P, clip, chance = 0.7) {
  const v = P.cfg.voice?.[clip];
  if (v && Math.random() < chance) sfx(v);
}

// HUD line top left, under the life, mana and XP bars, while the pet is away (Chris, 2026-12-20): "🐺 Wolf in town 0:42"
// over a bar that shrinks to the return. Built here, so index.html needs no markup.
let chip = null, chipTxt = '', chipW = -1;
function showChip(P) {
  if (!chip) {
    const bars = document.getElementById('bars'); if (!bars) return;
    chip = document.createElement('div'); chip.id = 'petAway';
    chip.style.cssText = 'display:none;margin-top:6px;white-space:nowrap';
    chip.innerHTML = '<span class="pt" style="font-weight:700;font-size:13px;color:#d8e8ff;text-shadow:0 0 6px #5a8cff,0 1px 2px #000"></span>'
      + '<span style="display:block;height:4px;margin-top:2px;border-radius:2px;background:#ffffff26;overflow:hidden"><span class="pb" style="display:block;height:100%;width:100%;background:linear-gradient(90deg,#6aa8ff,#bfe0ff);box-shadow:0 0 6px #6aa8ff"></span></span>';
    bars.appendChild(chip);
  }
  const away = P && P.state === 'away';
  const t = away ? Math.max(0, Math.ceil(P.awayT)) : -1;
  const txt = away ? `${P.cfg.icon} ${P.cfg.name} in town ${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}` : '';
  if (txt !== chipTxt) {
    chipTxt = txt; chip.querySelector('.pt').textContent = txt; chip.style.display = txt ? 'block' : 'none';
    chip.title = txt ? 'Your spare gear went to the Altar of Sacrifice; its dust is already yours' : '';
  }
  const w = away ? Math.round(1000 * Math.max(0, P.awayT) / COMPANION.errand.time) / 10 : -1;
  if (w !== chipW) { chipW = w; if (w >= 0) chip.querySelector('.pb').style.width = `${w}%`; }
}

// an unbroken crumbling wall of the room the hero stands in (or close by) that the pet hasn't pointed at lately
function startSniff(P) {
  if (P.state === 'away' || P.calmT < COMPANION.shy.calm) return null;
  const c = secretNear(P); if (!c) return null;
  P.sniffed.set(c, G.time);
  const [x, z] = c.tiles[(c.tiles.length / 2) | 0];
  const fx = x - c.dir[0] * 1.0, fz = z - c.dir[1] * 1.0; // the floor in front of the wall
  if (!P.cfg.fly && !findPath(P.pos.x, P.pos.z, fx, fz)) return null;
  P.state = 'sniff'; P.trick = null; P.perched = false; P.spot = null;
  return { c, x: fx, z: fz, wx: x, wz: z, there: false, n: 0 };
}
function secretNear(P) {
  const o = P.owner, cracks = G.map?.cracks;
  if (!cracks?.length || G.zone === 'town' || COMPANION.sniff.off) return null;
  const here = roomAt(o.pos.x, o.pos.z);
  for (const c of cracks) {
    if (c.broken) continue;
    const [x, z] = c.tiles[0];
    if (c.parent !== here && Math.hypot(o.pos.x - x, o.pos.z - z) > COMPANION.sniff.near) continue;
    const last = P.sniffed.get(c);
    if (last !== undefined && G.time - last < COMPANION.sniff.again) continue;
    return c;
  }
  return null;
}

function setAlpha(P, a) {
  if (a > 0.99) a = 1;
  if (a === P.alpha) return;
  P.alpha = a;
  for (const { m, base } of P.mats) { m.opacity = base * a; m.depthWrite = a > 0.99; }
}
// awake foes near the hero; returns their centre, or null when there is no fight
function threat(o) {
  let n = 0, x = 0, z = 0;
  const r = COMPANION.shy.range;
  for (const e of G.enemies) {
    if (!e.active || e.dead) continue;
    if (Math.abs(e.pos.x - o.pos.x) > r || Math.abs(e.pos.z - o.pos.z) > r || Math.hypot(e.pos.x - o.pos.x, e.pos.z - o.pos.z) > r) continue;
    n++; x += e.pos.x; z += e.pos.z;
  }
  return n ? { x: x / n, z: z / n } : null;
}
function depart(P) {
  const { n, dust } = P.parcel, home = G.zone === 'town'; // the altar is right here: no journey
  P.parcel = null; P.target = null; P.trick = null;
  if (!home) { P.state = 'away'; P.awayT = COMPANION.errand.time; }
  spawnParticles(P.pos.x, 0.6, P.pos.z, 22, [0xe8e0ff, 0x9fd0ff], { speed: 2.6, up: 2, life: 0.6, tex: 'smoke' });
  sfx(P.cfg.voice[Object.keys(P.cfg.voice)[0]] || 'confirm');
  toast(`${P.cfg.name} takes ${n} item${n > 1 ? 's' : ''} to the Altar of Sacrifice: +${dust} magic dust (✦ ${G.run.dust} in all)`, 'gold');
  P.group.visible = home;
}
function comeBack(P) {
  P.state = 'follow'; P.awayT = 0;
  placeNear(P);
  P.group.visible = true;
  voice(P, Object.keys(P.cfg.voice)[0], 1);
  toast(`${P.cfg.name} is back. You hold ✦ ${G.run.dust} magic dust`);
}

// ---- errand API for the inventory (js/inventory.js)
// what the altar gives for these items (the same price as offering them by hand)
export const offeringValue = (items) => items.reduce((s, it) => s + dustValue(it), 0);
// Whether the pet can go now: { ok, why, name }. `why` explains a no for the hint line.
export function petErrand() {
  const P = pet;
  if (!P) return { ok: false, why: null };
  const name = P.cfg.name;
  if (P.state === 'away') return { ok: false, why: `${name} is in town (${Math.ceil(P.awayT)} s)`, name };
  if (P.parcel) return { ok: false, why: `${name} is about to leave`, name };
  return { ok: true, why: null, name };
}
// Hands the items over (the caller takes them out of the bag). They become dust right here, so no save, reload or
// death in between can lose them; the pet sets off as soon as the game runs again. Returns the dust, or false.
// `force`: also while the pet is away or missing (the Archon's spoils need room, ADR 0150); then only the dust comes.
export function giveToPet(items, force = false) {
  const ok = petErrand().ok;
  if ((!ok && !force) || !items.length) return false;
  const dust = offeringValue(items);
  G.run.dust = (G.run.dust || 0) + dust;
  rlGiven(items, dust, 'pet');
  if (ok) pet.parcel = { n: items.length, dust };
  else toast(`${items.length} item${items.length > 1 ? 's' : ''} for the Altar of Sacrifice: +${dust} magic dust`, 'gold');
  return dust;
}

export function updateCompanion(dt) {
  const o = G.player;
  if (OFF || !o || !scene) { if (pet && (!o || pet.owner !== o)) removeCompanion(); return; }
  if (pet && pet.owner !== o) removeCompanion();
  if (!pet) { if (!templates.has(o.path)) return; pet = makePet(o.path); }
  const P = pet, cfg = P.cfg;
  showChip(P);
  if (P.state === 'away') {
    P.awayT -= dt;
    if (G.zone === 'town') P.awayT = 0; // the hero came to town, where the pet is: back at their side (Chris, 2026-12-28)
    if (P.awayT <= 0 && !o.dead) comeBack(P); else return;
  }
  if (P.parcel) { depart(P); return; }
  P.group.visible = !o.dead || o.deadT < 1;
  // the hero jumped (stairs, portal, new depth, resume): follow at once
  if (o.pos.distanceTo(P.lastP) > 4) placeNear(P, true);
  const heroMove = o.pos.distanceTo(P.lastP) / Math.max(dt, 1e-4);
  P.lastP.copy(o.pos);
  P.still = heroMove < 0.3 ? P.still + dt : 0;
  const run = o.stats ? walkSpeed(o) : 5.4; // keeps up with the hero's swift stride (ADR 0102)
  const dHero = Math.hypot(o.pos.x - P.pos.x, o.pos.z - P.pos.z);
  if (dHero > COMPANION.leash) placeNear(P);

  // ---- choose what to do
  const foes = threat(o);
  P.calmT = foes ? 0 : P.calmT + dt;
  const shy = P.calmT < COMPANION.shy.calm;
  const want = shy ? COMPANION.shy.opacity : 1;
  setAlpha(P, P.alpha + (want - P.alpha) * Math.min(1, dt * COMPANION.shy.fade));
  let gem = shy ? null : P.target && G.pickups.includes(P.target) ? P.target : null;
  if (!gem && !shy) { gem = findGem(P); P.fetchT = 0; }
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
  } else if (!shy && (P.sniffAt || (P.sniffAt = startSniff(P)))) {
    // ---- a secret wall: run to it, face it, give tongue
    const s = P.sniffAt;
    const ds = Math.hypot(s.x - P.pos.x, s.z - P.pos.z);
    if (ds > 0.35 && !s.there) { speed = run * COMPANION.fetchK; moved = walkTowards(P, s.x, s.z, speed, dt); }
    else {
      if (!s.there) {
        s.there = true; P.sniffT = COMPANION.sniff.time;
        if (cfg.sniff?.clip && P.actions[cfg.sniff.clip] && !cfg.fly) { P.trick = cfg.sniff.clip; play(P, cfg.sniff.clip, 0.2); }
        else if (cfg.fly) s.clipLater = true; // the owl lands first
        if (cfg.sniff?.voice) sfx(cfg.sniff.voice);
        spawnParticles(P.pos.x, 1.0 + P.y + cfg.height * 0.6, P.pos.z, 6, [0xfff2a0, 0xffffff], { tex: 'flare', speed: 0.6, up: 1.5, life: 0.7, size: 0.3 });
        if (!s.c.told) { s.c.told = true; toast(`${cfg.icon} ${cfg.name} sniffs at the wall…`); }
      }
      turnTo(P, s.wx - P.pos.x, s.wz - P.pos.z, dt, 8);
      if (s.clipLater && P.perched) { s.clipLater = false; P.trick = cfg.sniff.clip; play(P, cfg.sniff.clip, 0.2); }
      if (cfg.fly && !P.perched) { P.y += (0 - P.y) * Math.min(1, dt * 5); if (P.y < 0.05) { P.y = 0; P.perched = true; } }
      if ((P.sniffT -= dt) <= 0 || s.c.broken) { P.sniffAt = null; P.trick = null; }
    }
    if (++s.n > 600) P.sniffAt = null; // never gets there: give up
  } else if (shy) {
    // ---- a fight: keep out of the way, behind the hero on the side away from the foes
    if (P.state !== 'shy') { P.state = 'shy'; P.trick = null; P.perched = false; P.spot = null; }
    if (foes) { const ax = o.pos.x - foes.x, az = o.pos.z - foes.z, al = Math.hypot(ax, az) || 1; P.away = { x: ax / al, z: az / al }; }
    const a = P.away || { x: -Math.sin(o.face), z: -Math.cos(o.face) };
    let tx = o.pos.x + a.x * COMPANION.shy.back, tz = o.pos.z + a.z * COMPANION.shy.back;
    if (!cfg.fly && !freeAt(tx, tz, 0.25)) { const s = spotBeside(P); tx = s.x; tz = s.z; }
    const ds = Math.hypot(tx - P.pos.x, tz - P.pos.z);
    if (ds > 0.4) { speed = run * (ds > 3 ? COMPANION.fetchK : COMPANION.speedK); moved = walkTowards(P, tx, tz, speed, dt); }
    else turnTo(P, o.pos.x - P.pos.x, o.pos.z - P.pos.z, dt, 4);
    if (cfg.fly) P.y += (cfg.fly.hover + 0.8 - P.y) * Math.min(1, dt * 3); // the owl keeps high
    if (dHero < P.best - 0.2) { P.best = dHero; P.stuckT = 0; } else if (dHero > 4) P.stuckT += dt;
    if (dHero < 3) P.best = dHero;
    if (P.stuckT > COMPANION.stuck) placeNear(P);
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
    if (P.perched && (P.state === 'settle' || P.state === 'sniff')) { if (!P.trick) play(P, 'idle', 0.35); }
    else play(P, gs > 1.2 || P.y < cfg.fly.hover * 0.8 ? 'fly' : 'glide', 0.3, gs > 3 ? 1.25 : 1);
  } else if (gs > 0.3) play(P, 'walk', 0.2, THREE.MathUtils.clamp(gs / cfg.walkSpeed, 0.6, cfg.maxRate));
  else if (P.state === 'settle' || P.state === 'sniff') { if (!P.trick) play(P, P.state === 'sniff' ? 'idle' : P.rest, 0.5); }
  else play(P, 'idle', 0.3);
  P.mixer.update(dt);

  // ---- place the model
  const drop = cfg.fly && P.perched ? -cfg.fly.perchDrop * cfg.height : 0;
  P.group.position.set(P.pos.x, P.y + drop + (cfg.fly && !P.perched ? -0.35 : 0), P.pos.z);
  P.group.rotation.y = P.face;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function removeCompanion() {
  showChip(null);
  if (pet) { pet.group.parent?.remove(pet.group); pet.mixer.stopAllAction(); }
  pet = null;
}
// debug / tests
export const companionState = () => pet && { path: pet.path, state: pet.state, clip: pet.cur, trick: pet.trick, x: pet.pos.x, z: pet.pos.z, y: pet.y,
  alpha: pet.alpha, awayT: pet.awayT, parcel: pet.parcel?.n || 0, visible: pet.group.visible };
// debug / tests: forget which secret walls were pointed out
export const petForget = () => { pet?.sniffed.clear(); if (pet) pet.sniffAt = null; };
// debug: shorten the current errand
export const petHurry = (s = 1) => { if (pet?.state === 'away') pet.awayT = Math.min(pet.awayT, s); };
