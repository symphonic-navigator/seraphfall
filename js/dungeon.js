// Procedural dungeon generation (Diablo-1 style rooms + corridors) and level mesh building.
import * as THREE from 'three';
import { makeFire } from './fire.js';
import { G } from './state.js';
import { rand, randi, pick, biomeFor, MAX_LEVEL, BIOMES } from './data.js';
import { makeBiomePortal } from './portal.js';
import { toon, toonC, basicC, GEO, part } from './gfx.js';
import { texturesEnabled, surfaceTextures, applySurface, texMat } from './textures.js';
import { carveBranches, buildCracks } from './branches.js';
import { getModel } from './assets.js';
import { addBleed } from './bleed.js';
import { registerBreakable } from './breakables.js';
import { pickBrokenWalls, buildDressing } from './dressing.js';
import { shapeOrganicRoom, wobbleOffsets, buildForestDecor, makeForestPillar } from './forest.js';
import { placeStairs, shaftTiles, makeStairsDown, makeStairsUp } from './stairs.js';
import { HEAVEN, buildHeavenLevel, buildHeavenDecor } from './heaven.js';
import { carveLava, buildLava } from './lava.js';
import { buildWaterfalls } from './waterfall.js';

// 128 x 128 tiles: four times the area of the original 64 x 64 depths.
export const W = 128, H = 128;
export const T = { VOID: 0, FLOOR: 1, WALL: 2, PILLAR: 3, LAVA: 4 }; // LAVA: hell's molten pools (lava.js)

// Room and corridor sizes (ADR 0047). Halls were 7-13 x 7-12 tiles with 2-wide corridors: too cramped to
// kite, dodge and lay traps. Now ~25 % more floor per hall (mean 11 x 11 vs 10 x 9.5) and 3-wide corridors; the number of halls and the
// foes per hall stay the same, so the fights spread out instead of getting bigger.
export const LAYOUT = {
  roomW: [8, 14],   // hall width in tiles (min, max)
  roomH: [8, 14],   // hall depth in tiles
  roomGap: 3,       // rock kept between two halls
  corridorW: 3,     // corridor width in tiles (side chambers too; secret passages stay 2)
  pillarMin: 10,    // halls at least this wide and deep get 1-3 pillars
  sanctum: [17, 15], // the Archon's hall (boss depth), unchanged: its fight is tuned to it
};
// tile offsets across a corridor's centre line: 2 -> [0, 1], 3 -> [-1, 0, 1]
export function corridorSpan(cw = LAYOUT.corridorW) {
  const lo = -Math.floor((cw - 1) / 2);
  return Array.from({ length: cw }, (_, i) => lo + i);
}

// The stairs hall's gate tiles must form straight mouths, each at most one corridor wide (one gate per entrance).
export function straightMouths(doorTiles, w, cw = LAYOUT.corridorW) {
  const left = new Set(doorTiles.map(([x, y]) => y * w + x));
  while (left.size) {
    const [first] = left; left.delete(first);
    const q = [first], xs = new Set(), ys = new Set();
    let n = 0;
    while (q.length) {
      const c = q.pop(); n++; xs.add(c % w); ys.add((c / w) | 0);
      for (const nb of [c + 1, c - 1, c + w, c - w]) if (left.has(nb)) { left.delete(nb); q.push(nb); }
    }
    if (n > cw || (xs.size > 1 && ys.size > 1)) return false;
  }
  return true;
}

// ---------------------------------------------------------------- generation
export function generate(L, opts = {}) { // opts.lair: carve a Unique boss's chamber (ADR 0088)
  for (let attempt = 0; attempt < 60; attempt++) {
    const m = tryGenerate(L, opts);
    if (m && (!opts.lair || attempt > 30 || m.rooms.some((r) => r.lair))) return m; // one map in sixty has no room for it: roll again
  }
  throw new Error('dungeon generation failed');
}

function tryGenerate(L, opts) {
  const grid = new Uint8Array(W * H);
  const roomId = new Int16Array(W * H).fill(-1);
  const rooms = [];
  const isBoss = L === MAX_LEVEL;
  // the boss depth stays compact: the old 64 x 64 footprint and 10 rooms
  const nRooms = isBoss ? 10 : Math.min(26, 18 + L);
  const SW = isBoss ? 64 : W, SH = isBoss ? 64 : H;
  const overlaps = (a, b, m) => a.x - m < b.x + b.w && a.x + a.w + m > b.x && a.y - m < b.y + b.h && a.y + a.h + m > b.y;

  if (isBoss) {
    const [w, h] = LAYOUT.sanctum;
    rooms.push({ x: randi(3, SW - w - 3), y: randi(3, SH - h - 3), w, h, boss: true });
  }
  for (let tries = 0; tries < 2500 && rooms.length < nRooms; tries++) {
    const w = randi(...LAYOUT.roomW), h = randi(...LAYOUT.roomH);
    const r = { x: randi(2, SW - w - 2), y: randi(2, SH - h - 2), w, h };
    if (rooms.every((o) => !overlaps(r, o, LAYOUT.roomGap))) rooms.push(r);
  }
  if (rooms.length < (isBoss ? 6 : Math.min(nRooms, 14))) return null;
  rooms.forEach((r, i) => { r.id = i; r.cx = r.x + r.w / 2; r.cy = r.y + r.h / 2; r.enemies = []; r.cleared = false; r.clean = 0; r.visited = false; });

  const organic = !isBoss && !!biomeFor(L).organic; // forest depths: rounded rooms, meandering paths (forest.js)
  const islands = !!biomeFor(L).islands; // heaven: round floating islands (heaven.js); the Archon's sanctum stays square
  for (const r of rooms) {
    if (organic) shapeOrganicRoom(r, grid, roomId, W, T.FLOOR);
    else if (islands && !r.boss) shapeOrganicRoom(r, grid, roomId, W, T.FLOOR, HEAVEN.roomNoise);
    else for (let y = r.y; y < r.y + r.h; y++) for (let x = r.x; x < r.x + r.w; x++) { grid[y * W + x] = T.FLOOR; roomId[y * W + x] = r.id; }
  }

  // MST (Prim) over room centers
  const inTree = new Set([0]); const edges = [];
  while (inTree.size < rooms.length) {
    let best = null;
    for (const a of inTree) for (const b of rooms) {
      if (inTree.has(b.id)) continue;
      const d = Math.hypot(rooms[a].cx - b.cx, rooms[a].cy - b.cy);
      if (!best || d < best.d) best = { a, b: b.id, d };
    }
    edges.push([best.a, best.b]); inTree.add(best.b);
  }
  // tree hop distances to pick start/stairs (stairs = farthest leaf from start)
  const adj = rooms.map(() => []);
  for (const [a, b] of edges) { adj[a].push(b); adj[b].push(a); }
  const distFrom = (s) => { const d = rooms.map(() => -1); d[s] = 0; const q = [s]; while (q.length) { const c = q.shift(); for (const n of adj[c]) if (d[n] < 0) { d[n] = d[c] + Math.hypot(rooms[c].cx - rooms[n].cx, rooms[c].cy - rooms[n].cy); q.push(n); } } return d; };

  let start, stairs;
  if (isBoss) {
    stairs = 0;
    const d = distFrom(0); start = d.indexOf(Math.max(...d));
    if (adj[0].length !== 1) return null; // boss arena must be a leaf
  } else {
    // pick the leaf pair with largest separation
    let best = -1;
    for (const s of rooms) {
      const d = distFrom(s.id);
      d.forEach((v, j) => { if (v > best && adj[j].length === 1 && j !== s.id) { best = v; start = s.id; stairs = j; } });
    }
  }
  if (start === undefined || stairs === undefined || start === stairs) return null;
  const sR = rooms[stairs];

  // carve corridors (LAYOUT.corridorW wide, L-shaped). Avoid cutting through the stairs room.
  const span = corridorSpan(), lo = span[0], hi = span[span.length - 1];
  const cm = 1 + Math.max(-lo, hi); // a corridor's centre line this close to the stairs room would touch its wall ring
  const crossesStairs = (pts) => pts.some(([x, y]) => x >= sR.x - cm && x < sR.x + sR.w + cm && y >= sR.y - cm && y < sR.y + sR.h + cm);
  const pathPts = (ax, ay, bx, by, hFirst) => {
    const pts = [];
    const sx = Math.sign(bx - ax) || 1, sy = Math.sign(by - ay) || 1;
    if (hFirst) { for (let x = ax; x !== bx + sx; x += sx) pts.push([x, ay]); for (let y = ay; y !== by + sy; y += sy) pts.push([bx, y]); }
    else { for (let y = ay; y !== by + sy; y += sy) pts.push([ax, y]); for (let x = ax; x !== bx + sx; x += sx) pts.push([x, by]); }
    return pts;
  };
  const entersStraight = (pts, cx, cy) => pts.every(([x, y]) => x === cx || y === cy || !crossesStairs([[x, y]]));
  const extra = [];
  for (let i = 0; i < 6; i++) {
    const a = randi(0, rooms.length - 1), b = randi(0, rooms.length - 1);
    if (a !== b && a !== stairs && b !== stairs) extra.push([a, b]);
  }
  for (const [ai, bi] of [...edges, ...extra]) {
    const a = rooms[ai], b = rooms[bi];
    const ax = Math.floor(a.cx), ay = Math.floor(a.cy), bx = Math.floor(b.cx), by = Math.floor(b.cy);
    const involvesStairs = ai === stairs || bi === stairs;
    const hf = Math.random() < 0.5;
    let pts = pathPts(ax, ay, bx, by, hf);
    if (involvesStairs) {
      // the corridor must run straight into the stairs hall: near the hall, only its last leg along the hall's centre
      // line. An L whose other leg grazes the hall's wall would open a whole side, sealed by a row of gates.
      const [cx, cy] = ai === stairs ? [ax, ay] : [bx, by];
      if (!entersStraight(pts, cx, cy)) pts = pathPts(ax, ay, bx, by, !hf);
      if (!entersStraight(pts, cx, cy)) return null;
    } else if (crossesStairs(pts)) {
      pts = pathPts(ax, ay, bx, by, !hf);
      if (crossesStairs(pts)) continue; // connectivity check below rejects the map if this was needed
    }
    const nearStairs = (x, y) => x >= sR.x - 3 && x < sR.x + sR.w + 3 && y >= sR.y - 3 && y < sR.y + sR.h + 3;
    const square = span.flatMap((oy) => span.map((ox) => [ox, oy]));
    for (const [x, y] of pts) for (const [ox, oy] of [...square, ...((organic && !nearStairs(x, y) && wobbleOffsets(x, y, lo, hi)) || [])]) {
      const X = x + ox, Y = y + oy;
      if (X < 1 || Y < 1 || X >= W - 1 || Y >= H - 1) continue;
      if (grid[Y * W + X] === T.VOID) grid[Y * W + X] = T.FLOOR;
    }
  }
  // walls around every floor tile
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y * W + x] !== T.VOID) continue;
    let near = false;
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) {
      const X = x + ox, Y = y + oy;
      if (X >= 0 && Y >= 0 && X < W && Y < H && grid[Y * W + X] === T.FLOOR) { near = true; break; }
    }
    if (near) grid[y * W + x] = T.WALL;
  }
  // door tiles: floor tiles in the ring just outside the stairs room
  const doorTiles = [];
  for (let y = sR.y - 1; y <= sR.y + sR.h; y++) for (let x = sR.x - 1; x <= sR.x + sR.w; x++) {
    const ring = x === sR.x - 1 || x === sR.x + sR.w || y === sR.y - 1 || y === sR.y + sR.h;
    if (ring && grid[y * W + x] === T.FLOOR) doorTiles.push([x, y]);
  }
  if (doorTiles.length === 0 || doorTiles.length > 3 * LAYOUT.corridorW) return null; // at most ~3 corridor mouths
  if (!straightMouths(doorTiles, W)) return null; // one gate per entrance, never a row of them along a wall
  const doorSet = new Set(doorTiles.map(([x, y]) => y * W + x));

  // connectivity: every room except stairs reachable from start with doors closed; stairs reachable with doors open
  const reach = (blockDoors) => {
    const seen = new Uint8Array(W * H);
    const s = rooms[start]; const si = Math.floor(s.cy) * W + Math.floor(s.cx);
    const q = [si]; seen[si] = 1;
    while (q.length) {
      const c = q.pop(); const cx = c % W, cy = (c / W) | 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const n = (cy + dy) * W + cx + dx;
        if (seen[n] || grid[n] !== T.FLOOR || (blockDoors && doorSet.has(n))) continue;
        seen[n] = 1; q.push(n);
      }
    }
    return seen;
  };
  const closed = reach(true), open = reach(false);
  for (const r of rooms) {
    const i = Math.floor(r.cy) * W + Math.floor(r.cx);
    if (r.id === stairs) { if (!open[i] || closed[i]) return null; }
    else if (!closed[i]) return null;
  }
  // pillars inside large rooms (never on center line)
  for (const r of rooms) {
    if (r.id === start || (!r.boss && (r.w < LAYOUT.pillarMin || r.h < LAYOUT.pillarMin))) continue;
    const n = r.boss ? 4 : randi(1, 3);
    const spots = r.boss
      // the Archon's sanctum: eight pillars, cover from its Gaze
      ? [[r.x + 4, r.y + 4], [r.x + r.w - 5, r.y + 4], [r.x + 4, r.y + r.h - 5], [r.x + r.w - 5, r.y + r.h - 5],
        [Math.floor(r.cx), r.y + 3], [Math.floor(r.cx), r.y + r.h - 4], [r.x + 3, Math.floor(r.cy) - 2], [r.x + r.w - 4, Math.floor(r.cy) + 2]]
      : Array.from({ length: n }, () => [randi(r.x + 2, r.x + r.w - 3), randi(r.y + 2, r.y + r.h - 3)]);
    for (const [x, y] of spots) {
      if (Math.abs(x - r.cx) < 2 && Math.abs(y - r.cy) < 2) continue;
      if (grid[y * W + x] !== T.FLOOR) continue; // organic rooms: the spot may lie outside the rounded rim
      grid[y * W + x] = T.PILLAR;
    }
  }
  // key room: a non-start, non-stairs room far from start
  const dS = distFrom(start);
  const candidates = rooms.filter((r) => r.id !== start && r.id !== stairs).sort((a, b) => dS[b.id] - dS[a.id]);
  const keyRoom = pick(candidates.slice(0, Math.max(1, Math.ceil(candidates.length / 2)))).id;

  rooms[start].cleared = true; rooms[start].start = true;
  rooms[stairs].stairs = true;
  const map = { L, W, H, grid, roomId, rooms, start, stairs, keyRoom, doorTiles, doorSet, isBoss };
  carveBranches(map, !!opts.lair); // optional side chambers and secret rooms (js/branches.js)
  if (!isBoss && biomeFor(L).id === 'hell') carveLava(map, T); // pools, rivers and falls of lava (js/lava.js)
  return map;
}

// ---------------------------------------------------------------- queries
export function tileAt(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  if (tx < 0 || tz < 0 || tx >= W || tz >= H) return T.VOID;
  return G.map.grid[tz * W + tx];
}
export function walkable(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  if (tx < 0 || tz < 0 || tx >= W || tz >= H) return false;
  const i = tz * W + tx;
  if (G.map.grid[i] !== T.FLOOR) return false;
  if (G.map.doorSet.has(i) && !G.map.doorsOpen) return false;
  if (G.map.blockSet?.has(i)) return false; // the flight of a staircase (stairs.js)
  return true;
}
// like walkable, but shots and sight pass over the stair shafts and over lava
export function passable(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  if (tx < 0 || tz < 0 || tx >= W || tz >= H) return false;
  const i = tz * W + tx;
  if (G.map.grid[i] !== T.FLOOR && G.map.grid[i] !== T.LAVA) return false;
  return !(G.map.doorSet.has(i) && !G.map.doorsOpen);
}
// Where a shot from (x0, z0) to (x1, z1) meets a wall or the closed gate: the first blocked point, or null.
// Swept, because in one slow frame an arrow flies further than a gate is thick (ADR 0105).
export function shotBlocked(x0, z0, x1, z1) {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / 0.2));
  for (let i = 1; i <= n; i++) { const k = i / n, x = x0 + (x1 - x0) * k, z = z0 + (z1 - z0) * k; if (!passable(x, z)) return { x, z }; }
  return null;
}
// The tiles sealed off by the gate: everything reachable from the stairs hall without passing a gate tile.
const sealedTiles = new WeakMap();
function behindGate(map, x, z) {
  let set = sealedTiles.get(map);
  if (!set) {
    set = new Set(); sealedTiles.set(map, set);
    const r = map.rooms[map.stairs], s = Math.floor(r.cy) * W + Math.floor(r.cx), q = [s];
    set.add(s);
    while (q.length) {
      const c = q.pop();
      for (const n of [c + 1, c - 1, c + W, c - W]) {
        if (set.has(n) || map.doorSet.has(n) || map.grid[n] === undefined || map.grid[n] === T.WALL || map.grid[n] === T.VOID) continue;
        set.add(n); q.push(n);
      }
    }
  }
  return set.has(Math.floor(z + 0.5) * W + Math.floor(x + 0.5));
}
// Does the closed gate stand between two points? Nothing may reach across it, whatever its range (ADR 0105).
export function gateBetween(x0, z0, x1, z1) {
  const map = G.map;
  if (!map || map.doorsOpen || !map.doorSet?.size) return false;
  return behindGate(map, x0, z0) !== behindGate(map, x1, z1);
}
export function roomAt(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  if (tx < 0 || tz < 0 || tx >= W || tz >= H) return -1;
  return G.map.roomId[tz * W + tx];
}
// circle vs grid
export function freeAt(x, z, r) {
  return walkable(x - r, z - r) && walkable(x + r, z - r) && walkable(x - r, z + r) && walkable(x + r, z + r);
}
export function moveCircle(e, dx, dz) {
  const r = Math.min(e.r * 0.8, 0.42); // big enemies still fit through 2-wide secret passages
  if (freeAt(e.pos.x + dx, e.pos.z, r)) e.pos.x += dx;
  if (freeAt(e.pos.x, e.pos.z + dz, r)) e.pos.z += dz;
}
// A dodge roll may cross lava when the spot it ends on is floor (ADR 0110). Follows the whole roll from e along
// `dir` as if lava were floor (walls, the closed gate and stairs still stop it or let it slide, like moveCircle)
// and returns the path to roll along, or null when no lava is in the way or the roll would end in it.
const ROLL_STEP = 0.05;
export function rollOverLava(e, dir, dist) {
  if (!G.map?.lava?.length) return null;
  const r = Math.min(e.r * 0.8, 0.42);
  const over = (x, z) => walkable(x, z) || tileAt(x, z) === T.LAVA;
  const open = (x, z) => over(x - r, z - r) && over(x + r, z - r) && over(x - r, z + r) && over(x + r, z + r);
  const path = [[e.pos.x, e.pos.z]], n = Math.ceil(dist / ROLL_STEP), dx = dir.x * dist / n, dz = dir.z * dist / n;
  let { x, z } = e.pos, lava = false;
  for (let i = 0; i < n; i++) {
    if (open(x + dx, z)) x += dx;
    if (open(x, z + dz)) z += dz;
    if (!freeAt(x, z, r)) lava = true;
    path.push([x, z]);
  }
  if (!lava || !walkable(x, z)) return null;
  if (freeAt(x, z, r)) return path;
  // the hero stands on floor but the body still hangs over the bank: shift to the nearest spot clear of it
  const a0 = Math.atan2(dir.x, dir.z);
  for (let d = 0.05; d <= r + 0.05; d += 0.05) for (const k of [0, 1, -1, 2, -2, 3, -3, 4]) {
    const a = a0 + k * Math.PI / 4, ex = x + Math.sin(a) * d, ez = z + Math.cos(a) * d;
    if (freeAt(ex, ez, r)) return path.map(([px, pz], i) => [px + (ex - x) * i / n, pz + (ez - z) * i / n]);
  }
  return null;
}
export function lineClear(x0, z0, x1, z1) {
  const d = Math.hypot(x1 - x0, z1 - z0); const n = Math.ceil(d / 0.35);
  for (let i = 1; i < n; i++) { const k = i / n; if (!passable(x0 + (x1 - x0) * k, z0 + (z1 - z0) * k)) return false; }
  return true;
}

// BFS flow field toward a target tile (for enemy pathing)
export function computeFlow(px, pz) {
  const dist = G.flow || (G.flow = new Int16Array(W * H));
  dist.fill(-1);
  const sx = Math.floor(px + 0.5), sz = Math.floor(pz + 0.5);
  if (sx < 0 || sz < 0 || sx >= W || sz >= H) return;
  const q = new Int32Array(W * H); let h = 0, t = 0;
  const si = sz * W + sx; dist[si] = 0; q[t++] = si;
  const grid = G.map.grid, doors = G.map.doorSet, open = G.map.doorsOpen, block = G.map.blockSet;
  while (h < t) {
    const c = q[h++]; const cx = c % W, cz = (c / W) | 0; const dc = dist[c];
    if (dc > 90) continue;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const n = nz * W + nx;
      if (dist[n] >= 0 || grid[n] !== T.FLOOR || (!open && doors.has(n)) || block?.has(n)) continue;
      if (dx && dz && (grid[cz * W + nx] !== T.FLOOR || grid[nz * W + cx] !== T.FLOOR)) continue;
      dist[n] = dc + 1; q[t++] = n;
    }
  }
}
// BFS path between two world points (8-dir, no corner cutting). Returns [[x,z],...] tile centers or null.
export function findPath(x0, z0, x1, z1) {
  const sx = Math.floor(x0 + 0.5), sz = Math.floor(z0 + 0.5), tx = Math.floor(x1 + 0.5), tz = Math.floor(z1 + 0.5);
  const grid = G.map.grid, doors = G.map.doorSet, open = G.map.doorsOpen, block = G.map.blockSet;
  const prev = new Int32Array(W * H).fill(-1);
  const si = sz * W + sx, ti = tz * W + tx;
  // written so that NaN fails too: with a NaN target the walk back below would never end (ADR 0100)
  if (!(si >= 0 && ti >= 0 && si < W * H && ti < W * H)) return null;
  const q = new Int32Array(W * H); let h = 0, t = 0; q[t++] = si; prev[si] = si;
  while (h < t) {
    const c = q[h++]; if (c === ti) break;
    const cx = c % W, cz = (c / W) | 0;
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const n = nz * W + nx;
      if (prev[n] >= 0 || grid[n] !== T.FLOOR || (!open && doors.has(n)) || block?.has(n)) continue;
      if (dx && dz && (grid[cz * W + nx] !== T.FLOOR || grid[nz * W + cx] !== T.FLOOR)) continue;
      prev[n] = c; q[t++] = n;
    }
  }
  if (prev[ti] < 0) return null;
  const path = []; let c = ti;
  while (c !== si) { path.push([c % W, (c / W) | 0]); c = prev[c]; }
  return path.reverse();
}
export function flowDist(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  if (!G.flow || tx < 0 || tz < 0 || tx >= W || tz >= H) return -1;
  return G.flow[tz * W + tx];
}

export function flowStep(x, z) {
  const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
  const d = G.flow; if (!d) return null;
  let best = null, bd = d[tz * W + tx] >= 0 ? d[tz * W + tx] : 9999;
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const nx = tx + dx, nz = tz + dz;
    if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
    const v = d[nz * W + nx];
    if (v >= 0 && v < bd) { bd = v; best = [nx, nz]; }
  }
  return best;
}

// ---------------------------------------------------------------- mesh building
const tileGeo = new THREE.BoxGeometry(1, 0.3, 1).translate(0, -0.15, 0);
const wallGeo = new THREE.BoxGeometry(1, 1.6, 1).translate(0, 0.8, 0);
const lowWallGeo = new THREE.BoxGeometry(1, 0.45, 1).translate(0, 0.225, 0);
const capGeo = new THREE.BoxGeometry(1.04, 0.12, 1.04);

export function buildLevel(map) {
  const biome = map.biome || biomeFor(map.L);
  const group = new THREE.Group();
  const mats = []; // per region: { floor, wall, cap }
  const corrupted = biome.id === 'heaven';
  const pal = corrupted ? biome.corrupt : biome;
  const textured = texturesEnabled && !!biome.tex;
  const tint = textured && biome.tex.tint; // undefined for heaven: the palette itself tints the marble
  const capFlat = biome.cap ?? (biome.id === 'heaven' ? 0x6a2a6a : biome.id === 'hell' ? 0x5a2418 : 0xa88a64);
  const regionMats = (isCorr) => {
    const fFlat = isCorr ? pal.corridor : pal.floor;
    const m = {
      floor: toon(tint ? (isCorr ? tint.corridor : tint.floor) : fFlat),
      wall: toon(tint ? tint.wall : pal.wall),
      cap: toon(tint ? 0xffffff : capFlat),
    };
    if (textured) {
      // heaven's cap texture is grey engraved metal: the palette (violet -> gold) tints it as before
      applySurface(m.cap, surfaceTextures(biome.tex.set ?? biome.id, 'cap', 'a'), capFlat, 0.5);
      applySurface(m.floor, surfaceTextures(biome.tex.set ?? biome.id, 'floor', biome.tex.floor, null, biome.tex.glow), fFlat);
      applySurface(m.wall, surfaceTextures(biome.tex.set ?? biome.id, 'wall', biome.tex.wall, null, biome.tex.glow), pal.wall);
    }
    return m;
  };
  const nReg = map.rooms.length + 1; // last = corridors
  for (let i = 0; i < nReg; i++) mats.push(regionMats(i === nReg - 1));

  // collect tiles per region
  const floors = Array.from({ length: nReg }, () => []);
  const walls = Array.from({ length: nReg }, () => []);
  const lows = Array.from({ length: nReg }, () => []);
  const g = map.grid, rid = map.roomId;
  // staircases: where they go and which tiles they block (stairs.js). Heaven and the way into it keep the portal.
  const portalExit = map.L === 6 || biome.id === 'heaven';
  const stairs = map.isTown || map.isArena ? { down: null, up: null } : placeStairs(map, { down: !map.isBoss && !portalExit, up: map.L > 1 });
  const shaft = new Set(stairs.down ? shaftTiles(stairs.down).map(([x, y]) => y * W + x) : []);
  const regionOfWall = (x, y) => {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
      const X = x + dx, Y = y + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      if (g[Y * W + X] !== T.WALL && g[Y * W + X] !== T.VOID && rid[Y * W + X] >= 0) return rid[Y * W + X];
    }
    return nReg - 1;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const t = g[y * W + x];
    if (shaft.has(y * W + x)) continue; // the down stairs' pit has no floor
    if (t === T.FLOOR || t === T.PILLAR) floors[rid[y * W + x] >= 0 ? rid[y * W + x] : nReg - 1].push([x, y]);
    else if (t === T.WALL && !map.crackSet?.has(y * W + x)) { // crumbling walls are built by branches.js
      // walls between the camera (+x,+z) and the floor are kept low so they don't hide the action
      const f = (X, Y) => X >= 0 && Y >= 0 && X < W && Y < H && g[Y * W + X] !== T.WALL && g[Y * W + X] !== T.VOID;
      const front = (f(x - 1, y) || f(x, y - 1) || f(x - 1, y - 1)) && !f(x + 1, y) && !f(x, y + 1);
      (front ? lows : walls)[regionOfWall(x, y)].push([x, y]);
    }
  }
  const m4 = new THREE.Matrix4(); const c = new THREE.Color();
  const inst = (geo, mat, list, colorVar, receive = true) => {
    if (!list.length) return null;
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach(([x, y], i) => {
      m4.makeTranslation(x, 0, y); im.setMatrixAt(i, m4);
      const v = textured
        ? (colorVar ? 0.95 + Math.random() * 0.07 : 0.93 + Math.random() * 0.08)
        : colorVar ? (((x + y) & 1) ? 0.94 : 1.0) * (0.92 + Math.random() * 0.1) : 0.9 + Math.random() * 0.12;
      im.setColorAt(i, c.setRGB(v, v, v));
    });
    im.receiveShadow = receive; im.castShadow = !colorVar;
    group.add(im);
    return im;
  };
  const islands = !!biome.islands && !map.isTown;
  const heaven = islands ? buildHeavenLevel(map, group, mats, floors, W, T) : null;
  // some walls broke: they leave the wall lists here and dressing.js builds them (ADR 0058)
  const broken = pickBrokenWalls(map, biome, walls, g);
  if (!islands) for (let r = 0; r < nReg; r++) {
    inst(tileGeo, mats[r].floor, floors[r], true);
    inst(wallGeo, mats[r].wall, walls[r], false);
    inst(lowWallGeo, mats[r].wall, lows[r], false);
    // caps on tall walls
    const cap = inst(capGeo, mats[r].cap, walls[r], false, false);
    if (cap) for (let i = 0; i < walls[r].length; i++) { const [x, y] = walls[r][i]; m4.makeTranslation(x, 1.62, y); cap.setMatrixAt(i, m4); }
  }

  buildCracks(map, group, mats, biome);

  // pillars
  const decor = [], pillars = [];
  const breakables = []; // crates / barrels the player can smash (breakables.js)
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (g[y * W + x] === T.PILLAR && !map.isTown) { const p = makePillar(biome, x, y); group.add(p); pillars.push(p); }

  // biome decor
  let cloudMat = null;
  if (biome.id === 'cellar') {
    // torches on tall walls bordering rooms
    for (let r = 0; r < nReg - 1; r++) walls[r].forEach(([x, y], i) => {
      if (i % 7 !== 3) return;
      // mount on the face that looks onto the floor
      const side = [[1, 0], [-1, 0], [0, 1], [0, -1]].find(([dx, dy]) => g[(y + dy) * W + x + dx] === T.FLOOR);
      if (!side) return;
      const t = makeWallTorch(side[0], side[1]); t.position.x += x; t.position.z += y;
      group.add(t); decor.push(t);
    });
    // barrels / crates in room corners
    for (const r of map.rooms) {
      if (Math.random() < 0.6) { const c = makeCrate(r.x + 0.1, r.y + 0.1); group.add(c); registerBreakable(breakables, 'crate', c, c.position.x, c.position.z); }
      if (Math.random() < 0.5) { const b = makeBarrel(r.x + r.w - 1.1, r.y + 0.2); group.add(b); registerBreakable(breakables, 'barrel', b, b.position.x, b.position.z); }
    }
  } else if (biome.id === 'hell') {
    // glowing lava cracks
    const crackMat = basicC(0xff5a10);
    for (let i = 0; i < 160; i++) {
      const x = randi(0, W - 1), y = randi(0, H - 1);
      if (g[y * W + x] !== T.FLOOR) continue;
      const m = new THREE.Mesh(GEO.plane, crackMat);
      m.scale.set(rand(0.08, 0.16), 1, rand(0.5, 1.1));
      m.rotation.y = rand(0, Math.PI);
      m.position.set(x + rand(-0.3, 0.3), 0.012, y + rand(-0.3, 0.3));
      group.add(m);
    }
    // the abyss below the level is drawn by backdrop.js
    buildLava(map, group, decor); // molten pools, rivers and falls (lava.js)
    // braziers
    for (const r of map.rooms) if (!r.start) { const b = makeBrazier(); b.position.set(r.x + 0.6, 0, r.y + 0.6); group.add(b); decor.push(b); }
  } else if (biome.id === 'forest') {
    buildForestDecor(map, biome, group, decor, walls, W, T);
  } else if (biome.id === 'town') {
    // town decor is added by town.js
  } else {
    // the sky below the level is drawn by backdrop.js; heaven's floating paths add rings, clouds and rifts
    if (islands) buildHeavenDecor(map, group, decor, mats, floors, W, T, heaven); // animates its own clouds
    if (islands) buildWaterfalls(map, group, decor, floors, W, T); // turn holy once every hall is cleared
    // golden braziers
    for (const r of map.rooms) if (!r.start) { const b = makeBrazier(true); b.position.set(r.x + 0.6, 0, r.y + 0.6); group.add(b); decor.push(b); }
  }

  if (biome.bleed && biome.bleedLook !== false && !map.isTown) addBleed(map, biome, group, decor, W, T);

  // stairs / portal / start marker
  const sR = map.rooms[map.stairs], st = map.rooms[map.start];
  let stairsPos = { x: Math.floor(sR.cx), z: Math.floor(sR.cy) }, stairsDown = null, stairsUp = null;
  if (stairs.down) {
    stairsPos = { x: stairs.down.x, z: stairs.down.z };
    stairsDown = makeStairsDown(biome); stairsDown.position.set(stairs.down.x, 0, stairs.down.z); group.add(stairsDown); decor.push(stairsDown);
  } else if (!map.isBoss && !map.isTown && !map.isArena) {
    const s = makePortal(biome);
    s.position.set(stairsPos.x, 0, stairsPos.z); group.add(s); decor.push(s);
  }
  // nothing of the biome dressing (cracks, decals, rubble, mushrooms) may lie on a staircase
  for (const sd of [stairs.down, stairs.up]) {
    if (!sd) continue;
    const inside = (o) => !o.isInstancedMesh && Math.abs(o.position.x - sd.x) < 1.25 && o.position.z > sd.z - 2.75 && o.position.z < sd.z + 0.75;
    for (const o of [...group.children]) {
      if (o === stairsDown || !inside(o) || breakables.some((b) => b.mesh === o)) continue;
      group.remove(o);
      const k = decor.indexOf(o); if (k >= 0) decor.splice(k, 1);
    }
  }
  if (stairs.up) {
    stairsUp = makeStairsUp(biome); stairsUp.position.set(stairs.up.x, 0, stairs.up.z); group.add(stairsUp); decor.push(stairsUp);
  } else if (!map.isTown && !map.isArena) { const up = makeStartMark(biome); up.position.set(Math.floor(st.cx), 0, Math.floor(st.cy)); group.add(up); }

  // doors (gates)
  const doors = [];
  const barMat = toonC(biome.bars, biome.id === 'heaven' ? 0x806010 : 0, biome.id === 'heaven' ? 0.4 : 0);
  for (const [x, y] of map.doorTiles) {
    const gate = new THREE.Group();
    const side = (i) => map.grid[i] === T.WALL || map.doorSet.has(i), at = y * W + x;
    const vertical = side(at - 1) || side(at + 1); // wall or more gate left/right -> bars along x (the middle tile of a wide gate too)
    const panel = makeGatePanel(biome);
    if (panel) { panel.rotation.y = vertical ? Math.PI / 2 : 0; gate.add(panel); }
    else for (let i = 0; i < 4; i++) {
      const b = part(GEO.cyl, barMat, 0.06, 1.5, 0.06, -0.36 + i * 0.24, 0.75, 0, false);
      if (!vertical) { b.position.z = b.position.x; b.position.x = 0; }
      gate.add(b);
    }
    const top = part(GEO.box, barMat, vertical ? 1 : 0.12, 0.12, vertical ? 0.12 : 1, 0, 1.45, 0, false);
    if (!panel) gate.add(top);
    const lock = new THREE.Mesh(GEO.sphere, basicC(0xffd24a)); lock.scale.setScalar(0.12); lock.position.y = 0.8; if (!panel) gate.add(lock);
    gate.position.set(x, 0, y);
    group.add(gate);
    doors.push({ x, z: y, group: gate, open: 0 });
  }

  // wall hangings, broken floors and walls, standing props (dressing.js, ADR 0058); nothing on stairs,
  // the start mark, the portal or a gate
  const nearStairs = (x, y) => [stairs.down, stairs.up].some((sd) => sd && Math.abs(x - sd.x) < 1.6 && y > sd.z - 3.2 && y < sd.z + 1.4);
  const startX = Math.floor(st.cx), startY = Math.floor(st.cy);
  const blocked = (x, y) => nearStairs(x, y) || shaft.has(y * W + x)
    || (Math.abs(x - startX) < 2 && Math.abs(y - startY) < 2) || (Math.abs(x - stairsPos.x) < 2 && Math.abs(y - stairsPos.z) < 2)
    || map.doorTiles.some(([dx, dy]) => Math.abs(dx - x) < 2 && Math.abs(dy - y) < 2);
  buildDressing(map, biome, group, decor, breakables, walls, mats, broken, blocked);

  return { group, mats, nReg, decor, pillars, doors, stairsPos, stairsDown, stairsUp, biome, cloudMat, breakables };
}

// one tile of the locked gate (prop_gate): iron bars with a golden keyhole, all gold in heaven. It lies in the yz plane
// and is as wide as a tile; js/entities.js sinks it into the floor.
let goldBars = null;
function makeGatePanel(biome) {
  const m = getModel('prop_gate', 1.55); if (!m) return null;
  m.scale.z *= 1.02 / m.userData.dims.z;
  if (biome.id === 'heaven') m.traverse((o) => { if (o.isMesh && !o.userData.hull) o.material = goldBars ??= toon(0xf0c860, { emissive: 0x806010, emissiveIntensity: 0.4 }); });
  return m;
}
const PILLAR_H = 2.8, PLAIN_PILLAR_H = { cellar: 2.05, hell: 2.6 };
function makePillar(biome, x, y) {
  if (biome.id === 'forest') return makeForestPillar(biome, x, y);
  const plainH = PLAIN_PILLAR_H[biome.id], pm = plainH && getModel(`pillar_${biome.id}`, plainH);
  if (pm) { pm.position.set(x, 0, y); pm.rotation.y = ((x * 7 + y * 13) % 4) * Math.PI / 2; return pm; }
  const g = new THREE.Group();
  if (biome.id === 'heaven') {
    // marble columns with a bowl on top (ADR 0124): whole, mended with gold, twisted, and now and then one that weeps
    const h = (Math.imul(x + 31, 73856093) ^ Math.imul(y + 17, 19349663)) >>> 0, kind = ['fluted', 'mended', 'twisted', 'fluted', 'weeping', 'twisted', 'mended'][h % 7];
    const m = getModel(`pillar_${kind}`, PILLAR_H);
    if (m) { m.position.set(x, 0, y); m.rotation.y = ((h >> 5) % 4) * Math.PI / 2; m.userData.bowl = m.userData.top.y - 0.1; m.userData.kind = kind; return m; }
    g.add(part(GEO.cyl, texMat('heaven', 'pillar', { color: 0xfaf6ee, uv: 'mesh', repeat: [2, 2] }), 0.34, 2.2, 0.34, 0, 1.1, 0));
    const gold = texMat('heaven', 'cap', { color: 0xf0c850, emissive: 0x705010, ei: 0.3, scale: 1 });
    g.add(part(GEO.box, gold, 0.9, 0.2, 0.9, 0, 2.25, 0));
    g.add(part(GEO.box, gold, 0.85, 0.15, 0.85, 0, 0.08, 0));
  } else if (biome.id === 'hell') {
    g.add(part(GEO.cyl, texMat('hell', 'pillar', { color: 0xe0b8b0, flat: 0x3a1410, uv: 'mesh', repeat: [2, 2] }), 0.4, 1.9, 0.4, 0, 0.95, 0));
    const spike = texMat('hell', 'pillar', { color: 0xd8b0a8, flat: 0x5a1c12, uv: 'mesh', repeat: [1, 1] });
    g.add(part(GEO.cone, spike, 0.18, 0.6, 0.18, 0.2, 2.1, 0));
    g.add(part(GEO.cone, spike, 0.15, 0.5, 0.15, -0.2, 2.0, 0.1));
  } else {
    g.add(part(GEO.box, texMat('cellar', 'pillar', { flat: 0x9a7e5c }), 0.75, 1.8, 0.75, 0, 0.9, 0));
    g.add(part(GEO.box, texMat('cellar', 'cap', { flat: 0xb89a74 }), 0.9, 0.18, 0.9, 0, 1.85, 0));
  }
  g.position.set(x, 0, y);
  return g;
}
export function makeTorch() {
  const g = new THREE.Group();
  g.add(part(GEO.cyl, texMat('town', 'bark', { color: 0x9a8070, flat: 0x4a3020, uv: 'mesh', repeat: [0.5, 0.5] }), 0.05, 0.4, 0.05, 0, 0, 0, false));
  const f = makeFire(0.12, 0.3, 'torch'); f.position.y = 0.32; g.add(f);
  g.userData.flame = f; g.userData.lightKind = 'lantern';
  return g;
}
export function makeCrate(x, y) {
  const g = part(GEO.box, texMat('props', 'crate', { flat: 0x8a5a30, uv: 'mesh' }), 0.7, 0.7, 0.7, x + 0.35, 0.35, y + 0.35);
  g.rotation.y = rand(-0.3, 0.3); return g;
}
export function makeBarrel(x, y) { return part(GEO.cyl, texMat('props', 'barrel', { flat: 0x7a4a26, uv: 'mesh', repeat: [2, 1] }), 0.32, 0.8, 0.32, x + 0.4, 0.4, y + 0.4); }
// Wall torch for the cellar. (dx, dz) points from the wall tile to the floor it lights;
// the group's origin is the wall tile's centre, so callers only add the tile position.
export function makeWallTorch(dx, dz) {
  const m = getModel('torch_cellar', 1.0);
  if (!m) { const t = makeTorch(); t.position.set(dx * 0.55, 1.0, dz * 0.55); t.userData.lightKind = 'torch'; t.userData.lightOff = [dx * 0.4, dz * 0.4]; return t; }
  const g = new THREE.Group();
  g.position.set(dx * 0.5, 0, dz * 0.5);
  g.rotation.y = Math.atan2(-dx, -dz); // the model's wall plate faces its local +Z
  const back = m.userData.dims.z / 2, y0 = 0.72;
  m.position.set(0, y0, -back); g.add(m);
  const top = m.userData.top;
  const f = makeFire(0.11, 0.3, 'torch'); f.position.set(top.x, y0 + top.y + 0.1, top.z - back); g.add(f);
  g.userData.flame = f;
  g.userData.lightKind = 'torch'; g.userData.lightOff = [dx * 0.4, dz * 0.4]; // lighting.js puts the light in front of the wall
  return g;
}
// Hell: iron fire bowl on claws. Heaven: marble pedestal with a winged golden bowl.
export function makeBrazier(gold) {
  const g = new THREE.Group();
  const m = getModel(gold ? 'brazier_heaven' : 'brazier_hell', gold ? 1.2 : 0.95);
  let fy = 0.95, fs = [0.25, 0.55];
  if (m) { g.add(m); fy = m.userData.top.y + (gold ? 0.18 : 0.22); fs = gold ? [0.2, 0.42] : [0.3, 0.55]; }
  else g.add(part(GEO.cyl, toonC(gold ? 0xe8c050 : 0x2a2020), 0.3, 0.7, 0.3, 0, 0.35, 0));
  const f = makeFire(fs[0], fs[1], gold ? 'gold' : 'hell'); f.position.y = fy; g.add(f);
  g.userData.flame = f; g.userData.lightKind = gold ? 'brazierGold' : 'brazier';
  return g;
}
// the way into heaven (depth 6) and on through it: a grand portal in the theme of where it leads (portal.js)
export function makePortal(biome) {
  return makeBiomePortal(biome.bleed === 'heaven' ? BIOMES.heaven : biome, { scale: 1.2 });
}
function makeStartMark(biome) {
  const m = new THREE.Mesh(GEO.ring, basicC(biome.accent, 0.35, true)); m.scale.setScalar(1.2); m.position.y = 0.02; return m;
}
