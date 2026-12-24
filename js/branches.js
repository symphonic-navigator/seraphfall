// Branches off the main path: optional side chambers (guarded by a named elite) and secret rooms
// sealed behind a crumbling wall. Runs as a post-pass on a finished map, so it works for any map size
// and never changes the start -> key -> exit route.
import * as THREE from 'three';
import { G } from './state.js';
import { rlDust, rlSource, rlCount } from './runlog.js';
import { rand, randi, pick, rollLoot, lootLevel } from './data.js';
import { T, LAYOUT } from './dungeon.js';
import { GEO, part, basicC, spawnParticles, flashRing } from './gfx.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';
import { spawnChest, spawnPickup } from './entities.js';

// ---------------------------------------------------------------- tuning
export const BRANCHES = {
  // optional side chambers per depth: base + one more every `perDepth` depths
  // (ADR 0047: chambers ~25 % bigger, corridor as wide as the main ones via LAYOUT.corridorW)
  side: { base: 3, perDepth: 2, max: 8, w: [6, 8], h: [5, 7], corridor: [2, 5] },
  // secret rooms per depth: `base` plus a chance for one more; their passage stays a narrow 2 tiles
  secret: { base: 1, extraChance: 0.55, extraFromDepth: 3, w: [4, 5], h: [4, 5], corridor: [2, 3], corridorW: 2 },
  // a Unique boss's lair (uniques.js, ADR 0088): one big optional chamber about half way down, only when the depth has one
  lair: { w: [16, 18], h: [14, 16], corridor: [2, 6] },
  crackNear: 1, // metres between the hero's body and the wall at which it caves in by itself (ADR 0097)
  crackHp: 3, // sword hit 1 (finisher 2), arrow 1, Mythic Burst 3
  secretDust: [25, 60], // magic dust per depth found in a secret room
};

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

// ---------------------------------------------------------------- generation
// Carves side chambers and secret rooms into a generated map (mutates it). Called from tryGenerate.
export function carveBranches(map, lair = false) {
  const { grid, roomId, rooms, W, H, L } = map;
  map.cracks = []; map.crackSet = new Set();
  const isFloor = (t) => t === T.FLOOR || t === T.PILLAR;
  const parents = rooms.filter((r) => !r.stairs && !r.boss && !r.branch);
  if (!parents.length) return;

  // for the lair: the halls ordered by how close they are to half the way from the start to the stairs
  const S = rooms.find((r) => r.start) || rooms[0], E = rooms.find((r) => r.stairs || r.boss) || S, far = (r) => Math.hypot(r.cx - S.cx, r.cy - S.cy), mid = Math.hypot(E.cx - S.cx, E.cy - S.cy) / 2;
  const midway = parents.filter((r) => !r.start).sort((a, b) => Math.abs(far(a) - mid) - Math.abs(far(b) - mid));

  const tryBranch = (kind) => {
    const cfg = BRANCHES[kind];
    const cw = cfg.corridorW ?? LAYOUT.corridorW, lanes = Array.from({ length: cw }, (_, i) => i);
    for (let attempt = 0; attempt < (kind === 'lair' ? 600 : 120); attempt++) {
      const parent = kind === 'lair' ? midway[Math.floor(attempt / 100) % 2 ? randi(0, midway.length - 1) : randi(0, Math.min(3, midway.length - 1))] : kind === 'side' ? pick(parents.filter((r) => !r.start)) || pick(parents) : pick(parents);
      const [dx, dy] = pick(DIRS);
      const horiz = dx !== 0, s = dx || dy;
      const span0 = horiz ? parent.y : parent.x, spanLen = horiz ? parent.h : parent.w;
      if (spanLen < cw + 3) continue;
      const off = randi(span0 + 1, span0 + spanLen - 1 - cw); // the corridor occupies off .. off + cw - 1
      const len = randi(cfg.corridor[0], cfg.corridor[1]);
      const a0 = s > 0 ? (horiz ? parent.x + parent.w : parent.y + parent.h) : (horiz ? parent.x : parent.y) - 1;
      const mSize = randi(...(horiz ? cfg.w : cfg.h)), pSize = randi(...(horiz ? cfg.h : cfg.w));
      const mStart = s > 0 ? a0 + len * s : a0 + len * s - mSize + 1;
      if (pSize < cw + 2) continue;
      const pStart = off - randi(1, pSize - cw - 1);
      const rect = horiz ? { x: mStart, y: pStart, w: mSize, h: pSize } : { x: pStart, y: mStart, w: pSize, h: mSize };
      const at = (m, o) => (horiz ? [m, o] : [o, m]);
      // the chamber and a one-tile margin must be untouched rock
      if (rect.x < 2 || rect.y < 2 || rect.x + rect.w > W - 2 || rect.y + rect.h > H - 2) continue;
      let ok = true;
      for (let y = rect.y - 1; y <= rect.y + rect.h && ok; y++) for (let x = rect.x - 1; x <= rect.x + rect.w; x++) if (grid[y * W + x] !== T.VOID) { ok = false; break; }
      if (!ok) continue;
      // the parent must have open floor where the corridor meets it
      for (const l of lanes) { const [x, y] = at(a0 - s, off + l); if (grid[y * W + x] !== T.FLOOR || roomId[y * W + x] !== parent.id) ok = false; }
      if (!ok) continue;
      // corridor: through rock (or the parent's own wall), touching no floor except the parent's
      const corr = [];
      for (let k = 0; k < len && ok; k++) for (const l of lanes) {
        const [x, y] = at(a0 + k * s, off + l); const i = y * W + x;
        if (grid[i] !== T.VOID && grid[i] !== T.WALL) { ok = false; break; }
        for (let ny = y - 1; ny <= y + 1 && ok; ny++) for (let nx = x - 1; nx <= x + 1; nx++) {
          const n = ny * W + nx;
          if (isFloor(grid[n]) && roomId[n] !== parent.id) { ok = false; break; }
          if (map.doorSet?.has(n) || map.crackSet.has(n)) { ok = false; break; }
        }
        corr.push([x, y, k]);
      }
      if (!ok) continue;

      // carve
      const room = {
        ...rect, id: rooms.length, cx: rect.x + rect.w / 2, cy: rect.y + rect.h / 2, enemies: [], cleared: false, clean: 0, visited: false,
        branch: kind, parent: parent.id, [kind]: true,
      };
      rooms.push(room);
      for (let y = rect.y; y < rect.y + rect.h; y++) for (let x = rect.x; x < rect.x + rect.w; x++) { grid[y * W + x] = T.FLOOR; roomId[y * W + x] = room.id; }
      const crackTiles = [];
      for (const [x, y, k] of corr) {
        const i = y * W + x;
        if (kind === 'secret' && k === 0) { grid[i] = T.WALL; roomId[i] = -1; crackTiles.push([x, y]); map.crackSet.add(i); }
        else { grid[i] = T.FLOOR; roomId[i] = room.id; }
      }
      // wall in the new floor
      const x0 = Math.min(rect.x, ...corr.map((c) => c[0])) - 1, x1 = Math.max(rect.x + rect.w - 1, ...corr.map((c) => c[0])) + 1;
      const y0 = Math.min(rect.y, ...corr.map((c) => c[1])) - 1, y1 = Math.max(rect.y + rect.h - 1, ...corr.map((c) => c[1])) + 1;
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
        if (grid[y * W + x] !== T.VOID) continue;
        let near = false;
        for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) if (isFloor(grid[(y + oy) * W + x + ox])) { near = true; break; }
        if (near) grid[y * W + x] = T.WALL;
      }
      if (kind === 'secret') {
        room.cleared = true; // nothing to fight: the reward is finding it
        // toward the camera (+x / +z) the wall line is drawn low, so the crack is low there too
        map.cracks.push({ tiles: crackTiles, room: room.id, parent: parent.id, hp: BRANCHES.crackHp, low: s > 0, dir: [dx, dy], broken: false });
      }
      return room;
    }
    return null;
  };

  if (lair && midway.length) tryBranch('lair'); // first: it needs the most room
  const sc = BRANCHES.side, nSide = Math.min(sc.max, sc.base + Math.floor((L - 1) / sc.perDepth));
  for (let i = 0; i < nSide; i++) tryBranch('side');
  const se = BRANCHES.secret;
  let nSecret = se.base + (L >= se.extraFromDepth && Math.random() < se.extraChance ? 1 : 0);
  for (let i = 0; i < nSecret; i++) tryBranch('secret');
}

// ---------------------------------------------------------------- meshes
const crackBox = new THREE.BoxGeometry(1, 1, 1);
const CRACK_GLOW = { cellar: 0x1a120c, hell: 0xff6a1a, heaven: 0xb46aff, town: 0x1a120c };

// Builds the crumbling walls; buildLevel skips their tiles. Wall material is the parent room's,
// so heaven's cleansing recolours them along with the room.
export function buildCracks(map, group, mats, biome) {
  if (!map.cracks?.length) return;
  const glow = CRACK_GLOW[biome?.id] ?? 0x1a120c;
  const lineMat = biome?.id === 'cellar' || !biome ? basicC(glow) : basicC(glow, 0.9, true);
  for (const c of map.cracks) {
    const g = new THREE.Group();
    const m = mats[c.parent] || mats[mats.length - 1];
    const h = c.low ? 0.45 : 1.6;
    const [dx, dy] = c.dir;
    for (const [x, y] of c.tiles) {
      const wall = new THREE.Mesh(crackBox, m.wall);
      wall.scale.set(1, h, 1); wall.position.set(x, h / 2, y);
      wall.rotation.y = rand(-0.03, 0.03);
      wall.castShadow = true; wall.receiveShadow = true;
      g.add(wall);
      if (!c.low) { const cap = new THREE.Mesh(crackBox, m.cap); cap.scale.set(1.04, 0.12, 1.04); cap.position.set(x + rand(-0.04, 0.04), 1.62, y); cap.rotation.z = rand(-0.06, 0.06); g.add(cap); }
      // jagged crack lines on the face that looks into the parent room
      const fx = x - dx * 0.505, fz = y - dy * 0.505;
      let px = rand(-0.25, 0.25), py = h * 0.95;
      for (let k = 0; k < 5 && py > 0.05; k++) {
        const ny = Math.max(0.02, py - rand(0.25, 0.45) * (h / 1.6)), nx = px + rand(-0.3, 0.3);
        const len = Math.hypot(nx - px, ny - py), mid = [(px + nx) / 2, (py + ny) / 2];
        const seg = new THREE.Mesh(crackBox, lineMat);
        seg.scale.set(0.075, len, 0.02);
        if (dx) { seg.position.set(fx, mid[1], y + mid[0]); seg.rotation.x = Math.atan2(nx - px, ny - py); seg.scale.set(0.02, len, 0.075); }
        else { seg.position.set(x + mid[0], mid[1], fz); seg.rotation.z = Math.atan2(px - nx, ny - py); }
        g.add(seg);
        px = nx; py = ny;
      }
      // fallen pebbles at its foot
      for (let k = 0; k < 3; k++) {
        const r = part(GEO.box, m.wall, rand(0.1, 0.2), rand(0.06, 0.12), rand(0.1, 0.2), x - dx * rand(0.6, 0.9) + (dy ? rand(-0.4, 0.4) : 0), 0.05, y - dy * rand(0.6, 0.9) + (dx ? rand(-0.4, 0.4) : 0), false);
        r.rotation.y = rand(0, 3); g.add(r);
      }
    }
    group.add(g);
    c.group = g;
  }
}

// ---------------------------------------------------------------- runtime
let trickleT = 0;
// Walking past a crumbling wall brings it down; from further away, trickling dust is the tell for a secret room.
export function updateBranches(dt) {
  const map = G.map, p = G.player;
  if (!map?.cracks?.length || !p) return;
  if (!p.dead) for (const c of map.cracks) if (!c.broken && besideCrack(c, p)) breakCrack(c);
  trickleT -= dt;
  if (trickleT > 0) return;
  trickleT = 0.35;
  for (const c of map.cracks) {
    if (c.broken) continue;
    const [x, y] = c.tiles[0];
    if (Math.hypot(p.pos.x - x, p.pos.z - y) > 9 || Math.random() < 0.45) continue;
    const t = pick(c.tiles);
    spawnParticles(t[0] - c.dir[0] * 0.55 + rand(-0.3, 0.3), c.low ? 0.45 : 1.5, t[1] - c.dir[1] * 0.55 + rand(-0.3, 0.3), 2, [0xb8a890, 0x8a7a68], { speed: 0.3, up: 0, grav: 6, life: 0.6, size: 0.05 });
  }
}

// Is the hero in front of the wall (in the hall it seals, not behind it) and within BRANCHES.crackNear of it?
function besideCrack(c, p) {
  return c.tiles.some(([x, y]) => {
    const dx = p.pos.x - x, dz = p.pos.z - y;
    if (dx * c.dir[0] + dz * c.dir[1] >= 0) return false;
    return Math.hypot(Math.max(0, Math.abs(dx) - 0.5), Math.max(0, Math.abs(dz) - 0.5)) <= BRANCHES.crackNear + p.r;
  });
}

// Sword arc: hits crumbling walls inside the swing.
export function hitCracksArc(px, pz, face, range, arc, power) {
  for (const c of G.map?.cracks || []) {
    if (c.broken) continue;
    const hit = c.tiles.some(([x, y]) => {
      const d = Math.hypot(x - px, y - pz);
      if (d > range + 0.6) return false;
      let a = Math.atan2(x - px, y - pz) - face; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
      return d < 0.9 || Math.abs(a) < arc / 2 + 0.3;
    });
    if (hit) damageCrack(c, power);
  }
}
// Projectile impacts and Mythic Burst explosions.
export function hitCracksAt(x, z, r, power) {
  for (const c of G.map?.cracks || []) {
    if (c.broken) continue;
    if (c.tiles.some(([tx, ty]) => Math.abs(tx - x) < 0.5 + r && Math.abs(ty - z) < 0.5 + r)) damageCrack(c, power);
  }
}

function damageCrack(c, power) {
  c.hp -= power;
  const [x, y] = c.tiles[0], [x2, y2] = c.tiles[c.tiles.length - 1];
  const mx = (x + x2) / 2 - c.dir[0] * 0.5, mz = (y + y2) / 2 - c.dir[1] * 0.5;
  spawnParticles(mx, 0.7, mz, 10, [0xb8a890, 0x6a5a48, 0xd8c8a8], { speed: 2.5, up: 2, life: 0.5, size: 0.08 });
  G.shake = Math.max(G.shake || 0, 0.12);
  if (c.hp > 0) {
    sfx('arrowHit');
    if (c.group) c.group.children.forEach((o) => { o.position.x += rand(-0.02, 0.02); o.position.z += rand(-0.02, 0.02); });
    if (!c.hinted) { c.hinted = true; toast('The wall gives a little. It sounds hollow…'); }
    return;
  }
  breakCrack(c);
}

function breakCrack(c) {
  const map = G.map, W = map.W;
  c.broken = true;
  for (const [x, y] of c.tiles) { const i = y * W + x; map.grid[i] = T.FLOOR; map.roomId[i] = c.room; map.crackSet.delete(i); }
  if (c.group) {
    G.levelGroup.remove(c.group);
    // leave a pile of rubble on the floor
    const rub = new THREE.Group();
    const mat = c.group.children[0]?.material;
    for (const [x, y] of c.tiles) for (let k = 0; k < 5; k++) {
      const r = part(GEO.box, mat, rand(0.15, 0.32), rand(0.08, 0.16), rand(0.15, 0.32), x + rand(-0.45, 0.45), 0.05, y + rand(-0.45, 0.45), false);
      r.rotation.set(rand(-0.3, 0.3), rand(0, 3), rand(-0.3, 0.3)); rub.add(r);
    }
    G.levelGroup.add(rub);
  }
  const room = map.rooms[c.room];
  for (const [x, y] of c.tiles) spawnParticles(x, 0.8, y, 26, [0xb8a890, 0x6a5a48, 0xd8c8a8, 0xffffff], { speed: 4, up: 4, life: 0.9, size: 0.1 });
  flashRing(room.cx - 0.5, room.cy - 0.5, Math.max(room.w, room.h) * 0.55, 0xffd860, 0.6);
  G.shake = Math.max(G.shake || 0, 0.4);
  sfx('slam'); setTimeout(() => sfx('chest'), 250);
  toast('The wall crumbles: a secret chamber!', 'gold');
  G.run.secrets = (G.run.secrets || 0) + 1;
  // the treasure: a chest, a better item and some magic dust
  spawnChest(room); rlSource('secret'); rlCount('secret rooms');
  spawnPickup('item', room.cx - 0.5 + rand(-1, 1), room.cy - 0.5 + rand(-1, 1), rollLoot(lootLevel(G.level) + 1, G.player.path));
  const dust = randi(...BRANCHES.secretDust) * map.L;
  G.run.dust = (G.run.dust || 0) + dust; rlDust(dust, 'secret rooms');
  setTimeout(() => toast(`+${dust} magic dust`, 'gold'), 900);
  if (G.biome?.id === 'heaven') room.cleanseT = 0; // a hidden sanctuary the corruption never reached
}
