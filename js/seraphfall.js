// Seraphfall in three acts (ADR 0122). The song follows the fight, not the other way round: each act by its life
// owns a section of music/bossdark.mp3, so every hero hears the best part, whatever the gear.
//   1 It crawls   the quiet part; a few cold pools of light, hands on the floor (patterns in entities.js)
//   2 It hunts    the build-up; one pool of light after the other dies, it strikes out of the dark, twice in a row
//   3 It sings    a breath of black silence, then the drop: red light and every attack on the beat
import * as THREE from 'three';
import { G } from './state.js';
import { rand } from './data.js';
import { walkable, moveCircle } from './dungeon.js';
import { GEO, basicC, spawnParticles, addTelegraph } from './gfx.js';
import { PAL, burnRing, pillar, muzzle, featherHit, wake, rupture } from './archonfx.js';
import { pyroDrop, pyroBeat, pyroHeat } from './pyro.js';
import { damagePlayer } from './entities.js';
import { foeSrc } from './recap.js';
import { sfx, duckMusic, songPart, songAt } from './audio.js';
import { toast } from './ui.js';
import { CL, logEvent, foeId } from './combatlog.js';

export const ACTS = {
  hunt: 0.7, sing: 0.4,              // life at which act 2 and act 3 begin
  rise: 1.8,                         // seconds it can't be hurt as act 2 begins
  poolsOut: [0.7, 0.62, 0.54, 0.46], // life at which a pool of light dies
  finale: 0.15,                      // below this life a ring of tears comes on every second beat, not on every bar
};
// music/bossdark.mp3, measured: it builds up from 0:24, falls silent at 0:46.75 and drops at 0:50.01 (144 beats a minute, 16 bars)
export const SONG = { track: 'bossdark', build: 24, buildEnd: 42, breath: 46.75, drop: 50.01, bpm: 144, bars: 16 };
const BEAT = 60 / SONG.bpm;
const full = { from: SONG.drop, to: SONG.drop + SONG.bars * 4 * BEAT, fade: 0.06 };

export const PALE = 0xffe6b0; // act 3: marks and tears are pale, red ones would vanish on the red floor
const say = (b, what) => { if (CL.on) logEvent({ k: 'event', id: foeId(b), what }); };

export function beginActs(b) {
  b.act = 1; b.sing = null; b.hush = 0; b.ran = { x: 0, z: 0 };
  songPart(SONG.track, { from: SONG.build, to: SONG.buildEnd, fade: 4 });
}

// beats since the drop (negative in the breath before it). The song's own clock; without sound (muted by the browser, the
// Lab, a test, a server that can't jump into the file) the fight counts for itself.
function beatNow(b) {
  const t = G.lab ? null : songAt(SONG.track);
  return (t === null || t < SONG.breath - 1 ? b.sing.t : t - SONG.drop) / BEAT;
}

function beginHunt(b) {
  b.act = 2; b.invuln = true; b.hush = ACTS.rise; b.ai.pat = null; b.ai.last = ''; b.hidden = true;
  const t = songAt(SONG.track); if (t !== null && t < SONG.build - 4) songPart(SONG.track, { from: SONG.build, to: SONG.buildEnd, fade: 4, at: SONG.build, cut: 2 });
  sfx('crawl'); sfx('scream'); G.shake = 0.4;
  toast('It hunts. One by one the lights go out. Watch for its eyes.', 'boss'); say(b, 'Act 2: it hunts');
}
function beginSong(b) {
  b.act = 3; b.invuln = true; b.ai.pat = null; b.hidden = true;
  b.hp = Math.max(b.hp, Math.round(b.maxHp * ACTS.sing)); // the last act always has its full length
  b.sing = { t: SONG.breath - SONG.drop, last: Math.floor((SONG.breath - SONG.drop) / BEAT), dropped: false, verse: null, k: 0, last2: '' };
  for (const t of G.telegraphs) t.dead = true;
  for (const pr of G.projs) if (pr.owner === 'e') pr.life = 0;
  for (const pl of b.pools || []) pl.out = true;
  songPart(SONG.track, { ...full, at: SONG.breath, cut: 0.15 });
  sfx('heartbeat');
  toast('Silence.', 'boss'); say(b, 'Act 3: it sings');
}
function drop(b) {
  b.sing.dropped = true; b.sing.at = songAt(SONG.track); b.invuln = false; b.hidden = false;
  for (const pl of b.pools || []) { pl.out = false; pl.red = true; pl.light.color.set(0xff2030); pl.light.distance = 16; pl.disc.material.color.set(0xff2030); }
  pyroDrop(b); // the flash, and fire all around the hall (pyro.js, ADR 0124)
  G.shake = 1; sfx('scream'); sfx('slam');
  const x = b.pos.x, z = b.pos.z; // the silence bursts: a red column, a wave through the whole hall
  pillar(x, z, 2.2, 14, PAL.blood, 1.5); burnRing(x, z, 13, PAL.blood, 1.3, 1.5); burnRing(x, z, 6, PAL.pale, 0.6, 1.2);
  spawnParticles(x, 0.6, z, 60, PAL.pale.spark, { tex: 'spark', speed: 13, up: 9, grav: 9, life: 1, size: 0.12, spread: 1.4 });
  spawnParticles(x, 0.8, z, 50, PAL.blood.spark, { tex: 'ember', speed: 5, up: 5, grav: -0.6, drag: 1, life: 2.4, size: 0.1, spread: 3 });
  spawnParticles(x, 0.5, z, 16, [0x1a0408, 0x3a0a12], { tex: 'smoke', speed: 5, up: 1, life: 1.8, size: 0.9, spread: 2 });
  toast('It sings. Every blow falls on the beat.', 'boss');
}

// a blow that would skip an act ends the act instead
export function lethalAct(b) {
  if (b.act >= 3) return false;
  b.hp = Math.round(b.maxHp * ACTS.sing); beginSong(b); return true;
}

// ------------------------------------------------------------------ act 3: verses of 8 beats, one after the other, a ring of tears on every bar
// Each verse is called on every beat (k = 0..7); `to(n)` is the time until the beat n beats ahead, so blows land on it.
const inRoom = (b, x, z) => { const r = b.arena; return [Math.min(r.x + r.w - 2, Math.max(r.x + 1, x)), Math.min(r.y + r.h - 2, Math.max(r.y + 1, z))]; };
function strike(b, kit, x, z, r, dur, dmg, what) {
  if (!walkable(x, z)) return;
  addTelegraph({ shape: 'circle', x, z, r, dur, color: PALE, onFire: (t) => {
    kit.feather(b, t.x, t.z); featherHit(t.x, t.z, PAL.pale); G.shake = Math.max(G.shake, 0.2); sfx('slam');
    if (Math.hypot(G.player.pos.x - t.x, G.player.pos.z - t.z) < r + G.player.r * 0.5) damagePlayer(kit.bd(dmg), t.x, t.z, foeSrc(b, what));
  } });
}
// a ring of tears with one gap that wanders around the hero
function ring(b, kit) {
  b.sing.gap = kit.toHero(b) + rand(-1.1, 1.1);
  for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2; if (Math.abs(kit.angDiff(a, b.sing.gap)) >= 0.45) kit.shot(b, a, 5, 20, 0.3); }
  sfx('bossShot'); muzzle(b.pos.x, b.pos.z, 1.2, PAL.blood, 1.8); burnRing(b.pos.x, b.pos.z, 8, PAL.blood, 0.7, 0.55);
}
const VERSES = {
  // a feather on every beat, where the hero runs to
  feathers(b, k, to, kit) {
    const p = G.player, [x, z] = ahead(b, to(2));
    if (k < 7) strike(b, kit, k % 2 ? x : p.pos.x, k % 2 ? z : p.pos.z, 1.5, to(2), 30, 'Feather on the beat');
    if (k % 2 === 0 && k < 7) { const a = rand(0, Math.PI * 2), q = inRoom(b, p.pos.x + Math.sin(a) * 4, p.pos.z + Math.cos(a) * 4); strike(b, kit, q[0], q[1], 1.5, to(2), 30, 'Feather on the beat'); }
  },
  // a ring of tears on every second beat; the gap wanders
  rings(b, k, to, kit) { if (k % 2 === 0 && k % 4) ring(b, kit); },
  // crosses of light through the hero, each turned by an eighth, landing on every second beat
  crosses(b, k, to, kit) {
    if (k === 0) b.sing.rot = rand(0, Math.PI / 2);
    if (k % 2 || k > 5) return;
    const [x, z] = ahead(b, to(2)), rot = b.sing.rot + k / 2 * Math.PI / 4;
    for (let i = 0; i < 2; i++) { const a = rot + i * Math.PI / 2; kit.line(b, x - Math.sin(a) * 11, z - Math.cos(a) * 11, a, 22, 1.4, to(2), 30); }
  },
  // three leaps: marked on one beat, there on the next but one
  leaps(b, k, to) {
    if (k > 6 || k % 3) return;
    const [x, z] = ahead(b, to(2)), dx = x - b.pos.x, dz = z - b.pos.z, dir = Math.atan2(dx, dz), len = Math.min(13, Math.hypot(dx, dz) + 3);
    addTelegraph({ shape: 'line', x: b.pos.x, z: b.pos.z, len, width: 1.8, angle: dir, dur: to(2), color: PALE, onFire: () => { b.sing.leap = { dir, left: len, hit: false }; sfx('dodge'); } });
    b.face = dir; b.sing.hold = to(2) + len / 24; sfx('crawl');
  },
};

function leapStep(b, dt, kit) {
  const l = b.sing.leap; if (!l) return;
  const s = Math.min(l.left, 24 * dt); l.left -= s;
  moveCircle(b, Math.sin(l.dir) * s, Math.cos(l.dir) * s);
  wake(b.pos.x, b.pos.z, 0.7, PAL.pale, l.dir);
  if (!l.hit && Math.hypot(G.player.pos.x - b.pos.x, G.player.pos.z - b.pos.z) < 1.6 && b.contactCd <= 0) { l.hit = true; if (damagePlayer(kit.bd(32), b.pos.x, b.pos.z, foeSrc(b, 'Lunge'))) b.contactCd = 0.8; }
  if (l.left <= 0) { b.sing.leap = null; rupture(b.pos.x, b.pos.z, 1.8, PAL.pale); }
}

function onBeat(b, beat, kit) {
  const S = b.sing, n = Math.floor(beat), into = (beat - n) * BEAT, to = (m) => Math.max(0.3, m * BEAT - into);
  if (((n % 4) + 4) % (b.hp / b.maxHp < ACTS.finale ? 2 : 4) === 0) ring(b, kit); // the first beat of every bar
  if (!S.verse) {
    if (((n % 4) + 4) % 4) return;
    const all = Object.keys(VERSES).filter((v) => v !== S.last2);
    S.verse = S.last2 = all[Math.floor(rand(0, all.length))]; S.k = 0;
    if (CL.on) logEvent({ k: 'attack', id: foeId(b), what: `Verse: ${S.verse}` });
  }
  VERSES[S.verse](b, S.k++, to, kit);
  if (S.k >= 8) S.verse = null;
}

// where the hero will be in `sec` seconds, roughly: a blow that only hits someone standing still means nothing to the Hunter
export function ahead(b, sec) { const p = G.player.pos, R = b.ran; return R && b.act >= 2 ? inRoom(b, p.x + R.x * sec * 0.8, p.z + R.z * sec * 0.8) : [p.x, p.z]; }

// Every frame of form 2, before its patterns. Returns true while the act leads the fight itself.
export function updateActs(b, dt, kit) {
  const frac = b.hp / b.maxHp, p = G.player, R = b.ran;
  // where the hero is running, smoothed
  if (R.px !== undefined && dt > 0) { const k = Math.min(1, dt * 6); R.x += ((p.pos.x - R.px) / dt - R.x) * k; R.z += ((p.pos.z - R.pz) / dt - R.z) * k; }
  R.px = p.pos.x; R.pz = p.pos.z;
  if (b.act < 3 && frac <= ACTS.sing) beginSong(b);
  else if (b.act === 1 && frac <= ACTS.hunt) beginHunt(b);
  if (b.act === 2) {
    (b.pools || []).forEach((pl, i) => {
      if (pl.out || frac > (ACTS.poolsOut[i] ?? 0)) return;
      pl.out = true; sfx('porcelain');
      // the light breaks like glass, and the dark smokes up where it stood
      spawnParticles(pl.x, 1.6, pl.z, 22, [0xbcd4ff, 0xffffff, 0x8aa4e0], { tex: 'shard', speed: 3.6, up: 3, life: 1.3, size: 0.1, spread: 2.2 });
      spawnParticles(pl.x, 0.6, pl.z, 24, [0xdce8ff, 0x9ab8ff], { tex: 'ember', speed: 1.6, up: 2.4, grav: -0.8, life: 1.6, size: 0.08, spread: 3.4 });
      spawnParticles(pl.x, 0.3, pl.z, 10, [0x08060c, 0x141020], { tex: 'smoke', speed: 1.2, up: 1.1, life: 2.2, size: 1, spread: 2.6, alpha: 0.7 });
    });
    if (b.hush > 0) {
      b.hush -= dt; if (b.hush <= 0) { b.invuln = false; b.hidden = false; b.ai.t = 0.1; b.ai.pat = null; }
      kit.crawl(b, dt); return true;
    }
    return false;
  }
  if (b.act !== 3) return false;
  const S = b.sing;
  S.t += dt;
  if (!S.dropped) { // the breath: it slips to the middle of the hall
    const cx = b.arena.cx - 0.5 - b.pos.x, cz = b.arena.cy - 0.5 - b.pos.z, l = Math.hypot(cx, cz);
    if (l > 0.3) moveCircle(b, cx / l * 6 * dt, cz / l * 6 * dt);
    b.face = kit.toHero(b);
    if (beatNow(b) >= 0 || S.t > 1) drop(b); // S.t > 1: the song hangs
    else return true;
    S.t = 0; S.last = -1;
  }
  const beat = beatNow(b), n = Math.floor(beat);
  S.pulse = Math.exp(-4 * (beat - n));
  if (n !== S.last) { S.last = n; onBeat(b, beat, kit); pyroBeat(b, n); }
  leapStep(b, dt, kit);
  S.hold = (S.hold || 0) - dt;
  if (!S.leap && S.hold <= 0) kit.crawl(b, dt);
  return true;
}

// ------------------------------------------------------------------ light
export const poolGlow = (b, pl) => (pl.red ? 0.22 + 0.55 * (b.sing?.pulse || 0) + 1.1 * pyroHeat() : 1);
// its eyes stay visible in the dark: the one fair warning
export function updateEyes(b, dt) {
  const on = b.hidden && !b.dead && b.act >= 2;
  if (!b.eyes) {
    if (!on) return;
    b.eyes = new THREE.Group();
    for (const s of [-1, 1]) { const e = new THREE.Mesh(GEO.sphereLo, basicC(0xff2030, 0.95, true)); e.scale.setScalar(0.1); e.position.set(s * 0.2, 0, 0); b.eyes.add(e); }
    G.levelGroup.add(b.eyes);
  }
  b.eyeK = (b.eyeK || 0) + ((on ? 1 : 0) - (b.eyeK || 0)) * Math.min(1, dt * 8);
  const blink = Math.sin(b.bob * 1.7) > 0.96 ? 0.1 : 1;
  b.eyes.visible = b.eyeK > 0.02; b.eyes.position.set(b.pos.x + Math.sin(b.face) * 0.7, 1.35, b.pos.z + Math.cos(b.face) * 0.7);
  b.eyes.rotation.y = b.face; b.eyes.scale.set(b.eyeK, b.eyeK * blink, b.eyeK);
}
export function clearActs(b) { if (b.eyes) { G.levelGroup.remove(b.eyes); b.eyes = null; } }
