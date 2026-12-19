// Biome bleed: the last depth before a new biome lets the next one show through.
// Depth 2 (cellar): hellfire breaks through the floor here and there.
// Depth 6 (hell): shafts of heavenly light fall from far above, with golden cracks and feathers.
import * as THREE from 'three';
import { rand, randi } from './data.js';
import { basicC, GEO } from './gfx.js';

const isFloor = (map, W, T, x, y) => x >= 0 && y >= 0 && x < W && map.grid[y * W + x] === T.FLOOR;

function crack(group, mat, x, z, len = [0.5, 1.1]) {
  const m = new THREE.Mesh(GEO.plane, mat);
  m.scale.set(rand(0.07, 0.15), 1, rand(len[0], len[1]));
  m.rotation.y = rand(0, Math.PI);
  m.position.set(x, 0.013, z);
  group.add(m);
}

// a small fire licking out of a floor fissure; flame animated through decor userData.flame
function floorFire(scale) {
  const g = new THREE.Group();
  const f = new THREE.Mesh(GEO.cone, basicC(0xff5a10)); f.scale.set(0.22 * scale, 0.85 * scale, 0.22 * scale); f.position.y = 0.4 * scale; g.add(f);
  const f2 = new THREE.Mesh(GEO.cone, basicC(0xffc040)); f2.scale.set(0.12 * scale, 0.5 * scale, 0.12 * scale); f2.position.y = 0.25 * scale; g.add(f2);
  const glow = new THREE.Mesh(GEO.ring, basicC(0xff4a10, 0.6, true)); glow.scale.setScalar(0.5 * scale); glow.position.y = 0.02; g.add(glow);
  g.userData.flame = f; g.userData.fire = true;
  return g;
}

function hellBleed(map, group, decor, W, T) {
  const scorch = basicC(0x0a0503, 0.55);
  const lava = basicC(0xff5a10);
  const rooms = map.rooms.filter((r) => !r.start);
  for (const r of rooms) {
    if (Math.random() > 0.42) continue;
    // a breach: scorched ground, a web of glowing fissures, a few flames
    const cx = r.x + rand(1.5, Math.max(1.6, r.w - 1.5)), cz = r.y + rand(1.5, Math.max(1.6, r.h - 1.5));
    const s = new THREE.Mesh(new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2), scorch);
    s.scale.setScalar(rand(1.3, 2.2)); s.position.set(cx, 0.011, cz); group.add(s);
    // hellish glow spilling over the flagstones
    const glow = new THREE.Mesh(new THREE.CircleGeometry(1, 24).rotateX(-Math.PI / 2), basicC(0xff4a10, 0.22, true));
    glow.scale.setScalar(rand(2.0, 2.5)); glow.position.set(cx, 0.012, cz); group.add(glow);
    for (let i = 0, n = randi(7, 13); i < n; i++) {
      const a = rand(0, Math.PI * 2), d = rand(0, 1.8);
      if (isFloor(map, W, T, Math.round(cx + Math.cos(a) * d), Math.round(cz + Math.sin(a) * d))) crack(group, lava, cx + Math.cos(a) * d, cz + Math.sin(a) * d);
    }
    for (let i = 0, n = randi(1, 3); i < n; i++) {
      const f = floorFire(rand(0.8, 1.3));
      f.position.set(cx + rand(-0.9, 0.9), 0, cz + rand(-0.9, 0.9)); group.add(f); decor.push(f);
    }
  }
  // stray embers glowing between the flagstones
  for (let i = 0; i < 70; i++) {
    const x = randi(0, W - 1), y = randi(0, W - 1);
    if (isFloor(map, W, T, x, y)) crack(group, lava, x + rand(-0.3, 0.3), y + rand(-0.3, 0.3), [0.25, 0.6]);
  }
}

function heavenBleed(map, group, decor, W, T) {
  const gold = basicC(0xffe08a);
  const feather = basicC(0xf4eee0);
  const rooms = map.rooms.filter((r) => !r.start);
  for (const r of rooms) {
    if (Math.random() > 0.34) continue;
    const cx = r.x + rand(1.5, Math.max(1.6, r.w - 1.5)), cz = r.y + rand(1.5, Math.max(1.6, r.h - 1.5));
    const rad = rand(1.1, 1.7);
    // the shaft: a faint additive column of light falling from far above
    const shaftMat = new THREE.MeshBasicMaterial({ color: 0xfff1c8, transparent: true, opacity: 0.13, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    const shaft = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.65, rad, 10, 20, 1, true), shaftMat);
    shaft.position.set(cx, 5, cz); group.add(shaft);
    const pool = new THREE.Mesh(new THREE.CircleGeometry(rad, 28).rotateX(-Math.PI / 2), basicC(0xfff4d0, 0.35, true));
    pool.position.set(cx, 0.014, cz); group.add(pool);
    const holder = new THREE.Group(); holder.position.set(cx, 0, cz); holder.userData.shaft = shaft; holder.userData.pool = pool;
    group.add(holder); decor.push(holder);
    // golden fissures and fallen feathers around it
    for (let i = 0, n = randi(4, 8); i < n; i++) {
      const a = rand(0, Math.PI * 2), d = rand(0.6, rad + 0.8);
      if (isFloor(map, W, T, Math.round(cx + Math.cos(a) * d), Math.round(cz + Math.sin(a) * d))) crack(group, gold, cx + Math.cos(a) * d, cz + Math.sin(a) * d);
    }
    for (let i = 0, n = randi(3, 7); i < n; i++) {
      const f = new THREE.Mesh(GEO.plane, feather);
      f.scale.set(0.09, 1, rand(0.3, 0.45)); f.rotation.y = rand(0, Math.PI);
      f.position.set(cx + rand(-rad, rad), 0.016, cz + rand(-rad, rad)); group.add(f);
    }
  }
  // a few lava cracks across the level have turned to gold
  for (let i = 0; i < 40; i++) {
    const x = randi(0, W - 1), y = randi(0, W - 1);
    if (isFloor(map, W, T, x, y)) crack(group, gold, x + rand(-0.3, 0.3), y + rand(-0.3, 0.3));
  }
}

/** Adds the next biome's omens to a depth that has `biome.bleed`. */
export function addBleed(map, biome, group, decor, W, T) {
  if (biome.bleed === 'hell') hellBleed(map, group, decor, W, T);
  else if (biome.bleed === 'heaven') heavenBleed(map, group, decor, W, T);
  // 'cellar' (depth 2): the masonry breaking through the roots is part of the forest dressing (forest.js)
}

/** Per-frame shimmer for the heavenly shafts (called from the decor loop). */
export function animateBleed(d, t) {
  const s = d.userData.shaft;
  if (!s) return;
  const k = 0.75 + Math.sin(t * 0.9 + d.position.x) * 0.25;
  s.material.opacity = (d.userData.shaftOpacity ?? 0.13) * k;
  d.userData.pool.scale.setScalar(1 + Math.sin(t * 1.3 + d.position.z) * 0.04);
}
