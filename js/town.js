// Seraphfall — the town: a safe hub reached by town portal.
// Holds the Fountain of Renewal (refills life and mana once per depth) and three townsfolk who share the gem trade
// through one altar window (ADR 0025): Father Aldric at the Altar of Sacrifice (items -> magic dust), Mother Wenna
// (three identical gems fused into one of the next tier, legendary gems refined one tier up) and Corvin Saltgrave
// with his parrot (dust -> a random gem; the window kind is still called 'chance').
import * as THREE from 'three';
import { makeFire } from './fire.js';
import { makeBiomePortal, portalTheme } from './portal.js';
import { G } from './state.js';
import { rlGiven, rlSpend, rlCount } from './runlog.js';
import { W, H, T, buildLevel, makeTorch } from './dungeon.js';
import { toonC, basicC, GEO, part, spawnParticles } from './gfx.js';
import { texMat } from './textures.js';
import { getModel } from './assets.js';
import { makeRiggedModel, hasRig } from './rigged.js';
import { biomeFor, GEMS, GEM_TIERS, TOWN, PLAYER, RUN, LEGENDARY, dustValue, rollGambleTier, stakeCost, gemTopFor, fuseDepthFor, makeGem, makeLegendaryGem, rand, bagAdd, stackCount, takeOneGem, canFuse, fusedGem, altarGemCap, fuseCap, legendaryTierFor, refineCost, refineTotal, refinedGem, legendaryName, refineCap, refineUnlock, levelNeeded } from './data.js';
import { syncGemLocks, trashOn } from './pouch.js';
import { In } from './input.js';
import { sfx } from './audio.js';
import { greet, farewell, loadTownTalk } from './towntalk.js';
import { toast, glyph } from './ui.js';
import { icon, bagUpgrades, onInventoryChanged, syncLevelLocks, socketCompareLines, socketSwapLines, socketOf, toggleLock } from './inventory.js';
import { computeStats, dropItem } from './entities.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TOWN_BIOME = {
  id: 'town', title: 'Emberhold',
  floor: 0xb9a07a, wall: 0x6f5a44, corridor: 0xb9a07a, cap: 0x8a7458,
  tex: { set: 'cellar', floor: 'b', wall: 'a', tint: { floor: 0xf0e4d0, wall: 0xe0d0b8, corridor: 0xf0e4d0 } },
  bg: 0x161a2c, hemiSky: 0xd8c8ff, hemiGround: 0x2a2030, hemiI: 0.6,
  sun: 0xb8c4ff, sunI: 0.55, plight: 0xffb070, plightI: 22,
  accent: 0x6ab8ff, bars: 0x55555f, music: 'town',
};

// Layout (Chris, ADR 0025, 0095): you arrive in the middle of the plaza, the campfire south of you and the portal to
// the south-west, off every way to the townsfolk, so walking on never takes you straight back; in the north a semicircle faces the arrival spot: the folk priest at the Altar of Sacrifice (west), the
// healing well at the apex, the wise woman before her hut (east). The pirate gambler keeps his wrecked ship in an
// alcove off the east edge, a little apart from the honest square.
const PX = 20, PY = 21, PW = 26, PH = 22;          // plaza bounds (tiles): x 20-45, y 21-42, centre (33, 32)
const NOOK = { x: 46, y: 29, w: 6, h: 9 };          // the gambler's alcove east of the plaza
const SPOTS = {
  arrival: [33, 32],
  portal: [31, 35],
  fire: [33, 37.5],
  fountain: [33, 25],
  sacrifice: [26.5, 26.5],   // the altar
  hut: [40.5, 24.5],         // the wise woman's hut (3 x 3 tiles)
  ship: [49.6, 32.4],        // the gambler's wrecked ship
};
// the three townsfolk: where they stand, what they offer (openAltar kind/tabs), who they are
export const NPCS = [
  { id: 'priest', rig: 'npc_priest', at: [28, 27.6], face: [33, 32], kind: 'sacrifice', tabs: ['sacrifice'],
    name: 'Father Aldric', title: 'Father Aldric', what: 'Sacrifice for magic dust',
    sub: 'Give up what you no longer need. Father Aldric turns it into magic dust for the living.' },
  { id: 'wisewoman', rig: 'npc_wisewoman', at: [38.6, 27.4], face: [33, 32], kind: 'sacrifice', tabs: ['fuse', 'refine'],
    name: 'Mother Wenna', title: 'Mother Wenna', what: 'Fuse and refine gems', sub: null },
  { id: 'gambler', rig: 'npc_gambler', at: [46.6, 35.2], face: [33, 32], kind: 'chance', tabs: null,
    name: 'Corvin Saltgrave', title: 'Corvin Saltgrave and Ha\'penny', what: 'Gamble dust for gems',
    sub: 'Pay in magic dust, draw a gem. Bigger stakes, kinder odds. The parrot keeps the books.' },
];
const inRect = (x, y, r) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;

export function generateTown() {
  const grid = new Uint8Array(W * H);
  const roomId = new Int16Array(W * H).fill(-1);
  const room = { id: 0, x: PX, y: PY, w: PW, h: PH, cx: PX + PW / 2, cy: PY + PH / 2, enemies: [], cleared: true, start: true, visited: true, activated: true, clean: 1 };
  const plaza = { x: PX, y: PY, w: PW, h: PH };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inRect(x, y, plaza) || inRect(x, y, NOOK)) { grid[y * W + x] = T.FLOOR; roomId[y * W + x] = 0; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y * W + x] !== T.VOID) continue;
    let near = false;
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < W && Y < H && grid[Y * W + X] === T.FLOOR) { near = true; break; } }
    if (near) grid[y * W + x] = T.WALL;
  }
  // solid props block their tiles
  const block = (cx, cy, rx = 0, ry = rx) => { for (let y = Math.round(cy - ry); y <= Math.round(cy + ry); y++) for (let x = Math.round(cx - rx); x <= Math.round(cx + rx); x++) grid[y * W + x] = T.PILLAR; };
  block(...SPOTS.fire); block(...SPOTS.fountain); block(...SPOTS.sacrifice);
  block(SPOTS.hut[0], SPOTS.hut[1], 1); block(SPOTS.ship[0], SPOTS.ship[1], 1, 2);
  for (const n of NPCS) block(...n.at); // the townsfolk stand their ground
  return {
    L: 0, W, H, grid, roomId, rooms: [room], start: 0, stairs: 0, keyRoom: -1,
    doorTiles: [], doorSet: new Set(), doorsOpen: true, isBoss: false, isTown: true, biome: TOWN_BIOME,
  };
}

// ---------------------------------------------------------------- meshes
const FOUNTAIN_WATER = 0.52, ALTAR_BOWL = 0.49; // m / part of the altar's length: where water and bowl floor lie in the models
function makeFountain() {
  const g = new THREE.Group(), m = getModel('town_fountain', 2.5);
  if (m) {
    // the painted water carries a thin moving sheen; a jet stands on the stone flame
    g.add(m);
    const sheen = new THREE.Mesh(GEO.ring, basicC(0xbfe8ff, 0.3, true).clone()); sheen.scale.setScalar(0.7); sheen.position.y = FOUNTAIN_WATER; g.add(sheen);
    const jet = new THREE.Mesh(GEO.sphere, basicC(0x9ad8ff, 0.5, true)); jet.scale.set(0.14, 0.35, 0.14); jet.position.y = m.userData.dims.y + 0.05; g.add(jet);
    g.userData.water = sheen; g.userData.jet = jet; g.userData.sheen = sheen;
    return g;
  }
  const stone = texMat('town', 'stone', { flat: 0xa8a090, scale: 1 }), dark = texMat('town', 'stone', { color: 0xb0aaa0, flat: 0x7a7468, scale: 1 });
  g.add(part(GEO.cyl, stone, 1.15, 0.45, 1.15, 0, 0.22, 0));
  const water = new THREE.Mesh(GEO.circle, basicC(0x4aa8ff, 0.85)); water.scale.setScalar(1.0); water.position.y = 0.46; g.add(water);
  g.add(part(GEO.cyl, dark, 0.18, 1.2, 0.18, 0, 0.9, 0));
  g.add(part(GEO.cyl, stone, 0.5, 0.15, 0.5, 0, 1.45, 0));
  const jet = new THREE.Mesh(GEO.sphere, basicC(0x9ad8ff, 0.7, true)); jet.scale.set(0.18, 0.35, 0.18); jet.position.y = 1.7; g.add(jet);
  g.userData.water = water; g.userData.jet = jet;
  return g;
}
function makeAltar(kind) {
  const g = new THREE.Group();
  const sac = kind === 'sacrifice', m = sac && getModel('town_altar', 1.75);
  if (m) {
    m.rotation.y = -Math.PI / 2; g.add(m); // its long side faces the plaza
    const f = makeFire(0.2, 0.55, 'hell'); f.position.y = ALTAR_BOWL * 1.75 + 0.27; g.add(f);
    const halo = new THREE.Mesh(GEO.ring, basicC(0xff5a3a, 0.7, true)); halo.scale.setScalar(1.35); halo.position.y = 0.03; g.add(halo);
    g.userData.orb = f; g.userData.halo = halo; g.userData.flame = f; g.userData.lightKind = 'lantern';
    return g;
  }
  const stone = sac ? texMat('town', 'altar', { flat: 0x5a4048, scale: 1 }) : texMat('town', 'stone', { color: 0xf4f0e8, flat: 0xd8d0c0, scale: 1 }), trim = toonC(sac ? 0x8a2a2a : 0xf0c850, sac ? 0x400808 : 0x705010, 0.3);
  g.add(part(GEO.box, stone, 1.3, 0.35, 1.0, 0, 0.17, 0));
  g.add(part(GEO.box, stone, 1.0, 0.55, 0.75, 0, 0.6, 0));
  g.add(part(GEO.box, trim, 1.15, 0.1, 0.88, 0, 0.92, 0));
  const orbCol = sac ? 0xff5a3a : 0xc35cff;
  const orb = new THREE.Mesh(sac ? GEO.cone : new THREE.OctahedronGeometry(0.28), basicC(orbCol));
  if (sac) { orb.scale.set(0.22, 0.45, 0.22); orb.position.y = 1.2; } else orb.position.y = 1.35;
  g.add(orb);
  const halo = new THREE.Mesh(GEO.ring, basicC(orbCol, 0.7, true)); halo.scale.setScalar(1.25); halo.position.y = 0.03; g.add(halo);
  g.userData.orb = orb; g.userData.halo = halo; g.userData.flame = sac ? orb : null;
  return g;
}
function makeCampfire() {
  const g = new THREE.Group(), m = getModel('town_campfire', 1.5);
  if (m) g.add(m);
  else for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.add(part(GEO.sphereLo, toonC(0x6a6460), 0.2, 0.14, 0.2, Math.cos(a) * 0.55, 0.07, Math.sin(a) * 0.55, false)); }
  for (let i = 0; i < 3 && !m; i++) { const l = part(GEO.cyl, texMat('town', 'bark', { flat: 0x5a3a20, uv: 'mesh', repeat: [1, 1] }), 0.07, 0.9, 0.07, 0, 0.15, 0, false); l.rotation.z = Math.PI / 2; l.rotation.y = i * Math.PI / 3; g.add(l); }
  const f = makeFire(0.35, 0.8, 'campfire'); f.position.y = 0.5; g.add(f);
  g.userData.flame = f;
  return g;
}
// the return portal wears the theme of the depth it leads back to (portal.js); themeTownPortal swaps it on arrival
export function makeTownPortal(biome = biomeFor(G.level || 1)) {
  return makeBiomePortal(biome);
}
export function themeTownPortal(biome) {
  const tw = G.built?.town; if (!tw) return;
  const key = portalTheme(biome);
  if (tw.portal?.userData.portal === key) return;
  const { group, decor } = G.built;
  if (tw.portal) { group.remove(tw.portal); const k = decor.indexOf(tw.portal); if (k >= 0) decor.splice(k, 1); }
  const m = makeTownPortal(biome); m.position.set(SPOTS.portal[0], 0, SPOTS.portal[1]);
  group.add(m); decor.push(m); tw.portal = m;
}
// a street lamp whose lantern hangs towards `toX, toZ`; a plain torch until the model is here
const LAMP_H = 2.3;
function makeLamp(x, z, toX, toZ) {
  const m = getModel('town_lamp', LAMP_H);
  if (!m) { const t = makeTorch(); t.position.set(x, 1.0, z); return t; }
  const g = new THREE.Group(), f = new THREE.Object3D(); m.position.z = 0.1 * LAMP_H; // the post stands on the spot, not the middle of the whole model
  f.position.set(0, 0.62 * LAMP_H, 0.21 * LAMP_H); g.add(m, f); // where its light hangs
  g.position.set(x, 0, z); g.rotation.y = Math.atan2(toX - x, toZ - z);
  g.userData.flame = f; g.userData.lightKind = 'lantern'; return g;
}
function makeTree(x, z) {
  const m = getModel('town_tree', 3.3);
  if (m) { m.position.set(x, 0, z); m.scale.multiplyScalar(rand(0.85, 1.35)); m.rotation.y = rand(0, 6); return m; }
  const g = new THREE.Group();
  g.add(part(GEO.cyl, texMat('town', 'bark', { flat: 0x5a3e26, uv: 'mesh', repeat: [1, 1] }), 0.16, 1.0, 0.16, 0, 0.5, 0));
  const i = Math.floor(Math.random() * LEAVES.length);
  const leaf = texMat('town', 'leaves', { color: LEAF_TINTS[i], flat: LEAVES[i], uv: 'mesh', repeat: [2, 1] });
  g.add(part(GEO.cone, leaf, 0.9, 1.4, 0.9, 0, 1.5, 0));
  g.add(part(GEO.cone, leaf, 0.7, 1.1, 0.7, 0, 2.2, 0));
  g.position.set(x, 0, z); g.scale.setScalar(rand(0.85, 1.3)); g.rotation.y = rand(0, 6);
  return g;
}
const LEAVES = [0x2e5a3a, 0x3a6a44, 0x28503a];
const LEAF_TINTS = [0xe8f0e8, 0xffffff, 0xd0dcd0]; // multiply the painted foliage texture

// fallbacks while (or if) the generated props are missing
function makeHutFallback() {
  const g = new THREE.Group();
  g.add(part(GEO.box, texMat('town', 'stone', { flat: 0x8a8070, scale: 1 }), 2.6, 1.6, 2.4, 0, 0.8, 0));
  const roof = part(GEO.cone, toonC(0x7a6a3a), 2.2, 1.5, 2.2, 0, 2.3, 0); roof.rotation.y = Math.PI / 4; g.add(roof);
  const win = new THREE.Mesh(GEO.box, basicC(0xb070ff)); win.scale.set(0.5, 0.4, 0.05); win.position.set(0.6, 1.0, 1.22); g.add(win);
  return g;
}
function makeShipFallback() {
  const g = new THREE.Group();
  const wood = toonC(0x4a3424, 0x1a1008, 0.3);
  const hull = part(GEO.box, wood, 1.8, 1.0, 4.2, 0, 0.5, 0); g.add(hull);
  g.add(part(GEO.cyl, wood, 0.12, 3.4, 0.12, 0, 2.0, 0.4));
  const sail = new THREE.Mesh(GEO.box, toonC(0xd8ccaa)); sail.scale.set(0.05, 1.4, 2.4); sail.position.set(0, 2.6, 0.2); g.add(sail);
  return g;
}
// A townsperson: the rigged model (js/rigged.js, idle clip) or, until it loads, a hooded stand-in.
function makeNpc(n) {
  const m = hasRig(n.rig) ? makeRiggedModel(n.rig) : null;
  if (m) return { group: m.group, rig: m.rig };
  const g = new THREE.Group();
  const col = { priest: 0x6a5a48, wisewoman: 0x3e4a32, gambler: 0x6a2028 }[n.id];
  g.add(part(GEO.cone, toonC(col), 0.45, 1.5, 0.45, 0, 0.75, 0));
  g.add(part(GEO.sphere, toonC(0xd8b090), 0.2, 0.22, 0.2, 0, 1.6, 0));
  return { group: g, rig: null };
}
// a soft ring of light on the ground marks each townsperson, in their colour
const NPC_GLOW = { priest: 0xff5a3a, wisewoman: 0xb070ff, gambler: 0xffc050 };

export function buildTown(map) {
  loadTownTalk();
  const built = buildLevel(map);
  const { group, decor } = built;
  const at = (k, obj) => { const [x, z] = SPOTS[k]; obj.position.set(x, 0, z); group.add(obj); decor.push(obj); return obj; };
  const fountain = at('fountain', makeFountain());
  at('sacrifice', makeAltar('sacrifice'));
  at('fire', makeCampfire());
  const portal = at('portal', makeTownPortal());
  const hut = at('hut', getModel('town_hut', 3.4) || makeHutFallback());
  hut.rotation.y = -0.35; // the door looks toward the arrival spot
  const ship = at('ship', getModel('town_ship', 4.3) || makeShipFallback());
  ship.rotation.y = Math.PI / 2 + 0.25; // bow points north-west, its deck toward the plaza
  // the townsfolk, turned toward the arrival spot
  const npcs = NPCS.map((n) => {
    const { group: g, rig } = makeNpc(n);
    g.position.set(n.at[0], 0, n.at[1]);
    g.rotation.y = Math.atan2(n.face[0] - n.at[0], n.face[1] - n.at[1]);
    const ring = new THREE.Mesh(GEO.ring, basicC(NPC_GLOW[n.id], 0.45, true)); ring.scale.setScalar(0.9); ring.position.y = 0.03;
    g.add(ring);
    group.add(g); decor.push(g);
    return { n, group: g, rig, ring };
  });
  // lanterns: the north arc, the plaza corners and the path to the gambler's alcove
  const lamps = [[PX, PY], [PX + PW - 1, PY], [PX, PY + PH - 1], [PX + PW - 1, PY + PH - 1], [30, 23], [36, 23], [24, 30], [43, 29.2], [43, 36.8], [NOOK.x + NOOK.w - 1, NOOK.y], [NOOK.x + NOOK.w - 1, NOOK.y + NOOK.h - 1]];
  for (const [x, z] of lamps) { const t = makeLamp(x, z, PX + PW / 2, PY + PH / 2); group.add(t); decor.push(t); }
  // a ring of trees outside the walls, and grass beyond
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), toonC(0x2a3a28));
  grass.position.set(W / 2, -0.32, H / 2); grass.receiveShadow = true; group.add(grass);
  for (let i = 0; i < 80; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(15, 27);
    const x = PX + PW / 2 + Math.cos(a) * r * 1.1, z = PY + PH / 2 + Math.sin(a) * r;
    if (x > NOOK.x - 2 && x < NOOK.x + NOOK.w + 2 && z > NOOK.y - 2 && z < NOOK.y + NOOK.h + 2) continue;
    group.add(makeTree(x, z));
  }
  built.stairsPos = null;
  built.town = {
    fountain,
    portal,
    npcs,
    spots: SPOTS,
    interact: [
      { id: 'fountain', x: SPOTS.fountain[0], z: SPOTS.fountain[1], label: 'Drink from the Fountain of Renewal' },
      ...NPCS.map((n) => ({ id: n.id, npc: n, x: n.at[0], z: n.at[1], r: 2.1, label: `${n.name} · ${n.what}` })),
    ],
  };
  return built;
}

// talk to a townsperson: their window of the altar (ADR 0021/0025)
export function openNpc(n) { openAltar(n.kind, 0, { id: n.id, tabs: n.tabs, who: n.name, title: n.title, sub: n.sub, at: n.at }); greet(n.id); }

// spawn spot in town: north-east of the return portal, out of its reach (ADR 0095)
export const townArrival = () => ({ x: SPOTS.arrival[0], z: SPOTS.arrival[1] });

// ---------------------------------------------------------------- fountain
export function fountainUsed() { return G.fountainUsed.has(G.level); }
export function useFountain() {
  const p = G.player;
  if (fountainUsed()) { toast('The fountain lies still. It will flow again once you descend deeper.'); sfx('menu'); return; }
  G.fountainUsed.add(G.level); rlCount('town fountain');
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  sfx('heal'); toast('The Fountain of Renewal restores you', 'gold');
  const [x, z] = SPOTS.fountain;
  spawnParticles(x, 1.0, z, 40, [0x9ad8ff, 0xffffff, 0x4aa8ff], { speed: 2.5, up: 4, life: 1.0, size: 0.12 });
  spawnParticles(p.pos.x, 0.8, p.pos.z, 24, [0x6dff8a, 0x9ad8ff], { speed: 2, up: 3, life: 0.8 });
}

let lastT = null;
export function animateTown(t) {
  const tw = G.built?.town; if (!tw) return;
  const dt = lastT == null ? 0 : Math.min(0.1, Math.max(0, t - lastT)); lastT = t;
  // townsfolk breathe (idle clip), and swap their stand-in for the rigged model once it has streamed in
  for (const o of tw.npcs) {
    if (!o.rig && hasRig(o.n.rig)) {
      const m = makeRiggedModel(o.n.rig);
      for (const c of [...o.group.children]) if (c !== o.ring) o.group.remove(c);
      o.group.add(m.group); o.rig = m.rig;
    }
    o.rig?.mixer.update(dt);
    if (o.ring) o.ring.material.opacity = 0.32 + Math.sin(t * 2 + o.n.at[0]) * 0.12;
  }
  const dry = fountainUsed();
  const f = tw.fountain.userData;
  if (f.sheen) { const k = (t * 0.35) % 1; f.sheen.visible = !dry; f.sheen.scale.setScalar(0.45 + k * 0.45); f.sheen.material.opacity = 0.4 * Math.sin(k * Math.PI); } // rings run outwards on the water
  else f.water.material.opacity = dry ? 0.35 : 0.85;
  f.jet.visible = !dry;
  f.jet.scale.y = 0.35 + Math.sin(t * 6) * 0.06;
  if (!dry && Math.random() < 0.25) spawnParticles(SPOTS.fountain[0], 1.8, SPOTS.fountain[1], 1, [0x9ad8ff, 0xffffff], { speed: 0.8, up: 1.5, grav: 4, life: 0.7, size: 0.08 });
  if (Math.random() < 0.3) spawnParticles(SPOTS.fire[0] + rand(-0.2, 0.2), 0.8, SPOTS.fire[1] + rand(-0.2, 0.2), 1, [0xffa040, 0xffe08a], { speed: 0.3, up: 2, grav: -1, life: 1.1, size: 0.07 });
}

// ---------------------------------------------------------------- altars (UI)
// The Altar of Sacrifice has three tabs (ADR 0021), switched with LB/RB (Q/E):
//   sacrifice: unwanted items -> magic dust
//   fuse:      three identical gems -> one of the next tier, for TOWN.fuse[t] dust (data.js canFuse/fusedGem)
//   refine:    a legendary gem one tier up, for LEGENDARY.refine[t] dust, in the bag or right in its socket
// Fuse and refine show the cost and, for the selected row, the per-socket +/- stat comparison (inventory.js).
// The Altar of Chance (dust -> random gem) has no tabs.
const TABS = [
  { id: 'sacrifice', name: 'Sacrifice', sub: 'Give up what you no longer need. The altar returns it as magic dust.' },
  { id: 'fuse', name: 'Fuse', sub: `Bring ${TOWN.fuseCount} identical gems and Mother Wenna fuses them into one of the next tier.` },
  { id: 'refine', name: 'Refine legendary', sub: 'Feed a legendary gem magic dust and it grows one tier: up to Seraphic, beyond that on the harder tiers. It may stay in its socket.' },
];
// A.tabs: the tabs this altar window shows (indices into TABS); A.tab indexes A.tabs
const A = { kind: null, tabs: [0, 1, 2], tab: 0, i: 0, marked: new Set(), last: null, host: {} };
const who = () => A.host.who || 'The altar';
const fxSpot = () => A.host.at || SPOTS.sacrifice; // where the window's effects burst: the townsperson, else the altar
const tabId = () => (A.kind === 'sacrifice' ? TABS[A.tabs[A.tab]].id : 'chance');

// openAltar('sacrifice', 'refine') opens on a tab; opts.tabs (e.g. ['fuse', 'refine']) shows only those tabs,
// so another host (an NPC) can offer a subset. The Altar of Chance ('chance') has no tabs.
export function openAltar(kind, tab = 0, opts = {}) {
  A.kind = kind; A.host = opts; // opts.who / title / sub: the townsperson behind this window
  A.tabs = (opts.tabs || TABS.map((t) => t.id)).map((id) => TABS.findIndex((t) => t.id === id)).filter((i) => i >= 0);
  if (!A.tabs.length) A.tabs = [0];
  const want = typeof tab === 'string' ? TABS.findIndex((t) => t.id === tab) : A.tabs[tab] ?? A.tabs[0];
  A.tab = Math.max(0, A.tabs.indexOf(want));
  A.i = 0; A.marked.clear(); A.last = null; premark();
  G.mode = 'altar';
  $('altar').classList.add('show'); sfx('menu');
  renderAltar();
}
// Throwaway gems (ADR 0070) come pre-marked on the Sacrifice tab: whatever you offer, they go along
// (unmark one by hand to keep it this time)
function premark() {
  if (tabId() !== 'sacrifice') return;
  syncGemLocks(); syncLevelLocks();
  for (const b of G.player.bag) if (b.kind === 'gem' && b.trash && !b.locked) A.marked.add(b);
}
export function closeAltar() {
  G.mode = 'play'; $('altar').classList.remove('show'); sfx('menu');
  if (A.host?.id) farewell(A.host.id);
}
function switchTab(d) {
  const n = A.tabs.length; if (n < 2) return;
  A.tab = (A.tab + d + n) % n; A.i = 0; A.marked.clear(); A.last = null; premark();
  sfx('menu'); renderAltar();
}

// every legendary gem the hero owns: bag stacks first, then socketed ones ({ gem, sock })
function legendaries() {
  const out = G.player.bag.filter((it) => it.kind === 'gem' && it.gem2).map((gem) => ({ gem, sock: null }));
  for (const k of ['main', 'off', 'armor']) for (const gm of G.player.eq[k]?.gems || []) if (gm?.gem2) out.push({ gem: gm, sock: socketOf(gm) });
  // jewellery sockets (ADR 0073) while they are open; a silent one can't be refined in place
  for (const k of ['amulet', 'ring1', 'ring2']) for (const gm of G.player.eq[k]?.gems || []) { const sock = gm?.gem2 && socketOf(gm); if (sock) out.push({ gem: gm, sock }); }
  return out;
}
function rows() {
  switch (tabId()) {
    case 'chance': return TOWN.stakes;
    case 'sacrifice': return [{ all: true }, ...G.player.bag];
    // every full stack shows; one above the depth cap stays as a greyed row that says why (not "no stack of 3")
    case 'fuse': {
      const full = G.player.bag.filter((it) => it.kind === 'gem' && stackCount(it) >= TOWN.fuseCount);
      return [...full.filter((it) => canFuse(it, G.deepest)), ...full.filter((it) => !canFuse(it, G.deepest))].map((it) => ({ fuse: it, capped: !canFuse(it, G.deepest) }));
    }
    default: return legendaries();
  }
}

const pct = (v) => (v >= 0.1 ? `${Math.round(v * 100)}%` : `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`);
export function stakeOdds(stake, deepest) {
  const top = gemTopFor(deepest), cap = altarGemCap(deepest);
  const out = [];
  if (cap > top && stake.capChance > 0) out.push([cap, stake.capChance]);
  const lower = Math.max(1, top - 1);
  if (lower === top) out.push([top, 1 - (cap > top ? stake.capChance : 0)]);
  else { out.push([top, stake.topChance]); out.push([lower, 1 - stake.topChance - (cap > top ? stake.capChance : 0)]); }
  return out;
}
const sel = (i) => (i === A.i ? 'sel' : '');
const lines = (L) => L.map((l) => `<div>${l}</div>`).join('');

function renderSacrifice(list) {
  const total = [...A.marked].reduce((s, it) => s + dustValue(it), 0);
  const ups = bagUpgrades();
  const body = list.map((it, i) => {
    if (it.all) return `<div class="arow ${sel(i)}" data-i="${i}"><span class="ic"></span><span class="an">${trashOn() ? 'Mark everything except upgrades and locked items, with throwaway gems' : 'Mark all gear except upgrades and locked items'}</span><span class="av"></span></div>`;
    const up = ups.has(it);
    if (it.locked) return `<div class="arow locked ${sel(i)}" data-i="${i}">${icon(it)}<span class="an">${esc(it.name)}${stackCount(it) > 1 ? ` ×${stackCount(it)}` : ''}<small class="muted">${it.lvLock ? `Kept for level ${levelNeeded(it)}` : 'Locked'}: out of every offering</small></span><span class="av">🔒</span></div>`;
    return `<div class="arow ${sel(i)} ${A.marked.has(it) ? 'marked' : ''}" data-i="${i}">${icon(it)}<span class="an">${esc(it.name)}${stackCount(it) > 1 ? ` ×${stackCount(it)}` : ''}${up ? ' <em class="aup">▲ upgrade</em>' : ''}${it.trash ? '<small class="muted">🗑 Throwaway: goes with every offering</small>' : ''}${it.gem2 && refineTotal(it) ? '<small class="muted">Legendary: you can refine it instead (Refine tab)</small>' : ''}</span><span class="av">✦ ${dustValue(it)}</span></div>`;
  }).join('') + (list.length === 1 ? '<div class="muted" style="padding:10px">Your bag is empty. Bring back what the dungeon gives you.</div>' : '');
  const cur = list[A.i];
  const lk = cur && !cur.all ? `<span>${glyph('lockItem')} ${cur.locked ? 'Unlock' : 'Lock'}</span>` : '';
  const hints = `<span>${glyph('confirm')} Mark</span><span>${glyph('discard')} Sacrifice ${A.marked.size ? `${A.marked.size} for ✦ ${total}` : ''}</span>${lk}`;
  return { body, detail: '', hints };
}

function renderFuse(list, dust) {
  const cap = fuseCap(G.deepest);
  let body = list.map((r, i) => {
    const st = r.fuse, cost = TOWN.fuse[st.t], to = fusedGem(st);
    if (r.capped) return `<div class="arow fuse capped ${sel(i)}" data-i="${i}">${icon(st)}<span class="an">${esc(st.name)} ×${stackCount(st)}<small>${fuseCapReason(st)}</small></span><span class="av">—</span></div>`;
    return `<div class="arow fuse ${sel(i)} ${dust < cost ? 'poor' : ''}" data-i="${i}">${icon(st)}<span class="an">${TOWN.fuseCount} × ${esc(st.name)} → <b>${esc(to.name)}</b><small>you hold ${stackCount(st)}</small></span><span class="av">✦ ${cost}</span></div>`;
  }).join('');
  if (!list.length) body = `<div class="muted" style="padding:10px">No gem you carry comes in a stack of ${TOWN.fuseCount}. Identical gems (same colour and tier) stack in your bag.</div>`;
  body += `<div class="muted anote">Costs: ${Array.from({ length: cap - 1 }, (_, i) => i + 1).map((t) => `${GEM_TIERS[t - 1]} → ${GEM_TIERS[t]} ✦ ${TOWN.fuse[t]}`).join(' · ')}. ${RUN.diff.fuseTo ? `On ${RUN.diff.name} she fuses up to ${GEM_TIERS[cap - 1]} at any depth.` : `She fuses up to ${GEM_TIERS[cap - 1]} at your deepest depth (${G.deepest}).`}</div>`;
  const r = list[A.i];
  let detail = '';
  if (r && r.capped) detail = `<h4>${esc(r.fuse.name)} ×${stackCount(r.fuse)}</h4><div class="muted">${fuseCapReason(r.fuse)}</div>`;
  else if (r) {
    const to = fusedGem(r.fuse);
    detail = `<h4>${esc(to.name)} <small>from ${TOWN.fuseCount} × ${esc(r.fuse.name)}</small></h4>` + lines(socketCompareLines(to, 'If the fused gem were socketed, per socket:'));
  } else if (A.last) detail = `<div class="alast t${A.last.t}">${icon(A.last, true)} ${esc(A.last.name)}</div>`;
  const hints = r && !r.capped ? `<span>${glyph('confirm')} Fuse for ✦ ${TOWN.fuse[r.fuse.t]}</span>` : '';
  return { body, detail, hints };
}

// why a full stack can't be fused right now: the tier cap of the deepest depth (ADR 0019)
function fuseCapReason(st) {
  const to = GEM_TIERS[st.t], at = fuseDepthFor(st.t);
  if (at == null) return `${GEM_TIERS[st.t - 1]} is as high as she fuses on ${RUN.diff.name}. Only refining or the deep dungeon give more.`;
  return `Not yet: she fuses up to ${GEM_TIERS[fuseCap(G.deepest) - 1]} at your deepest depth (${G.deepest}). Reach depth ${at} on ${RUN.diff.name} to fuse into ${to}.`;
}
// why a legendary gem can't be refined further right now
function refineLock(gm) {
  const u = refineUnlock(gm.t);
  if (!u) return `${GEM_TIERS[gm.t - 1]}: it cannot grow any further.`;
  return u.diff === RUN.diff
    ? `${GEM_TIERS[gm.t]} unlocks once you reach depth ${u.depth} of ${u.diff.name}.`
    : `${GEM_TIERS[gm.t]} unlocks on ${u.diff.name}${u.depth > 1 ? ` from depth ${u.depth}` : ''}.`;
}
function renderRefine(list, dust) {
  const deep = G.deepest, cap = refineCap(deep);
  let body = list.map((r, i) => {
    const gm = r.gem, cost = refineCost(gm, deep);
    const where = r.sock ? `socketed in ${r.sock.label}` : `in your bag${stackCount(gm) > 1 ? ` (×${stackCount(gm)}, refines one)` : ''}`;
    const next = cost ? `→ ${GEM_TIERS[gm.t]}${gm.t + 1 < cap ? ` · ✦ ${refineTotal(gm, deep)} to ${GEM_TIERS[cap - 1]}` : ''}` : refineUnlock(gm.t) ? 'locked for now' : 'fully refined';
    return `<div class="arow ${sel(i)} ${cost && dust < cost ? 'poor' : ''} ${cost ? '' : 'done'}" data-i="${i}">${icon(gm)}<span class="an">${esc(gm.name)}<small>${where} · ${next}</small></span><span class="av">${cost ? `✦ ${cost}` : refineUnlock(gm.t) ? '🔒' : '★'}</span></div>`;
  }).join('');
  if (!list.length) body = '<div class="muted" style="padding:10px">You carry no legendary gem. Corvin sometimes deals one.</div>';
  const steps = [];
  for (let t = 1; t < GEM_TIERS.length; t++) steps.push(`${GEM_TIERS[t - 1]} → ${GEM_TIERS[t]} ✦ ${LEGENDARY.refine[t]}${t + 1 > cap ? ' 🔒' : ''}`);
  body += `<div class="muted anote">Costs: ${steps.join(' · ')}. On ${RUN.diff.name} at depth ${deep} you can refine up to ${GEM_TIERS[cap - 1]}${cap < GEM_TIERS.length ? ` (${refineLock({ t: cap })})` : ''}. Corvin deals legendary gems as ${GEM_TIERS[legendaryTierFor(deep) - 1]} here.</div>`;
  const r = list[A.i];
  let detail = '';
  if (r) {
    const gm = r.gem, cost = refineCost(gm, deep);
    if (!cost) detail = `<h4>${esc(gm.name)}</h4><div class="muted">${refineLock(gm)}${gm.t >= 4 ? (RUN.diff.awaken ? ` Awakened by ${RUN.diff.name}.` : ' It awakens on Nightmare and Judgement.') : ''}</div>`;
    else {
      const to = refinedGem(gm);
      detail = `<h4>${esc(to.name)} <small>refined from ${GEM_TIERS[gm.t - 1]} for ✦ ${cost}</small></h4>`;
      detail += r.sock
        ? `<span class="muted gcmphead">In its socket (${esc(r.sock.label)}):</span>` + lines(socketSwapLines(r.sock, gm, to))
        : lines(socketCompareLines(to, 'If the refined gem were socketed, per socket:'));
    }
  }
  const c = r && refineCost(r.gem, deep);
  const hints = c ? `<span>${glyph('confirm')} Refine for ✦ ${c}</span>` : '';
  return { body, detail, hints };
}

function renderChance(list, dust) {
  const deep = G.deepest, lt = legendaryTierFor(deep);
  let body = list.map((s, i) => {
    const odds = stakeOdds(s, deep).map(([t, c]) => `<span class="odd t${t}">${GEM_TIERS[t - 1]} ${pct(c)}</span>`).join(' ')
      + (s.legendary ? ` <span class="odd leg">Legendary ${GEM_TIERS[lt - 1]} ${pct(s.legendary)}</span>` : '');
    return `<div class="arow ${sel(i)} ${dust < stakeCost(s, deep) ? 'poor' : ''}" data-i="${i}"><span class="an">${s.name}<small>${odds}</small></span><span class="av">✦ ${stakeCost(s, deep)}</span></div>`;
  }).join('');
  const cap = altarGemCap(deep);
  body += `<div class="muted anote">Ha'penny knows how deep you have gone (depth ${deep}). Corvin never deals more than one tier beyond what the dungeon gives you there: ${GEM_TIERS[cap - 1]}. Sometimes he draws two colours fused into one legendary gem (${GEM_TIERS[lt - 1]} at your depth on ${RUN.diff.name}): both bonuses, each a little weaker. Mother Wenna refines it.</div>`;
  const detail = A.last ? `<div class="alast t${A.last.t}">${icon(A.last, true)} ${esc(A.last.name)}</div>` : '';
  return { body, detail, hints: `<span>${glyph('confirm')} Make offering</span>` };
}

export function renderAltar() {
  const list = rows();
  if (A.i >= list.length) A.i = Math.max(0, list.length - 1);
  const dust = G.run.dust, id = tabId();
  const { body, detail, hints } = id === 'sacrifice' ? renderSacrifice(list) : id === 'fuse' ? renderFuse(list, dust) : id === 'refine' ? renderRefine(list, dust) : renderChance(list, dust);
  const tabs = A.kind === 'sacrifice' && A.tabs.length > 1, cur = TABS[A.tabs[A.tab]];
  $('altarTabs').innerHTML = tabs ? glyph('tabL') + A.tabs.map((ti, i) => `<span class="atab ${i === A.tab ? 'on' : ''}" data-tab="${i}">${TABS[ti].name}</span>`).join('') + glyph('tabR') : '';
  $('altarTabs').style.display = tabs ? '' : 'none';
  $('altarTitle').textContent = A.host.title || (A.kind === 'sacrifice' ? 'Altar of Sacrifice' : 'Altar of Chance');
  $('altarSub').textContent = A.host.sub && (A.kind === 'chance' || A.tabs.length < 2) ? A.host.sub : A.kind === 'sacrifice' ? cur.sub : 'Offer magic dust and receive a gem. The greater the offering, the kinder the odds.';
  $('altarDust').textContent = `✦ ${dust} magic dust`;
  $('altarList').innerHTML = body;
  $('altarDetail').innerHTML = detail;
  $('altarDetail').style.display = detail ? '' : 'none';
  $('altarHints').innerHTML = hints + (tabs ? `<span>${glyph('tabL')}${glyph('tabR')} Tabs</span>` : '') + `<span>${glyph('back')} Leave</span>`;
  const s = $('altarList').querySelector('.arow.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
}

function toggleRow() {
  const list = rows(), it = list[A.i]; if (!it) return;
  syncGemLocks(); syncLevelLocks();
  if (it.all) {
    A.marked.clear();
    const ups = bagUpgrades();
    // gems only when they are throwaway (ADR 0070): without a lock on the Gems page no gem is ever offered unasked
    for (const b of G.player.bag) if (!ups.has(b) && !b.locked && (b.kind !== 'gem' || b.trash)) A.marked.add(b);
  } else if (it.locked) { toast(`${it.name} is locked. Unlock it first`); sfx('nomana'); return; }
  else if (A.marked.has(it)) A.marked.delete(it); else A.marked.add(it);
  sfx('menu'); renderAltar();
}
function sacrifice() {
  const p = G.player;
  if (!A.marked.size) { toast('Mark the items you want to give up first'); return; }
  let total = 0;
  syncGemLocks(); syncLevelLocks();
  for (const it of [...A.marked]) if (it.locked) A.marked.delete(it); // never offer a locked item (ADR 0028)
  if (!A.marked.size) { toast('Every marked item is locked'); return; }
  for (const it of A.marked) {
    total += dustValue(it);
    const i = p.bag.indexOf(it); if (i >= 0) p.bag.splice(i, 1);
  }
  const n = A.marked.size;
  rlGiven([...A.marked], total, 'altar');
  A.marked.clear();
  G.run.dust += total;
  sfx('burst'); toast(`${who()} accepts ${n} offering${n > 1 ? 's' : ''}: +${total} magic dust`, 'gold');
  const [x, z] = fxSpot();
  spawnParticles(x, 1.1, z, 40, [0xff5a3a, 0xffd860, 0xffffff], { speed: 3, up: 5, life: 0.9 });
  onInventoryChanged(); computeStats();
  renderAltar();
}
// three identical gems of a bag stack -> one gem of the next tier, for a fixed price in dust.
// Rows: bag stacks with canFuse(it, G.deepest); cost TOWN.fuse[it.t]; result fusedGem(it).
export function fuseStack(st) {
  const p = G.player, cost = TOWN.fuse[st.t];
  if (!p.bag.includes(st)) return;
  if (!canFuse(st, G.deepest)) { if (st.kind === 'gem' && stackCount(st) >= TOWN.fuseCount) toast(fuseCapReason(st)); sfx('menu'); return; }
  if (G.run.dust < cost) { toast(`You need ✦ ${cost} magic dust for that`); sfx('menu'); return; }
  G.run.dust -= cost;
  const n = stackCount(st) - TOWN.fuseCount;
  if (n > 0) st.n = n; else p.bag.splice(p.bag.indexOf(st), 1);
  const gem = fusedGem(st); rlSpend(cost, 'fuse', gem);
  if (!bagAdd(p.bag, gem, PLAYER.bagSize)) { dropItem(gem); toast('Your bag is full: the gem lies at your feet'); }
  A.last = gem;
  onInventoryChanged(); computeStats();
  toast(`${who()} fuses three into one: ${gem.name}`, 'gem');
  sfx('loot');
  const [x, z] = fxSpot();
  spawnParticles(x, 1.3, z, 45, [GEMS[gem.gem].hex, 0xffffff, GEMS[gem.gem2 ?? gem.gem].hex], { speed: 3.5, up: 5, life: 1.0 });
  renderAltar();
}
// one legendary gem one tier up, for LEGENDARY.refine[t] dust. A socketed gem is refined in place; from a bag
// stack one gem is taken off and refined.
export function refineLegendary(gm) {
  const p = G.player, cost = refineCost(gm, G.deepest);
  if (!cost) { toast(refineLock(gm)); sfx('menu'); return; }
  if (G.run.dust < cost) { toast(`You need ✦ ${cost} magic dust for that (✦ ${cost - G.run.dust} more)`); sfx('menu'); return; }
  const inBag = p.bag.includes(gm);
  if (!inBag && !socketOf(gm)) return;
  G.run.dust -= cost;
  let one = gm;
  if (inBag && stackCount(gm) > 1) one = takeOneGem(p.bag, gm);
  else if (inBag) p.bag.splice(p.bag.indexOf(gm), 1);
  one.t += 1; one.name = legendaryName(one); rlSpend(cost, 'refine', one);
  if (inBag && !bagAdd(p.bag, one, PLAYER.bagSize)) { dropItem(one); toast('Your bag is full: the gem lies at your feet'); }
  onInventoryChanged(); computeStats();
  const top = one.t >= 4;
  toast(`${who()} refines it: ${one.name}${top ? '!' : ''}`, top ? 'gold' : 'gem');
  sfx(top ? 'victory' : 'loot');
  const [x, z] = fxSpot();
  spawnParticles(x, 1.3, z, top ? 110 : 60, [GEMS[one.gem].hex, 0xffffff, GEMS[one.gem2].hex, 0xffd860], { speed: top ? 5 : 3.5, up: 5.5, life: top ? 1.5 : 1.1 });
  if (top) G.shake = Math.max(G.shake, 0.35);
  // keep the cursor on the refined gem (its row may have moved after a stack split)
  const i = rows().findIndex((r) => r.gem === one); if (i >= 0) A.i = i;
  renderAltar();
}
function gamble() {
  const s = TOWN.stakes[A.i]; if (!s) return;
  const cost = stakeCost(s, G.deepest);
  if (G.run.dust < cost) { toast(`You need ✦ ${cost} magic dust for that`); sfx('menu'); return; }
  G.run.dust -= cost;
  const t = rollGambleTier(s, G.deepest);
  // legendary gems come at the tier of the depth (ADR 0021), not the roll's; refining takes them higher
  const leg = Math.random() < (s.legendary || 0);
  const gem = leg ? makeLegendaryGem(G.deepest, legendaryTierFor(G.deepest)) : makeGem(G.deepest, t);
  A.last = gem; rlSpend(cost, `gamble: ${s.name}`, gem);
  const p = G.player;
  if (bagAdd(p.bag, gem, PLAYER.bagSize)) onInventoryChanged();
  else { dropItem(gem); toast('Your bag is full: the gem lies at your feet'); }
  const top = gemTopFor(G.deepest);
  const lucky = (!leg && t > top) || leg;
  toast(`${who()} grants: ${gem.name}${lucky ? '!' : ''}`, lucky ? 'gold' : 'gem');
  sfx(lucky ? 'victory' : 'loot');
  const [x, z] = fxSpot();
  spawnParticles(x, 1.3, z, lucky ? 90 : 30, [GEMS[gem.gem].hex, 0xffffff, gem.gem2 ? GEMS[gem.gem2].hex : lucky ? 0xffd860 : GEMS[gem.gem].hex], { speed: lucky ? 5 : 3, up: 5, life: lucky ? 1.4 : 0.9 });
  if (lucky) G.shake = Math.max(G.shake, 0.3);
  renderAltar();
}
function confirmRow() {
  const r = rows()[A.i];
  switch (tabId()) {
    case 'chance': gamble(); break;
    case 'sacrifice': toggleRow(); break;
    case 'fuse': if (r) fuseStack(r.fuse); break;
    default: if (r) refineLegendary(r.gem);
  }
}

export function handleAltarInput() {
  const n = rows().length;
  if (In.pressed.back || In.pressed.pause || In.pressed.inv) { closeAltar(); return; }
  if (A.kind === 'sacrifice' && (In.pressed.tabL || In.pressed.tabR)) { switchTab(In.pressed.tabR ? 1 : -1); return; }
  if (In.nav.up && n) { A.i = (A.i + n - 1) % n; sfx('menu'); renderAltar(); }
  if (In.nav.down && n) { A.i = (A.i + 1) % n; sfx('menu'); renderAltar(); }
  if (In.pressed.confirm) confirmRow();
  if (tabId() === 'sacrifice' && In.pressed.discard) sacrifice();
  if (tabId() === 'sacrifice' && In.pressed.lockItem) lockRow();
}
// lock / unlock the selected bag item right at the altar (ADR 0028); a locked item leaves the offering
function lockRow() {
  const it = rows()[A.i]; if (!it || it.all) return;
  const p = G.player;
  const trash = p.bag.filter((b) => b.trash);
  toggleLock(it); A.marked.delete(it);
  for (const b of trash) if (!b.trash) A.marked.delete(b); // the last lock went: these are no longer throwaway
  renderAltar();
}
addEventListener('click', (e) => {
  if (G.mode !== 'altar') return;
  const tb = e.target.closest('#altarTabs .atab');
  if (tb) { const d = +tb.dataset.tab - A.tab; if (d) switchTab(d); return; }
  const r = e.target.closest('#altarList .arow');
  if (r) { A.i = +r.dataset.i; confirmRow(); return; }
  const h = e.target.closest('#altarHints span');
  if (h) { const t = h.textContent; if (/Sacrifice/.test(t)) sacrifice(); else if (/Lock|Unlock/.test(t)) lockRow(); else if (/Leave/.test(t)) closeAltar(); else if (/Fuse|Refine/.test(t)) confirmRow(); else if (/Tabs/.test(t)) switchTab(1); }
});
