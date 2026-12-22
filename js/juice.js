// Game feel ("juice"): hit-stop, trauma-based screen shake with directional camera kicks, enemy hit squash,
// kill bursts with ground splats, and drop grades that decide how loudly a drop announces itself.
//
// Everything here is presentation only: no damage, drop chance or balance value lives in this module.
// Tuning is in FEEL below; the player's screen-shake preference is remembered in localStorage.
import * as THREE from 'three';
import { G } from './state.js';
import { GEO, spawnParticles, flashRing, FX } from './gfx.js';
import { sfx } from './audio.js';
import { WEAPONS, scaleFor, lootLevel, slotOf, isPassive, SHIELD_ARMOR, gemTopTier } from './data.js';
import { upgradeLanded } from './upgrades.js';

export const FEEL = {
  // hit-stop (seconds of near-frozen game time)
  stopHit: 0.055, stopFinisher: 0.1, stopAxe: 1.4, stopKill: 0.06, stopElite: 0.14, stopMax: 0.22,
  stopShot: 0.022, stopBig: 0.05,          // player arrows/bolts landing; a hit worth >= bigHit of the foe's max life
  bigHit: 0.25,
  // taking damage: shake and freeze grow with the share of max life a hit takes
  hurtShake: 0.22, hurtShakeFrac: 1.4, hurtShakeMax: 0.85, hurtKick: 0.16,
  stopHurt: 0.07, hurtStopFrom: 0.1,       // no freeze below 10% of max life
  // screen shake: offset = trauma*lin + trauma^2*quad (world units); trauma decays per second
  shakeLin: 0.25, shakeQuad: 0.6, shakeRoll: 0.025, shakeDecay: 1.8,
  // camera kick (a short push along the hit direction that springs back)
  kickHit: 0.07, kickFinisher: 0.14, kickShot: 0.025, kickSpring: 16,
  // enemy squash on hit
  squashT: 0.14, squash: 0.22,
  // ground splats left by kills
  splatMax: 48, splatLife: 9, splatFade: 2.5,
};

// player preference: 0, 0.5 or 1 (Screen shake in the pause menu)
export const PREFS = { shake: 1 };
try { Object.assign(PREFS, JSON.parse(localStorage.getItem('seraphfall.feel') || '{}')); } catch (e) { /* storage unavailable */ }
export function cycleShakePref() {
  PREFS.shake = PREFS.shake >= 1 ? 0 : PREFS.shake >= 0.5 ? 1 : 0.5;
  try { localStorage.setItem('seraphfall.feel', JSON.stringify(PREFS)); } catch (e) { /* ignore */ }
  return PREFS.shake;
}

// ------------------------------------------------------------- hit-stop and shake
export function hitstop(sec) { G.hitstop = Math.min(FEEL.stopMax, Math.max(G.hitstop || 0, sec)); }
export function shake(trauma) { G.shake = Math.max(G.shake || 0, trauma); }
const kick = new THREE.Vector2();
export function camKick(dx, dz, amount) {
  const l = Math.hypot(dx, dz) || 1;
  kick.x += dx / l * amount; kick.y += dz / l * amount;
}

// smooth pseudo-noise: sum of sines with odd ratios, so the shake rumbles instead of jittering
let shakeT = 0;
const wob = (t, a, b, c) => Math.sin(t * a) * 0.5 + Math.sin(t * b + 1.7) * 0.3 + Math.sin(t * c + 4.1) * 0.2;
// Called by the camera code after it positioned the camera and before lookAt; returns the roll to apply afterwards.
export function applyCameraFeel(camera, dt) {
  let roll = 0;
  if (G.shake > 0) {
    G.shake = Math.max(0, Math.min(1.2, G.shake) - dt * FEEL.shakeDecay);
    shakeT += dt * 38;
    const tr = G.shake * PREFS.shake;
    const s = tr * FEEL.shakeLin + tr * tr * FEEL.shakeQuad;
    camera.position.x += wob(shakeT, 1.0, 2.3, 4.1) * s;
    camera.position.y += wob(shakeT, 1.3, 2.9, 3.7) * s * 0.6;
    camera.position.z += wob(shakeT, 0.9, 2.1, 4.7) * s;
    roll = wob(shakeT, 0.7, 1.9, 3.3) * tr * tr * FEEL.shakeRoll;
  }
  if (kick.lengthSq() > 1e-6) {
    const k = PREFS.shake > 0 ? 1 : 0;
    camera.position.x += kick.x * k; camera.position.z += kick.y * k;
    kick.multiplyScalar(Math.exp(-dt * FEEL.kickSpring));
  }
  return roll;
}

// ------------------------------------------------------------- enemy hit reaction
export function onEnemyHit(e, o) {
  e.hitT = FEEL.squashT;
  if (o.fromX !== undefined) { e.hitDx = e.pos.x - o.fromX; e.hitDz = e.pos.z - o.fromZ; }
  else if (G.player) { e.hitDx = e.pos.x - G.player.pos.x; e.hitDz = e.pos.z - G.player.pos.z; }
}
// squash and stretch while the hit reaction runs; keeps the enemy's own base scale (elites, broodlings)
export function squashEnemy(e, dt) {
  const g = e.model.group;
  if (e._bs === undefined) e._bs = g.scale.x;
  if (!(e.hitT > 0)) return;
  e.hitT -= dt;
  const k = Math.max(0, e.hitT / FEEL.squashT);
  const s = e._bs, q = (e.hitAmp ?? FEEL.squash) * k * k;
  g.scale.set(s * (1 + q), s * (1 - q * 0.9), s * (1 + q));
  if (e.hitT <= 0) g.scale.setScalar(s);
}

// Impact at the point of contact: sparks thrown away from the attacker, a flash, and for big hits
// (a quarter of the foe's life or more, or a flagged big hit) a shock ring and a heavier thud.
export function impactFx(e, dmg, type, big) {
  const myth = type === 'myth';
  const frac = Math.min(1, dmg / (e.maxHp || 1));
  const heavy = big || frac >= FEEL.bigHit;
  const hd = Math.atan2(e.hitDz ?? 0, e.hitDx ?? 1);
  const y = 0.8 * (e._bs ?? e.scale ?? 1);
  const cols = myth ? [0xd88aff, 0xffffff] : [0xffe0a0, 0xffffff];
  spawnParticles(e.pos.x, y, e.pos.z, Math.round(6 + frac * 14), cols, { speed: 4.5 + frac * 4, life: 0.3, dir: hd, cone: 0.7, glow: true, size: 0.08 + frac * 0.05, grav: 5 });
  spawnParticles(e.pos.x, y, e.pos.z, 1, myth ? 0xd88aff : 0xfff2c0, { tex: 'flare', speed: 0, up: 0, life: heavy ? 0.2 : 0.14, size: heavy ? 0.65 : 0.32 + frac * 0.4, spread: 0.2 });
  if (heavy) {
    spawnParticles(e.pos.x, y, e.pos.z, 8, cols, { tex: 'shard', speed: 7, up: 2.5, life: 0.4, dir: hd, cone: 0.5, size: 0.1 });
    flashRing(e.pos.x, e.pos.z, 0.9 + frac, myth ? 0xd88aff : 0xfff2c0, 0.16);
  }
  e.hitT = FEEL.squashT * (heavy ? 1.4 : 1);
  e.hitAmp = FEEL.squash * (heavy ? 1.5 : 0.8 + frac);
  return heavy;
}

// A player shot (arrow, bolt, orb) landed: a whisker of freeze and a nudge along the flight, more for big hits.
export function shotLanded(vx, vz, heavy) {
  hitstop(heavy ? FEEL.stopBig : FEEL.stopShot);
  if (heavy) shake(0.14);
  camKick(vx, vz, heavy ? FEEL.kickShot * 2.5 : FEEL.kickShot);
}

// The player got hurt: shake, freeze and a shove of the camera away from the source, all scaled by how much
// of the life bar the hit took, so chip damage stays calm and a brute's slam lands like one.
export function onPlayerHurt(dmg, maxHp, dx, dz) {
  const frac = Math.min(1, dmg / (maxHp || 1));
  shake(Math.min(FEEL.hurtShakeMax, FEEL.hurtShake + frac * FEEL.hurtShakeFrac));
  if (frac >= FEEL.hurtStopFrom) hitstop(FEEL.stopHurt * Math.min(1.6, frac / 0.2));
  if (dx !== undefined && (dx || dz)) camKick(dx, dz, FEEL.hurtKick * (0.5 + Math.min(1, frac * 4)));
  return frac;
}

// ------------------------------------------------------------- kills
const tmpC = new THREE.Color();
// Burst an enemy: gibs flung along the killing blow, sparks, a flash and a splat on the ground.
// `overkill` = damage beyond the remaining life relative to max life (bigger = messier).
export function killBurst(e, col, overkill = 0) {
  overkill = Math.min(1, Math.max(0, overkill || 0)); // debug kills deal 99999
  const x = e.pos.x, z = e.pos.z, big = (e._bs ?? e.scale ?? 1);
  const dir = Math.atan2(e.hitDx ?? 0, e.hitDz ?? 1);
  const dirA = Math.atan2(Math.cos(dir), Math.sin(dir)); // gfx particles use (cos a, sin a) for (x, z)
  const mess = Math.min(2, 1 + overkill) * big;
  const dark = tmpC.set(col).multiplyScalar(0.55).getHex();
  // chunky gibs, mostly along the blow
  spawnParticles(x, 0.7 * big, z, Math.round(14 * mess), [col, dark, dark], { speed: 6.5, up: 4.5, life: 0.9, size: 0.24, dir: dirA, cone: 0.9 });
  // blood/ichor droplets all around, smeared along their flight
  spawnParticles(x, 0.8 * big, z, Math.round(18 * mess), [col, col, dark], { tex: 'drop', speed: 4.5, up: 3.5, life: 0.8, size: 0.11 });
  // a flash of the biome's light and a breath of smoke where the body was
  spawnParticles(x, 0.8 * big, z, 1, 0xfff2c0, { tex: 'flare', speed: 0, up: 0, life: 0.3, size: 0.7 * big, spread: 0 });
  FX.dust(x, z, Math.round(5 * big), [dark, 0x3a3238, 0x5a5058], big);
  // hot sparks (additive)
  spawnParticles(x, 0.9 * big, z, 10, [0xfff2c0, G.biome.accent], { speed: 7, up: 2, life: 0.35, size: 0.09, grav: 4, glow: true, dir: dirA, cone: 1.3 });
  flashRing(x, z, 1.4 * big, 0xfff2c0, 0.22);
  splat(x, z, dark, dir, 0.7 * big * (1 + overkill * 0.4));
  sfx('killBurst');
  const elite = e.unique || e.named || e.elite || e.guardian;
  hitstop(elite ? FEEL.stopElite : FEEL.stopKill);
  shake(elite ? 0.45 : 0.18 + Math.min(0.2, overkill * 0.2));
}

// ------------------------------------------------------------- ground splats
const splats = [];
const splatGeo = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2);
export function splat(x, z, color, dir, size) {
  if (!G.levelGroup) return;
  for (let i = splats.length - 1; i >= 0; i--) if (splats[i].m.parent !== G.levelGroup) splats.splice(i, 1);
  if (splats.length >= FEEL.splatMax) { const old = splats.shift(); old.m.parent?.remove(old.m); old.mat.dispose(); }
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  // a main blot stretched along the blow, plus a few droplets further out
  const main = new THREE.Mesh(splatGeo, mat); main.scale.set(size * 0.8, 1, size * 1.25); main.position.z = size * 0.35; g.add(main);
  for (let i = 0; i < 4; i++) {
    const d = new THREE.Mesh(splatGeo, mat); const r = size * (0.12 + Math.random() * 0.16);
    d.scale.set(r, 1, r); d.position.set((Math.random() - 0.5) * size, 0, size * (0.6 + Math.random() * 1.1)); g.add(d);
  }
  g.position.set(x, 0.025 + splats.length * 0.0004, z);
  g.rotation.y = dir;
  G.levelGroup.add(g);
  splats.push({ m: g, mat, t: 0 });
}
export function updateSplats(dt) {
  for (let i = splats.length - 1; i >= 0; i--) {
    const s = splats[i]; s.t += dt;
    if (s.m.parent !== G.levelGroup) { splats.splice(i, 1); continue; }
    const fadeAt = FEEL.splatLife - FEEL.splatFade;
    if (s.t > fadeAt) s.mat.opacity = 0.6 * Math.max(0, 1 - (s.t - fadeAt) / FEEL.splatFade);
    if (s.t >= FEEL.splatLife) { G.levelGroup.remove(s.m); s.mat.dispose(); splats.splice(i, 1); }
  }
}
export function clearSplats() { for (const s of splats) { s.m.parent?.remove(s.m); s.mat.dispose(); } splats.length = 0; }

// ------------------------------------------------------------- drop grades
// 0 = plain, 1 = notable, 2 = bright (the medium beam), 3 = glorious. Presentation only: decides beam, sound and
// sparkle of a drop (Chris 2026-12-21, ADR 0081: the full beam belongs to legendary gems alone).
//   notable:  an upgrade over what you wear in that slot, a top roll (best ~15% of its item level),
//             an item level above the depth's normal drops (elite, chest and secret-room bonus loot),
//             or a Seraphic-or-better gem below the current top tier
//   bright:   a gem of the best tier that can drop here right now (only once that is Perfect or better: before,
//             every gem would light up), or gear that is both an upgrade and a top roll of what drops here
//   glorious: a legendary gem
export const GRADE = { notable: 1, bright: 2, glorious: 3 };
export function dropGrade(item) {
  if (!item) return 0;
  const here = G.level ? lootLevel(G.level) : item.il;
  if (item.kind === 'gem') {
    if (item.gem2) return 3;
    const top = gemTopTier(here);
    if (top >= 3 && item.t >= top) return 2;
    return item.t >= 4 ? 1 : 0;
  }
  const up = isUpgrade(item), top = isTopRoll(item), deep = G.level && item.il > here;
  if (up && top && item.il >= here) return 2;
  return up || top || deep ? 1 : 0;
}
function isTopRoll(it) {
  const w = WEAPONS[it.kind];
  if (it.kind === 'shield') return it.armor >= SHIELD_ARMOR * scaleFor(it.il) * 1.14;
  if (isPassive(it.kind)) return it.power >= (8 + 3 * it.il) * 1.14;
  if (w) return it.dmg >= w.base * scaleFor(it.il) * 1.14;
  if (it.kind === 'armor') return it.armor >= 12 * scaleFor(it.il) * 1.14;
  return false;
}
function isUpgrade(it) {
  const p = G.player; if (!p) return false;
  const w = WEAPONS[it.kind];
  if (w) {
    const cur = p.eq[slotOf(it.kind, p.path)];
    if (!cur) return true;
    if (it.kind === 'shield') return cur.kind === 'shield' && it.armor > cur.armor;
    if (isPassive(it.kind)) return cur.kind === it.kind && it.power > cur.power;
    // only weapons this path can wield count
    const pathOk = p.path === 'magic' ? it.kind === 'wand' : p.path === 'bow' ? (it.kind === 'bow' || it.kind === 'crossbow') : (it.kind === 'sword' || it.kind === 'axe');
    if (!pathOk) return false;
    const dps = (x) => (x.dmg ?? 0) * (WEAPONS[x.kind]?.spd ?? 1);
    return dps(it) > dps(cur) * 1.05;
  }
  if (it.kind === 'armor') return !p.eq.armor || it.armor > p.eq.armor.armor;
  if (it.kind === 'ring') {
    if (it.school !== p.path) return false;
    return !p.eq.ring1 || !p.eq.ring2 || it.power > Math.min(p.eq.ring1.power, p.eq.ring2.power);
  }
  if (it.kind === 'amulet') return it.school === p.path && (!p.eq.amulet || it.power > p.eq.amulet.power);
  return false;
}

// Beam, base ring and sound for a dropped item. Returns objects to animate in updateDropFx.
export function dropFx(g, color, grade) {
  const beams = [];
  const h = [3, 6, 10, 14][grade], w = [0.12, 0.16, 0.19, 0.22][grade], op = [0.25, 0.38, 0.44, 0.5][grade];
  // bright drops keep their own colour (a gem shines in its colour), glorious ones turn gold
  const beamColor = grade === 3 ? 0xffe9a0 : color;
  const mk = (c, sx, sy, o) => {
    const m = new THREE.Mesh(GEO.cyl, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, blending: THREE.AdditiveBlending }));
    m.scale.set(sx, sy, sx); m.position.y = sy / 2 - 0.5; g.add(m); beams.push({ m, o }); return m;
  };
  mk(beamColor, w, h, op);
  if (grade >= 1) mk(0xffffff, w * 0.35, h, op * 0.9);           // bright core
  if (grade === 2) mk(0xffe9a0, w * 2, h * 0.5, 0.08);              // a soft golden sheath
  if (grade === 3) mk(color, w * 3, h * 0.6, 0.12);                  // wide halo in the item's own colour
  let ring = null;
  if (grade >= 1) {
    ring = new THREE.Mesh(GEO.ring, new THREE.MeshBasicMaterial({ color: beamColor, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending }));
    ring.scale.setScalar(0.55); g.add(ring);
  }
  return { beams, ring, grade, color: beamColor };
}
// pk.fx from dropFx; ring and beams pulse, glorious drops keep shedding sparks
export function updateDropFx(pk, dt) {
  const fx = pk.fx; if (!fx) return;
  const pulse = 0.75 + Math.sin(pk.t * (fx.grade >= 2 ? 5 : 3)) * 0.25;
  for (const b of fx.beams) b.m.material.opacity = b.o * pulse;
  if (fx.ring) {
    // the ring sits on the ground although the item bobs
    fx.ring.position.y = -pk.mesh.position.y + 0.06;
    fx.ring.rotation.y = -pk.mesh.rotation.y;
    const k = (pk.t * 0.9) % 1;
    fx.ring.scale.setScalar(0.4 + k * [1, 1, 1.3, 1.6][fx.grade]);
    fx.ring.material.opacity = 0.8 * (1 - k);
  }
  if (fx.grade >= 2 && Math.random() < dt * (fx.grade === 3 ? 14 : 5)) {
    const m = pk.mesh.position;
    spawnParticles(m.x, 0.2, m.z, 1, [0xffe9a0, 0xffffff, fx.color], { speed: 0.6, up: 2.5, grav: -1.5, life: 1.1, size: 0.07, glow: true, spread: 0.6 });
  }
}
// the moment a graded drop hits the ground
export function dropLanded(pk) {
  const m = pk.mesh.position, gr = pk.fx?.grade ?? 0;
  sfx('itemLand');
  upgradeLanded(pk);
  if (gr === 1) { sfx('lootRare'); spawnParticles(m.x, 0.3, m.z, 10, [pk.fx.color, 0xffffff], { speed: 2, up: 3, life: 0.5, size: 0.08, glow: true }); }
  if (gr === 2) {
    sfx('lootRare');
    flashRing(m.x, m.z, 1.6, 0xffe9a0, 0.45);
    spawnParticles(m.x, 0.4, m.z, 20, [0xffe9a0, 0xffffff, pk.fx.color], { speed: 3, up: 4.5, grav: 3, life: 0.8, size: 0.09, glow: true });
  }
  if (gr === 3) {
    sfx('lootEpic');
    flashRing(m.x, m.z, 2.4, 0xffe9a0, 0.6);
    spawnParticles(m.x, 0.4, m.z, 40, [0xffe9a0, 0xffffff, pk.fx.color], { speed: 4, up: 6, grav: 3, life: 1.0, size: 0.1, glow: true });
    shake(0.25);
  }
}
