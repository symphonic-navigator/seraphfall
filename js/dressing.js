// Dungeon dressing (ADR 0058): what makes a hall look lived in and long abandoned.
//
//  - Wall hangings: painted decals (tools/decals/make_decals.py) on the tall walls the camera sees.
//    Three sets, and every hall picks one of them so a room reads as one place:
//      banners  tattered banners, a tapestry, a pennant, a mounted shield
//      iron     chains with shackles, a skull niche, a weapon rack, a horned trophy
//      shrine   cobwebs, a saint's alcove, a fresco fragment, a warding sigil
//    Corridors mix all three, so long passages always have something to look at.
//  - Broken floors: cracked slabs, a caved-in hole, rubble and old bones painted on the floor.
//  - Broken walls: a breach knocked into a wall, or a wall that caved in to half its height, both
//    with rubble at their foot. They look nothing like a secret room's crumbling wall (branches.js),
//    which keeps its glowing cracks and trickling dust, and they still block the way and the sight.
//  - Standing props (Tripo models): amphorae and urns you can smash like crates, candelabra that
//    light up the hall, sacks and a weathered saint. A few per hall, along the rim, never in the way.
//  - Corridor torches: long passages get a wall torch now and then.
// Everything is instanced per decal (one draw call per kind) and lies in the shared texture atlases.
import * as THREE from 'three';
import { T, W, H, makeWallTorch } from './dungeon.js'; // a cycle, used only at call time
import { rand, randi, pick } from './data.js';
import { toon, GEO, part } from './gfx.js';
import { getModel } from './assets.js';
import { DECAL_UV } from './decals_atlas.js';
import { registerBreakable } from './breakables.js';
import { makeFire } from './fire.js';

// ?dress=off builds the bare dungeon (for comparisons)
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search).get('dress') === 'off';

export const DRESS = {
  // per biome id: which wall sets hang there and how dense everything is. Biomes not listed stay bare.
  biomes: {
    cellar: {
      sets: ['banners', 'iron', 'shrine'],
      wallGap: 3,          // tiles between two wall hangings, at least
      wallChance: 0.75,    // chance a free stretch of visible wall gets one
      floorChance: 0.03,   // per floor tile away from the middle of a hall
      holeShare: 0.12,     // of the floor decals, how many are caved-in holes
      brokenChance: 0.05,  // per visible tall wall tile (then at least brokenGap apart)
      brokenGap: 7,
      props: [1, 3],       // standing props per hall
      corridorTorchGap: 9, // a wall torch every ~9 tiles of corridor wall
    },
    hell: {
      sets: ['iron'], wallGap: 4, wallChance: 0.45, floorChance: 0.03, holeShare: 0.1,
      brokenChance: 0.035, brokenGap: 8, props: [0, 2], corridorTorchGap: 0,
    },
  },
  // size of each decal: height in metres (width follows its aspect), where its top sits on the wall
  // (wall tops are at 1.6), and `floor: true` for decals lying on the ground
  decals: {
    banner: { h: 1.45, top: 1.56 }, tapestry: { h: 1.0, top: 1.52, wide: true }, pennant: { h: 1.4, top: 1.56 }, shield: { h: 1.0, top: 1.48 },
    chains: { h: 1.3, top: 1.52 }, skullniche: { h: 0.95, top: 1.36 }, weaponrack: { h: 0.85, top: 1.42, wide: true }, trophy: { h: 0.95, top: 1.5 },
    cobweb: { h: 1.1, top: 1.6 }, shrine: { h: 1.2, top: 1.46 }, fresco: { h: 1.05, top: 1.5, wide: true }, sigil: { h: 1.05, top: 1.45 },
    cracked: { floor: true, s: [1.3, 1.6] }, hole: { floor: true, s: [1.3, 1.6] }, rubble: { floor: true, s: [1.1, 1.5] }, bones: { floor: true, s: [1.0, 1.3] },
    breach: { h: 1.25, top: 1.5 },   // a ragged hole knocked into a wall
    collapse: { h: 0.7 },            // the broken brick layers of a caved-in wall (top set per wall)
  },
  setDecals: {
    banners: ['banner', 'tapestry', 'pennant', 'shield'],
    iron: ['chains', 'skullniche', 'weaponrack', 'trophy'],
    shrine: ['cobweb', 'shrine', 'fresco', 'sigil'],
  },
  floorDecals: ['cracked', 'rubble', 'bones'],
  // colour each atlas is multiplied with (values over 1 brighten)
  tint: { wall: new THREE.Color(1.45, 1.4, 1.35), floor: new THREE.Color(1.15, 0.92, 0.72), breach: new THREE.Color(1.3, 1.15, 1.0) },
  // standing props: model name, size (largest side, metres), weight when picking, breakable kind
  props: [
    { model: 'prop_amphora', size: 0.85, w: 3, breaks: 'vase', clay: 0xa8603c },
    { model: 'prop_urn', size: 0.95, w: 2, breaks: 'vase', clay: 0x4a6a54 },
    { model: 'prop_candelabra', size: 1.5, w: 2, light: true },
    { model: 'prop_sacks', size: 0.95, w: 2 },
    { model: 'prop_statue', size: 1.7, w: 1, once: true },
  ],
};

// ---------------------------------------------------------------- materials and geometry
const atlasMats = new Map();
function atlasMat(set) {
  if (atlasMats.has(set)) return atlasMats.get(set);
  const tex = new THREE.TextureLoader().load(`assets/decals/${set}.webp`);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = toon(0xffffff, { map: tex, alphaTest: 0.42, side: THREE.FrontSide });
  // the paintings carry their own shading, so they read darker than the lit walls: lift them a little;
  // the floor set (grey slabs, rubble) takes on the warm colour of the floor it lies on
  m.color.copy(DRESS.tint[set] ?? DRESS.tint.wall);
  // walls and floors sit right behind the decal: pull it forward in depth so it never flickers
  m.polygonOffset = true; m.polygonOffsetFactor = -2; m.polygonOffsetUnits = -2;
  atlasMats.set(set, m);
  return m;
}
const geoCache = new Map();
// a 1 m tall plane (width = aspect) facing +z with its uvs on the decal's cell; floor decals lie flat
function decalGeo(name, floor) {
  if (geoCache.has(name)) return geoCache.get(name);
  const d = DECAL_UV[name];
  const g = new THREE.PlaneGeometry(d.aspect, 1);
  const [u0, v0, u1, v1] = d.uv, uv = g.attributes.uv;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) ? u1 : u0, uv.getY(i) ? v1 : v0);
  if (floor) g.rotateX(-Math.PI / 2);
  geoCache.set(name, g);
  return g;
}

// ---------------------------------------------------------------- broken walls (picked before the walls are built)
/**
 * Picks the walls that broke and takes them out of the per-region wall lists, so dungeon.js builds no
 * full wall and no cap there. Returns [{ x, y, side: [dx, dy], kind: 'breach' | 'collapsed', r }].
 */
export function pickBrokenWalls(map, biome, walls, g) {
  const cfg = DRESS.biomes[biome.id];
  if (OFF || !cfg || map.isTown || map.isArena || map.isBoss || biome.islands) return [];
  const out = [];
  for (let r = 0; r < walls.length; r++) {
    const keep = [];
    for (const [x, y] of walls[r]) {
      const side = visibleFace(g, x, y);
      const ok = side && !map.crackSet?.has(y * W + x) && Math.random() < cfg.brokenChance
        && !out.some((b) => Math.hypot(b.x - x, b.y - y) < cfg.brokenGap);
      if (ok) out.push({ x, y, side, kind: Math.random() < 0.5 ? 'breach' : 'collapsed', r });
      // a breach keeps its full wall (and cap); a collapsed wall is rebuilt lower by buildDressing
      if (!ok || out[out.length - 1].kind === 'breach') keep.push([x, y]);
    }
    walls[r] = keep;
  }
  return out;
}

// the side of a wall tile that faces the camera onto open floor (+x or +z), or null
function visibleFace(g, x, y) {
  const fl = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && (g[Y * W + X] === T.FLOOR || g[Y * W + X] === T.PILLAR);
  if (fl(x, y + 1)) return [0, 1];
  if (fl(x + 1, y)) return [1, 0];
  return null;
}

// ---------------------------------------------------------------- the dressing itself
/**
 * Called by buildLevel once walls, decor and stairs stand. `blocked(x, y)` is true for tiles that must
 * stay bare (stairs, start mark, doors). Adds everything to `group`; breakable props go to `breakables`,
 * flames to `decor` (lighting.js gives them lights).
 */
export function buildDressing(map, biome, group, decor, breakables, walls, mats, broken, blocked) {
  const cfg = DRESS.biomes[biome.id];
  if (OFF || !cfg || map.isTown || map.isArena || map.isBoss || biome.islands) return;
  const g = map.grid, rid = map.roomId, nReg = walls.length;
  const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] === T.FLOOR;
  const isWall = (x, y) => x >= 0 && y >= 0 && x < W && y < H && g[y * W + x] === T.WALL;
  const lists = new Map(); // decal name -> matrices
  const put = (name, m) => { if (!lists.has(name)) lists.set(name, []); lists.get(name).push(m); };
  const taken = []; // wall decal spots, for spacing
  const torchTiles = new Set();
  // hall torches hang half a tile out of their wall tile (dungeon.js makeWallTorch, lightOff = side * 0.4)
  for (const d of decor) {
    if (d.userData.lightKind !== 'torch') continue;
    const [ox, oz] = d.userData.lightOff || [0, 0];
    const tx = Math.round(d.position.x - Math.sign(ox) * 0.5), tz = Math.round(d.position.z - Math.sign(oz) * 0.5);
    torchTiles.add(tz * W + tx); taken.push([tx, tz]);
  }
  // a hall's theme: one of the biome's wall sets, picked once per room (corridors mix)
  const theme = map.rooms.map(() => pick(cfg.sets));

  const wallDecal = (name, x, y, side, along = 0, top = null) => {
    const d = { ...DRESS.decals[name], ...(top !== null ? { top } : {}) };
    const [dx, dy] = side;
    const m = new THREE.Matrix4();
    const s = d.h;
    const rot = new THREE.Matrix4().makeRotationY(dx ? Math.PI / 2 : 0);
    // along: shift along the wall (a wide decal is centred between two tiles)
    const px = x + dx * 0.512 + (dx ? 0 : along), pz = y + dy * 0.512 + (dx ? along : 0);
    m.makeTranslation(px, d.top - s / 2, pz).multiply(rot).multiply(new THREE.Matrix4().makeScale(s, s, 1));
    put(name, m);
  };

  // 1. broken walls: breach decal, or a lower wall with a ragged top, and rubble at their foot
  const chunks = [];
  for (const b of broken) {
    const [dx, dy] = b.side;
    if (b.kind === 'breach') { if (!torchTiles.has(b.y * W + b.x)) wallDecal('breach', b.x, b.y, b.side); }
    else {
      const hh = rand(0.5, 0.75);
      // its ragged brick layers stand above the stump (the cut-out top shows what lies behind)
      wallDecal('collapse', b.x, b.y, b.side, 0, hh + 0.32);
      const w = part(GEO.box, mats[b.r].wall, 1, hh, 1, b.x, hh / 2, b.y, false);
      w.castShadow = true; w.receiveShadow = true; w.userData.dressing = 'collapsed'; group.add(w);
      // jagged bricks still standing on top, then the fallen ones
      for (let k = 0; k < 6; k++) chunks.push([b.x + (dy ? rand(-0.4, 0.4) : rand(-0.3, 0.3)), hh + rand(0.04, 0.18), b.y + (dx ? rand(-0.4, 0.4) : rand(-0.3, 0.3)), rand(0.18, 0.34), rand(0.12, 0.3)]);
    }
    for (let k = 0, n = b.kind === 'collapsed' ? randi(8, 12) : randi(4, 7); k < n; k++) chunks.push([b.x + dx * rand(0.6, 1.3) + (dy ? rand(-0.5, 0.5) : 0), 0.06, b.y + dy * rand(0.6, 1.3) + (dx ? rand(-0.5, 0.5) : 0), rand(0.12, 0.26), rand(0.08, 0.16)]);
    floorDecal('rubble', b.x + dx * 0.95, b.y + dy * 0.95, rand(0.9, 1.15));
    taken.push([b.x, b.y]);
  }
  if (chunks.length) {
    const im = new THREE.InstancedMesh(GEO.box, mats[nReg - 1].wall, chunks.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
    chunks.forEach(([x, y, z, s, h], i) => {
      e.set(rand(-0.4, 0.4), rand(0, 3), rand(-0.4, 0.4)); q.setFromEuler(e);
      im.setMatrixAt(i, m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(s, h, s * rand(0.7, 1.2))));
    });
    im.castShadow = true; im.receiveShadow = true; group.add(im);
  }

  // 2. corridor torches: long passages were dark and empty
  if (cfg.corridorTorchGap) {
    const corr = walls[nReg - 1], lit = [];
    for (const [x, y] of corr) {
      const side = visibleFace(g, x, y);
      if (!side || torchTiles.has(y * W + x) || lit.some(([a, b]) => Math.hypot(a - x, b - y) < cfg.corridorTorchGap)) continue;
      if (Math.random() < 0.35) continue;
      lit.push([x, y]); torchTiles.add(y * W + x); taken.push([x, y]);
      decor.push(...addTorch(x, y, side, group));
    }
  }

  // 3. wall hangings
  for (let r = 0; r < nReg; r++) for (const [x, y] of walls[r]) {
    const side = visibleFace(g, x, y);
    if (!side || torchTiles.has(y * W + x) || map.crackSet?.has(y * W + x)) continue;
    const [dx, dy] = side;
    if (blocked(x + dx, y + dy)) continue;
    if (taken.some(([a, b]) => Math.hypot(a - x, b - y) < cfg.wallGap)) continue;
    if (Math.random() > cfg.wallChance) continue;
    // walls facing +x are seen at a slant (the camera looks mostly along -z): fewer hangings there
    if (dx && Math.random() < 0.45) continue;
    // which room does this wall look into?
    const fr = rid[(y + dy) * W + x + dx];
    const set = fr >= 0 && map.rooms[fr] ? theme[fr] : pick(cfg.sets);
    let name = pick(DRESS.setDecals[set]);
    // a wide one needs the next tile along the wall to be free visible wall as well
    let along = 0;
    if (DRESS.decals[name].wide) {
      const nx = x + (dx ? 0 : 1), ny = y + (dx ? 1 : 0);
      const ns = isWall(nx, ny) && visibleFace(g, nx, ny);
      if (ns && ns[0] === dx && ns[1] === dy && !torchTiles.has(ny * W + nx) && !map.crackSet?.has(ny * W + nx) && !broken.some((b) => b.x === nx && b.y === ny)) along = 0.5;
      else name = pick(DRESS.setDecals[set].filter((n) => !DRESS.decals[n].wide));
    }
    wallDecal(name, x, y, side, along);
    taken.push([x, y]);
  }

  // 4. broken floors along the rims and in corridors
  function floorDecal(name, x, z, s) {
    const m = new THREE.Matrix4().makeTranslation(x, 0.013, z)
      .multiply(new THREE.Matrix4().makeRotationY(rand(0, Math.PI * 2)))
      .multiply(new THREE.Matrix4().makeScale(s, 1, s));
    put(name, m);
  }
  const floorTaken = [];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    if (!isFloor(x, y) || blocked(x, y) || Math.random() > cfg.floorChance) continue;
    const r = map.rooms[rid[y * W + x]];
    if (r && Math.hypot(x - r.cx, y - r.cy) < Math.min(r.w, r.h) * 0.3) continue; // the middle stays clean for the fight
    if (floorTaken.some(([a, b]) => Math.hypot(a - x, b - y) < 2.5)) continue;
    floorTaken.push([x, y]);
    const name = Math.random() < cfg.holeShare ? 'hole' : pick(DRESS.floorDecals);
    floorDecal(name, x + rand(-0.2, 0.2), y + rand(-0.2, 0.2), rand(...DRESS.decals[name].s));
  }

  // one instanced mesh per decal kind
  for (const [name, ms] of lists) {
    const d = DECAL_UV[name];
    const im = new THREE.InstancedMesh(decalGeo(name, !!DRESS.decals[name].floor), atlasMat(d.set), ms.length);
    ms.forEach((m, i) => im.setMatrixAt(i, m));
    im.receiveShadow = true; im.castShadow = false;
    im.userData.dressing = name;
    group.add(im);
  }

  // 5. standing props along the rims of the halls
  let statue = false;
  for (const r of map.rooms) {
    if (r.boss) continue;
    for (let k = 0, n = randi(...cfg.props); k < n; k++) {
      let p = weighted(DRESS.props);
      if (p.once && statue) p = DRESS.props[0];
      for (let t = 0; t < 14; t++) {
        const x = randi(r.x, r.x + r.w - 1), y = randi(r.y, r.y + r.h - 1);
        if (!isFloor(x, y) || blocked(x, y)) continue;
        const wall = [[-1, 0], [0, -1], [1, 0], [0, 1]].find(([ax, ay]) => isWall(x + ax, y + ay));
        if (!wall || floorTaken.some(([a, b]) => Math.hypot(a - x, b - y) < 1.2)) continue;
        const o = makeProp(p, x - wall[0] * 0.12, y - wall[1] * 0.12, Math.atan2(-wall[0], -wall[1]));
        if (!o) break;
        group.add(o);
        floorTaken.push([x, y]);
        if (p.breaks) registerBreakable(breakables, p.breaks, o, o.position.x, o.position.z);
        if (p.light) decor.push(o);
        o.userData.dressing = p.model;
        if (p.once) statue = true;
        break;
      }
    }
  }
}

function weighted(list) {
  let t = Math.random() * list.reduce((s, p) => s + p.w, 0);
  for (const p of list) if ((t -= p.w) <= 0) return p;
  return list[0];
}

// a prop standing on (x, z), turned to face away from its wall
function makeProp(p, x, z, ry) {
  const m = getModel(p.model, p.size);
  if (!m) return null;
  const g = new THREE.Group();
  g.add(m);
  g.position.set(x, 0, z);
  g.rotation.y = ry + rand(-0.5, 0.5);
  if (p.clay) g.userData.clay = p.clay; // colour of its sherds (breakables.js)
  if (p.light) {
    // three candle flames on the arms; lighting.js lends the group a light ('candle')
    const top = m.userData.top, dims = m.userData.dims;
    const f = new THREE.Group();
    for (const ox of [-0.32, 0, 0.32]) {
      const fl = makeFire(0.035, 0.11, 'torch');
      fl.position.set(top.x + ox * dims.x, top.y + (ox ? -0.03 : 0.04), top.z);
      f.add(fl);
    }
    g.add(f);
    g.userData.flame = f; g.userData.lightKind = 'candle';
  }
  return g;
}

// a wall torch on a corridor wall (the same model as in the halls)
function addTorch(x, y, side, group) {
  const t = makeWallTorch(side[0], side[1]);
  t.position.x += x; t.position.z += y;
  group.add(t);
  return [t];
}
