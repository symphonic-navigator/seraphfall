// Waypoint pillars: fast travel inside one depth (ADR 0084). Chris walked back across half a depth after finding
// the exit gate; Path of Exile 2 lets you hop between a level's waypoints. Each depth gets
//   - one pillar in front of the exit gate (it wakes when the hero comes near),
//   - one in the keybearer's hall (wakes when the hero comes near),
//   - up to three beside named elites, spread as far apart as the depth allows (each wakes when its elite falls).
// Standing at an awake pillar out of combat opens the travel list on its own (no use button for the pillar);
// the hero picks a destination with D-pad left/right and goes with A (F / Enter, or a click on the entry).
// Placement uses no randomness: it reads the seeded level and its elites, so a saved depth rebuilds the same pillars.
// The pillars live on the map (map.pillars), so the town stash and the depth records keep them; save.js stores
// their states as a digit string (0 unseen, 1 seen, 2 awake).
import * as THREE from 'three';
import { G } from './state.js';
import { T } from './dungeon.js';
import { GEO, part, toonC, basicC, spawnParticles } from './gfx.js';
import { countsAsElite } from './elites.js';
import { glyph, toast } from './ui.js';
import { sfx } from './audio.js';
import { In } from './input.js';

export const WAYPOINT = {
  elites: 3,        // at most this many elite pillars per depth
  apart: 14,        // tiles: an elite pillar needs at least this much room to every other pillar and the entrance
  notice: 6,        // m: coming this close marks a pillar as seen (and wakes the exit and keybearer pillars)
  use: 1.75,        // m: standing this close to an awake pillar opens the travel list
  gateMin: 2,       // tiles: the exit pillar keeps this far from the gate itself
  gateMax: 12,      // tiles: and looks this far out for a spot
  awake: 0x6af0ff, dormant: 0x3a4250, elite: 0xb070ff,
};
const SEEN = 1, AWAKE = 2;

// ---------------------------------------------------------------- placement
const isFloor = (map, x, y) => x >= 0 && y >= 0 && x < map.W && y < map.H && map.grid[y * map.W + x] === T.FLOOR;
// a tile a pillar can stand on: open ground all round, so it never closes a passage
function standable(map, x, y, taken) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const i = (y + dy) * map.W + (x + dx);
    if (!isFloor(map, x + dx, y + dy) || map.doorSet.has(i) || map.blockSet?.has(i)) return false;
  }
  // nothing else of the level right there: stairs flights, other pillars
  for (const s of [map.stairsUp, map.stairsDown]) if (s && Math.abs(s.ax - 0.5 - x) < 3 && Math.abs(s.az - 1 - y) < 3.5) return false;
  for (const p of taken) if (Math.hypot(p.x - x, p.z - y) < 3) return false;
  // and room in front (towards the camera, +z) for the hero to arrive on
  return isFloor(map, x, y + 2);
}
// the spot in a room: two tiles behind its centre (away from the camera, so the pillar doesn't hide the fight)
function roomSpot(map, room, taken) {
  const tx = room.cx, ty = room.cy - 2;
  let best = null, bd = Infinity;
  for (let y = room.y + 1; y < room.y + room.h - 1; y++) for (let x = room.x + 1; x < room.x + room.w - 1; x++) {
    const d = Math.hypot(x - tx, y - ty);
    if (d < bd && standable(map, x, y, taken)) { bd = d; best = { x, z: y }; }
  }
  return best;
}
// the spot in front of the exit gate: walk out from the gate tiles (away from the stairs hall) and take the
// nearest standable tile at least gateMin out, rooms before corridors
function gateSpot(map, taken) {
  const sr = map.rooms[map.stairs]; if (!sr || !map.doorTiles?.length) return null;
  const inHall = (x, y) => x >= sr.x - 1 && x <= sr.x + sr.w && y >= sr.y - 1 && y <= sr.y + sr.h;
  const W = map.W, dist = new Map(), q = [];
  for (const [x, y] of map.doorTiles) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const nx = x + dx, ny = y + dy, i = ny * W + nx;
    if (!inHall(nx, ny) && isFloor(map, nx, ny) && !map.doorSet.has(i) && !dist.has(i)) { dist.set(i, 1); q.push([nx, ny]); }
  }
  let best = null, bs = Infinity;
  for (let h = 0; h < q.length; h++) {
    const [x, y] = q[h], d = dist.get(y * W + x);
    if (d >= WAYPOINT.gateMin && standable(map, x, y, taken)) {
      const s = d + (map.roomId[y * W + x] >= 0 ? 0 : 2.5);
      if (s < bs) { bs = s; best = { x, z: y }; }
    }
    if (d >= WAYPOINT.gateMax) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy, i = ny * W + nx;
      if (dist.has(i) || inHall(nx, ny) || !isFloor(map, nx, ny) || map.doorSet.has(i)) continue;
      dist.set(i, d + 1); q.push([nx, ny]);
    }
  }
  return best;
}

// Decide the depth's pillars and block their tiles. Called by main.js loadLevel once the foes stand (it needs the
// named elites), before a saved depth is restored. Returns map.pillars.
export function placeWaypoints(map, enemies) {
  const out = [];
  if (map.isTown) return (map.pillars = out);
  map.blockSet ??= new Set();
  const add = (spot, kind, extra = {}) => {
    if (!spot) return;
    out.push({ kind, x: spot.x, z: spot.z, state: 0, ...extra });
    map.blockSet.add(spot.z * map.W + spot.x);
  };
  add(gateSpot(map, out), 'exit', { name: map.isBoss ? 'Sanctum gate' : 'Exit gate' });
  const kr = map.rooms[map.keyRoom];
  if (kr && map.keyRoom !== map.stairs) add(roomSpot(map, kr, out), 'key', { name: 'Keybearer’s hall' });
  // elite pillars: farthest-first over the named elites' rooms, measured to the entrance and every pillar so far
  const st = map.rooms[map.start];
  const anchors = () => [{ x: st.cx, z: st.cy }, ...out];
  const cands = [];
  const usedRooms = new Set([map.keyRoom, map.stairs, map.start]);
  for (const e of enemies) {
    if (!countsAsElite(e) || e.room === undefined || usedRooms.has(e.room)) continue;
    usedRooms.add(e.room);
    cands.push({ e, room: map.rooms[e.room] });
  }
  for (let k = 0; k < WAYPOINT.elites && cands.length; k++) {
    let best = -1, bd = -1, bspot = null;
    cands.forEach((c, i) => {
      const spot = roomSpot(map, c.room, out); if (!spot) return;
      const d = Math.min(...anchors().map((a) => Math.hypot(a.x - spot.x, a.z - spot.z)));
      if (d > bd) { bd = d; best = i; bspot = spot; }
    });
    if (best < 0 || bd < WAYPOINT.apart) break;
    const c = cands.splice(best, 1)[0];
    add(bspot, 'elite', { name: c.e.name, e: c.e });
    c.e.pillar = out.length - 1;
  }
  // a foe that spawned on a pillar's tile steps off it
  for (const p of out) for (const e of enemies) {
    if (Math.abs(e.pos.x - p.x) < 0.8 && Math.abs(e.pos.z - p.z) < 0.8) { e.pos.x = p.x; e.pos.z = p.z + 1.3; e.model?.group.position.copy(e.pos); }
  }
  return (map.pillars = out);
}

// ---------------------------------------------------------------- meshes
const stoneCol = (b) => (b.id === 'heaven' ? 0xd8d0c0 : b.id === 'hell' ? 0x4a2a24 : b.id === 'forest' ? 0x5a5a48 : 0x6a6058);
function makePillar(biome) {
  const g = new THREE.Group(), stone = toonC(stoneCol(biome)), trim = toonC(0xc8a868, 0x403010, 0.2);
  g.add(part(GEO.box, stone, 0.95, 0.16, 0.95, 0, 0.08, 0));
  g.add(part(GEO.box, stone, 0.72, 0.14, 0.72, 0, 0.23, 0));
  const col = part(new THREE.CylinderGeometry(0.22, 0.3, 1, 6), stone, 1, 1.75, 1, 0, 1.17, 0); g.add(col);
  g.add(part(GEO.box, trim, 0.62, 0.1, 0.62, 0, 2.08, 0));
  // the rune band and the crystal on top glow in the pillar's state colour (own materials: they change)
  const glowMat = new THREE.MeshBasicMaterial({ color: WAYPOINT.dormant, transparent: true, opacity: 0.9 });
  const band = new THREE.Mesh(new THREE.TorusGeometry(0.29, 0.035, 6, 6), glowMat); band.rotation.x = Math.PI / 2; band.position.y = 1.45; g.add(band);
  const crystal = new THREE.Mesh(new THREE.OctahedronGeometry(0.2), glowMat); crystal.scale.y = 1.6; crystal.position.y = 2.55; g.add(crystal);
  const halo = new THREE.Mesh(GEO.sphereLo, new THREE.MeshBasicMaterial({ color: WAYPOINT.awake, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(0.55); halo.position.y = 2.55; g.add(halo);
  const ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: WAYPOINT.awake, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
  ring.scale.setScalar(1.35); ring.position.y = 0.05; g.add(ring);
  g.userData = { glowMat, crystal, halo, ring, shown: -1 };
  g.userData.anim = (t) => {
    const u = g.userData, on = u.shown === AWAKE;
    crystal.position.y = 2.55 + Math.sin(t * 1.8 + g.position.x) * (on ? 0.09 : 0.02);
    crystal.rotation.y = t * (on ? 1.2 : 0.2);
    if (on) { halo.material.opacity = 0.28 + Math.sin(t * 3) * 0.1; ring.material.opacity = 0.45 + Math.sin(t * 2.2) * 0.2; ring.rotation.y = t * 0.6; }
  };
  return g;
}
function showState(p) {
  const u = p.mesh?.userData; if (!u || u.shown === p.state) return;
  u.shown = p.state;
  const awake = p.state === AWAKE;
  u.glowMat.color.setHex(awake ? WAYPOINT.awake : p.kind === 'elite' ? WAYPOINT.elite : WAYPOINT.dormant);
  u.glowMat.opacity = awake ? 1 : p.kind === 'elite' ? 0.55 : 0.9;
  if (!awake) { u.halo.material.opacity = 0; u.ring.material.opacity = 0; }
}
// meshes for map.pillars into the level group; their animation runs with the level's decor (main.js)
export function buildWaypoints(map, group, decor, biome) {
  for (const p of map.pillars || []) {
    const m = makePillar(biome); m.position.set(p.x, 0, p.z);
    group.add(m); decor.push(m); p.mesh = m; showState(p);
  }
}

// ---------------------------------------------------------------- waking up
function wake(p, why) {
  if (p.state === AWAKE) return;
  p.state = AWAKE; showState(p);
  spawnParticles(p.x, 2.5, p.z, 30, [WAYPOINT.awake, 0xffffff, 0xb8f8ff], { speed: 3, up: 3, life: 0.9 });
  spawnParticles(p.x, 0.06, p.z, 1, WAYPOINT.awake, { tex: 'rune', speed: 0, up: 0, life: 1.2, size: 2.2, spread: 0 });
  sfx('spell');
  if (why !== 'quiet') toast(`Waypoint awakened: ${label(p)}`, 'gold');
}
export const label = (p) => p.name;
export const awakePillars = (map = G.map) => (map?.pillars || []).filter((p) => p.state === AWAKE);

// ---------------------------------------------------------------- the travel list
const sel = { id: null };
let el = null;
function panel() {
  if (el) return el;
  el = document.getElementById('wayp');
  if (!el) { el = document.createElement('div'); el.id = 'wayp'; (document.getElementById('hud') || document.body).appendChild(el); }
  el.addEventListener('click', (ev) => {
    const c = ev.target.closest('.wpc[data-i]'); if (!c || !cur?.travel) return;
    const i = +c.dataset.i;
    if (sel.id === i) go(i); else { sel.id = i; draw(true); }
  });
  return el;
}
let cur = null; // { at: pillar index the hero stands at, list, calm, travel }
function go(i) {
  const map = G.map, p = map?.pillars?.[i]; if (!p || !cur?.travel || p.state !== AWAKE) return;
  const from = map.pillars[cur.at];
  sfx('stairs');
  spawnParticles(from.x, 1, from.z + 1, 24, [WAYPOINT.awake, 0xffffff], { speed: 2.5, up: 4, life: 0.8 });
  cur.travel(p.x, p.z + 1.3, () => {
    spawnParticles(p.x, 1, p.z + 1.3, 30, [WAYPOINT.awake, 0xffffff], { speed: 3, up: 4, life: 0.9 });
    spawnParticles(p.x, 0.06, p.z + 1.3, 1, WAYPOINT.awake, { tex: 'rune', speed: 0, up: 0, life: 1.0, size: 1.8, spread: 0 });
  });
}
let lastHtml = '';
function draw(force) {
  const e = panel();
  if (!cur) { if (e.classList.contains('show')) e.classList.remove('show'); return; }
  const map = G.map, here = map.pillars[cur.at];
  let body;
  if (!cur.calm) body = `<div class="wpn">Foes are near. The waypoint stays silent until the fight is over.</div>`;
  else if (!cur.list.length) body = `<div class="wpn">No other waypoint is awake yet. Reach the exit gate and the keybearer’s hall, or slay the elites who guard the others.</div>`;
  else body = `<div class="wpl">${glyph('pageL')}${cur.list.map((i) => {
    const p = map.pillars[i];
    return `<span class="wpc ${i === sel.id ? 'sel' : ''} k-${p.kind}" data-i="${i}">${label(p)}</span>`;
  }).join('')}${glyph('pageR')}</div><div class="wph">${glyph('interact')} Travel<span class="ctlMouse"> · or click a waypoint</span></div>`;
  const html = `<div class="wpt">Waypoint · ${label(here)}</div>${body}`;
  if (force || html !== lastHtml) { e.innerHTML = html; lastHtml = html; }
  e.classList.add('show');
}
// the destination picked in the open travel list (the full-screen map rings it), or null
export const waypointPick = () => (cur?.calm && cur.list.length ? sel.id : null);
export function hideWaypoints() { cur = null; if (el) el.classList.remove('show'); }

// Every frame of play (main.js updatePlay). ctx.calm: not in combat; ctx.travel(x, z, arrived): main.js moves the
// hero there behind a short fade. Returns true when it used this frame's A / F / Enter press (no attack then).
export function updateWaypoints(dt, ctx) {
  const map = G.map, hero = G.player;
  if (!map?.pillars?.length || map.isTown || !hero || hero.dead || G.mode !== 'play') { hideWaypoints(); return false; }
  let at = -1, ad = WAYPOINT.use;
  map.pillars.forEach((p, i) => {
    // elite pillars wake when their elite has fallen, wherever the hero is
    if (p.kind === 'elite' && p.state !== AWAKE && p.e && (p.e.dead || !G.enemies.includes(p.e))) wake(p);
    const d = Math.hypot(hero.pos.x - p.x, hero.pos.z - p.z);
    if (d < WAYPOINT.notice) {
      if (p.kind !== 'elite') wake(p);
      else if (p.state < SEEN) { p.state = SEEN; if (p.e && !p.e.dead) toast(`A dormant waypoint. Slay ${p.e.name} to wake it.`); }
    }
    showState(p);
    if (p.state === AWAKE && d < ad) { ad = d; at = i; }
  });
  if (at < 0) { hideWaypoints(); return false; }
  const list = map.pillars.map((p, i) => i).filter((i) => i !== at && map.pillars[i].state === AWAKE);
  cur = { at, list, calm: !!ctx.calm, travel: ctx.travel };
  if (!list.includes(sel.id)) sel.id = list[0] ?? null;
  let used = false;
  if (cur.calm && list.length) {
    const n = list.length, k = list.indexOf(sel.id);
    if (In.pressed.pageL) { sel.id = list[(k + n - 1) % n]; sfx('menu'); }
    if (In.pressed.pageR) { sel.id = list[(k + 1) % n]; sfx('menu'); }
    if (In.pressed.interact && sel.id !== null) { go(sel.id); used = true; }
  }
  draw();
  return used;
}
