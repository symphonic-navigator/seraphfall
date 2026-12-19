// Seraphfall — the guiding wisp.
//
// Every half minute or so (and shortly after the objective changes) a small pale light slips out from
// behind the hero's shoulder and drifts ahead along the corridors towards what the hero should do next:
//   1. the Keybearer while it lives, 2. the key it dropped, 3. the sealed gate once the key is held,
//   4. the stairs once the gate is open.
// It follows a BFS path on the tile grid (string-pulled and smoothed, so it rounds corners and never
// crosses a wall), waits when the hero falls behind, and fades out after a stretch of the way. It
// carries its own small light and ignores the line-of-sight darkness, so it can be seen flitting into
// unexplored halls. It stays away while enemies are hunting the hero, in town and in the Archon's arena.
import * as THREE from 'three';
import { G } from './state.js';
import { W, H, T, walkable } from './dungeon.js';
import { sfx } from './audio.js';
import { spawnParticles } from './gfx.js';

export const WISP = {
  firstDelay: 7,       // s after arriving on a depth
  interval: 30,        // s between appearances
  afterChange: 2.5,    // s after the objective changed (key dropped, key taken, gate opened)
  retry: 3,            // s to try again while enemies hunt the hero
  calmRange: 10,       // tiles: active enemies this close keep the wisp away
  minDist: 7,          // tiles of path: closer than this the wisp doesn't bother
  travel: 20,          // tiles of path it leads before fading
  speed: 5.2,          // tiles per second
  leash: 8,            // it waits when the hero is farther behind than this
  life: 16,            // s, hard cap on one appearance
  height: 1.55,
  color: 0xa6d6ff,
  light: { intensity: 9, distance: 7, decay: 1.6 },
  trail: 26,
};

const params = new URLSearchParams(location.search);
const OFF = params.get('wisp') === 'off';

// ---------------------------------------------------------------- visuals
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.18, 'rgba(235,246,255,0.95)');
  r.addColorStop(0.45, 'rgba(170,215,255,0.35)');
  r.addColorStop(1, 'rgba(120,180,255,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// fog: false keeps it out of the line-of-sight darkness patch (lighting.js): the wisp shines in the dark
// the halo and the trail skip the depth test: behind a corridor wall the wisp still glows through, the core doesn't
const spriteMat = (tex, opacity, depthTest = true) => new THREE.SpriteMaterial({ map: tex, color: WISP.color, transparent: true, opacity, depthWrite: false, depthTest, blending: THREE.AdditiveBlending, fog: false });

let root, core, halo, light, trail = [], trailI = 0;
export function initWisp(scene) {
  const tex = glowTexture();
  root = new THREE.Group(); root.visible = false; scene.add(root);
  core = new THREE.Sprite(spriteMat(tex, 1)); core.scale.setScalar(0.42); core.renderOrder = 4;
  halo = new THREE.Sprite(spriteMat(tex, 0.5, false)); halo.renderOrder = 3; halo.scale.setScalar(1.7);
  root.add(core, halo);
  // the light stays in the scene at all times (intensity 0 when hidden): adding/removing a light would
  // change the light count and make three.js recompile every shader
  const L = WISP.light;
  light = new THREE.PointLight(WISP.color, 0, L.distance, L.decay);
  scene.add(light);
  for (let i = 0; i < WISP.trail; i++) {
    const s = new THREE.Sprite(spriteMat(tex, 0, false)); s.scale.setScalar(0.2); s.visible = false; s.renderOrder = 2;
    scene.add(s); trail.push({ s, t: 0 });
  }
}

// ---------------------------------------------------------------- objective
/** What the hero should head for now, or null: { kind, x, z } in world units. */
export function wispObjective() {
  const map = G.map;
  if (!map || map.isTown || map.isBoss) return null;
  if (!map.doorsOpen && G.doors.length) {
    if (G.keyHeld) {
      const p = G.player.pos;
      let best = null, bd = 1e9;
      for (const d of G.doors) { const dd = Math.hypot(d.x - p.x, d.z - p.z); if (dd < bd) { bd = dd; best = d; } }
      return best && { kind: 'gate', x: best.x, z: best.z };
    }
    const kb = G.enemies.find((e) => e.keybearer && !e.dead);
    if (kb) return { kind: 'keybearer', x: kb.pos.x, z: kb.pos.z };
    const key = G.pickups.find((pk) => pk.kind === 'key');
    if (key) return { kind: 'key', x: key.x ?? key.pos?.x ?? key.mesh?.position.x, z: key.z ?? key.pos?.z ?? key.mesh?.position.z };
  }
  const sp = G.built?.stairsPos;
  return sp ? { kind: 'stairs', x: sp.x, z: sp.z } : null;
}

// BFS on the tile grid from the hero to the tile next to the goal (the goal itself may be a gate or a
// wall-hugging spot). Closed gates count as passable once the key is held, so the gate itself is reachable.
const prev = new Int32Array(W * H), queue = new Int32Array(W * H);
function bfs(x0, z0, x1, z1) {
  const grid = G.map.grid, doors = G.map.doorSet, open = G.map.doorsOpen || G.keyHeld;
  const sx = Math.floor(x0 + 0.5), sz = Math.floor(z0 + 0.5), tx = Math.floor(x1 + 0.5), tz = Math.floor(z1 + 0.5);
  if (sx < 0 || sz < 0 || sx >= W || sz >= H) return null;
  prev.fill(-1);
  let h = 0, t = 0; const si = sz * W + sx; prev[si] = si; queue[t++] = si;
  let end = -1;
  while (h < t) {
    const c = queue[h++]; const cx = c % W, cz = (c / W) | 0;
    if (Math.abs(cx - tx) <= 1 && Math.abs(cz - tz) <= 1) { end = c; break; }
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dz) continue;
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= W || nz >= H) continue;
      const n = nz * W + nx;
      if (prev[n] >= 0 || grid[n] !== T.FLOOR || (!open && doors.has(n))) continue;
      if (dx && dz && (grid[cz * W + nx] !== T.FLOOR || grid[nz * W + cx] !== T.FLOOR)) continue;
      prev[n] = c; queue[t++] = n;
    }
  }
  if (end < 0) return null;
  const path = [];
  for (let c = end; ; c = prev[c]) { path.push([c % W, (c / W) | 0]); if (c === si) break; }
  return path.reverse();
}

// a straight hop is fine if a slim body fits along it (checked at the centre and both sides)
function clear(a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], d = Math.hypot(dx, dz); if (d < 1e-6) return true;
  const nx = -dz / d * 0.3, nz = dx / d * 0.3, n = Math.ceil(d / 0.25);
  const ok = (x, z) => walkable(x, z) || (G.keyHeld && G.map.doorSet.has(Math.floor(z + 0.5) * W + Math.floor(x + 0.5)));
  for (let i = 1; i < n; i++) {
    const k = i / n, x = a[0] + dx * k, z = a[1] + dz * k;
    if (!ok(x, z) || !ok(x + nx, z + nz) || !ok(x - nx, z - nz)) return false;
  }
  return true;
}
// string-pull the staircase of tiles into a few straight legs, then cap the length
function pull(path, maxLen) {
  const out = [path[0]];
  let i = 0;
  while (i < path.length - 1) {
    let j = Math.min(path.length - 1, i + 24);
    while (j > i + 1 && !clear(path[i], path[j])) j--;
    out.push(path[j]); i = j;
  }
  // cut at maxLen
  const res = [out[0]]; let len = 0;
  for (let k = 1; k < out.length; k++) {
    const a = out[k - 1], b = out[k], d = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (len + d >= maxLen) { const f = (maxLen - len) / d; res.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); return { pts: res, cut: true }; }
    len += d; res.push(b);
  }
  return { pts: res, cut: false };
}
// densify the legs so the Catmull-Rom curve hugs them (rounded corners, no swings through walls)
function curveOf(pts) {
  const v = [];
  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    if (k > 0) {
      const a = pts[k - 1], d = Math.hypot(p[0] - a[0], p[1] - a[1]), n = Math.max(1, Math.floor(d / 1.2));
      for (let i = 1; i < n; i++) v.push(new THREE.Vector3(a[0] + (p[0] - a[0]) * i / n, 0, a[1] + (p[1] - a[1]) * i / n));
    }
    v.push(new THREE.Vector3(p[0], 0, p[1]));
  }
  if (v.length < 2) v.push(v[0].clone().add(new THREE.Vector3(0.01, 0, 0)));
  return new THREE.CatmullRomCurve3(v, false, 'centripetal');
}

// ---------------------------------------------------------------- state
const S = { map: null, next: 0, objKey: '', w: null };
function reset() {
  S.map = G.map; S.next = WISP.firstDelay; S.objKey = ''; S.w = null;
  root.visible = false; light.intensity = 0;
  for (const tr of trail) { tr.s.visible = false; tr.t = 0; }
}

function calm() {
  const p = G.player.pos;
  return !G.enemies.some((e) => e.active && !e.dead && Math.hypot(e.pos.x - p.x, e.pos.z - p.z) < WISP.calmRange);
}

function summon(force = false) {
  const obj = wispObjective(); if (!obj) return false;
  const p = G.player.pos;
  const path = bfs(p.x, p.z, obj.x, obj.z);
  if (!path) return false;
  if (!force && path.length < WISP.minDist) return false;
  const { pts, cut } = pull(path, WISP.travel);
  pts[0] = [p.x, p.z];
  const curve = curveOf(pts);
  const len = curve.getLength();
  // start just behind the hero's shoulder (towards the camera), like it was waiting there all along
  S.w = { curve, len, s: 0, t: 0, phase: 'emerge', ph: 0, cut, obj, fade: 0, startX: p.x + 0.45, startZ: p.z + 0.55, pos: new THREE.Vector3(p.x + 0.45, WISP.height, p.z + 0.55) };
  root.visible = true;
  sfx('wisp');
  return true;
}

// ---------------------------------------------------------------- per frame
const tmp = new THREE.Vector3();
export function updateWisp(dt) {
  if (!root || !G.map || !G.player) return;
  if (G.map !== S.map) reset();
  if (OFF || G.map.isTown) return;
  const obj = wispObjective();
  const key = obj ? obj.kind : '';
  if (key !== S.objKey) {
    // the goal moved on (key dropped, key taken, gate opened): let the current wisp go and send a fresh one soon
    if (S.objKey && key) S.next = Math.min(S.next, WISP.afterChange);
    if (S.w && S.w.phase !== 'fade') { S.w.phase = 'fade'; S.w.ph = 0; }
    S.objKey = key;
  }

  if (!S.w) {
    S.next -= dt;
    if (S.next <= 0 && obj && !G.player.dead) {
      if (!calm()) S.next = WISP.retry;
      else { summon(); S.next = WISP.interval; }
    }
  }
  animate(dt);
}

function animate(dt) {
  const w = S.w;
  const time = performance.now() / 1000;
  // trail sprites fade regardless
  for (const tr of trail) {
    if (!tr.s.visible) continue;
    tr.t -= dt;
    if (tr.t <= 0) { tr.s.visible = false; continue; }
    const k = tr.t / 0.9;
    tr.s.material.opacity = 0.55 * k * (w ? 1 - w.fade : 1);
    tr.s.scale.setScalar(0.22 * (0.4 + 0.6 * k));
    tr.s.position.y += dt * 0.25;
  }
  if (!w) { light.intensity = 0; root.visible = false; return; }
  w.t += dt; w.ph += dt;
  const p = G.player.pos;
  let alpha = 1;

  if (w.phase === 'emerge') {
    // swell up beside the hero, then set off
    const k = Math.min(1, w.ph / 0.7);
    alpha = k;
    tmp.set(w.startX, WISP.height + 0.25 * (1 - k), w.startZ);
    if (k >= 1) { w.phase = 'lead'; w.ph = 0; }
  } else if (w.phase === 'lead') {
    // wait for the hero when they fall behind (in straight line, the hero may take another way)
    const here = w.curve.getPointAt(Math.min(1, w.s / w.len));
    const behind = Math.hypot(here.x - p.x, here.z - p.z);
    const pace = behind > WISP.leash ? Math.max(0, 1 - (behind - WISP.leash) / 2) : 1;
    w.s += WISP.speed * pace * dt;
    if (w.s >= w.len) { w.s = w.len; w.phase = 'linger'; w.ph = 0; }
    tmp.copy(w.curve.getPointAt(Math.min(1, w.s / w.len)));
    // a gentle sideways sway across the direction of travel
    const tan = w.curve.getTangentAt(Math.min(1, w.s / w.len));
    const sway = Math.sin(w.t * 2.1) * 0.18;
    tmp.x += -tan.z * sway; tmp.z += tan.x * sway;
    tmp.y = WISP.height;
  } else if (w.phase === 'linger') {
    // at the end of its stretch: hover and pulse; at the goal itself it circles it once
    const end = w.curve.getPointAt(1);
    if (!w.cut) {
      const a = w.ph * 2.4, r = 0.9 * Math.min(1, w.ph * 2);
      tmp.set(end.x + Math.cos(a) * r, WISP.height + 0.1, end.z + Math.sin(a) * r);
    } else tmp.set(end.x, WISP.height + Math.sin(w.ph * 3) * 0.08, end.z);
    if (w.ph > (w.cut ? 1.4 : 2.6)) { w.phase = 'fade'; w.ph = 0; }
  } else if (w.phase === 'fade') {
    tmp.copy(w.pos); tmp.y += dt * 0.6;
    w.fade = Math.min(1, w.ph / 1.1);
    alpha = 1 - w.fade;
    if (w.fade >= 1) { S.w = null; root.visible = false; light.intensity = 0; return; }
  }
  if (w.t > WISP.life && w.phase !== 'fade') { w.phase = 'fade'; w.ph = 0; }

  // soft follow so phase changes never jump
  const follow = w.phase === 'emerge' ? 1 : Math.min(1, dt * 10);
  w.pos.lerp(tmp, follow);
  const bob = Math.sin(time * 2.7) * 0.09;
  root.position.set(w.pos.x, w.pos.y + bob, w.pos.z);
  const pulse = 1 + Math.sin(time * 6.3) * 0.08 + Math.sin(time * 15.1) * 0.04;
  core.scale.setScalar(0.42 * pulse * (0.4 + 0.6 * alpha));
  halo.scale.setScalar(1.7 * (0.9 + 0.2 * Math.sin(time * 2.2)) * alpha);
  core.material.opacity = alpha;
  halo.material.opacity = 0.5 * alpha;
  light.position.set(w.pos.x, w.pos.y + bob, w.pos.z);
  light.intensity = WISP.light.intensity * alpha * pulse;

  // shed a trail of motes
  w.trailT = (w.trailT ?? 0) - dt;
  if (w.trailT <= 0 && w.phase !== 'fade') {
    w.trailT = 0.06;
    const tr = trail[trailI = (trailI + 1) % trail.length];
    tr.s.visible = true; tr.t = 0.9;
    tr.s.position.set(w.pos.x + (Math.random() - 0.5) * 0.15, w.pos.y + bob + (Math.random() - 0.5) * 0.15, w.pos.z + (Math.random() - 0.5) * 0.15);
  }
  if (Math.random() < dt * 3) spawnParticles(w.pos.x, w.pos.y + bob, w.pos.z, 1, [WISP.color, 0xffffff], { speed: 0.4, up: 0.4, grav: -0.6, life: 0.8, size: 0.07, glow: true });
}

/** Debug: call the wisp right now. */
export function callWisp() { S.w = null; return summon(true); }
export function wispInfo() {
  const w = S.w;
  // wallHits: points along its route that are not open floor (should always be 0)
  const wallHits = w ? w.curve.getSpacedPoints(160).filter((v) => !walkable(v.x, v.z) && !G.map.doorSet.has(Math.floor(v.z + 0.5) * W + Math.floor(v.x + 0.5))).length : 0;
  return { next: S.next, objective: wispObjective(), active: !!w, phase: w?.phase, s: w?.s, len: w?.len, pos: w ? [w.pos.x, w.pos.z] : null, wallHits };
}
