// Seraphfall — flowing lava in hell (depths 5-6). See docs/adr/0043-flowing-lava-and-waterfalls.md.
//
// Some halls of hell get a lava feature, carved into the grid at generation time as LAVA tiles:
//  - pool:  a round basin that slowly swirls,
//  - river: a meandering channel running through the hall,
//  - fall:  lava spilling over the top of a tall back wall into a basin at its foot.
// LAVA tiles are not walkable (like pillars: heroes and foes path around them) but shots and sight
// pass over them (passable() in dungeon.js, lighting.js only stops at walls). A foe knocked or hurled
// into lava burns at once (entities.js intoLava); the hero can never stand in it, but a dodge
// roll that ends on floor passes over it (dungeon.js rollOverLava, ADR 0110). They never touch the
// start, stairs, key or boss halls, stay clear of each hall's centre (chests, fallback spawns) and
// a flood fill rejects any carve that would cut a hall in two.
//
// Looks: one shared shader (flow.js) for all basins, sampling a per-level data texture with a lava
// mask (soft crusted shores) and a flow direction per tile; falls are ribbons with their own
// flow along their length. Every feature borrows a light from lighting.js' pool ('lava' kind) and
// sends up embers and bursting bubbles near the hero. No extra lights, no post-processing.
import * as THREE from 'three';
import { rand, randi } from './data.js';
import { G } from './state.js';
import { flowMaterial, ribbonGeo, smoothPath } from './flow.js';
import { spawnParticles } from './particles.js';

export const LAVA_TILE = 4; // T.LAVA in dungeon.js

export const LAVA = {
  roomChance: 0.7,    // chance per eligible hall of a lava feature
  minRoom: 9,         // halls smaller than this (either side) stay dry
  keepCentre: 2.4,    // tiles around a hall's centre stay floor (chests, fallback spawns)
  kinds: { fall: 0.4, pool: 0.35, river: 0.25 },
  surfaceY: -0.1,     // the molten surface sits a little below the floor
  embers: 1.4,        // ember chance per second per feature near the hero
  bubbles: 0.9,       // bursting bubble chance per second per feature near the hero
  near: 15,           // only features this close to the hero send up particles
  hurlSpeed: 3.5,     // a foe knocked toward lava at least this fast (m/s) burns in it (entities.js intoLava)
  hurlReach: 0.3,     // how far ahead of its body the lava may lie
};

// ---------------------------------------------------------------- generation
function pickKind() {
  let r = Math.random() * (LAVA.kinds.fall + LAVA.kinds.river + LAVA.kinds.pool);
  for (const k of ['fall', 'river', 'pool']) { r -= LAVA.kinds[k]; if (r <= 0) return k; }
  return 'pool';
}

// floor tiles reachable from the start hall (doors open), as a count
function reachCount(map, T) {
  const { grid, W, H } = map, s = map.rooms[map.start];
  const seen = new Uint8Array(W * H), si = Math.floor(s.cy) * W + Math.floor(s.cx);
  const q = [si]; seen[si] = 1; let n = 0;
  while (q.length) {
    const c = q.pop(); n++;
    const cx = c % W, cy = (c / W) | 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const X = cx + dx, Y = cy + dy;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const k = Y * W + X;
      if (seen[k] || grid[k] !== T.FLOOR) continue;
      seen[k] = 1; q.push(k);
    }
  }
  return n;
}

// the tiles (and their flow) of one feature in hall r, or null if it doesn't fit
function shapeFeature(kind, r, map, T) {
  const { grid, W } = map;
  const tiles = new Map(); // tile index -> [dx, dy]
  const inner = (x, y) => x >= r.x + 1 && x <= r.x + r.w - 2 && y >= r.y + 1 && y <= r.y + r.h - 2;
  const add = (x, y, dx, dy, edgeOk = false) => {
    if (!edgeOk && !inner(x, y)) return;
    if (x < r.x || y < r.y || x >= r.x + r.w || y >= r.y + r.h) return;
    if (Math.hypot(x + 0.5 - r.cx, y + 0.5 - r.cy) < LAVA.keepCentre + 0.5) return;
    const i = y * W + x;
    if (grid[i] !== T.FLOOR || map.roomId[i] !== r.id) return;
    const l = Math.hypot(dx, dy) || 1;
    tiles.set(i, [dx / l, dy / l]);
  };
  const feat = { kind, room: r.id };

  if (kind === 'pool') {
    const R = rand(1.8, 2.8), ph = rand(0, 6.28), spin = Math.random() < 0.5 ? -1 : 1;
    // off to one side of the hall: the walls' margin and the centre clip it into a crescent or a corner pool
    let px = 0, py = 0, tries = 0;
    do { px = rand(r.x + 1.5, r.x + r.w - 2.5); py = rand(r.y + 1.5, r.y + r.h - 2.5); }
    while (Math.hypot(px + 0.5 - r.cx, py + 0.5 - r.cy) < R + 0.6 && ++tries < 12);
    if (tries >= 12) return null;
    for (let y = Math.floor(py - R - 1); y <= py + R + 1; y++) for (let x = Math.floor(px - R - 1); x <= px + R + 1; x++) {
      const dx = x - px, dy = y - py, d = Math.hypot(dx, dy), a = Math.atan2(dy, dx);
      if (d > R * (1 + 0.22 * Math.sin(a * 3 + ph))) continue;
      add(x, y, -dy * spin + dx * 0.25, dx * spin + dy * 0.25); // a slow swirl, drifting outwards
    }
    feat.light = [px, py];
  } else if (kind === 'river') {
    const along = r.w >= r.h ? 'x' : 'y';
    const len = along === 'x' ? r.w : r.h, span = along === 'x' ? r.h : r.w;
    if (span < 9) return null; // needs room beside the centre
    const side = Math.random() < 0.5 ? -1 : 1, off = rand(2.4, Math.max(2.5, Math.min(3.6, span / 2 - 1.8))) * side;
    const dir = Math.random() < 0.5 ? -1 : 1, ph = rand(0, 6.28), half = Math.random() < 0.35 ? 0.55 : 1.05;
    const c0 = along === 'x' ? r.cy : r.cx;
    for (let s = 2; s < len - 2; s++) {
      const a = (along === 'x' ? r.x : r.y) + s;
      const mid = c0 + off + Math.sin(s * 0.55 + ph) * 0.9, slope = Math.cos(s * 0.55 + ph) * 0.5;
      for (let o = Math.floor(mid - half - 0.5); o <= mid + half + 0.5; o++) {
        if (Math.abs(o + 0.5 - mid) > half + 0.25) continue;
        if (along === 'x') add(a, o, dir, slope * dir); else add(o, a, slope * dir, dir);
      }
    }
    const m = Math.floor(len / 2);
    feat.light = along === 'x' ? [r.x + m, c0 + off] : [c0 + off, r.y + m];
  } else { // fall: over the north (-z) or west (-x) wall, the tall ones facing the camera
    const north = kind === 'fallN' ? true : kind === 'fallW' ? false : Math.random() < 0.5;
    feat.kind = 'fall';
    const R = rand(2.3, 3.0), fw = rand(1.2, 1.7);
    const lo = (north ? r.x : r.y) + 1.6 + R, hi = (north ? r.x + r.w : r.y + r.h) - 2.6 - R;
    if (hi < lo) return null;
    const f = rand(lo, hi);
    // the wall row behind the basin must be solid (no corridor mouth, no crumbling wall)
    for (let k = Math.floor(f - R); k <= Math.ceil(f + R); k++) {
      const i = north ? (r.y - 1) * W + k : k * W + r.x - 1;
      if (grid[i] !== T.WALL || map.crackSet?.has(i)) return null;
    }
    const fx = north ? f : r.x - 0.5, fy = north ? r.y - 0.5 : f;
    // a half-round basin against the wall, a little wider than deep; flow spreads out from the fall
    const ys = north ? [r.y, r.y + R + 1] : [Math.floor(f - R - 1), f + R + 1];
    const xs = north ? [Math.floor(f - R - 1), f + R + 1] : [r.x, r.x + R + 1];
    for (let y = ys[0]; y <= ys[1]; y++) for (let x = xs[0]; x <= xs[1]; x++) {
      const dx = x - fx, dy = y - fy;
      if (Math.hypot(north ? dx * 0.9 : dx, north ? dy : dy * 0.9) <= R) add(x, y, dx, dy, true);
    }
    feat.fall = { north, f, wall: north ? r.y - 1 : r.x - 1, width: fw };
    feat.light = north ? [f, r.y + 0.8] : [r.x + 0.8, f];
  }
  if (tiles.size < 4) return null;
  feat.tiles = tiles;
  return feat;
}

/** Carves lava features into a freshly generated hell depth (called from dungeon.js tryGenerate). */
export function carveLava(map, T) {
  map.lava = [];
  const before = reachCount(map, T);
  let removed = 0;
  for (const r of map.rooms) {
    if (r.start || r.stairs || r.boss || r.branch || r.id === map.keyRoom) continue;
    if (r.w < LAVA.minRoom || r.h < LAVA.minRoom || Math.random() > LAVA.roomChance) continue;
    // the rolled kind first, then the others, until one fits the hall
    const first = pickKind();
    const order = [first, ...['fallN', 'fallW', 'pool', 'river'].filter((k) => !k.startsWith(first))];
    let feat = null;
    for (const k of order) if ((feat = shapeFeature(k, r, map, T))) break;
    if (!feat) continue;
    for (const i of feat.tiles.keys()) map.grid[i] = LAVA_TILE;
    // every floor tile that was reachable must still be reachable
    if (reachCount(map, T) !== before - removed - feat.tiles.size) {
      for (const i of feat.tiles.keys()) map.grid[i] = T.FLOOR;
      continue;
    }
    removed += feat.tiles.size;
    map.lava.push(feat);
  }
}

// ---------------------------------------------------------------- building
let poolMat = null, fallMat = null, haloMat = null;
const lavaU = { uLavaMap: { value: null }, uLavaSize: { value: new THREE.Vector2(1, 1) } };

function materials() {
  if (poolMat) return;
  poolMat = flowMaterial('lavaPool', {
    uniforms: lavaU,
    decl: 'uniform sampler2D uLavaMap; uniform vec2 uLavaSize;',
    body: /* glsl */ `
      vec2 p = vFlWp.xz;
      vec4 L = texture2D(uLavaMap, (p + 0.5) / uLavaSize);
      vec2 dir = L.gb * 2.0 - 1.0;
      float t = uFlowT;
      float n = flFlow(p * 0.75, dir * 0.8, t * 0.2);
      float n2 = flFlow(p * 1.9 + 5.0, dir * 0.8, t * 0.2 + 0.25);
      float shore = smoothstep(0.72, 0.45, L.r); // the last ~quarter tile at the banks has cooled
      // drifting plates of black crust with glowing seams between them
      float plates = smoothstep(0.5, 0.58, n2);
      float seam = smoothstep(0.08, 0.0, abs(n2 - 0.5)) * 0.6;
      float crust = clamp(max(plates * 0.92, shore), 0.0, 1.0);
      float h = smoothstep(0.2, 0.85, n) * (0.85 + 0.2 * sin(t * 1.2 + p.x * 0.6 + p.y * 0.45)) + seam;
      col = vec4(flLava(h, crust), 1.0);`,
  });
  fallMat = flowMaterial('lavaFall', {
    side: THREE.DoubleSide,
    body: /* glsl */ `
      float s = vFlUv.y, u = vFlUv.x, t = uFlowT;
      float edge = min(u, 1.0 - u) * 2.0;
      float rag = edge + (flNoise(vec2(s * 3.0 - t * 2.4, u * 2.0)) - 0.5) * 0.45;
      if (rag < 0.1) discard;
      float n = flFbm(vec2(u * 2.4, s * 2.4 - t * 2.6));          // clots of cooling crust tumbling down
      float streak = flFbm(vec2(u * 7.0 + 2.0, s * 0.7 - t * 3.2)); // fast hot threads
      float crust = smoothstep(0.32, 0.1, rag) * 0.85 + smoothstep(0.58, 0.7, n) * 0.75;
      float h = pow(smoothstep(0.2, 0.9, streak), 1.4) * 1.25 + 0.15 * smoothstep(0.9, 0.2, s);
      col = vec4(flLava(h, clamp(crust, 0.0, 1.0)), 1.0);`,
  });
  haloMat = new THREE.MeshBasicMaterial({ color: 0xff4a10, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending });
}

/** Builds the molten surfaces, falls, lights and the particle hook for a hell depth with map.lava. */
export function buildLava(map, group, decor) {
  if (!map.lava?.length) return;
  materials();
  const { W, H } = map;
  // per-tile data: R = lava mask (linear filtering turns it into a soft shore), G/B = flow direction
  const data = new Uint8Array(W * H * 4);
  for (const f of map.lava) for (const [i, [dx, dy]] of f.tiles) {
    data[i * 4] = 255;
    data[i * 4 + 1] = Math.round((dx * 0.5 + 0.5) * 255);
    data[i * 4 + 2] = Math.round((dy * 0.5 + 0.5) * 255);
    data[i * 4 + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, W, H, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
  lavaU.uLavaMap.value?.dispose?.();
  lavaU.uLavaMap.value = tex; lavaU.uLavaSize.value.set(W, H);

  const feats = [];
  for (const f of map.lava) {
    let x0 = W, y0 = H, x1 = 0, y1 = 0;
    const list = [];
    for (const i of f.tiles.keys()) { const x = i % W, y = (i / W) | 0; list.push([x, y]); x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    const surf = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 1, y1 - y0 + 1).rotateX(-Math.PI / 2), poolMat);
    surf.position.set((x0 + x1) / 2, LAVA.surfaceY, (y0 + y1) / 2);
    group.add(surf);

    if (f.fall) {
      const { north, f: at, wall, width } = f.fall;
      // over the cap, down the face, into the basin: (a, h, b) = (along the wall, height, out of the wall)
      const face = wall + 0.5;
      const ctrl = [[at, 1.7, face - 0.4], [at, 1.71, face - 0.1], [at, 1.6, face + 0.08], [at, 1.0, face + 0.13], [at, 0.3, face + 0.16], [at, LAVA.surfaceY + 0.02, face + 0.45]];
      const path = smoothPath(ctrl, 26).map(([a, h, b]) => north ? [a, h, b] : [b, h, a]);
      const { geo } = ribbonGeo(path, width, north ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 0, 1), 4);
      group.add(new THREE.Mesh(geo, fallMat));
      const halo = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), haloMat);
      halo.scale.setScalar(width * 1.1);
      halo.position.set(north ? at : face + 0.6, LAVA.surfaceY + 0.03, north ? face + 0.6 : at);
      halo.renderOrder = 2;
      group.add(halo);
      f.base = [halo.position.x, halo.position.z];
    }
    // the feature borrows a light from the flame pool (lighting.js 'lava' kind)
    const lamp = new THREE.Object3D(); lamp.position.set(f.light[0], 0, f.light[1]);
    const flame = new THREE.Object3D(); flame.position.y = 0.45; lamp.add(flame);
    lamp.userData.flame = flame; lamp.userData.lightKind = 'lava';
    group.add(lamp); decor.push(lamp);
    feats.push({ f, list });
  }

  // embers and bubbles near the hero, only where the hero can see
  const hook = new THREE.Object3D();
  let last = performance.now() / 1000;
  hook.userData.anim = (t) => {
    const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
    const p = G.player?.pos; if (!p || G.paused) return;
    for (const { f, list } of feats) {
      const [lx, lz] = f.light;
      if (Math.abs(lx - p.x) > LAVA.near || Math.abs(lz - p.z) > LAVA.near) continue;
      if (Math.random() < LAVA.embers * dt * (list.length > 10 ? 2 : 1)) {
        const [x, y] = list[randi(0, list.length - 1)];
        if ((G.sightAt?.(x, y) ?? 1) > 0.3) spawnParticles(x + rand(-0.4, 0.4), LAVA.surfaceY, y + rand(-0.4, 0.4), 1, [0xffb040, 0xff6a18, 0xffd060], { tex: 'ember', speed: 0.2, up: 1.5, grav: -0.5, life: 1.6, size: 0.06, spread: 0.1 });
      }
      if (Math.random() < LAVA.bubbles * dt) {
        const [x, y] = list[randi(0, list.length - 1)];
        if ((G.sightAt?.(x, y) ?? 1) > 0.3) spawnParticles(x + rand(-0.3, 0.3), LAVA.surfaceY + 0.05, y + rand(-0.3, 0.3), 5, [0xffa030, 0xff5010, 0xffe080], { glow: true, speed: 1.1, up: 2.6, grav: 9, life: 0.45, size: 0.05, spread: 0.1 });
      }
      if (f.base && Math.random() < dt * 6) {
        const [bx, bz] = f.base;
        if ((G.sightAt?.(bx, bz) ?? 1) > 0.3) spawnParticles(bx, LAVA.surfaceY + 0.05, bz, 2, [0xffc050, 0xff6a18], { glow: true, speed: 1.4, up: 2.2, grav: 9, life: 0.4, size: 0.05, spread: 0.4 });
      }
    }
    haloMat.opacity = 0.3 + 0.08 * Math.sin(t * 2.3);
  };
  decor.push(hook);
}
