// Breakable props: crates and barrels standing in the dungeon.
// One or two hits shatter them into planks / staves that tumble, settle and fade.
// Rarely they hold a pinch of magic dust (the town altar currency).
import * as THREE from 'three';
import { G } from './state.js';
import { rlDust, rlCount } from './runlog.js';
import { rand, randi } from './data.js';
import { GEO, part, spawnParticles, toon } from './gfx.js';
import { sfx } from './audio.js';
import { hitstop, shake } from './juice.js';
import { dmgNum } from './ui.js';
import { shotHits } from './screenhit.js';

export const BREAK = {
  hp: { crate: 1, barrel: 1, vase: 1 },   // any hit breaks them (Chris, 2026-12-19); hits deal 1, finishers / axe / spells 2
  radius: { crate: 0.45, barrel: 0.36, vase: 0.3 },
  height: { crate: 0.7, barrel: 0.8, vase: 0.85 },
  hitImmune: 0.15,               // seconds a prop ignores further hits (piercing waves, multi-hits)
  shards: { crate: [5, 7], barrel: [6, 8], vase: [7, 10] }, // vases: amphorae and urns (dressing.js)
  shardLife: [1.3, 1.9],         // seconds a piece lies around before it is gone
  fade: 0.5,                     // last seconds of a shard's life are a fade-out
  dustChance: 0.12,              // chance a broken prop holds magic dust
  dust: [3, 7],                  // magic dust per depth (scaled by G.level)
};

const CLAY = [0xb0603a, 0x7a3e22, 0xd89a70];
// the colour of a vase's sherds (dressing.js sets it per model)
const vaseColour = (m) => m.userData.clay ?? 0xa0583a;

// Called by dungeon.js: remember a crate / barrel mesh as breakable. (x, z) is its centre.
export function registerBreakable(list, kind, mesh, x, z) {
  list.push({ kind, mesh, x, z, r: BREAK.radius[kind], h: BREAK.height[kind], hp: BREAK.hp[kind], broken: false, iT: 0, wob: 0, base: mesh.scale.clone(), rotY: mesh.rotation.y });
}

const live = () => G.built?.breakables || [];

// Melee swing: everything inside the arc in front of the player.
export function hitBreakablesArc(px, pz, face, range, arc, power) {
  let n = 0;
  for (const b of live()) {
    if (b.broken) continue;
    const dx = b.x - px, dz = b.z - pz, d = Math.hypot(dx, dz);
    if (d > range + b.r) continue;
    let a = Math.atan2(dx, dz) - face; while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2;
    if (d > 0.7 && Math.abs(a) > arc / 2 + 0.25) continue;
    if (damageBreakable(b, power, px, pz)) n++;
  }
  return n;
}

// Projectiles, explosions, novas: everything within r of (x, z). Returns how many props took the hit.
export function hitBreakablesAt(x, z, r, power, fromX = x, fromZ = z) {
  let n = 0;
  for (const b of live()) {
    if (b.broken) continue;
    if (Math.hypot(b.x - x, b.z - z) > b.r + r) continue;
    if (damageBreakable(b, power, fromX, fromZ)) n++;
  }
  return n;
}

// A player shot that moved from (x0, z0) to (x1, z1) at height y: hits what it overlaps on screen (screenhit.js).
export function hitBreakablesShot(x0, z0, x1, z1, y, r, power) {
  let n = 0;
  for (const b of live()) {
    if (b.broken || !shotHits(x0, z0, x1, z1, y, r, b.x, b.z, b.r, b.h)) continue;
    if (damageBreakable(b, power, x0, z0)) n++;
  }
  return n;
}

function damageBreakable(b, power, fromX, fromZ) {
  if (b.iT > 0) return false;
  b.iT = BREAK.hitImmune;
  b.hp -= power;
  const wood = b.kind === 'crate' ? [0xb07a44, 0x7a4e26, 0xd8b080] : b.kind === 'vase' ? CLAY : [0x9a6a3a, 0x6a4020, 0x8a8478];
  spawnParticles(b.x, 0.5, b.z, b.hp > 0 ? 8 : 14, wood, { speed: 3, up: 2.5, life: 0.45, size: 0.07 });
  if (b.hp > 0) {
    // shudder: squash and a little twist, eased back in updateBreakables
    b.wob = 1; b.kick = Math.atan2(b.x - fromX, b.z - fromZ);
    sfx(b.kind === 'vase' ? 'potHit' : 'woodHit');
    return true;
  }
  shatter(b, fromX, fromZ);
  return true;
}

function shatter(b, fromX, fromZ) {
  b.broken = true; G.run.broken = (G.run.broken || 0) + 1; rlCount('crates broken');
  const m = b.mesh;
  m.parent?.remove(m);
  sfx(b.kind === 'vase' ? 'potBreak' : 'woodBreak');
  shake(0.1); hitstop(0.025);
  // splinters + a puff of old dust
  spawnParticles(b.x, 0.45, b.z, 18, b.kind === 'vase' ? CLAY : [0xc8a070, 0x8a5a30, 0xe8d0a8], { speed: 4.5, up: 3.5, life: 0.6, size: 0.08 });
  spawnParticles(b.x, 0.3, b.z, 10, [0x9a8a78, 0xb8a894], { speed: 1.2, up: 1.2, grav: -1, life: 0.9, size: 0.16 });

  // the pieces share one material clone so they fade together and are freed together
  // (a vase is a whole model: its sherds get a plain clay material)
  const mat = m.material ? m.material.clone() : toon(vaseColour(m)); mat.transparent = true;
  const away = Math.atan2(b.x - fromX, b.z - fromZ);
  const [lo, hi] = BREAK.shards[b.kind];
  const n = randi(lo, hi);
  const shards = [];
  for (let i = 0; i < n; i++) {
    let s;
    if (b.kind === 'vase') {
      // curved sherds: small thin slabs
      s = part(GEO.box, mat, rand(0.1, 0.22), rand(0.03, 0.05), rand(0.08, 0.18), 0, 0, 0, false);
    } else if (b.kind === 'crate') {
      // planks: flat slabs a bit shorter than the crate's side
      s = part(GEO.box, mat, rand(0.42, 0.64), rand(0.05, 0.08), rand(0.12, 0.18), 0, 0, 0, false);
    } else if (i < 2) {
      // iron hoops: thin dark rings
      s = new THREE.Mesh(GEO.torus, new THREE.MeshBasicMaterial({ color: 0x3a3430, transparent: true }));
      s.scale.set(0.3, 0.3, 0.3); s.castShadow = true;
    } else {
      // staves: long narrow slats
      s = part(GEO.box, mat, rand(0.1, 0.14), rand(0.04, 0.06), rand(0.6, 0.78), 0, 0, 0, false);
    }
    const a = away + rand(-1.4, 1.4), sp = rand(1.6, 3.6);
    s.position.set(b.x + rand(-0.15, 0.15), rand(0.25, 0.6), b.z + rand(-0.15, 0.15));
    s.rotation.set(rand(0, Math.PI), rand(0, Math.PI), rand(0, Math.PI));
    G.levelGroup.add(s);
    shards.push({
      m: s, vx: Math.sin(a) * sp, vz: Math.cos(a) * sp, vy: rand(2.5, 5),
      sx: rand(-9, 9), sy: rand(-6, 6), sz: rand(-9, 9), hoop: s.geometry === GEO.torus, rest: s.geometry === GEO.torus ? 0.03 : s.scale.y * 0.5 + 0.01,
    });
  }
  (G.built.breakFx ||= []).push({ shards, mat, t: 0, life: rand(...BREAK.shardLife) });

  if (Math.random() < BREAK.dustChance) spawnDust(b.x, b.z, randi(...BREAK.dust) * Math.max(1, G.level || 1));
}

// A small swirl of magic dust that drifts to the player once they come near.
function spawnDust(x, z, amount) {
  const g = new THREE.Group();
  const core = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: 0xffe9a0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false }));
  core.scale.setScalar(0.12); g.add(core);
  const halo = new THREE.Mesh(GEO.sphere, new THREE.MeshBasicMaterial({ color: 0xc8a0ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }));
  halo.scale.setScalar(0.32); g.add(halo);
  g.position.set(x, 0.7, z);
  G.levelGroup.add(g);
  spawnParticles(x, 0.7, z, 16, [0xffe9a0, 0xc8a0ff, 0xffffff], { speed: 2, up: 2.5, grav: -0.5, life: 0.8, size: 0.07 });
  sfx('dustChime');
  (G.built.dust ||= []).push({ g, core, halo, x, z, amount, t: 0 });
}

export function updateBreakables(dt) {
  const B = G.built; if (!B) return;
  for (const b of B.breakables || []) {
    if (b.broken) continue;
    if (b.iT > 0) b.iT -= dt;
    if (b.wob > 0) {
      b.wob = Math.max(0, b.wob - dt * 5);
      const w = Math.sin(b.wob * Math.PI * 3) * b.wob;
      b.mesh.scale.set(b.base.x * (1 + w * 0.12), b.base.y * (1 - w * 0.14), b.base.z * (1 + w * 0.12));
      b.mesh.rotation.y = b.rotY + w * 0.12;
      b.mesh.rotation.z = Math.cos(b.kick) * w * 0.08; b.mesh.rotation.x = -Math.sin(b.kick) * w * 0.08;
    }
  }
  // tumbling pieces: gravity, one or two dull bounces, then lie still and fade
  const fx = B.breakFx || [];
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t += dt;
    for (const s of f.shards) {
      const m = s.m;
      if (!s.still) {
        s.vy -= 18 * dt;
        m.position.x += s.vx * dt; m.position.y += s.vy * dt; m.position.z += s.vz * dt;
        m.rotation.x += s.sx * dt; m.rotation.y += s.sy * dt; m.rotation.z += s.sz * dt;
        if (m.position.y <= s.rest) {
          m.position.y = s.rest;
          if (Math.abs(s.vy) > 2) { s.vy *= -0.3; s.vx *= 0.5; s.vz *= 0.5; s.sx *= 0.4; s.sy *= 0.4; s.sz *= 0.4; }
          else {
            // settle flat: planks / staves on a face, hoops lying down
            s.still = true;
            m.rotation.x = s.hoop ? Math.PI / 2 : Math.round(m.rotation.x / Math.PI) * Math.PI;
            m.rotation.z = Math.round(m.rotation.z / Math.PI) * Math.PI;
          }
        }
      }
    }
    const left = f.life - f.t;
    if (left < BREAK.fade) {
      const o = Math.max(0, left / BREAK.fade);
      f.mat.opacity = o;
      for (const s of f.shards) if (s.m.material !== f.mat) s.m.material.opacity = o;
    }
    if (left <= 0) {
      for (const s of f.shards) { s.m.parent?.remove(s.m); if (s.m.material !== f.mat) s.m.material.dispose(); }
      f.mat.dispose(); fx.splice(i, 1);
    }
  }
  // magic dust motes
  const p = G.player, dust = B.dust || [];
  for (let i = dust.length - 1; i >= 0; i--) {
    const d = dust[i]; d.t += dt;
    d.g.position.y = 0.7 + Math.sin(d.t * 3) * 0.1;
    d.halo.scale.setScalar(0.32 + Math.sin(d.t * 6) * 0.05);
    if (Math.random() < dt * 10) spawnParticles(d.g.position.x, d.g.position.y, d.g.position.z, 1, [0xffe9a0, 0xc8a0ff], { speed: 0.4, up: 0.6, grav: 0, life: 0.5, size: 0.06 });
    if (!p || p.dead || d.t < 0.5) continue;
    const dx = p.pos.x - d.g.position.x, dz = p.pos.z - d.g.position.z, dist = Math.hypot(dx, dz);
    if (dist < 3.5) { const k = Math.min(1, dt * (4 + 8 / Math.max(0.3, dist))); d.g.position.x += dx * k; d.g.position.z += dz * k; }
    if (dist < 0.6) {
      G.run.dust = (G.run.dust || 0) + d.amount; rlDust(d.amount, 'crates');
      dmgNum(p.pos, `+✦ ${d.amount}`, '#ffd86a', true);
      sfx('pickup');
      spawnParticles(p.pos.x, 0.9, p.pos.z, 14, [0xffe9a0, 0xc8a0ff, 0xffffff], { speed: 2.5, up: 2, life: 0.5, size: 0.07 });
      d.g.parent?.remove(d.g); d.core.material.dispose(); d.halo.material.dispose();
      dust.splice(i, 1);
    }
  }
}
