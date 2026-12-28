// Named elites: tougher enemies with a name, an epithet and one to three affixes. Every side chamber
// is guarded by one, and a few roam the main halls from depth 2 on. They drop better loot.
import * as THREE from 'three';
import { foeSrc } from './recap.js';
import { G } from './state.js';
import { rand, randi, pick, rollEnemyType, rollLoot, biomeFor, biomeTier, lootLevel, MAX_CHAR_LEVEL, threat, ENEMIES, RUN, enemyHpMul, makeLegendaryGem, legendaryTierFor, LOOT_CAP } from './data.js';
import { freeAt, lineClear } from './dungeon.js';
import { GEO, basicC, spawnParticles, flashRing, addTelegraph } from './gfx.js';
import { endPressure } from './pressure.js';
import { CL, logEvent, foeId } from './combatlog.js';
import { sfx } from './audio.js';
import { toast, dmgNum } from './ui.js';
import { startGlide, GLIDE } from './glide.js';
import { trialSummon } from './trialmul.js';
import { In, stickToWorld } from './input.js';
import { uniqueDrawOn, countLegendary } from './uniques.js';
import { spawnEnemy, spawnPickup, spawnProj, damagePlayer, randomRoomSpot, isThorough, gainXp, alertEnemy } from './entities.js';

// ---------------------------------------------------------------- tuning
export const ELITES = {
  hpMul: 3.2, dmgMul: 1.2, scale: 1.35, xpMul: 6,
  affixes: (L) => biomeTier(threat(L)) + 1, // follows the threat, not the look (see THREAT_SHIFT)
  roaming: (L) => { const T = threat(L); return T < 2 ? 0 : T < 5 ? 1 : 2; }, // elites in the main halls besides the side chambers
  loot: [1, 2], // items, rolled one depth deeper than the current one
  // Legendary drop (Chris, 2026-12-20, ADR 0065; 3 % lowered to 2 % the same evening): the chance a named elite drops a legendary gem on top of its loot.
  // ~50 named elites a run x 2 % + 16 Uber Elites x 9 % (ELITES.uber.legendary) = ~2.4 legendaries per difficulty
  // tier on average, besides Corvin's gamble. Same tier rule as the gamble (legendaryTierFor). None on a depth that
  // was reset (LOOT_CAP) and none in Lab fights (keeps their seeded numbers).
  legendary: 0.02,
  // The same chances once the Unique bosses are in the run (Chris, 2026-12-22, ADR 0090): they carry most legendaries
  // then, the elites only now and then. Total stays at ~2.4 per difficulty. See eliteLegendaryChance.
  legendaryWithBosses: { named: 0.005, uber: 0.02 },
  // a named elite caster's salvo on every cast: shots bolts, spread apart, each with dmg x its hit (1 shot = off)
  salvo: { shots: 1, spread: 0.22, dmg: 0.6 },
  // The opener (Chris, 2026-12-20, ADR 0073): a named elite acts the moment it notices the hero, before the hero can
  // shoot it down. Casters (and shades) mark a red cone on the ground and then fire a salvo of `shots` bolts along it;
  // everything else marks a red lane and charges down it. `tell` seconds of warning are the window to roll out,
  // set a trap or punish it. range: farthest distance it opens from. dmg / chargeDmg: share of the elite's own hit.
  opener: { tell: 1, range: 13, shots: 5, spread: 0.16, dmg: 0.6, boltSpeed: 1, chargeSpeed: 15, chargeLen: 11, chargeDmg: 1.3, width: 1.5 },
  // Uber Elites (ADR 0053, 0056): almost mini-bosses, two per depth: the keybearer and the crowned guardian of the
  // stairs hall. Everything a named elite gets, multiplied by these, plus extra affixes on top of the depth's count.
  // lifeFloor: an Uber Elite has at least this share of the life a brute Uber Elite would have, so it is never
  // weaker than the hall's named elites
  uber: { hpMul: 1.3, dmgMul: 1.1, scale: 1.12, xpMul: 10, extraAffixes: 1, bonusItems: 1, lifeFloor: 0.7, legendary: 0.09,
    // Phase 2 (Chris, 2026-12-20): below `at` of its life an Uber Elite enrages: moves `speed` x faster, attacks with
    // `cd` x its cooldown and repeats its opener (charge lane / salvo cone) every `reopen` seconds. on: 1 = in, 0 = off
    enrage: { on: 1, at: 0.5, speed: 1.3, cd: 0.7, windup: 0.85, reopen: 6 },
    // Combos: every attack of an Uber Elite (its opener too) is followed by a red circle under the hero that bursts
    // after `tell` seconds (shorter than the roll's cooldown, so one roll no longer answers everything). r: radius,
    // dmg: share of the elite's hit. on: 1 = in, 0 = off
    combo: { on: 1, tell: 0.5, r: 2, dmg: 0.8 },
    // Bolt stream (Chris, 2026-12-20, after fight #278: a shade Uber Elite landed 2 of 17 attacks, one roll beat
    // every single slow bolt): a bolt-casting Uber Elite (shade or caster) follows each bolt with `extra` faster
    // bolts, `gap` seconds apart, aimed where the hero is heading. The stream outlasts one roll's i-frames, so it
    // takes moving, not just rolling. speed: x the foe's bolt speed, homing: turn rate (rad/s), dmg: share of its hit.
    // on: 1 = in (Chris, 2026-12-20: phase 2, combos and bolt stream stay on for good)
    stream: { on: 1, extra: 2, gap: 0.3, speed: 1.6, homing: 1.5, dmg: 0.7 },
    // Reinforcements (Chris, 2026-12-20, after fight #347): an Uber Elite with no allies left within `alone` m for
    // `wait` seconds calls for aid: it raises a glow, `count` violet circles mark where foes of the depth will rise,
    // and after `tell` seconds they come (unless it dies first). Again every `cd` seconds while it stays alone.
    // Summoned foes give `xp` of their XP and drop no items (orbs yes), so the call cannot be farmed.
    // Depth Trials scale the count per depth (knob sm, 0 = none). on: 1 = in, 0 = off
    summon: { on: 1, alone: 10, wait: 3, tell: 1.5, count: 3, cd: 14, xp: 0.25, ring: 2.5 },
  },
};

export const AFFIXES = {
  swift: { label: 'Swift', color: 0x6af0ff, desc: 'Moves 45% faster, attacks 25% more often and winds up quicker.', apply: (e) => { e.speed *= 1.45; e.def = { ...e.def, cd: e.def.cd * 0.75, windup: e.def.windup * 0.8 }; } },
  mighty: { label: 'Mighty', color: 0xff5a3a, desc: 'Hits 40% harder.', apply: (e) => { e.dmg *= 1.4; } },
  stoneskin: { label: 'Stoneskin', color: 0xc8b48a, desc: '+40% physical resistance (up to 75%), +20% on the big slammers; ghosts, who resist 60% anyway, get 65%: blades and arrows bite less.', apply: (e) => { e.def = { ...e.def, resPhys: Math.min(e.type === 'shade' ? 0.65 : 0.75, (e.def.resPhys || 0) + (e.type === 'brute' ? 0.2 : 0.4)) }; } }, // brutes start at 15 %: with +40 they took twice as long (ADR 0093); shades at 75 % took 31-35 s (ADR 0149)
  warded: { label: 'Spellwarded', color: 0x8a6aff, desc: 'Takes less than half damage from mythic spells and wand bolts.', apply: (e) => { e.def = { ...e.def, myth: (e.def.myth ?? 1) * 0.45 }; } },
  regenerating: { label: 'Regenerating', color: 0x6dff8a, desc: 'Heals 3% of its life per second after 2.5 s without being hit. Keep up the pressure.' },
  searing: { label: 'Searing', color: 0xff9a20, desc: 'A burning aura: standing within 2.4 m hurts every 0.8 s.' },
  blinking: { label: 'Blinking', color: 0xd070ff, desc: 'Glides to a spot right beside you every few seconds.' },
  volatile: { label: 'Volatile', color: 0xffd24a, desc: 'Bursts into a ring of bolts when it dies. Step back or roll.' },
  packleader: { label: 'Packleader', color: 0xe0e0e0, desc: 'Arrives with three followers of its kind.' },
};

const NAMES = {
  forest: {
    first: ['Hollin', 'Mossgrave', 'Ysra', 'Thornwick', 'Elder Bran', 'Wenna', 'Gallow', 'Ruskin', 'Brakka', 'Sedge', 'Nettlemoth', 'Old Ashe'],
    epithet: ['the Rootbound', 'of the Black Glade', 'Mothmother', 'the Hollowed', 'Barkskin', 'the Lantern-Eater', 'of the Hanged Oak', 'Whisperbough'],
  },
  cellar: {
    first: ['Grimwald', 'Morrok', 'Ysolde', 'Brannoc', 'Hesk', 'Varga', 'Tollan', 'Agna', 'Corvin', 'Mabeth', 'Osric', 'Dunmoor'],
    epithet: ['the Unbowed', 'Bonegnawer', 'the Twice-Buried', 'of the Damp Crypt', 'the Mouldering', 'Ratking', 'the Forgotten', 'Gravewarden'],
  },
  hell: {
    first: ['Azkhar', 'Belphoth', 'Xul’gora', 'Mordrith', 'Vexa', 'Kragmaw', 'Ishtorr', 'Malgrim', 'Zarekh', 'Nyxaris', 'Gor’thul', 'Sablethorn'],
    epithet: ['the Flayer', 'of the Ninth Pyre', 'Soulrender', 'the Cinder-Crowned', 'Ashmaw', 'the Unquenched', 'Chainbreaker', 'the Smouldering'],
  },
  heaven: {
    first: ['Seraphiel', 'Auriel', 'Cassiel', 'Zophiel', 'Remiel', 'Thavael', 'Orifiel', 'Sariel', 'Penemue', 'Haniel', 'Barachiel', 'Raziel'],
    epithet: ['of the Hollow Choir', 'the Fallen Lamp', 'of Broken Wings', 'the Unhallowed', 'Ninth Trumpet', 'the Penitent', 'Lightdrinker', 'the Last Psalm'],
  },
};

// ---------------------------------------------------------------- spawning
// Called once per depth after the regular enemies are placed.
export function spawnElites(map, used = new Set()) {
  const count = () => { G.run.eliteTotal = (G.run.eliteTotal || 0) + 1; }; // run-wide, for the top-level gate
  for (const r of map.rooms) if (r.side) {
    const pos = randomRoomSpot(r, 1.5) || { x: r.cx - 0.5, z: r.cy - 0.5 };
    makeElite(pos.x, pos.z, r, map.L, used); count();
  }
  const halls = map.rooms.filter((r) => !r.start && !r.stairs && !r.boss && !r.branch && r.id !== map.keyRoom);
  for (let i = 0; i < ELITES.roaming(map.L) && halls.length; i++) {
    const r = halls.splice(randi(0, halls.length - 1), 1)[0];
    const pos = randomRoomSpot(r, 2); if (pos) { makeElite(pos.x, pos.z, r, map.L, used); count(); }
  }
}

function rollName(biome, used) {
  const n = NAMES[biome] || NAMES.cellar;
  for (let t = 0; t < 20; t++) {
    const first = pick(n.first);
    if (used.has(first)) continue;
    used.add(first);
    return `${first} ${pick(n.epithet)}`;
  }
  return `${pick(n.first)} ${pick(n.epithet)}`;
}

// opts (the Balancing Lab, lab.js): affixes (ids, instead of rolled ones), biome (the skin), name
// The elite counter (HUD, thoroughness gate) counts the optional named elites only: Uber Elites have to fall
// on every depth anyway, so they stay out of it (Chris, 2026-12-20).
export const countsAsElite = (e) => !!e.named && !e.uber;
// opts.uber: an Uber Elite (ELITES.uber): golden, one affix more; opts.key: it carries the gate key (the keybearer),
// otherwise it guards the stairs hall with a crown (entities.js)
export function makeElite(x, z, room, L, used = new Set(), type, opts = {}) {
  const biome = opts.biome || biomeFor(L).id;
  const kb = opts.uber ? ELITES.uber : null;
  type = type || (() => { let t = rollEnemyType(L); if (t === 'swarmer' && Math.random() < 0.6) t = rollEnemyType(L); return t; })();
  const e = spawnEnemy(type, x, z, room, biome, L, kb ? (opts.key ? 'key' : true) : false);
  const kind = e.name;
  e.named = true; e.kind = kind; e.name = opts.name || rollName(biome, used);
  if (kb) { e.uber = true; if (opts.key) e.keybearer = true; }
  e.scale = ELITES.scale * (kb?.scale ?? 1); e.model.group.scale.setScalar(e.scale); e.r = e.def.r * e.scale;
  e.hp = e.maxHp = Math.round(e.hp * ELITES.hpMul * (kb?.hpMul ?? 1));
  if (kb) e.hp = e.maxHp = Math.max(e.hp, Math.round(ENEMIES.brute.hp * enemyHpMul(L) * RUN.diff.hp * ELITES.hpMul * kb.hpMul * kb.lifeFloor));
  e.dmg *= ELITES.dmgMul * (kb?.dmgMul ?? 1);
  e.xpMul = kb?.xpMul ?? ELITES.xpMul; e.barColor = kb ? 0xffd24a : 0xc070ff; e.leash *= 0.6;
  const n = Math.min(Object.keys(AFFIXES).length, ELITES.affixes(L) + (kb ? Math.round(kb.extraAffixes) : 0));
  const keys = opts.affixes ? opts.affixes.filter((k) => AFFIXES[k]) : Object.keys(AFFIXES).sort(() => Math.random() - 0.5).slice(0, n);
  if (!keys.length) keys.push('mighty'); // an elite has at least one affix
  e.affixes = keys;
  for (const k of keys) AFFIXES[k].apply?.(e);
  const col = kb ? KEY_GOLD : AFFIXES[keys[0]].color;
  // glowing ring at its feet (inside the scaled model group)
  const ring = new THREE.Mesh(GEO.ring, basicC(col, 0.75, true)); ring.scale.setScalar(0.85); ring.position.y = 0.04;
  e.model.group.add(ring); e.eliteRing = ring;
  if (keys.includes('searing')) {
    const aura = new THREE.Mesh(GEO.circle, basicC(0xff7a1a, 0.16, true)); aura.scale.setScalar(SEAR_R / e.scale); aura.position.y = 0.03;
    e.model.group.add(aura); e.aura = aura;
  }
  e.plate = makePlate(e.name, `${kb ? `Uber Elite · ${kind}` : kind} · ${keys.map((k) => AFFIXES[k].label).join(' · ')}`, col, kb ? '#ffe9a8' : '#f0d8ff');
  e.plate.visible = false;
  G.levelGroup.add(e.plate);
  // the key floats above the name plate, the same size in the world whatever the scale
  if (e.keyMesh) { e.keyMesh.position.y = (plateY(e) + 0.75) / e.scale; e.keyMesh.scale.setScalar(2.1 / e.scale); }
  if (keys.includes('packleader')) {
    for (let i = 0; i < 3; i++) {
      for (let t = 0; t < 8; t++) {
        const a = rand(0, Math.PI * 2), d = rand(1, 2);
        const mx = x + Math.sin(a) * d, mz = z + Math.cos(a) * d;
        if (!freeAt(mx, mz, 0.4)) continue;
        spawnEnemy(type === 'brute' ? 'warrior' : type, mx, mz, room, biome, L);
        break;
      }
    }
  }
  return e;
}

const KEY_GOLD = 0xffd24a;
const plateY = (e) => (e.type === 'brute' ? 2.3 : 1.85) * e.scale + 0.55;

// name plate: canvas sprite, drawn on top of everything. A long line shrinks to fit (Uber Elites have 3-4 affixes)
function makePlate(name, sub, color, nameColor = '#f0d8ff') {
  const cv = document.createElement('canvas'); cv.width = 640; cv.height = 112; // wide enough for an Uber Elite's line
  const c = cv.getContext('2d');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  const fit = (text, px) => { c.font = `600 ${px}px Georgia, "Times New Roman", serif`; const w = c.measureText(text).width; if (w > 624) c.font = `600 ${Math.floor(px * 624 / w)}px Georgia, "Times New Roman", serif`; };
  fit(name, 44);
  c.lineWidth = 8; c.strokeStyle = 'rgba(10,4,12,.9)'; c.strokeText(name, 320, 36);
  c.fillStyle = nameColor; c.fillText(name, 320, 36);
  fit(sub, 34);
  c.lineWidth = 6; c.strokeText(sub, 320, 84);
  c.fillStyle = '#' + new THREE.Color(color).getHexString(); c.fillText(sub, 320, 84);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(5.25, 0.92, 1); s.renderOrder = 12;
  s.userData.ownTex = tex;
  return s;
}

// ---------------------------------------------------------------- behaviour
const SEAR_R = 2.4;
export function updateElites(dt) {
  const p = G.player;
  if (!p || !G.enemies) return;
  for (const e of G.enemies) {
    if (!e.named) continue;
    if (e.dead) { dropPlate(e); continue; }
    const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    if (e.plate) {
      e.plate.visible = e.active || d < 11;
      e.plate.position.set(e.pos.x, plateY(e), e.pos.z);
    }
    e.eliteRing.material.opacity = 0.55 + Math.sin(G.time * 4 + e.bob) * 0.2;
    if (!e.active) continue;
    if (!e.announced) {
      e.announced = true;
      toast(`${e.uber ? 'Uber Elite ' : ''}${e.name}${e.keybearer ? ' (carries the key)' : ''}, ${e.affixes.map((k) => AFFIXES[k].label).join(', ')}`, e.uber ? 'gold' : 'warn');
      sfx('bossRoar');
    }
    if (e.uber) uberMoves(e, dt);
    if (!e.opened && !(e.alertT > 0)) tryOpener(e, d);
    const A = e.affixes;
    if (A.includes('regenerating')) {
      e._sinceHit = e.flash > 0 ? 0 : (e._sinceHit || 0) + dt;
      if (e._sinceHit > 2.5 && e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.03 * dt);
        if (Math.random() < dt * 4) spawnParticles(e.pos.x, 1, e.pos.z, 1, 0x6dff8a, { speed: 0.5, up: 2, grav: -1, life: 0.6 });
      }
    }
    if (A.includes('searing')) {
      e.aura.material.opacity = 0.12 + Math.sin(G.time * 6) * 0.05;
      e._searT = (e._searT || 0) - dt;
      if (e._searT <= 0 && d < SEAR_R + p.r) { e._searT = 0.8; damagePlayer(Math.round(e.dmg * 0.3), e.pos.x, e.pos.z, foeSrc(e, 'Searing aura')); }
      if (Math.random() < dt * 10) { const a = rand(0, 7), r = rand(0, SEAR_R); spawnParticles(e.pos.x + Math.sin(a) * r, 0.1, e.pos.z + Math.cos(a) * r, 1, [0xff9a20, 0xff4a10], { speed: 0.3, up: 1.5, grav: -1, life: 0.5, size: 0.08 }); }
    }
    if (A.includes('blinking')) {
      e._blinkT = (e._blinkT ?? rand(3, 5)) - dt;
      if (e._blinkT <= 0 && d > 2.5 && d < 14) {
        e._blinkT = rand(4, 6.5);
        for (let t = 0; t < 12; t++) {
          const a = rand(0, Math.PI * 2), r = rand(2, 3.5);
          const nx = p.pos.x + Math.sin(a) * r, nz = p.pos.z + Math.cos(a) * r;
          if (!freeAt(nx, nz, 0.5) || !lineClear(p.pos.x, p.pos.z, nx, nz) || !lineClear(e.pos.x, e.pos.z, nx, nz)) continue;
          if (e.glide || e.state === 'windup') break;
          startGlide(e, nx, nz, { flicker: GLIDE.flickerElite, color: 0xd070ff });
          break;
        }
      }
    }
  }
}

// ---------------------------------------------------------------- Uber Elites: phase 2 and combos (Chris, 2026-12-20)
// ELITES.uber.enrage.on / combo.on / stream.on / summon.on switch them (Lab experiments); all on as shipped.
function uberMoves(e, dt) {
  const U = ELITES.uber;
  const enrageOn = U.enrage.on, comboOn = U.combo.on;
  if (enrageOn && !e.enraged && e.hp > 0 && e.hp <= e.maxHp * U.enrage.at) {
    e.enraged = true; e._reopenT = 1.5;
    e.speed *= U.enrage.speed;
    e.def = { ...e.def, cd: e.def.cd * U.enrage.cd, windup: e.def.windup * U.enrage.windup };
    if (e.eliteRing) e.eliteRing.material.color.setHex(0xff3a2a);
    flashRing(e.pos.x, e.pos.z, 2.4 * (e.scale || 1), 0xff3a2a, 0.5);
    toast(`${e.name} is enraged!`, 'warn'); sfx('bossRoar');
    if (CL.on) logEvent({ k: 'event', id: foeId(e), what: 'Enraged (phase 2)' });
  }
  // phase 2: the opener comes again every few seconds
  if (e.enraged && enrageOn && e.opened && !e.gap) {
    e._reopenT -= dt;
    if (e._reopenT <= 0) { e.opened = false; e._reopenT = U.enrage.reopen; }
  }
  // combo: an attack (or opener) just ended -> a follow-up circle under the hero
  const busy = e.state === 'windup' || !!e.gap;
  if (comboOn && e._wasBusy && !busy && !e.dead && !(e.snareT > 0)) followUp(e);
  e._wasBusy = busy;
  callForAid(e, dt);
  // bolt stream: the queued follow-up bolts
  if (e._stream) {
    e._stream.t -= dt;
    if (e._stream.t <= 0) {
      if (e.dead || e.snareT > 0) e._stream = null;
      else { streamBolt(e, e._stream.n % 2 === 0); if (--e._stream.n <= 0) e._stream = null; else e._stream.t = U.stream.gap; }
    }
  }
}

// Called from strike() after a bolt-casting Uber Elite's bolt: queue the stream (if it is on).
export function uberStream(e) {
  const S = ELITES.uber.stream;
  if (!e.uber || !S.on || S.extra < 1) return;
  e._stream = { n: Math.round(S.extra), t: S.gap };
}
// Reinforcements: alone too long -> a ritual, then foes of the depth rise around it (ELITES.uber.summon)
function callForAid(e, dt) {
  const S = ELITES.uber.summon, n = Math.round(S.count * trialSummon());
  if (!S.on || n < 1 || e.dead) return;
  if (e._aidT > 0) { e._aidT -= dt; return; } // ritual running or cooling down
  const near = G.enemies.some((f) => f !== e && !f.dead && Math.hypot(f.pos.x - e.pos.x, f.pos.z - e.pos.z) < S.alone);
  e._aloneT = near ? 0 : (e._aloneT || 0) + dt;
  if (e._aloneT < S.wait) return;
  e._aloneT = 0; e._aidT = S.cd;
  const spots = [];
  for (let t = 0; t < n * 10 && spots.length < n; t++) {
    const a = rand(0, Math.PI * 2), r = rand(1.8, 3.4) * (e.scale || 1);
    const x = e.pos.x + Math.sin(a) * r, z = e.pos.z + Math.cos(a) * r;
    if (freeAt(x, z, 0.45) && lineClear(e.pos.x, e.pos.z, x, z) && spots.every((q) => Math.hypot(q.x - x, q.z - z) > 1.1)) spots.push({ x, z });
  }
  if (!spots.length) return;
  toast(`${e.name} calls for aid!`, 'warn'); sfx('choirInhale');
  flashRing(e.pos.x, e.pos.z, S.ring * (e.scale || 1), 0xb070ff, S.tell);
  spawnParticles(e.pos.x, 1.2, e.pos.z, 24, [0xb070ff, 0xe0c0ff, 0x401060], { speed: 2.5, up: 4, life: S.tell });
  if (CL.on) logEvent({ k: 'event', id: foeId(e), what: `Calls for aid (${spots.length})` });
  const room = G.map.rooms[e.room] || null;
  for (const q of spots) addTelegraph({ shape: 'circle', x: q.x, z: q.z, r: 0.7, dur: S.tell, color: 0xb070ff, onFire: () => {
    if (e.dead || G.mode !== 'play') return;
    const f = spawnEnemy(rollEnemyType(G.level), q.x, q.z, room, G.biome.id, G.level);
    f.summoned = true; f.xpMul = (f.xpMul ?? 1) * S.xp;
    spawnParticles(q.x, 0.4, q.z, 16, [0xb070ff, 0x2a0a40, 0xe0c0ff], { speed: 3, up: 3, life: 0.5 });
    alertEnemy(f, false, 0.1);
    if (CL.on && CL.onNewFoe) CL.onNewFoe(f);
  } });
}

// lead: aim where the hero is heading (alternating with a bolt at where they stand, so a straight run and a
// sudden stop are both covered)
function streamBolt(e, lead) {
  const p = G.player, S = ELITES.uber.stream, def = e.def;
  if (!p || p.dead) return;
  const mv = In.move.x || In.move.y ? stickToWorld(In.move.x, In.move.y) : { x: 0, z: 0 }, sp = p.stats?.speed || 0;
  const v = { x: mv.x * sp, z: mv.z * sp }, d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
  const fly = lead ? d / ((def.projSpeed || 6) * S.speed) : 0;
  const a = Math.atan2(p.pos.x + (v.x || 0) * fly - e.pos.x, p.pos.z + (v.z || 0) * fly - e.pos.z);
  spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(a) * 0.5, z: e.pos.z + Math.cos(a) * 0.5, a,
    speed: (def.projSpeed || 6) * S.speed, dmg: e.dmg * S.dmg, life: 2.5, r: 0.25, color: 0xc070ff, homing: S.homing, by: foeSrc(e, 'Bolt stream') });
  flashRing(e.pos.x, e.pos.z, 0.9 * (e.scale || 1), 0xc070ff, 0.2);
  sfx('enemyShoot');
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: 'Bolt stream', dist: Math.round(d * 100) / 100 });
}
function followUp(e) {
  const p = G.player, C = ELITES.uber.combo;
  if (!p || p.dead || Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) > 16) return;
  const x = p.pos.x, z = p.pos.z;
  addTelegraph({ shape: 'circle', x, z, r: C.r, dur: C.tell, onFire: () => {
    flashRing(x, z, C.r, 0xff5a2a, 0.3); sfx('slam');
    spawnParticles(x, 0.2, z, 10, [0xff7a3a, 0xffd070, 0x8a3a1a], { speed: 3, up: 2, life: 0.4 });
    const q = G.player;
    if (q && !q.dead && !e.dead && Math.hypot(q.pos.x - x, q.pos.z - z) <= C.r + q.r) damagePlayer(e.dmg * C.dmg, x, z, foeSrc(e, 'Follow-up'));
  } });
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: 'Follow-up', dist: Math.round(Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) * 100) / 100 });
}

// Take a named elite's name plate away. Called the moment it dies or is removed: a rigged corpse leaves
// G.enemies in the same frame it dies, before updateElites would see it dead, and the plate stayed hanging.
export function dropPlate(e) {
  if (!e.plate) return;
  G.levelGroup.remove(e.plate); e.plate.material.dispose(); e.plate.userData.ownTex.dispose(); e.plate = null;
}

// Does this named elite drop a legendary gem (ADR 0065)? Uber Elites use their own, higher chance.
// With the Unique bosses in the run (released, or drawn in dev mode) both fall (ADR 0090).
export const eliteLegendaryChance = (e) => (uniqueDrawOn() ? ELITES.legendaryWithBosses[e.uber ? 'uber' : 'named'] : e.uber ? ELITES.uber.legendary : ELITES.legendary);
function rollEliteLegendary(e) {
  if (G.lab || LOOT_CAP.il) return false;
  return Math.random() < eliteLegendaryChance(e);
}

// Called from killEnemy for named elites.
export function onEliteDeath(e) {
  const p = G.player;
  dropPlate(e);
  if (e.affixes?.includes('volatile')) {
    flashRing(e.pos.x, e.pos.z, 2, 0xffd24a, 0.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(a) * 0.6, z: e.pos.z + Math.cos(a) * 0.6, a, speed: 5.5, dmg: Math.round(e.dmg * 0.6), life: 2.2, r: 0.25, color: 0xffd24a, by: foeSrc(e, 'Volatile death bolts') });
    }
    sfx('burst');
  }
  const n = randi(...ELITES.loot) + (e.uber ? Math.round(ELITES.uber.bonusItems) : 0);
  for (let i = 0; i < n; i++) spawnPickup('item', e.pos.x + rand(-0.7, 0.7), e.pos.z + rand(-0.7, 0.7), rollLoot(lootLevel(G.level) + 1, p.path));
  if (rollEliteLegendary(e)) {
    countLegendary(); // good karma of the last boss (ADR 0115)
    const gm = makeLegendaryGem(G.deepest || G.level, legendaryTierFor(G.deepest || G.level));
    spawnPickup('item', e.pos.x + rand(-0.5, 0.5), e.pos.z + rand(-0.5, 0.5), gm);
    setTimeout(() => { toast(`Legendary! ${e.name} dropped ${gm.name}`, 'gold'); sfx('victory'); }, 450);
    if (CL.on) logEvent({ k: 'event', id: foeId(e), what: `Dropped legendary ${gm.name}` });
  }
  spawnPickup('hp', e.pos.x, e.pos.z);
  spawnParticles(e.pos.x, 1, e.pos.z, 40, [0xc070ff, 0xffffff, 0xffd860], { speed: 5, up: 5, life: 1 });
  G.shake = Math.max(G.shake || 0, 0.35);
  if (countsAsElite(e)) G.run.elites = (G.run.elites || 0) + 1;
  dmgNum({ x: e.pos.x, z: e.pos.z }, 'Slain!', '#d8a0ff', true);
  toast(`${e.name} has fallen`, 'gold');
  if (isThorough()) {
    setTimeout(() => toast(p.lvl + p.levelUps < MAX_CHAR_LEVEL ? `Every elite so far has fallen. Level ${MAX_CHAR_LEVEL} is within reach.` : 'Every elite so far has fallen.', 'gold'), 1200);
    gainXp(0); // a held-back top level comes through now
  }
}

// ---------------------------------------------------------------- the opener (ADR 0073)
// Runs through pressure.js' move machinery (e.gap): the AI pauses, a Shield Charge or trap during the warning
// cancels it, and the red mark counts as a red attack for Hunter Fury (rolling out of it).
const SHOOTERS = new Set(['caster', 'shade']);
function tryOpener(e, d) {
  const p = G.player, O = ELITES.opener;
  if (e.isBoss || e.gap || e.glide || e.state === 'windup' || e.snareT > 0 || p.dead) return;
  if (d > O.range || !lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z)) return;
  e.opened = true;
  const a = Math.atan2(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
  e.face = a;
  const shoot = SHOOTERS.has(e.type);
  const len = shoot ? Math.max(8, d + 3) : Math.min(O.chargeLen, d + 2.5);
  const mark = shoot
    ? addTelegraph({ shape: 'cone', x: e.pos.x, z: e.pos.z, r: len, half: O.spread * (Math.max(1, O.shots) - 1) / 2 + 0.12, angle: a, dur: O.tell })
    : addTelegraph({ shape: 'line', x: e.pos.x, z: e.pos.z, angle: a, len, width: O.width * (e.scale || 1), dur: O.tell });
  e.gap = { k: 'opener', phase: 'tell', t: O.tell, a, len, mark, shoot, run: runOpener };
  e.windupLen = O.tell; e.state = 'windup'; e.t = 99;
  flashRing(e.pos.x, e.pos.z, 1.3 * (e.scale || 1), 0xff2a2a, 0.4);
  sfx('enemyShoot');
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: shoot ? 'Opening salvo' : 'Opening charge', dist: Math.round(d * 100) / 100 });
}

// one frame of the opener; `hurt` is entities.js' damagePlayer
function runOpener(e, dt, hurt) {
  const g = e.gap, O = ELITES.opener, p = G.player;
  if (g.phase === 'tell') {
    if (!e.model?.rig && e.model?.body) e.model.body.position.y = Math.max(0, Math.sin((O.tell - g.t) * 18)) * 0.12;
    if (g.t > 0) return;
    if (g.shoot) {
      const n = Math.max(1, Math.round(O.shots)), by = foeSrc(e, 'Opening salvo');
      for (let i = 0; i < n; i++) {
        const ai = g.a + (i - (n - 1) / 2) * O.spread;
        spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(ai) * 0.5, z: e.pos.z + Math.cos(ai) * 0.5, a: ai, speed: e.def.projSpeed * O.boltSpeed, dmg: e.dmg * O.dmg, life: 3, r: 0.25, color: 0xff4a3a, by });
      }
      sfx('enemyShoot');
      return endPressure(e, true);
    }
    g.phase = 'dash'; g.left = g.len; sfx('swing3');
    return;
  }
  // the charge: straight down the marked lane until it has run its length, hits a wall or the hero
  const step = Math.min(g.left, O.chargeSpeed * dt), dx = Math.sin(g.a) * step, dz = Math.cos(g.a) * step;
  const x0 = e.pos.x, z0 = e.pos.z;
  if (freeAt(e.pos.x + dx, e.pos.z + dz, Math.min(e.r * 0.8, 0.42))) { e.pos.x += dx; e.pos.z += dz; }
  g.left -= step;
  if (Math.random() < 0.6) spawnParticles(e.pos.x, 0.15, e.pos.z, 1, [0x8a7a68, 0x5a4a3a], { speed: 1, up: 0.6, life: 0.35 });
  if (!p.dead && Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z) <= e.r * (e.scale || 1) + p.r + 0.2) {
    hurt(e.dmg * O.chargeDmg, x0, z0, foeSrc(e, 'Opening charge'));
    G.shake = Math.max(G.shake, 0.35); sfx('hitHeavy');
    return endPressure(e, true);
  }
  if (g.left <= 0 || (e.pos.x === x0 && e.pos.z === z0)) endPressure(e, true);
}

