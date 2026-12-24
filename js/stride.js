// Swift stride (ADR 0102): out of danger the hero walks 50 % faster, so crossing cleared halls does not drag.
// "Out of danger" is the town portal's rule (no alerted foe within 16 m, no Archon fight) plus a quiet moment after
// the last hit, i.e. G.inCombat (main.js). Because the boost must never carry the hero into a pack, it also brakes
// for foes in sight that still sleep and just before a room that was never entered. Only the hero's feet are
// faster (and the pet's, companion.js): the game clock, omen timers, cooldowns and regeneration run as always.
// p.stride is the eased share of the boost, 0 (normal pace) to 1 (full stride).
import { G } from './state.js';
import { STRIDE } from './data.js';
import { roomAt, lineClear } from './dungeon.js';
import { strideImage } from './glide.js';

// a foe that has not noticed the hero yet, close and in plain view
function sleeperInSight(p) {
  const r = STRIDE.see;
  return G.enemies.some((e) => !e.dead && !e.active && !e.prop && Math.abs(e.pos.x - p.pos.x) < r && Math.abs(e.pos.z - p.pos.z) < r
    && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < r && lineClear(p.pos.x, p.pos.z, e.pos.x, e.pos.z));
}
// the way leads into a room nobody has set foot in: its foes wake on the threshold. Asked of every such room, with
// foes or without, so slowing down gives nothing away.
function newRoomAhead(p, x, z) {
  for (let d = 1; d <= STRIDE.ahead; d++) {
    const ax = p.pos.x + x * d, az = p.pos.z + z * d, id = roomAt(ax, az);
    if (id >= 0 && !G.map.rooms[id].activated) return lineClear(p.pos.x, p.pos.z, ax, az);
  }
  return false;
}

// Once per frame from updatePlayer. (x, z) is the walking direction, len the stick's tilt, busy = the hero is
// attacking, casting, blocking, rooted or slowed.
export function updateStride(p, dt, x, z, len, busy) {
  let k = p.stride || 0;
  p.strideWait = Math.max(0, (p.strideWait || 0) - dt);
  const wait = (s) => { p.strideWait = Math.max(p.strideWait, s); };
  const walking = len > STRIDE.tilt && !(p.strideGo < 0.3); // not while running into a wall
  if (G.lab) { p.stride = 0; return; } // the Lab's fights stay exactly comparable
  if (!G.map.isTown) {
    if (G.inCombat || sleeperInSight(p)) wait(STRIDE.calm);
    else if (walking && newRoomAhead(p, x / len, z / len)) wait(STRIDE.short);
  }
  if (busy) wait(STRIDE.short);
  if (p.strideWait > 0) k -= dt / STRIDE.brake;
  else if (walking) k += dt / STRIDE.rise;
  else k -= dt / STRIDE.stop;
  p.stride = Math.max(0, Math.min(1, k));
}

// how much faster the stride makes the hero right now, 1 = normal, before the limit
export const strideMul = (p) => { const k = p.stride || 0; return 1 + STRIDE.boost * k * k * (3 - 2 * k); };
// walking speed in m/s with gems, omens, the after-kill dash and the stride, never above the limit (STRIDE.cap)
export function walkSpeed(p) {
  const base = p.stats.speed * (p.jRushT > 0 ? 1 + p.jRush : 1), v = Math.min(STRIDE.cap, base * strideMul(p));
  p.strideGain = Math.max(0, v / base - 1); // what the stride really adds, for the run log
  return v;
}

// the look: a thin veil of afterimages, the wraiths' glide (glide.js) turned down
export function strideTrail(p, dt, moving) {
  p.strideImgT = (p.strideImgT || 0) - dt;
  if (!moving || p.strideGo < 0.3 || !(p.stride > STRIDE.trail.from) || p.strideImgT > 0) return;
  p.strideImgT = STRIDE.trail.every;
  strideImage(p, STRIDE.trail.color);
}
