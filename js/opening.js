// The Archon's opening (docs/adr/0120-archon-opening.md, staged with Chris 2026-12-25).
// The hero steps into the sanctum and loses control for about twenty seconds:
//   dark     the music dies, the screen goes black, a heart beats. A voice whispers one line and the line stands in the
//            middle of the dark like a quotation, under a few cold stars that are none (watchers.js). The heart races and
//            stops. Silence.
//   light    the sky turns radiant, heaven falls apart from its far edge inwards until only the sanctum is left, and the
//            camera goes once around it on its way back to the play view. Then the fight begins (entities.js updateBoss).
// The first time it plays in full; from then on one press skips it. Skipped or not, the fight starts in the same place:
// `settle` is the only way out. The loot of the other halls comes to the hero first, and nobody can be hurt (damagePlayer
// only works in mode 'play'). Everything runs on one clock, S.t, so every value below is a second of the scene.
import * as THREE from 'three';
import { G } from './state.js';
import { W, H, T, freeAt, computeFlow } from './dungeon.js';
import { PLAYER, gearCount } from './data.js';
import { In } from './input.js';
import { sfx, setTrack, playScene } from './audio.js';
import { barkScene } from './barks.js';
import { spawnParticles, clearTelegraphs } from './gfx.js';
import { animateArchon } from './archon.js';
import { updateHeroRig } from './heroes.js';
import { updateRig } from './rigged.js';
import { updateCompanion } from './companion.js';
import { collectPickup } from './entities.js';
import { dropPlate } from './elites.js';
import { retire } from './gpufree.js';
import { drawWatchers } from './watchers.js';
import { quoteOf, setNum as set } from './quote.js';
import { toast, glyph, updateMinimap } from './ui.js';

export const OPENING = {
  walk: 0.9,                      // the hero's last steps into the sanctum
  loot: [0.15, 1.5],              // the loot of the other halls is in the air
  dim: [0.3, 2.4],                // the picture goes dark
  voice: 2.5,                     // the whisper starts (it is part of sfx/archonDark.mp3, as are the heartbeats)
  shine: [9, 1.45],               // the light runs over the quotation: start, length
  textOut: [10.5, 0.8],
  light: 12,                      // the sky opens; everything below counts from here
  out: [0.15, 2.7], in: [4.7, 8.5], turn: [0.5, 8.5], // the camera: back, in again, once around
  zoom: 0.27, darkZoom: 1.1,      // how far out, and the slow push in during the dark
  fall: [1.1, 4.3], fallT: 2.4,   // the farthest hall breaks off, the nearest; how long one falls
  rubble: 0.7,                    // sfx/heavenFall.mp3: loud while the halls go, low again before the hero speaks
  rings: [3.2, 4.8],              // the golden machinery and the drifting rocks follow
  hero: 4.6,                      // the hero says his line to him (barks.js); a long one ends in the fight
  end: 8.6,
  radiant: 0.86,                  // what stays of the radiance for the fight (the full light is 1)
  skipAfter: 0.8,                 // a button mashed on the way in doesn't skip it by accident
};
// the line, with the second of the voice at which each word begins
export const QUOTE = [['“It', 0.24], ['is', 0.48], ['older', 0.88], ['than', 2.24], ['you', 2.48], ['can', 2.72], ['even', 3.2], ['imagine,', 3.76], ['mortal.”', 5.84]];

const KEY = 'seraphfall.archonOpening';
export const openingSeen = () => { try { return localStorage.getItem(KEY) === '1'; } catch { return false; } };
const setSeen = () => { try { localStorage.setItem(KEY, '1'); } catch { /* private mode */ } };
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('opening') === 'off'; // tests

const cl = (v) => Math.max(0, Math.min(1, v));
const sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
const smr = (v) => { v = cl(v); return v * v * v * (v * (v * 6 - 15) + 10); };
const span = (t, [a, b]) => (t - a) / (b - a);
const $ = (id) => document.getElementById(id);
let S = null;
export const openingRuns = () => !!S;

// ---------------------------------------------------------------- start
/** Called by updateBoss the moment the hero stands in the sanctum. Returns false when there is nothing to stage. */
export function startOpening(b) {
  if (OFF || G.lab || S || !G.levelGroup) return false;
  const p = G.player, map = G.map, r = map.rooms[b.room]; if (!r || p.dead) return false;
  G.mode = 'opening'; G.bigmap = false; G.shake = 0; G.hitstop = 0;
  const to = standAt(r, p, b);
  S = {
    b, r, t: 0, seen: openingSeen(), from: { x: p.pos.x, z: p.pos.z }, to, cx: r.cx - 0.5, cz: r.cy - 0.5,
    loot: [], got: 0, legendary: 0, kept: 0, parts: null, lit: false, hemi: G.hemi.intensity, sun: G.sun.intensity,
    fog: [G.scene.fog.near, G.scene.fog.far],
  };
  p.dodgeT = 0; p.atkT = 0; p.kbx = p.kbz = 0; p.blocking = false; p.model.group.visible = true;
  for (const pr of G.projs) pr.life = 0; // nothing hangs in the air while the scene holds the fight
  for (const pr of G.projs) if (pr.mesh) pr.mesh.visible = false;
  clearTelegraphs();
  gatherLoot();
  buildOverlay();
  document.body.classList.add('opening');
  setTrack(null);
  S.stopSound = playScene('archonDark');
  return true;
}
// where the hero comes to rest: well inside, so the hall can close behind him, on free floor, not on top of the Archon
function standAt(r, p, b) {
  const x0 = Math.min(r.x + r.w - 3, Math.max(r.x + 2, p.pos.x)), z0 = Math.min(r.y + r.h - 3, Math.max(r.y + 2, p.pos.z));
  let best = null;
  for (let y = r.y + 1; y < r.y + r.h - 1; y++) for (let x = r.x + 1; x < r.x + r.w - 1; x++) {
    if (!freeAt(x, y, p.r + 0.1) || Math.hypot(x - b.pos.x, y - b.pos.z) < 3) continue;
    const d = Math.hypot(x - x0, y - z0); if (!best || d < best.d) best = { x, z: y, d };
  }
  return freeAt(x0, z0, p.r + 0.1) && Math.hypot(x0 - b.pos.x, z0 - b.pos.z) >= 3 ? { x: x0, z: z0 } : best || { x: p.pos.x, z: p.pos.z };
}
const inSanctum = (x, z) => G.map.roomId[Math.round(z) * W + Math.round(x)] === S.b.room;

// ---------------------------------------------------------------- the loot of the other halls
function gatherLoot() {
  const p = G.player, out = G.pickups.filter((pk) => !inSanctum(pk.x, pk.z) && !pk.discarded); // what the hero threw away stays behind
  let free = PLAYER.bagSize - gearCount(p.bag), ring = 0;
  // the best finds first, should the bag not hold them all
  out.sort((a, b) => (b.fx?.grade ?? 0) - (a.fx?.grade ?? 0));
  for (const pk of out) {
    const bag = pk.kind === 'item' && (pk.item.kind === 'gem' || free-- > 0);
    const a = ring * 2.4, d = 1.9 + 0.25 * Math.sqrt(ring); if (!bag) ring++;
    let x = S.to.x + Math.sin(a) * d, z = S.to.z + Math.cos(a) * d;
    if (!inSanctum(x, z) || !freeAt(x, z, 0.2)) { x = S.to.x; z = S.to.z; }
    S.loot.push({ pk, bag, x, z, x0: pk.mesh.position.x, y0: pk.mesh.position.y, z0: pk.mesh.position.z, k: (S.loot.length % 7) * 0.045 });
  }
}
function flyLoot(all) {
  const p = G.player;
  for (let i = S.loot.length - 1; i >= 0; i--) {
    const q = S.loot[i], pk = q.pk, k = all ? 1 : cl(span(S.t - q.k, OPENING.loot)), e = k * k * (3 - 2 * k), m = pk.mesh;
    const x = q.bag ? p.pos.x : q.x, z = q.bag ? p.pos.z : q.z;
    m.position.set(q.x0 + (x - q.x0) * e, q.y0 + (0.9 - q.y0) * e + Math.sin(e * Math.PI) * 3, q.z0 + (z - q.z0) * e);
    m.rotation.y += 0.25;
    if (k < 1) continue;
    S.loot.splice(i, 1);
    if (q.bag) { S.got++; if (pk.item.gem2) S.legendary++; collectPickup(pk, true); if (!all) sfx('pickItem'); } else {
      if (pk.kind === 'item') S.kept++;
      pk.x = x; pk.z = z; pk.landed = pk.bounced = true; pk.h = 0; pk.t0 = pk.t; m.position.set(x, pk.y0, z);
    }
  }
}

// ---------------------------------------------------------------- heaven falls apart
// Everything in the level's group belongs to a hall: whatever lies in one falls with it, the bridges go out tile by tile.
// Instanced meshes are moved instance by instance, everything else as an object; the sanctum's own things stay.
const _m = new THREE.Matrix4(), _r = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _box = new THREE.Box3();
function dismantle() {
  const map = G.map, rooms = map.rooms, far = (x, z) => Math.hypot(x - S.cx, z - S.cz);
  let max = 1; for (const r of rooms) max = Math.max(max, far(r.cx, r.cy));
  const when = (x, z) => OPENING.fall[0] + (OPENING.fall[1] - OPENING.fall[0]) * (1 - cl(far(x, z) / max));
  const block = (x, z, at, light = false) => { const a = Math.random() * 6.28; return { x, z, at, light, ax: new THREE.Vector3(Math.cos(a), 0, Math.sin(a)), tilt: 0.12 + Math.random() * 0.2, m: new THREE.Matrix4(), q: new THREE.Quaternion(), y: 0, s: 1, on: false, gone: false }; };
  const halls = rooms.map((r) => (r.id === S.b.room ? null : block(r.cx - 0.5, r.cy - 0.5, when(r.cx, r.cy))));
  const tiles = new Map(); // the bridges: one block per tile
  const roomOf = (x, z) => { const X = Math.round(x), Z = Math.round(z); return X < 0 || Z < 0 || X >= W || Z >= H ? -1 : map.roomId[Z * W + X]; };
  const bridge = (x, z) => { const k = Math.round(z) * W + Math.round(x); if (!tiles.has(k)) tiles.set(k, block(Math.round(x), Math.round(z), when(x, z) - 0.25, true)); return tiles.get(k); };
  const nearest = (x, z) => { // off the floor (a waterfall beside its island): the closest hall
    let best = null; for (const r of rooms) { const d = Math.hypot(Math.max(r.x - x, 0, x - r.x - r.w + 1), Math.max(r.y - z, 0, z - r.y - r.h + 1)); if (!best || d < best.d) best = { d, r }; }
    return best.r;
  };
  const keep = new Set([S.b.model?.group, G.player.model?.group, ...G.pickups.map((pk) => pk.mesh)]);
  for (const e of G.enemies) if (e.isBoss || inSanctum(e.pos.x, e.pos.z)) { keep.add(e.model.group); if (e.bar) keep.add(e.bar); }
  const P = S.parts = { blocks: [], inst: [], objs: [], sky: [] };
  for (const o of G.levelGroup.children) {
    if (keep.has(o)) continue;
    if (o.userData.sky) { if (o.userData.sky !== 'cloud' && o.userData.sky !== 'rift') P.sky.push({ o, at: OPENING.rings[0] + Math.random() * (OPENING.rings[1] - OPENING.rings[0]), y: 0 }); continue; }
    if (o.isInstancedMesh) {
      const base = o.instanceMatrix.array.slice(), who = []; let any = false;
      for (let i = 0; i < o.count; i++) {
        const x = base[i * 16 + 12], z = base[i * 16 + 14], id = roomOf(x, z);
        const w = id === S.b.room ? null : id >= 0 ? halls[id] : bridge(x, z);
        who.push(w); if (w) any = true;
      }
      if (any) { P.inst.push({ o, base, who, all: who.every(Boolean) }); o.frustumCulled = false; }
      continue;
    }
    _v.copy(o.position);
    if (_v.lengthSq() === 0) { o.updateMatrixWorld(true); _box.setFromObject(o); if (_box.isEmpty()) continue; _box.getCenter(_v); }
    const id = roomOf(_v.x, _v.z), grid = map.grid[Math.round(_v.z) * W + Math.round(_v.x)];
    let w;
    if (id >= 0) w = id === S.b.room ? null : halls[id];
    else if (grid === T.FLOOR) w = block(_v.x, _v.z, when(_v.x, _v.z)); // the gate, a chest on a bridge
    else { const r = nearest(_v.x, _v.z); w = r.id === S.b.room ? null : halls[r.id]; }
    if (w) P.objs.push({ o, w, p: o.position.clone(), q: o.quaternion.clone(), s: o.scale.clone() });
  }
  P.blocks = [...new Set([...halls.filter(Boolean), ...tiles.values(), ...P.objs.map((x) => x.w)])];
}
function collapse(t) { // t from the light on
  const P = S.parts;
  for (const w of P.blocks) {
    if (w.gone) { w.on = false; continue; }
    const f = t - w.at; w.on = f > 0; if (!w.on) continue;
    const len = w.light ? 0.7 : OPENING.fallT, k = cl(f / len);
    if (!w.heard && !w.light) { w.heard = true; G.shake = Math.max(G.shake, 0.22); dust(w); crack(t, w.at); }
    if (w.light) { w.s = 1 - sm(k); w.y = -0.6 * k * k; _q.identity(); } else {
      const g = Math.max(0, f - 0.3); // it trembles, then it goes
      w.y = -7 * g * g + (g ? 0 : Math.sin(f * 60) * 0.05);
      w.s = 1 - 0.75 * sm((k - 0.25) / 0.75);
      _q.setFromAxisAngle(w.ax, w.tilt * g * g);
    }
    w.q.copy(_q);
    if (k >= 1) { w.gone = true; w.s = 0; w.y = -500; }
    w.m.makeTranslation(w.x, w.y, w.z).multiply(_r.makeRotationFromQuaternion(w.q)).multiply(_m.makeScale(w.s, w.s, w.s)).multiply(_m.makeTranslation(-w.x, 0, -w.z));
  }
  for (const im of P.inst) {
    let moved = false; const a = im.o.instanceMatrix.array;
    im.who.forEach((w, i) => { if (!w?.on) return; moved = true; _m.fromArray(im.base, i * 16).premultiply(w.m).toArray(a, i * 16); });
    if (moved) im.o.instanceMatrix.needsUpdate = true;
  }
  for (const x of P.objs) if (x.w.on) {
    const w = x.w;
    x.o.position.copy(x.p).applyMatrix4(w.m); x.o.quaternion.copy(w.q).multiply(x.q); x.o.scale.copy(x.s).multiplyScalar(Math.max(w.s, 1e-4));
  }
  for (const s of P.sky) { const f = t - s.at; if (f > 0) { s.o.userData.sink = 5 * f * f; if (f > 3) s.o.visible = false; } }
}
// every hall cracks off with a sound of its own, louder the closer it is; the last ones stay below the hero's line
function crack(t, at) {
  if (t > OPENING.end || t < (S.nextCrack ?? 0)) return; // skipped: all of it is gone at once, without a sound
  S.nextCrack = t + 0.17; S.cracks = (S.cracks || 0) + 1;
  const near = cl(span(at, OPENING.fall));
  sfx(`heavenSlab${1 + S.cracks % 2}`, (0.5 + 0.5 * near) * (OPENING.hero - at < 1 ? 0.5 : 1));
}
function dust(w) { spawnParticles(w.x, 0.3, w.z, 18, [0xfff6da, 0xffe9b8, 0xffffff], { tex: 'smoke', speed: 5, up: 1.5, grav: 1, life: 1.2, size: 0.7, spread: 6 }); }

// ---------------------------------------------------------------- the quotation, the dark and the light over the picture
function buildOverlay() {
  const el = $('opening');
  el.querySelector('.osk').innerHTML = `${glyph('confirm')} Skip`;
  S.el = { eyes: el.querySelector('.ow'), dark: el.querySelector('.od'), flash: el.querySelector('.of'), skip: el.querySelector('.osk') };
  S.quote = quoteOf(el.querySelector('.oq'), QUOTE, { voice: OPENING.voice, shine: OPENING.shine, out: OPENING.textOut });
  overlay();
}
function overlay() {
  const t = S.t, l = t - OPENING.light, E = S.el;
  set(E.dark, 'opacity', sm(span(t, OPENING.dim)) * (1 - sm(l / 0.18)));
  drawWatchers(E.eyes, t);
  set(E.flash, 'opacity', l < 0 ? 0 : 0.95 * sm(l / 0.12) * (1 - sm((l - 0.12) / 0.9)));
  S.quote.update(t);
  set(E.skip, 'opacity', S.seen ? 0.75 * sm((t - OPENING.skipAfter) / 0.4) : 0);
}

// ---------------------------------------------------------------- every frame
/** The camera of the scene for updateVisuals: where it looks, how far around, how far out. null outside the scene. */
const view = { x: 0, z: 0, yaw: 0, zoom: 1, back: 0 };
export function openingView() {
  if (!S) return null;
  const p = G.player.pos, b = S.b.pos, t = S.t, l = t - OPENING.light, O = OPENING;
  const mid = sm(t / 2.2), hx = p.x + (b.x - p.x) * 0.5 * mid, hz = p.z + (b.z - p.z) * 0.5 * mid; // between the two
  const dz = 1 + (O.darkZoom - 1) * sm(t / O.light);
  if (l < 0) { view.x = hx; view.z = hz; view.yaw = 0; view.zoom = dz; view.back = 0; return view; }
  const o = sm(span(l, O.out)), i = smr(span(l, O.in)), wide = o * (1 - i);
  view.zoom = Math.exp(Math.log(dz) * (1 - o) + Math.log(O.zoom) * wide);
  view.yaw = G.skyTurn = Math.PI * 2 * smr(span(l, O.turn));
  // out: the sanctum and what lies around it; in: the hero, exactly as in play
  const wx = S.cx + (W0().x - S.cx) * 0.3, wz = S.cz + (W0().z - S.cz) * 0.3;
  view.x = (hx * (1 - o) + wx * o) * (1 - i) + p.x * i; view.z = (hz * (1 - o) + wz * o) * (1 - i) + p.z * i;
  view.back = 62 * cl((1 - view.zoom) / (1 - O.zoom)); // the floor of a wide picture reaches behind the play camera
  return view;
}
const mid = { x: 0, z: 0, map: null };
function W0() { // the middle of heaven
  if (mid.map !== G.map) { mid.map = G.map; const r = G.map.rooms; mid.x = r.reduce((a, q) => a + q.cx, 0) / r.length; mid.z = r.reduce((a, q) => a + q.cy, 0) / r.length; }
  return mid;
}

export function updateOpening(rawDt) {
  if (!S) { G.mode = 'play'; return; }
  const dt = Math.min(0.25, rawDt), p = G.player, b = S.b, l0 = S.t - OPENING.light;
  S.t = S.hold ?? S.t + dt;
  const t = S.t, l = t - OPENING.light;
  if (S.seen && t > OPENING.skipAfter && (In.pressed.confirm || In.pressed.back || In.pressed.pause)) { settle(true); return; }
  // the hero walks in and then stands, looking at it; the Archon breathes and watches
  const k = cl(t / OPENING.walk), d = Math.hypot(S.to.x - S.from.x, S.to.z - S.from.z);
  p.pos.x = S.from.x + (S.to.x - S.from.x) * k; p.pos.z = S.from.z + (S.to.z - S.from.z) * k;
  p.face = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
  p.model.group.position.copy(p.pos); p.model.group.rotation.y = p.face;
  if (p.model.rig) updateHeroRig(p, dt, k < 1 ? d / OPENING.walk : 0);
  b.bob += dt;
  b.model.body.position.y = 0.3 + Math.sin(b.bob * 1.5) * 0.15;
  animateArchon(b.model, dt, b.bob, p.pos, b);
  for (const e of G.enemies) if (!e.isBoss && e.model?.rig && inSanctum(e.pos.x, e.pos.z)) updateRig(e, dt);
  flyLoot(false);
  if (t > OPENING.loot[1] + 0.4) updateCompanion(Math.min(dt, 0.05));
  if (l >= 0) {
    if (!S.lit) {
      S.lit = true; if (!S.seen) setSeen();
      liftDarkness(); dismantle();
      sfx('archonCollapse'); setTrack('boss');
    }
    lights(l);
    if (l >= OPENING.rubble && !S.stopRubble) S.stopRubble = playScene('heavenFall') || (() => {});
    if (l > OPENING.fall[0] - 0.3) collapse(l);
    if (l >= OPENING.hero && !S.spoke) { S.spoke = true; barkScene('archon'); }
  }
  overlay();
  if (l0 < OPENING.end && l >= OPENING.end) settle(false);
}
// the Darkness omen must not lie on the radiance; the omens themselves end where they always do, as the fight begins (ADR 0114)
function liftDarkness() {
  if (!G.skyDim) return;
  G.skyDim = 0; S.hemi = G.biome.hemiI; S.sun = G.biome.sunI;
}
function lights(l) {
  const burst = sm(l / 0.5), rest = sm(span(l, [OPENING.end - 2.2, OPENING.end]));
  G._radiant = burst * (1 - rest) + OPENING.radiant * rest;
  G._openView = burst * (1 - rest); // the dark of unseen halls lifts (lighting.js)
  G.hemi.intensity = S.hemi * (1 + 0.5 * burst * (1 - rest)); G.sun.intensity = S.sun * (1 + 0.6 * burst * (1 - rest));
  const back = openingView().back; G.scene.fog.near = S.fog[0] + back; G.scene.fog.far = S.fog[1] + back * 2;
}

// ---------------------------------------------------------------- the end, the same whether watched or skipped
function settle(skipped) {
  const p = G.player, map = G.map, room = S.b.room;
  p.pos.x = S.to.x; p.pos.z = S.to.z; p.model.group.position.copy(p.pos);
  flyLoot(true);
  if (!S.lit) { S.lit = true; liftDarkness(); dismantle(); setTrack('boss'); }
  collapse(1e3);
  S.t = OPENING.light + OPENING.end; lights(OPENING.end);
  // what fell is gone: out of sight, without light, without foes and chests
  const P = S.parts, fell = new Set(P.objs.map((x) => x.o));
  for (const im of P.inst) { im.o.frustumCulled = true; if (im.all) im.o.visible = false; }
  for (const x of P.objs) x.o.visible = false;
  for (const s of P.sky) s.o.visible = false;
  for (const o of fell) if (o.userData.flame) o.userData.lightMul = 0;
  G.built.decor = G.built.decor.filter((o) => !(fell.has(o) && o.userData.flame));
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i]; if (e.isBoss || inSanctum(e.pos.x, e.pos.z)) continue;
    e.dead = true; G.levelGroup.remove(e.model.group); retire(e.model.group);
    if (e.bar) G.levelGroup.remove(e.bar);
    dropPlate(e); G.enemies.splice(i, 1);
    const r = map.rooms[e.room]; if (r) r.enemies = r.enemies.filter((x) => x !== e);
  }
  G.chests = G.chests.filter((c) => inSanctum(c.x, c.z));
  G.pickups = G.pickups.filter((pk) => inSanctum(pk.x, pk.z) || (G.levelGroup.remove(pk.mesh), false));
  // nothing to walk on outside: every tile beyond the sanctum closes, and the maps show only what is left
  const left = map.left = new Uint8Array(W * H);
  for (let i = 0; i < map.grid.length; i++) { if (map.roomId[i] === room) left[i] = 1; else if (map.grid[i] !== T.VOID) map.grid[i] = T.WALL; }
  computeFlow(p.pos.x, p.pos.z);
  if (skipped) { S.stopSound?.(); S.stopRubble?.(); setSeen(); if (!S.spoke) barkScene('archon', true); }
  const { got, kept, legendary } = S;
  dropOpening();
  p.iframes = Math.max(p.iframes || 0, 0.8);
  if (got) toast(`${got === 1 ? 'One find' : `${got} finds`} from the other halls came with you${legendary ? ', a legendary gem among them' : ''}`, 'gold');
  if (kept) toast(`Your bag is full: ${kept === 1 ? 'one find lies' : `${kept} finds lie`} in the sanctum`, 'warn');
  G.mode = 'play';
  updateMinimap(0, true);
}
/** Ends the scene without an outcome (the depth is torn down), or tidies up after it. */
export function dropOpening() {
  if (!S) return;
  if (G.scene?.fog) { G.scene.fog.near = S.fog[0]; G.scene.fog.far = S.fog[1]; }
  G._openView = 0; G.hemi.intensity = S.hemi; G.sun.intensity = S.sun;
  if (S.el) { drawWatchers(S.el.eyes, 1e3); for (const k of ['dark', 'flash', 'skip']) set(S.el[k], 'opacity', 0); S.quote.end(); }
  document.body.classList.remove('opening');
  if (G.mode === 'opening') G.mode = 'play';
  S = null;
}
if (typeof window !== 'undefined') window.__opening = { state: () => S && { t: S.t, lit: S.lit, seen: S.seen }, at: (t) => { if (S) S.t = t; }, hold: (t) => { if (S) S.hold = t; }, // tests: jump, or stand still at a second
   view: openingView, OPENING, end: () => S && settle(true) };
