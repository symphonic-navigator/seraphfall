// Seraphfall — waterfalls pouring off heaven's islands (depths 7-8). See docs/adr/0043-flowing-lava-and-waterfalls.md.
//
// Some islands have a spring near their rim: a short stream runs to the edge and falls off it, far
// down into the cloud sea. It is plain water while the depth is corrupted. Once every hall of the
// depth is cleared the water turns holy: a golden front runs from the springs down the falls, the
// falls start to glow, and the game announces it (main.js reads `G.built.holyWater.news`).
// Pure decor: the stream lies flat on walkable floor, the falls hang in the sky beside the islands.
// Same flow shader technique as hell's lava (flow.js).
import * as THREE from 'three';
import { rand, randi } from './data.js';
import { G } from './state.js';
import { flowMaterial, ribbonGeo, smoothPath } from './flow.js';
import { spawnParticles } from './particles.js';
import { sfx } from './audio.js';
import { toon } from './gfx.js';

export const FALLS = {
  chance: 0.45,        // chance per island of a waterfall
  min: 2,              // at least this many per depth (if the islands allow)
  drop: [11, 15],      // how far the falls drop (the clouds are at -10 .. -2)
  width: [1.1, 1.6],
  stream: 1.6,         // tiles of stream on the island before the rim
  holySeconds: 3.2,    // the golden front's run down a fall
  water: { deep: 0x3d8ec8, foam: 0xe8f6ff },
  holy: { deep: 0xffc040, foam: 0xfffbe8, glow: 0xffd870 },
};

const U = {
  uHoly: { value: 0 },             // golden front position along the ribbon (world units), grows when holy
  uWaterDeep: { value: new THREE.Color(FALLS.water.deep) },
  uWaterFoam: { value: new THREE.Color(FALLS.water.foam) },
  uHolyDeep: { value: new THREE.Color(FALLS.holy.deep) },
  uHolyFoam: { value: new THREE.Color(FALLS.holy.foam) },
  uLite: { value: 1 },             // the Archon's darkness and the Darkness omen dim the falls
};
const DECL = 'uniform float uHoly, uLite, uLen; uniform vec3 uWaterDeep, uWaterFoam, uHolyDeep, uHolyFoam;';

// one material per fall (they share the shader program): uLen is that ribbon's length.
// vFlUv.y is the distance from the spring along the ribbon.
function fallMaterial(len) {
  return flowMaterial('waterfall', {
    side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false,
    uniforms: { ...U, uLen: { value: len } },
    decl: DECL,
    body: /* glsl */ `
      float s = vFlUv.y, u = vFlUv.x, t = uFlowT;
      float k = s / uLen;
      float edge = min(u, 1.0 - u) * 2.0;
      float rag = edge + (flNoise(vec2(s * 2.2 - t * 3.0, u * 3.0)) - 0.5) * 0.35;
      float speed = 0.6 + 2.6 * smoothstep(0.0, 0.25, k);       // slow stream, fast fall
      float streak = flFbm(vec2(u * 7.0, s * 0.45 - t * speed));
      float foam = smoothstep(0.55, 0.85, streak) + smoothstep(0.35, 0.05, edge) * 0.5;
      float holy = 1.0 - smoothstep(uHoly - 0.6, uHoly, s);   // 1 behind the golden front
      vec3 water = mix(uWaterDeep, uWaterFoam, clamp(foam, 0.0, 1.0));
      vec3 gold = mix(uHolyDeep, uHolyFoam, clamp(foam + 0.25, 0.0, 1.0)) * (1.15 + 0.25 * sin(s * 1.3 - t * 4.0));
      vec3 c = mix(water, gold, holy);
      // the front itself flares while it runs down
      c += vec3(1.0, 0.85, 0.5) * smoothstep(0.7, 0.0, abs(s - uHoly + 0.2)) * step(0.01, uHoly) * step(uHoly, uLen + 0.5) * 0.8;
      float a = smoothstep(0.04, 0.22, rag);
      a *= mix(0.62 + 0.38 * foam, 0.9, holy);
      a *= smoothstep(0.0, 0.08, k);                            // the spring wells up
      a *= 1.0 - smoothstep(0.62, 1.0, k);                      // the fall dissolves into mist
      col = vec4(c * uLite, a);`,
  });
}
function glowMaterial(len) {
  return flowMaterial('waterfallGlow', {
    side: THREE.DoubleSide, transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { ...U, uLen: { value: len } },
    decl: DECL,
    body: /* glsl */ `
      float s = vFlUv.y, u = vFlUv.x, k = s / uLen;
      float holy = 1.0 - smoothstep(uHoly - 0.6, uHoly, s);
      float g = pow(max(0.0, 1.0 - abs(u - 0.5) * 2.0), 1.6) * holy * (1.0 - smoothstep(0.5, 1.0, k)) * smoothstep(0.0, 0.1, k);
      col = vec4(vec3(1.0, 0.78, 0.35) * g * 0.8 * uLite * (0.85 + 0.15 * sin(uFlowT * 2.0 + s)), 1.0);`,
  });
}

// pick rim tiles that look out over open sky toward the camera (+x or +z), away from the bridges
function findSpots(map, floors, W, T) {
  const g = map.grid;
  const isFloor = (x, y) => x >= 0 && y >= 0 && x < W && y < W && (g[y * W + x] === T.FLOOR || g[y * W + x] === T.PILLAR);
  const spots = [];
  for (const r of map.rooms) {
    if (r.boss || !floors[r.id]?.length) continue;
    const cands = [];
    for (const [x, y] of floors[r.id]) for (const [dx, dy] of [[1, 0], [0, 1]]) {
      if (isFloor(x + dx, y + dy)) continue;
      const lx = -dy, ly = dx; // across the stream
      let ok = true;
      // open sky ahead (no other island or bridge for 5 tiles, 2 to each side)
      for (let k = 1; k <= 5 && ok; k++) for (let o = -2; o <= 2; o++) if (isFloor(x + dx * k + lx * o, y + dy * k + ly * o)) { ok = false; break; }
      // the stream's bed on the island: this hall's floor, nothing in the way
      for (let k = 0; k <= 2 && ok; k++) for (let o = -1; o <= 1; o++) {
        const X = x - dx * k + lx * o, Y = y - dy * k + ly * o;
        if (!isFloor(X, Y) || map.roomId[Y * W + X] !== r.id || g[Y * W + X] === T.PILLAR) { ok = false; break; }
      }
      if (ok) cands.push({ x, y, dx, dy, r });
    }
    if (cands.length) spots.push(cands[randi(0, cands.length - 1)]);
  }
  return spots;
}

/** Builds the springs, streams and falls of a heaven depth and the hook that turns them holy. */
export function buildWaterfalls(map, group, decor, floors, W, T) {
  const spots = findSpots(map, floors, W, T).sort(() => Math.random() - 0.5);
  const chosen = spots.filter((s, i) => i < FALLS.min || Math.random() < FALLS.chance);
  if (!chosen.length) return;
  const basinMat = toon(0xf4eee2);
  const springMat = new THREE.MeshBasicMaterial({ color: FALLS.water.foam, transparent: true, opacity: 0.9 });
  const falls = [];
  for (const s of chosen) {
    const { x, y, dx, dy } = s;
    const w = rand(...FALLS.width), drop = rand(...FALLS.drop);
    // (a = along the stream from the rim edge, h = height): flat stream, over the lip, a long arcing fall
    const edge = 0.5, len0 = FALLS.stream;
    const ctrl = [[-len0, 0.018], [-len0 * 0.5, 0.018], [edge - 0.05, 0.018], [edge + 0.12, -0.12], [edge + 0.3, -0.7],
      [edge + 0.6, -2.0], [edge + 1.0, -4.5], [edge + 1.5, -8.0], [edge + 2.0, -drop]];
    const path = smoothPath(ctrl.map(([a, h]) => [a, h, 0]), 40).map(([a, h]) => [x + dx * a, h, y + dy * a]);
    const side = new THREE.Vector3(-dy, 0, dx);
    const { geo, len } = ribbonGeo(path, w, side, 4);
    const fall = new THREE.Mesh(geo, fallMaterial(len)); fall.renderOrder = 3;
    group.add(fall);
    // a wide, soft golden glow around the holy falls
    const glow = new THREE.Mesh(ribbonGeo(path, w * 2.4, side, 4).geo, glowMaterial(len)); glow.renderOrder = 2;
    group.add(glow);
    // the spring: a low marble ring around a welling pool where the stream begins
    const sx = x - dx * len0, sz = y - dy * len0;
    const basin = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.07, 6, 24).rotateX(Math.PI / 2), basinMat);
    basin.position.set(sx, 0.05, sz); group.add(basin);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(0.4, 24).rotateX(-Math.PI / 2), springMat);
    pool.position.set(sx, 0.03, sz); group.add(pool);
    falls.push({ lip: [x + dx * 0.7, y + dy * 0.7], spring: [sx, sz], dir: Math.atan2(dy, dx), len });
  }
  map.falls = falls.map((f) => ({ x: f.spring[0], z: f.spring[1] })); // __dbg.falls()
  const maxLen = Math.max(...falls.map((f) => f.len));

  // one hook: mist, holy transition, darkness
  const hook = new THREE.Object3D();
  let last = performance.now() / 1000, state = null, front = 0;
  const cW = new THREE.Color(FALLS.water.foam), cH = new THREE.Color(FALLS.holy.foam);
  hook.userData.anim = (t) => {
    const dt = Math.min(0.1, Math.max(0, t - last)); last = t;
    const holy = G.map === map && map.rooms.every((r) => r.cleared);
    if (state === null) { state = holy ? 'holy' : 'water'; front = holy ? maxLen + 1 : 0; } // resumed depths start as they were
    if (state === 'water' && holy) {
      state = 'turning'; front = 0;
      sfx('cleanse');
      if (G.built) G.built.holyWater = { news: true };
      for (const f of falls) spawnParticles(f.spring[0], 0.4, f.spring[1], 30, [0xfff2a0, 0xffffff, 0xffd860], { glow: true, speed: 1.6, up: 4, grav: 2, life: 1.2, size: 0.1 });
    }
    if (state === 'turning') {
      front += dt * (maxLen + 1) / FALLS.holySeconds;
      if (front >= maxLen + 1) state = 'holy';
    }
    U.uHoly.value = front;
    const dark = G._bossDark || 0, dim = G.skyDim || 0;
    U.uLite.value = (1 - 0.85 * dark) * (1 - 0.7 * dim);
    springMat.color.copy(cW).lerp(cH, Math.min(1, front / 1.5));
    // spray where the water leaves the island, golden motes once holy
    const p = G.player?.pos; if (!p) return;
    for (const f of falls) {
      if (Math.abs(f.lip[0] - p.x) > 16 || Math.abs(f.lip[1] - p.z) > 16) continue;
      if (Math.random() < dt * 5) spawnParticles(f.lip[0], -0.1, f.lip[1], 1, state === 'water' ? [0xffffff, 0xcfeaff] : [0xfff4c0, 0xffd870], { tex: 'mote', dir: f.dir, cone: 0.5, speed: 0.6, up: 0.4, grav: 1.5, life: 1.3, size: 0.12, spread: 0.6 });
      if (state !== 'water' && Math.random() < dt * 3) spawnParticles(f.spring[0], 0.1, f.spring[1], 1, [0xfff2a0, 0xffffff], { tex: 'ember', speed: 0.15, up: 1.2, grav: -0.6, life: 1.5, size: 0.06 });
    }
  };
  decor.push(hook);
}
