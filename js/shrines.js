// Seraphfall — omen fountains and healing springs (ADR 0085).
//
// Every dungeon depth (not the town, not the Archon's Sanctum, not the Balancing Lab) gets SHRINES.boosts
// omen fountains and SHRINES.springs healing springs. Both are small glowing props with one use each:
//   omen fountain   a slim pillar with an empty bowl; an orb in its omen's colour floats above it. Walking
//                   into it lays that positive omen (a boon of modifiers.js: Bloodthirst, Arcane Tide,
//                   Quicksilver, Treasure Hoard) on the hero for a minute. The omen shows as a chip at the top
//                   with a shrinking bar that blinks in its last seconds (modifiers.js updateOmenChips).
//   healing spring  a low basin of glowing water. Walking into it while hurt (or short of mana) restores both.
// Each biome has its own pair of models (shrine_<biome>_boost / _heal, assets.js), generated from concepts
// like the dungeon props (tools/models/README.md). Spots are spread out: each new one goes to the room
// farthest from those already placed (and from the start), picked at random among the best few.
//
// placeShrines() runs in loadLevel on its own seed stream, so a depth rebuilt from its seed has the same
// shrines; which ones are spent is kept in the depth record (save.js). The omen timers live on the hero
// (p.boost: omen id -> seconds) and modifiers.js hasMod() reads them, so every omen hook just works.
import * as THREE from 'three';
import { G } from './state.js';
import { rlCount } from './runlog.js';
import { SHRINES, rand, randi } from './data.js';
import { MODIFIERS, modName, renderModChips, updateOmenChips } from './modifiers.js';
import { computeStats } from './entities.js';
import { T, W, H } from './dungeon.js';
import { getModel } from './assets.js';
import { toonC, basicC, GEO, part } from './gfx.js';
import { spawnParticles, FX } from './particles.js';
import { flashRing } from './gfx.js';
import { sightAt } from './lighting.js';
import { toast, dmgNum } from './ui.js';
import { sfx } from './audio.js';

// biome -> model set; every other look (bleed depths, the roots) borrows the nearest one
const SET_OF = { forest: 'forest', cellar: 'cellar', hell: 'hell', heaven: 'heaven' };
// how big each model stands (largest dimension in m): small, Chris 2026-12-21
const SIZE = {
  forest: { heal: 1.25, boost: 1.3 }, cellar: { heal: 1.05, boost: 1.3 },
  hell: { heal: 1.15, boost: 1.3 }, heaven: { heal: 1.15, boost: 1.35 },
};
// the water's glow per biome (light, halo, sparkles)
export const SPRING_GLOW = { forest: 0x4affc8, cellar: 0x6ac4ff, hell: 0xff3a1a, heaven: 0xcfeaff };
const OFF = new URLSearchParams(location.search).get('shrines') === 'off';

// ---------------------------------------------------------------- placement
// a tile the prop can stand on: itself and its 8 neighbours floor, no door, no stair flight
function goodTile(map, x, y) {
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    const X = x + dx, Y = y + dy;
    if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) return false;
    const i = Y * W + X;
    if (map.grid[i] !== T.FLOOR || map.doorSet?.has(i) || map.blockSet?.has(i)) return false;
  }
  return true;
}
// one candidate spot in a room: away from its centre (the chest appears there), its doors and its props
function spotIn(map, r, taken) {
  for (let t = 0; t < 40; t++) {
    const x = randi(r.x + 1, r.x + r.w - 2), y = randi(r.y + 1, r.y + r.h - 2);
    if (Math.hypot(x - r.cx, y - r.cy) < 2.2) continue;
    if (!goodTile(map, x, y)) continue;
    if (map.doorTiles?.some(([dx, dy]) => Math.abs(dx - x) < 3 && Math.abs(dy - y) < 3)) continue;
    if (taken.some(([a, b, rr]) => Math.hypot(a - x, b - y) < rr)) continue;
    return { x, z: y, room: r.id ?? map.rooms.indexOf(r) };
  }
  return null;
}

export function placeShrines(map, built, L) {
  built.shrines = [];
  if (OFF || map.isTown || map.isBoss || G.lab) return built.shrines;
  const set = SET_OF[G.biome?.id] || SET_OF[G.biome?.tex?.set] || 'cellar';
  // what else stands on the floor: crates, barrels, props, stairs, the hero's arrival
  const taken = [];
  for (const b of built.breakables || []) taken.push([b.x ?? b.mesh.position.x, b.z ?? b.mesh.position.z, 1.6]);
  built.group.traverse((o) => { if (o.userData?.dressing) taken.push([o.position.x, o.position.z, 1.6]); });
  for (const s of [built.stairsDown?.position, built.stairsUp?.position, map.stairsUp?.arrive]) if (s) taken.push([s.x, s.z, 3.5]);
  if (built.stairsPos) taken.push([built.stairsPos.x, built.stairsPos.z, 3.5]);
  const st = map.rooms[map.start];
  const anchors = [[st.cx, st.cy]];
  // one candidate per room; the start room, the stairs room and the boss room stay bare
  const cands = [];
  map.rooms.forEach((r, i) => {
    if (i === map.start || i === map.stairs || r.boss) return;
    const s = spotIn(map, r, taken);
    if (s) { s.room = i; cands.push(s); }
  });
  const nB = randi(SHRINES.boosts[0], SHRINES.boosts[1]), nS = randi(SHRINES.springs[0], SHRINES.springs[1]);
  const picks = [];
  // farthest-point spread (Chris 2026-12-21: keep them apart): score = distance to the nearest placed one
  for (let n = 0; n < nB + nS && cands.length; n++) {
    const all = [...anchors, ...picks.map((p) => [p.x, p.z])];
    const scored = cands.map((c) => ({ c, d: Math.min(...all.map(([a, b]) => Math.hypot(a - c.x, b - c.z))) }))
      .filter((o) => o.d >= SHRINES.minGap || picks.length === 0)
      .sort((a, b) => b.d - a.d);
    if (!scored.length) break;
    const pick = scored[Math.floor(Math.random() * Math.min(3, scored.length))].c;
    picks.push(pick);
    cands.splice(cands.indexOf(pick), 1);
  }
  // which of them are boosts: random, each boost a different kind
  // each fountain a different boon, none the depth already rolled (rollModifiers runs before this)
  const kinds = Object.keys(SHRINES.omen.pool).filter((k) => !(G.mods || []).includes(k)).sort(() => Math.random() - 0.5);
  const order = picks.map((p, i) => i).sort(() => Math.random() - 0.5);
  const boostAt = new Set(order.slice(0, Math.min(nB, picks.length)));
  let k = 0;
  picks.forEach((p, i) => {
    const s = { x: p.x, z: p.z, room: p.room, set, type: boostAt.has(i) ? 'boost' : 'heal', used: false, t: rand(0, 10) };
    if (s.type === 'boost') s.kind = kinds[k++ % kinds.length] || 'hoard';
    buildShrine(s, built);
    built.shrines.push(s);
    map.blockSet = map.blockSet || new Set();
    map.blockSet.add(s.z * W + s.x); // the hero and foes walk around it; shots pass over (passable)
  });
  return built.shrines;
}

// ---------------------------------------------------------------- looks
let haloTex = null;
function halo() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}
export function glowSprite(color, size, opacity = 0.75) {
  const m = new THREE.SpriteMaterial({ map: halo(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
  const s = new THREE.Sprite(m); s.scale.setScalar(size); s.renderOrder = 5;
  return s;
}
// stand-in when the model has not loaded: a stone basin or a pillar
function fallback(s) {
  const g = new THREE.Group(), stone = toonC(0x8a8070);
  if (s.type === 'heal') {
    g.add(part(GEO.cyl, stone, 0.9, 0.4, 0.9, 0, 0.2, 0));
    g.add(part(GEO.cyl, basicC(SPRING_GLOW[s.set], 0.85), 0.75, 0.02, 0.75, 0, 0.41, 0, false));
  } else {
    g.add(part(GEO.cyl, stone, 0.32, 1.0, 0.32, 0, 0.5, 0));
    g.add(part(GEO.cyl, stone, 0.55, 0.12, 0.55, 0, 1.05, 0));
  }
  g.userData.dims = new THREE.Vector3(1, s.type === 'heal' ? 0.45 : 1.1, 1); g.userData.fallback = true;
  return g;
}
function buildShrine(s, built) {
  const g = new THREE.Group();
  g.position.set(s.x, 0, s.z);
  const m = getModel(`shrine_${s.set}_${s.type}`, SIZE[s.set][s.type]) || fallback(s);
  m.rotation.y = rand(-0.6, 0.6) + (Math.random() < 0.5 ? 0 : Math.PI);
  g.add(m);
  const h = m.userData.dims?.y ?? 1;
  const color = s.type === 'heal' ? SPRING_GLOW[s.set] : SHRINES.omen.pool[s.kind];
  s.color = color; s.h = h;
  // the glow: an orb over a boost shrine's bowl, a soft halo over a spring's water
  if (s.type === 'boost') {
    const orb = new THREE.Mesh(GEO.sphere, basicC(color));
    orb.scale.setScalar(0.11);
    const core = new THREE.Mesh(orb.geometry, basicC(0xffffff)); core.scale.setScalar(0.55); orb.add(core);
    const o = new THREE.Group(); o.add(orb, glowSprite(color, 0.75, 0.7));
    o.position.y = h + 0.18;
    g.add(o); s.orb = o;
  } else {
    const sp = glowSprite(color, 1.5, 0.5); sp.position.y = h * 0.55; g.add(sp); s.glow = sp;
  }
  // a light from the pool (lighting.js) while it is unspent
  const f = new THREE.Object3D(); f.position.y = s.type === 'boost' ? h + 0.2 : h * 0.6; g.add(f);
  g.userData.flame = f;
  g.userData.lightKind = s.type === 'boost' ? `omen_${s.kind}` : `spring_${s.set}`;
  g.userData.shrine = true;
  built.group.add(g);
  built.decor.push(g);
  s.g = g;
}
// a spent shrine: the orb goes out, the light and the glow fall to an ember
function douse(s) {
  s.used = true;
  s.g.userData.lightMul = 0.18;
  if (s.orb) s.orb.visible = false;
  if (s.glow) s.glow.material.opacity = 0.1;
}

// ---------------------------------------------------------------- use
function nearest(p) {
  let best = null, bd = Infinity;
  for (const s of G.built?.shrines || []) {
    const d = Math.hypot(p.pos.x - s.x, p.pos.z - s.z);
    if (d < bd) { bd = d; best = s; }
  }
  return best ? { s: best, d: bd } : null;
}
export function shrineLabel(s, p) {
  if (s.type === 'boost') {
    const m = MODIFIERS[s.kind];
    return s.used ? 'Omen Fountain (spent)' : `Omen Fountain: ${m.icon} ${modName(s.kind)} for ${SHRINES.omen.t} s. ${m.desc}`;
  }
  const S = SHRINES.spring;
  if (s.used) return `${S.name} (dry)`;
  if (p.hp >= p.stats.maxHp && p.mana >= p.stats.maxMana) return `${S.name}: you are unhurt`;
  return `${S.name}: ${S.text}`;
}
function useShrine(s, p) {
  if (s.type === 'boost') {
    const m = MODIFIERS[s.kind], col = s.color;
    p.boost = p.boost || {};
    p.boost[s.kind] = SHRINES.omen.t;
    douse(s); rlCount('omen fountains');
    computeStats(); renderModChips(); // Arcane Tide and Quicksilver change the hero's stats
    sfx('cleanse');
    toast(`${modName(s.kind)} for ${SHRINES.omen.t} seconds: ${m.desc}`, 'gold');
    dmgNum(p.pos, `${modName(s.kind)}!`, '#' + col.toString(16).padStart(6, '0'), true);
    flashRing(s.x, s.z, 2.2, col, 0.5);
    FX.rise(p.pos.x, p.pos.z, [col, 0xffffff], 26, 0.8);
    spawnParticles(s.x, s.h + 0.2, s.z, 18, [col, 0xffffff], { tex: 'spark', speed: 4, up: 2, life: 0.5, size: 0.08 });
    return;
  }
  const S = SHRINES.spring;
  if (p.hp >= p.stats.maxHp && p.mana >= p.stats.maxMana) return; // unhurt: it keeps its water
  p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.maxHp * S.life);
  p.mana = Math.min(p.stats.maxMana, p.mana + p.stats.maxMana * S.mana);
  douse(s); rlCount('healing springs');
  sfx('heal');
  toast(`The ${S.name} restores you`, 'gold');
  spawnParticles(s.x, s.h * 0.6, s.z, 34, [s.color, 0xffffff], { speed: 2.2, up: 4, life: 1.0, size: 0.11 });
  FX.rise(p.pos.x, p.pos.z, [0x6dff8a, s.color], 24, 0.8);
}

// every frame in play: boost timers run down; touching a shrine uses it; the nearest shows its name
export function updateShrines(dt) {
  const p = G.player; if (!p) return;
  // a fountain's omen runs down (it rests in town, where omens hold no sway); when one ends, the stats follow
  if (p.boost && !G.map?.isTown) {
    let ended = false;
    for (const k in p.boost) if (p.boost[k] > 0) { p.boost[k] = Math.max(0, p.boost[k] - dt); if (!p.boost[k]) ended = true; }
    if (ended) { computeStats(); toast('An omen fades'); }
  }
  updateOmenChips();
  const list = G.built?.shrines;
  if (!list?.length || G.map?.isTown) return;
  // idle shimmer of the unspent ones in sight
  const t = G.time || 0;
  for (const s of list) {
    if (s.used) continue;
    if (s.orb) { s.orb.position.y = s.h + 0.18 + Math.sin(t * 2.2 + s.t) * 0.06; s.orb.rotation.y += dt; }
    if (s.glow) s.glow.material.opacity = 0.42 + Math.sin(t * 1.7 + s.t) * 0.1;
    if (Math.random() < dt * 5 && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 16 && sightAt(s.x, s.z) > 0.3) {
      const a = Math.random() * 6.28, r = Math.random() * 0.35;
      spawnParticles(s.x + Math.sin(a) * r, (s.type === 'boost' ? s.h + 0.1 : s.h * 0.5), s.z + Math.cos(a) * r, 1, [s.color, 0xffffff],
        { tex: Math.random() < 0.3 ? 'star' : 'ember', speed: 0.15, up: 1.2, grav: -0.6, drag: 0.8, life: 1.1, size: 0.08, spread: 0 });
    }
  }
  const n = nearest(p);
  if (!n || p.dead) return;
  if (n.d <= SHRINES.promptAt) {
    const pr = document.getElementById('prompt');
    const html = shrineLabel(n.s, p);
    if (pr) { if (pr.dataset.k !== html) { pr.textContent = html; pr.dataset.k = html; } pr.classList.add('show'); }
  }
  if (!n.s.used && n.d <= SHRINES.touch) useShrine(n.s, p);
}

// ---------------------------------------------------------------- save (save.js depth records)
export const shrineState = (built) => (built?.shrines || []).map((s) => (s.used ? 1 : 0)).join('');
export function restoreShrines(str) {
  const list = G.built?.shrines || [];
  [...(str || '')].forEach((c, i) => { if (c === '1' && list[i] && !list[i].used) douse(list[i]); });
}
