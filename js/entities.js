// Player, enemies, projectiles, pickups, chests, doors and the boss.
import * as THREE from 'three';
import { G } from './state.js';
import { rlHit, rlKill, rlSource, rlDrop, rlPicked, rlOrb, rlHurt, rlCount } from './runlog.js';
import {
  rand, randi, pick, clamp, ENEMIES, SKINS, SKIN_TUNE, rollEnemyType, enemyHpMul, enemyDmgMul, PLAYER, PATHS, GEMS,
  GEM_SPEC, gemSpec, JEWEL, JEWEL_SLOTS, jewelSockKind, makeWeapon, makeArmor, makeJewel, rollLoot, scaleFor, ITEM_COLOR, biomeFor, foeBiomeFor, MAX_LEVEL, RUN, lootLevel, gemPower, gemParts,
  WEAPONS, SLOT_KINDS, XP_TABLE, MAX_CHAR_LEVEL, xpMul, THOROUGH, archonTune, archonLastWordsVoice, ARCHON_FADE, archonWinAt, relicLevel, DIFFICULTIES, TRAP, bowSlot, isPassive, isRanged, threat, bagAdd, gearCount, SCALING,
} from './data.js';
import { moveCircle, rollOverLava, walkable, gateBetween, shotBlocked, roomAt, lineClear, flowStep, freeAt, findPath, flowDist, tileAt, W, H, T } from './dungeon.js';
import { LAVA } from './lava.js';
import { TM, trialDmgMul, trialPack, runShip } from './trialmul.js';
import { GEO, part, toonC, basicC, spawnParticles, addTelegraph, flashRing, slashArc, FX, telegraphsAt, telegraphCovers } from './gfx.js';
import { placeTrap } from './trap.js';
import { makeRiggedHero, heroReady, heroAct, updateHeroRig, ensureHeroModel } from './heroes.js';
import { makeHero, makeEnemyModel, makeKeyMesh, makeCrown, CROWN_AT } from './models.js';
import { riggedFor, makeRiggedModel, updateRig, leaveCorpse, updateCorpses, crownRigged } from './rigged.js';
import { In, stickToWorld } from './input.js';
import { sfx, setTrack, duckMusic } from './audio.js';
import { barkNoMana } from './barks.js';
import { makeArchonModel, animateArchon, archonRigReady } from './archon.js';
import { PALE, ahead, beginActs, updateActs, lethalAct, poolGlow, updateEyes, clearActs } from './seraphfall.js';
import { getModel, getTinted } from './assets.js';
import { dmgNum, critNum, toast, onInventoryChanged, showBanner } from './ui.js';
import { hitCracksArc, hitCracksAt } from './branches.js';
import { hitBreakablesArc, hitBreakablesAt, hitBreakablesShot } from './breakables.js';
import { shotHits } from './screenhit.js';
import { spawnElites, onEliteDeath, makeElite, ELITES, uberStream } from './elites.js';
import { hitstop, shake, camKick, onEnemyHit, squashEnemy, killBurst, impactFx, shotLanded, onPlayerHurt, dropGrade, dropFx, updateDropFx, dropLanded, FEEL } from './juice.js';
import { updateStride, walkSpeed, strideTrail } from './stride.js';
import { startGlide, updateGlide, updateAfterimages, GLIDE } from './glide.js';
import { tryPressure, updatePressure, endPressure, volleyFor, ATTACK_NAMES, tryEscape, escapeHit } from './pressure.js';
import { modEnemySpawn, modEnemyKill, modDrops, modDealt, modTaken, modStats, keyOmen, endOmens } from './modifiers.js';
import { rollDrop, updateUpgradeMark, pickupToast, tickLuck } from './upgrades.js';
import { updateLock, lockAngle, noteHit } from './lock.js';
import { noteHurt, foeSrc, attackName } from './recap.js';
import { pmHit, pmHurt, pmDodged, pmCast, pmMana, pmHealDenied } from './postmortem.js';
import { CL, logHit, logHurt, logCast, logEvent, foeId } from './combatlog.js';
import { noteKill } from './massacre.js';
import { retire } from './gpufree.js';
import { rollRes, rollTriple, noteProc, tickRes, resStrength, RES_HEX, RES_COLORS, RES_NAMES } from './resonance.js';
import { legendaryFly } from './legendfx.js';
import { rollMimic, makeMimicModel, stepDisguise } from './mimic.js';
import { makeRoom } from './inventory.js';
import { startChange, changeTick, startDeath, deathTick, heroHeld, heldPress, DEATH } from './archonscenes.js';
import { warmPyro, updateStage } from './pyro.js';
import { PAL, burnRing, pillar, beam, songCone, muzzle, featherHit, wake, rupture, tearFlame, lightPool, warmArchonFx, updateArchonFx } from './archonfx.js';
import { stepUnique, stepProp, onUniqueDeath, activeUnique } from './uniques.js';

const V = new THREE.Vector3();
const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2; return d; }; // no loop: ends for any number (ADR 0100)
const dirAngle = (x, z) => Math.atan2(x, z);

// ================================================================ player
export function createPlayer(path, hero = null) {
  // the rigged hero when its model is loaded, else the procedural one (swapped out once it arrives)
  const model = hero && heroReady(hero) ? makeRiggedHero(hero) : makeHero(path, hero);
  const p = {
    path, hero, pos: new THREE.Vector3(), r: 0.38, face: 0, model,
    eq: {
      main: path === 'magic' ? makeWeapon('wand', 1, { roll: 1, name: 'Apprentice Wand' }) : path === 'bow' ? makeWeapon('bow', 1, { roll: 1, name: 'Worn Shortbow' }) : makeWeapon('sword', 1, { roll: 1, name: 'Rusty Iron Sword' }),
      off: path === 'magic' ? makeWeapon('tome', 1, { roll: 1, name: 'Tattered Spellbook' }) : path === 'bow' ? makeWeapon('quiver', 1, { roll: 1, name: 'Frayed Quiver' }) : makeWeapon('shield', 1, { roll: 1, name: 'Battered Buckler' }),
      armor: makeArmor(1, { roll: 1, name: 'Padded Jerkin' }),
      ring1: makeJewel('ring', 1, path), ring2: null, amulet: null,
    },
    bag: [],
    hp: 100, mana: 60, stats: null,
    lvl: 1, xp: 0, levelUps: 0, picks: { life: 0, might: 0, armor: 0, mana: 0, roll: 0 },
    atkT: 0, atkDur: 0, combo: 0, comboT: 0, hitDone: true,
    bowCd: 0, bowShow: 0, spellCd: 0, healCd: 0, castShow: 0,
    dodgeT: 0, dodgeCd: 0, dodgeDir: { x: 0, z: 1 }, iframes: 0,
    hurtT: 0, dead: false, deadT: 0, walkT: 0, kbx: 0, kbz: 0,
    leech: 0, leeched: 0, // pending life steal (ADR 0046) and how much leech has healed so far (Lab)
  };
  G.player = p;
  computeStats();
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  setHeroWeapons();
  ensureHeroModel(p);
  return p;
}

// Every gem number comes from GEM_SPEC (data.js): w = in a weapon or quiver, a = in armor, s = in the shield (falls back to a),
// b = in the spellbook. `ws` is the damage multiplier a weapon gem feeds.
function gemStat(s, id, v, ws) {
  switch (id) {
    case 'wdmg': s.mul[ws] += v / 100; break;
    case 'manaHit': s.manaOnHit[ws] += v; break;
    case 'lsteal': s.lifesteal[ws] += v / 100; break;
    case 'aspd': s.atkSpd[ws] += v / 100; break;
    case 'critDmg': s.critMul += v / 100; break;
    case 'critChance': s.critChance += v / 100; break;
    case 'life': s.maxHp += Math.round(v); break;
    case 'mana': s.maxMana += Math.round(v); break;
    case 'regen': s.regen += v; break;
    case 'rollRec': s.rollRec += v / 100; break;
    case 'move': s.moveGem += v / 100; break;
    case 'sdmg': s.mul.magic += v / 100; break;
    case 'manaCost': s.costMul *= 1 - v / 100; break;
    case 'slsteal': s.lifesteal.spell += v / 100; break;
    case 'manaRegen': s.manaRegen += v; break;
    case 'area': s.spellArea += v / 100; break;
    // jewellery (ADR 0077): collected in s.j, scaled per foe when they apply (jewelShare)
    case 'jDmg': s.j.dmg += v / 100; break;
    case 'jPass': s.j.pass += v / 100; break;
    case 'jLifeKill': s.j.lifeKill += v; break;
    case 'jWind': s.j.wind += v / 100; break;
    case 'jRush': s.j.rush += v / 100; break;
    case 'jRoll': s.j.roll += v / 100; break;
    case 'jCritDmg': s.j.critMul += v / 100; break;
    case 'jCritChance': s.j.critChance += v / 100; break;
    case 'jCdKill': s.j.cdKill += v; break;
    case 'jCdReset': s.j.cdReset += v / 100; break;
  }
}
function socketGems(s, gems, k, ws) {
  for (const gm of gems) for (const [c, t] of gm && !G.darkGems?.has(gm) ? gemParts(gm) : []) /* darkGems: held by the Tithe-Taker */ for (const [id, per] of Object.entries(gemSpec(c, k))) gemStat(s, id, per * t, ws);
}
// gems in body armor (the Blade's shield uses 's', which falls back to armor except for amethyst, ADR 0060)
const armorGems = (s, gems) => socketGems(s, gems, 'a');
// the path's own tuning block in PLAYER (power, vigor ...)
const pathTune = (path) => (path === 'sword' ? PLAYER.blade : path === 'bow' ? PLAYER.hunter : PLAYER.mystic);
// school (path) of jewelry -> the damage multiplier it feeds
const schoolMul = (school, path) => (school === 'bow' ? bowSlot(path) : school === 'sword' ? 'main' : 'magic');
export function computeStats() {
  const p = G.player, eq = p.eq, pk = p.picks;
  const s = {
    maxHp: PLAYER.baseHp, maxMana: PLAYER.baseMana, armor: eq.armor ? eq.armor.armor : 0,
    regen: 0, manaRegen: PLAYER.manaRegen, speed: PLAYER.speed * SCALING.move, dodgeCd: PLAYER.dodgeCd,
    mul: { main: 1, off: 1, magic: 1 }, atkSpd: { main: 1, off: 1 },
    lifesteal: { main: 0, off: 0, spell: 0 }, manaOnHit: { main: 0, off: 0 }, mythic: { main: 0, off: 0 },
    resonance: 0, resonant: false, resStrength: 0, pierce: 0, spellCost: PLAYER.spellCost, healCost: PLAYER.healCost,
    spellArea: 1, costMul: 1, rollRec: 0, moveGem: 0,
    critChance: PLAYER.crit.chance, critMul: PLAYER.crit.mul,
    // jewellery gems (ADR 0077): only while resonant; the amulet says how much, the rings how often
    j: { dmg: 0, pass: 0, lifeKill: 0, wind: 0, rush: 0, roll: 0, critMul: 0, critChance: 0, cdKill: 0, cdReset: 0 },
  };
  if (p.path === 'sword') { const b = PLAYER.blade; s.mul.main += b.dmg; s.atkSpd.main += b.atkSpd; s.maxHp += b.life; }
  if (p.path === 'bow') { const h = PLAYER.hunter; s.mul.main += h.bowDmg; s.atkSpd.main += h.bowSpd; s.maxHp += h.life; s.pierce = 1; s.dodgeCd *= h.dodgeCd * (1 - h.roll) ** (pk.roll || 0); }
  if (p.path === 'magic') { const m = PLAYER.mystic; s.mul.magic += m.dmg; s.maxMana += m.mana; s.manaRegen += m.manaRegen; s.spellCost = m.spellCost; s.healCost = m.healCost; }
  // level-up choices
  s.maxHp += 25 * pk.life; s.armor += 12 * pk.armor; s.maxMana += 25 * pk.mana; s.manaRegen += 1.5 * pk.mana;
  s.mul[schoolMul(p.path, p.path)] += 0.15 * pk.might;
  for (const w of ['main', 'off']) {
    const it = eq[w]; if (!it) continue;
    // the shield (Blade off hand): armor, and its gems work like gems in body armor
    if (it.kind === 'shield') { s.armor += it.armor || 0; socketGems(s, it.gems, 's'); continue; }
    if (it.kind === 'tome') {
      s.mul.magic += it.power / 100;
      socketGems(s, it.gems, 'b');
      continue;
    }
    // the quiver feeds the bow: its power and its gems count for the bow hand
    if (it.kind === 'quiver') s.mul[bowSlot(p.path)] += it.power / 100;
    const ws = it.kind === 'quiver' ? bowSlot(p.path) : w;
    socketGems(s, it.gems, 'w', ws);
  }
  armorGems(s, eq.armor.gems);
  let match = 0;
  for (const k of ['ring1', 'ring2', 'amulet']) {
    const j = eq[k]; if (!j) continue;
    const f = j.school === p.path ? 1 : 0.5;
    if (j.school === p.path) match++;
    s.mul[schoolMul(j.school, p.path)] += (j.power / 100) * f;
  }
  s.resonance = match;
  s.resStrength = match === 3 ? resStrength(eq, p.path) : 0; // Resonance procs (ADR 0076, resonance.js)
  if (match === 3) {
    s.resonant = true; s.mul[schoolMul(p.path, p.path)] += 0.25;
    // the jewellery sockets open with Resonance; below it their gems stay silent (ADR 0077)
    for (const k of JEWEL_SLOTS) if (eq[k]?.gems) socketGems(s, eq[k].gems, jewelSockKind(k));
  }
  // topaz in armor and shield (ADR 0052): every socket adds to one sum, no compounding
  s.dodgeCd /= 1 + s.rollRec; s.speed *= 1 + s.moveGem;
  modStats(s);
  const vigor = pathTune(p.path).vigor; if (vigor !== 1) s.maxHp = Math.round(s.maxHp * vigor);
  s.spellCost = Math.round(s.spellCost * s.costMul);
  s.healCost = Math.round(s.healCost * s.costMul);
  s.novaCost = Math.round(PLAYER.novaCost * s.costMul);
  s.cleaveCost = Math.round(PLAYER.cleave.cost * s.costMul);
  s.chargeCost = Math.round(PLAYER.charge.cost * s.costMul);
  p.stats = s;
  p.hp = Math.min(p.hp, s.maxHp); p.mana = Math.min(p.mana, s.maxMana);
  setHeroWeapons();
}

// Mystic: spell power comes from the wand. Everyone else casts a weaker burst that scales with depth.
export const spellDamage = () => {
  const p = G.player, w = p.eq.main;
  if (p.path === 'magic' && w.kind === 'wand') return w.dmg * PLAYER.wandSpell * p.stats.mul.magic;
  return PLAYER.spellBase * scaleFor(lootLevel(G.level)) * p.stats.mul.magic * PLAYER.offPathSpell;
};
// damage per hit of the main or off-hand weapon (wand bolts use the magic multiplier)
export const weaponDamage = (slot) => {
  const p = G.player, it = p.eq[slot];
  if (!it || isPassive(it.kind)) return 0;
  return it.dmg * (it.kind === 'wand' ? p.stats.mul.magic : p.stats.mul[slot]);
};
// attacks per second relative to a sword swing
export const weaponSpeed = (slot) => (WEAPONS[G.player.eq[slot]?.kind]?.spd ?? 1) * G.player.stats.atkSpd[slot];
export const mainSwingTime = () => (G.player.eq.main.kind === 'axe' ? PLAYER.axeTime : PLAYER.swordTime) / G.player.stats.atkSpd.main;

export function setHeroWeapons() {
  const p = G.player; if (!p || !p.model.setWeapons) return;
  p.model.setWeapons(p.eq.main.kind, p.eq.off.kind);
}

// ---------------------------------------------------------------- experience
// every named elite of the run so far is slain (the top-level gate and the Archon's reward)
export const isThorough = () => (G.run?.eliteTotal || 0) > 0 && (G.run.elites || 0) >= G.run.eliteTotal;
// The Unique bosses ("the old ones", ADR 0088) this run has met on this difficulty, and how many of them fell. Only what
// a depth was really built with counts: a depth without a released boss, or built before it had one, asks for nothing.
export function oldOnes() {
  const u = G.run?.uniques, met = Object.keys(u?.seen || {}).filter((L) => u.seen[L]?.[RUN.tier]);
  return { met: met.length, slain: met.filter((L) => u.dead?.[`${RUN.tier}:${L}`]).length };
}
// The secret ending (the Archon's last words, on Judgement the Apotheosis) asks for every named elite and every old one (ADR 0106)
export const earnedSecretEnding = () => { const o = oldOnes(); return isThorough() && o.slain >= o.met; };
export function gainXp(n) {
  const p = G.player;
  if (!p || p.dead || p.lvl >= MAX_CHAR_LEVEL || G.lab) return; // the Balancing Lab fixes the hero's level
  p.xp += Math.round(n);
  // the top level is held back until every named elite has fallen (the XP is kept and comes through then)
  const top = MAX_CHAR_LEVEL - (isThorough() ? 0 : 1);
  if (top < MAX_CHAR_LEVEL && p.lvl + p.levelUps >= top && p.xp >= XP_TABLE[top] && !G.run.gateToast) {
    G.run.gateToast = true; toast(`Your power stalls. Slay every named elite to reach level ${MAX_CHAR_LEVEL}.`, 'boss');
  }
  while (p.lvl + p.levelUps < top && p.xp >= XP_TABLE[p.lvl + p.levelUps]) {
    p.levelUps++;
    sfx('cleanse'); toast(`Level up! You reached level ${p.lvl + p.levelUps}${G.inCombat ? ' (choose once the fight is over)' : ''}`, 'gold');
    FX.rise(p.pos.x, p.pos.z, [0xffd860, 0xffffff, 0xfff2a0], 36, 1.2);
    spawnParticles(p.pos.x, 1.1, p.pos.z, 1, 0xfff2a0, { tex: 'flare', speed: 0, up: 0, life: 0.6, size: 1.1, spread: 0 });
    spawnParticles(p.pos.x, 0.06, p.pos.z, 1, 0xffd860, { tex: 'rune', speed: 0, up: 0, life: 1.2, size: 1.5, spread: 0 });
    flashRing(p.pos.x, p.pos.z, 2.4, 0xffd860, 0.6);
  }
}
// apply one level-up choice ('life' | 'might' | 'armor' | 'mana'); full heal
export function applyLevelChoice(id) {
  const p = G.player;
  p.picks[id] = (p.picks[id] || 0) + 1;
  p.lvl++; p.levelUps = Math.max(0, p.levelUps - 1);
  computeStats();
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  onInventoryChanged(); // an item kept for this level is an upgrade now (ADR 0131)
}
export const xpProgress = () => {
  const p = G.player;
  if (p.lvl >= MAX_CHAR_LEVEL) return 1;
  const a = XP_TABLE[p.lvl - 1], b = XP_TABLE[p.lvl];
  return Math.max(0, Math.min(1, (p.xp - a) / (b - a)));
};

function targetables() { return G.enemies.filter((e) => !e.dead && e.active && !(e.unique && e.ghost)); }
function autoTarget(x, z, face, maxD, cone) {
  let best = null, bs = 1e9;
  for (const e of targetables()) {
    const dx = e.pos.x - x, dz = e.pos.z - z, d = Math.hypot(dx, dz);
    if (d > maxD) continue;
    const a = Math.abs(angDiff(dirAngle(dx, dz), face));
    if (a > cone) continue;
    if (!lineClear(x, z, e.pos.x, e.pos.z) && (d > 1.5 || gateBetween(x, z, e.pos.x, e.pos.z))) continue;
    const score = d + a * 3;
    if (score < bs) { bs = score; best = e; }
  }
  return best;
}

const TOWN_REST = ['attack', 'bow', 'spell', 'heal', 'dodge']; // the skills that rest in town
export function updatePlayer(dt) {
  const p = G.player, s = p.stats, m = p.model;
  if (p.dead) {
    p.deadT += dt;
    if (m.rig) { m.body.rotation.x = 0; m.body.position.y = 0; updateHeroRig(p, dt, 0); return; }
    m.body.rotation.x = Math.min(Math.PI / 2, p.deadT * 3);
    m.body.position.y = Math.max(-0.2, -p.deadT * 0.3);
    return;
  }
  if (heroHeld()) { heldPress(In.pressed); In.move.x = In.move.y = 0; In.aimActive = false; In.held = {}; In.pressed = {}; } // a staged scene of the Archon (archonscenes.js)
  if (G.map.isTown) { for (const k of TOWN_REST) In.held[k] = In.pressed[k] = false; p.guardHeld = false; } // nobody fights in Emberhold (ADR 0150); talking came before this (main.js)
  if (p.sleepT > 0) { p.sleepT -= dt; In.move.x = In.move.y = 0; In.held = {}; In.pressed = {}; } // the Lullaby Nurse (uniques.js)
  // timers
  p.atkT -= dt; p.comboT -= dt; p.bowCd -= dt; p.multiCd = (p.multiCd || 0) - dt; p.spellCd -= dt; p.healCd -= dt; p.novaCd = (p.novaCd || 0) - dt;
  p.cleaveCd = (p.cleaveCd || 0) - dt; p.chargeCd = (p.chargeCd || 0) - dt; p.guardBreakT = (p.guardBreakT || 0) - dt;
  p.jRushT = (p.jRushT || 0) - dt; // Topaz amulet: the after-kill dash (ADR 0077)
  p.momentumT = (p.momentumT || 0) - dt; p.furyT = (p.furyT || 0) - dt; tickRes(p, dt); // timed buffs (ADR 0038), shown as shrinking bars on the hero ring
  // a perfect block's riposte waits while the shield is up and for parryWin s after it comes down
  if (p.parry && !p.blocking) { p.parryT -= dt; if (p.parryT <= 0) p.parry = false; }
  p.dodgeCd -= dt; p.iframes -= dt; p.hurtT -= dt; p.bowShow -= dt; p.castShow -= dt; p.rootT = (p.rootT || 0) - dt;
  p.hp = Math.min(s.maxHp, p.hp + s.regen * dt);
  updateLeech(p, dt);
  p.mana = Math.min(s.maxMana, p.mana + s.manaRegen * dt);

  const mv = stickToWorld(In.move.x, In.move.y);
  const mvLen = Math.hypot(mv.x, mv.z);
  // target lock: while held, the hero faces the locked enemy and every attack goes to it;
  // the right stick then switches targets instead of aiming
  updateLock(dt, mvLen > 0.2 ? dirAngle(mv.x, mv.z) : p.face);
  const lockA = lockAngle(p);
  const aim = In.aimActive && !In.held.lock ? stickToWorld(In.aim.x, In.aim.y) : null;
  if (lockA !== null) p.face = lockA;
  else if (aim) p.face = dirAngle(aim.x, aim.z);
  else if (mvLen > 0.2 && p.atkT <= 0 && p.blocking) {
    // behind the shield the hero turns slowly, so you can back off without showing your back at once
    const d = angDiff(dirAngle(mv.x, mv.z), p.face), k = PLAYER.block.turn * dt;
    p.face += Math.max(-k, Math.min(k, d));
  } else if (mvLen > 0.2 && p.atkT <= 0) p.face = dirAngle(mv.x, mv.z);
  // where an attack goes: the locked enemy, else the right stick, else light aim assist
  // (nearest enemy roughly in movement direction), else straight ahead
  const aimAt = (maxD, cone) => {
    if (lockA !== null) return lockAngle(p);
    if (aim) return p.face;
    const t = autoTarget(p.pos.x, p.pos.z, mvLen > 0.2 ? dirAngle(mv.x, mv.z) : p.face, maxD, cone);
    return t ? dirAngle(t.pos.x - p.pos.x, t.pos.z - p.pos.z) : p.face;
  };

  // ---- swift stride: faster on foot while nothing threatens (stride.js, ADR 0102)
  updateStride(p, dt, mv.x, mv.z, mvLen, p.atkT > 0 || p.bowShow > 0 || p.castShow > 0 || p.blocking || p.chargeT > 0 || p.rootT > 0 || (p.slowK ?? 1) * (p.slowM ?? 1) < 1 || !!G.channel);

  // ---- dodge
  if (In.pressed.dodge && p.dodgeCd <= 0 && p.dodgeT <= 0 && !(p.chargeT > 0)) {
    const d = mvLen > 0.2 ? { x: mv.x / mvLen, z: mv.z / mvLen } : { x: Math.sin(p.face), z: Math.cos(p.face) };
    p.rootT = 0; // a dodge roll breaks a grasping hand's hold
    p.guardHeld = false; p.blocking = false; // and lowers the shield (no charge)
    p.dodgeDir = d; p.dodgeT = PLAYER.dodgeTime; p.iframes = PLAYER.iframes; p.dodgeCd = s.dodgeCd;
    p.rollPath = rollOverLava(p, d, rollSpeed(p) * PLAYER.dodgeTime * 0.9); // 0.9: the mean of the roll's speed curve below
    // the Hunter's Fury (ADR 0038): every red warning the hero stood in a moment ago or stands in now counts
    if (p.path === 'bow') { p.rollFrom = new Set([...(p.redSeen?.keys() ?? []), ...telegraphsAt(p.pos.x, p.pos.z, p.r)]); p.rollFromT = PLAYER.dodgeTime + PLAYER.fury.after; }
    p.atkT = 0; p.face = dirAngle(d.x, d.z);
    if (CL.on) logCast('dodge', p);
    pmCast('dodge', 0);
    sfx('dodge');
    spawnParticles(p.pos.x, 0.2, p.pos.z, 8, 0xd8ccb8, { speed: 2, up: 1, life: 0.4 });
  }
  if (p.path === 'bow') { if (p.rollFrom) checkFury(dt); else noteRed(); }
  if (p.dodgeT > 0) {
    p.dodgeT -= dt;
    if (p.rollPath) {
      // across lava (ADR 0110): along the path checked at the start, so it lands on the far bank at any frame rate
      const u = clamp(p.dodgeT / PLAYER.dodgeTime, 0, 1), f = (0.5 * (1 - u) + 0.4 * (1 - u * u)) / 0.9;
      const [x, z] = p.rollPath[Math.round(f * (p.rollPath.length - 1))];
      p.pos.x = x; p.pos.z = z;
      if (p.dodgeT <= 0) p.rollPath = null;
    } else {
      const k = rollSpeed(p) * (0.5 + p.dodgeT / PLAYER.dodgeTime * 0.8);
      moveCircle(p, p.dodgeDir.x * k * dt, p.dodgeDir.z * k * dt);
    }
    m.body.rotation.x = (1 - p.dodgeT / PLAYER.dodgeTime) * Math.PI * 2;
    m.body.position.y = Math.sin((1 - p.dodgeT / PLAYER.dodgeTime) * Math.PI) * 0.25;
  } else if (p.chargeT > 0) {
    updateCharge(dt);
  } else {
    m.body.rotation.x = 0;
    const wand = p.eq.main.kind === 'wand', tome = p.eq.off.kind === 'tome';
    const archer = isRanged(p.eq.main.kind); // the Hunter: bow or crossbow in the weapon hand, no blade
    const blade = p.path === 'sword'; // the Blade: sword or axe and a shield (ADR 0013), no bow, no Burst
    // ---- wand bolt (Mystic main hand): hold to keep casting
    if (wand && In.held.attack && p.bowCd <= 0 && p.atkT <= 0) {
      const a = aimAt(10, 0.8);
      p.face = a;
      spawnProj({ kind: 'wandbolt', owner: 'p', x: p.pos.x + Math.sin(a) * 0.5, z: p.pos.z + Math.cos(a) * 0.5, a, speed: PLAYER.boltSpeed, dmg: weaponDamage('main'), type: 'myth', life: 0.55, r: 0.2, src: 'main', color: 0xb88aff });
      p.bowCd = PLAYER.boltCd / s.atkSpd.main; p.castShow = 0.2;
      heroAct(p, 'aim');
      sfx('spell');
    }
    // ---- sword / axe
    // held, the button keeps the combo going like the Hunter's bow and the Mystic's wand (ADR 0072)
    if (!wand && !archer && (In.pressed.attack || In.held.attack) && p.atkT <= 0) {
      p.combo = p.comboT > 0 ? (p.combo + 1) % 3 : 0; p.cleaving = false; p.guardFresh = false;
      p.atkDur = mainSwingTime() * (p.combo === 2 ? 1.25 : 1);
      p.atkT = p.atkDur; p.comboT = p.atkDur + 0.4; p.hitDone = false;
      p.face = aimAt(3.6, 1.3);
      sfx(p.combo === 2 ? 'swing3' : 'swing');
      heroAct(p, `slash${p.combo + 1}`, p.atkDur);
      // lunge
      moveCircle(p, Math.sin(p.face) * 0.25, Math.cos(p.face) * 0.25);
    }
    // ---- Cleave (the Blade's X): one wide, heavy sweep that hits everything in a broad arc
    if (blade && In.pressed.bow && p.atkT <= 0 && p.cleaveCd <= 0) {
      if (p.mana < s.cleaveCost) noMana();
      else {
        const c = PLAYER.cleave;
        p.mana -= s.cleaveCost; p.cleaveCd = c.cd; p.cleaving = true; p.combo = 0; p.comboT = 0; p.guardFresh = false;
        if (CL.on) logCast('cleave', p);
        pmCast('cleave', s.cleaveCost);
        p.atkDur = c.time / s.atkSpd.main; p.atkT = p.atkDur; p.hitDone = false;
        p.face = aimAt(3.6, 1.6);
        heroAct(p, 'slash3', p.atkDur);
        sfx('swing3');
      }
    }
    if (!p.hitDone && p.atkT <= p.atkDur * 0.55) { p.hitDone = true; if (p.cleaving) cleaveHit(); else swordHit(); }
    // ---- the Blade's shield (Y, ADR 0020): a press raises the block at once; held, it stays up
    //      (Dark Souls style); let go within PLAYER.block.tap s and the press was a Shield Charge instead
    let tapped = false;
    if (blade) {
      if (In.pressed.spell) {
        p.guardHeld = true; p.guardT = 0; p.guardFresh = true; p.guardHits = 0;
        if (p.atkT <= 0 && lockA === null && !aim) p.face = aimAt(7, 1.2);
      } else if (p.guardHeld) {
        p.guardT += dt;
        if (!In.held.spell) { p.guardHeld = false; tapped = p.guardT <= PLAYER.block.tap; }
      } else if (In.held.spell) {
        // still holding Y after a roll: the shield comes back up, without a parry window and without a charge
        p.guardHeld = true; p.guardT = PLAYER.block.tap + 1; p.guardFresh = false; p.guardHits = 0;
      }
    }
    p.blocking = blade && p.guardHeld && p.atkT <= 0 && p.guardBreakT <= 0;
    // ---- Shield Charge (the Blade's Y, tapped): a short dash shield-first; foes in the way are bowled over and stunned
    if (blade && tapped && p.chargeCd <= 0) {
      if (p.mana < s.chargeCost) noMana();
      else {
        const a = aimAt(PLAYER.charge.dist + 1.5, 0.9);
        p.mana -= s.chargeCost; p.chargeCd = PLAYER.charge.cd;
        if (CL.on) logCast('charge', p);
        pmCast('charge', s.chargeCost);
        p.face = a; p.chargeT = PLAYER.charge.time; p.chargeDir = { x: Math.sin(a), z: Math.cos(a) }; p.chargeHit = new Set(); p.chargeHits = 0; heroAct(p, 'slash1', PLAYER.charge.time);
        p.chargeMul = parryMul(); p.blocking = false;
        p.atkT = 0; p.hitDone = true; p.iframes = Math.max(p.iframes, PLAYER.charge.time);
        sfx('dodge'); sfx('hitHeavy');
        FX.dust(p.pos.x, p.pos.z, 8, [0xb8a890, 0x8a7a68], 1.2);
      }
    } else if (blade && tapped && p.chargeCd > 0 && !p.guardHits) { sfx('nomana'); toast(`Shield Charge ready in ${Math.ceil(p.chargeCd)} s`); }
    // ---- spellbook: Arcane Nova (Mystic off hand)
    if (tome && In.pressed.bow && p.novaCd <= 0) {
      if (p.mana >= s.novaCost) { p.mana -= s.novaCost; p.novaCd = PLAYER.novaCd; p.castShow = 0.4; heroAct(p, 'nova'); if (CL.on) logCast('nova', p); pmCast('nova', s.novaCost); arcaneNova(); }
      else noMana();
    }
    // ---- bow: the Hunter shoots on A (held); nobody else carries a bow any more
    const bs = 'main';
    if (archer && In.held.attack && p.bowCd <= 0 && p.atkT <= 0) {
      const a = aimAt(14, 0.75);
      p.face = a;
      const shot = {}; // all arrows of this shot together: they pay mana on hit once (ADR 0121)
      fireArrow(a, bs, 1, null, shot);
      // Resonance Triple Shot (ADR 0076): a flat chance with a full set; the side arrows roll their own procs
      if (rollTriple(s, p.path)) { const T = PLAYER.resonance.triple; fireArrow(a - T.spread, bs, 1, null, shot); fireArrow(a + T.spread, bs, 1, null, shot); resProc('triple'); }
      p.bowCd = PLAYER.bowCd / weaponSpeed(bs); p.bowShow = 0.35;
      heroAct(p, p.eq[bs].kind === 'crossbow' ? 'aim' : 'shoot');
      sfx('bow');
    }
    // ---- Multishot (the Hunter's X): a fan of weaker arrows (each rolls the Resonance procs like any arrow)
    if (archer && In.pressed.bow && (p.multiCd || 0) <= 0 && p.atkT <= 0 && p.mana < Math.round(PLAYER.multishot.cost * s.costMul)) noMana();
    else if (archer && In.pressed.bow && (p.multiCd || 0) <= 0 && p.atkT <= 0) {
      const ms = PLAYER.multishot, a = aimAt(12, 1.0), n = ms.arrows;
      p.mana -= Math.round(ms.cost * s.costMul);
      if (CL.on) logCast('multishot', p);
      pmCast('multishot', Math.round(ms.cost * s.costMul));
      p.face = a;
      const volley = { hits: new Map() }; // arrows of one fan that hit the same foe again deal ms.repeat x less each
      for (let i = 0; i < n; i++) fireArrow(a + (i - (n - 1) / 2) * (ms.spread * 2 / (ms.arrows - 1)) * (n > ms.arrows ? 0.75 : 1), 'main', ms.dmg, volley);
      p.multiCd = ms.cd / s.atkSpd.main; p.bowShow = 0.35;
      heroAct(p, p.eq.main.kind === 'crossbow' ? 'aim' : 'shoot');
      sfx('bow');
    }
    // ---- the Hunter's snare trap (in place of Burst)
    if (archer && In.pressed.spell) {
      const r = placeTrap();
      if (r === 'mana') noMana();
      else if (r === true) { if (CL.on) logCast('trap', p); pmCast('trap', TRAP.cost); }
    }
    // ---- spells (only the Mystic casts the Burst; the Hunter sets traps, the Blade charges)
    if (In.pressed.spell && p.spellCd <= 0 && !archer && !blade) {
      if (p.mana >= s.spellCost) {
        p.mana -= s.spellCost; p.spellCd = p.path === 'magic' ? PLAYER.mystic.spellCd : PLAYER.spellCd; p.castShow = 0.3;
        if (CL.on) logCast('burst', p);
        pmCast('burst', s.spellCost);
        heroAct(p, 'throw');
        const a = aimAt(13, 0.8);
        p.face = a;
        spawnProj({ kind: 'burst', owner: 'p', x: p.pos.x + Math.sin(a) * 0.6, z: p.pos.z + Math.cos(a) * 0.6, a, speed: PLAYER.spellSpeed, dmg: spellDamage(), type: 'myth', life: 0.85, r: 0.3 });
        sfx('spell');
      } else noMana();
    }
    if (In.pressed.heal && p.healCd > 0) { sfx('nomana'); toast(`Heal ready in ${Math.ceil(p.healCd)} s`); }
    if (In.pressed.heal && p.healCd <= 0) {
      if (p.mana >= s.healCost && p.hp < s.maxHp) {
        p.mana -= s.healCost; p.healCd = PLAYER.healCd[p.path]; p.castShow = 0.4;
        heroAct(p, 'heal');
        const amt = Math.round(s.maxHp * PLAYER.healFrac * (p.path === 'magic' ? PLAYER.mystic.heal : 1));
        pmCast('heal', s.healCost, Math.min(amt, s.maxHp - p.hp));
        p.hp = Math.min(s.maxHp, p.hp + amt);
        if (CL.on) logCast('heal', p, { amt });
        dmgNum(p.pos, `+${amt}`, '#6dff8a', true);
        FX.rise(p.pos.x, p.pos.z, [0x7dffa0, 0xffffff, 0xd0ffb0], 26, 0.9);
        spawnParticles(p.pos.x, 0.06, p.pos.z, 1, 0x7dffa0, { tex: 'rune', speed: 0, up: 0, life: 0.9, size: 1.1, spread: 0 });
        flashRing(p.pos.x, p.pos.z, 1.8, 0x7dffa0, 0.5);
        sfx('heal');
      } else if (p.hp >= s.maxHp) toast('Already at full life');
      else { pmHealDenied(); noMana(); }
    }
    // ---- move
    let sp = walkSpeed(p) * (p.atkT > 0 ? 0.35 : 1) * (p.bowShow > 0 ? 0.6 : 1); // gems, omens, stride, up to the speed limit
    if (p.blocking) sp *= PLAYER.block.move;
    sp *= (p.slowK ?? 1) * (p.slowM ?? 1); // wax, moth dust (uniques.js)
    if (p.rootT > 0) sp = 0;
    if (mvLen > 0.05) { const x0 = p.pos.x, z0 = p.pos.z, want = mvLen * sp * dt; moveCircle(p, mv.x * sp * dt, mv.z * sp * dt); p.strideGo = want > 0 ? Math.hypot(p.pos.x - x0, p.pos.z - z0) / want : 0; p.walkT += dt * mvLen * 11; }
    m.body.position.y = mvLen > 0.05 && !m.rig ? Math.abs(Math.sin(p.walkT)) * 0.08 : 0; // the rig's run clip bobs on its own
  }
  // knockback
  if (Math.abs(p.kbx) + Math.abs(p.kbz) > 0.01) { moveCircle(p, p.kbx * dt, p.kbz * dt); p.kbx *= 0.86; p.kbz *= 0.86; }

  // ---- visuals
  m.group.position.copy(p.pos);
  m.group.rotation.y = p.face;
  if (p.atkT > 0 && p.cleaving) {
    // Cleave: one big sweep from far right to far left, body twisting with it
    const k = 1 - p.atkT / p.atkDur;
    m.arm.rotation.set(-0.2, 2.2 - k * 4.4, 0);
    m.body.rotation.y = Math.sin(k * Math.PI) * -0.6; p._twist = true;
  } else if (p.atkT > 0) {
    const k = 1 - p.atkT / p.atkDur;
    const dir = p.combo === 1 ? -1 : 1;
    m.arm.rotation.set(0, dir * (1.4 - k * 2.8), 0);
    if (p.combo === 2) m.arm.rotation.x = -0.6 + k * 1.2;
  } else { m.arm.rotation.set(0.9, 0.3, 0); }
  if (p._twist && !(p.atkT > 0 && p.cleaving)) { m.body.rotation.y = 0; p._twist = false; }
  guardPose(p);
  // the shield comes forward for the charge and while blocking
  if (m.shield && m.shieldRest) { const ch = p.chargeT > 0 || p.blocking; m.shield.rotation.y = ch ? 1.35 : m.shieldRest.y; m.shield.position.z = ch ? 0.3 : m.shieldRest.z; }
  // the Hunter always carries the bow (left hand, drawn with the right); nobody else has one
  m.sword.visible = p.eq.main.kind !== 'bow';
  m.bow.visible = p.eq.main.kind === 'bow';
  m.orb.visible = p.castShow > 0;
  m.cape.rotation.x = 0.15 + Math.min(0.5, mvLen * 0.4);
  if (m.rig) updateHeroRig(p, dt, p.dodgeT > 0 ? s.speed : mvLen > 0.05 && p.rootT <= 0 ? walkSpeed(p) * mvLen * (p.atkT > 0 ? 0.35 : 1) * (p.bowShow > 0 ? 0.6 : 1) : 0);
  strideTrail(p, dt, mvLen > 0.05 && p.dodgeT <= 0);
  m.group.visible = !(p.hurtT <= 0 && p.iframes > 0 && p.dodgeT <= 0 && Math.floor(G.time * 20) % 2 === 0);
}

function swordHit() {
  const p = G.player, s = p.stats;
  const axe = p.eq.main.kind === 'axe';
  const mult = p.combo === 2 ? 1.8 : 1;
  const pm = parryMul();
  const base = weaponDamage('main') * mult * pm;
  const range = PLAYER.swordRange * (p.combo === 2 ? 1.2 : 1);
  slashArc(p.pos.x, p.pos.z, p.face, range, PLAYER.swordArc, p.combo === 2 ? 0xffe08a : 0xffffff);
  makeNoise(p.pos.x, p.pos.z, 6);
  let hits = 0;
  for (const e of G.enemies) {
    if (e.dead || sealedOff(e)) continue;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > range + e.r) continue;
    if (d > 0.6 && Math.abs(angDiff(dirAngle(dx, dz), p.face)) > PLAYER.swordArc / 2) continue;
    hits++;
    hitEnemy(e, base, 'main', { kb: (p.combo === 2 ? 9 : 4.5) * (axe ? 1.4 : 1), fromX: p.pos.x, fromZ: p.pos.z, skill: `combo${p.combo + 1}` });
  }
  hitCracksArc(p.pos.x, p.pos.z, p.face, range, PLAYER.swordArc, p.combo === 2 ? 2 : 1);
  hitBreakablesArc(p.pos.x, p.pos.z, p.face, range, PLAYER.swordArc, p.combo === 2 || axe ? 2 : 1);
  if (hits && pm > 1) riposte();
  if (hits) {
    const fin = p.combo === 2;
    hitstop((fin ? FEEL.stopFinisher : FEEL.stopHit) * (axe ? FEEL.stopAxe : 1));
    shake((fin ? 0.28 : 0.12) * (axe ? 1.5 : 1));
    camKick(Math.sin(p.face), Math.cos(p.face), (fin ? FEEL.kickFinisher : FEEL.kickHit) * (axe ? 1.4 : 1));
    if (fin || axe) sfx('hitHeavy');
  }
  if (p.combo === 2 && s.resonant && p.path === 'sword') {
    spawnProj({ kind: 'wave', owner: 'p', x: p.pos.x, z: p.pos.z, a: p.face, speed: 14, dmg: base * 0.8, type: 'phys', life: 0.5, r: 0.9, pierce: 99, src: 'main' });
  }
}

// Cleave: the swing machinery of the combo, but one wide arc at longer reach and more damage
function cleaveHit() {
  const p = G.player, c = PLAYER.cleave, axe = p.eq.main.kind === 'axe';
  const pm = parryMul();
  const base = weaponDamage('main') * c.dmg * pm;
  slashArc(p.pos.x, p.pos.z, p.face, c.range, c.arc, 0xffc86a);
  slashArc(p.pos.x, p.pos.z, p.face, c.range * 0.7, c.arc, 0xffffff);
  makeNoise(p.pos.x, p.pos.z, 7);
  let hits = 0;
  for (const e of G.enemies) {
    if (e.dead || sealedOff(e)) continue;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
    if (d > c.range + e.r) continue;
    if (d > 0.6 && Math.abs(angDiff(dirAngle(dx, dz), p.face)) > c.arc / 2) continue;
    hits++;
    hitEnemy(e, base, 'main', { kb: c.kb * (axe ? 1.3 : 1), fromX: p.pos.x, fromZ: p.pos.z, skill: 'cleave' });
  }
  hitCracksArc(p.pos.x, p.pos.z, p.face, c.range, c.arc, 2);
  hitBreakablesArc(p.pos.x, p.pos.z, p.face, c.range, c.arc, 2);
  if (hits && pm > 1) riposte();
  if (hits) {
    hitstop(FEEL.stopFinisher * (hits > 1 ? 1.2 : 1));
    shake(0.2 + Math.min(0.2, hits * 0.05));
    camKick(Math.sin(p.face), Math.cos(p.face), FEEL.kickFinisher);
    sfx('hitHeavy');
  }
}

// Shield Charge: the hero rushes along chargeDir; every foe the shield meets takes a blow, is flung aside
// and stunned (shorter for elites, never the Archon). Walls end the charge early.
function updateCharge(dt) {
  const p = G.player, m = p.model, c = PLAYER.charge;
  const step = Math.min(dt, p.chargeT);
  p.chargeT -= dt;
  const v = c.dist / c.time * step, x0 = p.pos.x, z0 = p.pos.z;
  moveCircle(p, p.chargeDir.x * v, p.chargeDir.z * v);
  const moved = Math.hypot(p.pos.x - x0, p.pos.z - z0);
  m.body.rotation.x = -0.25; m.body.position.y = 0;
  if (Math.random() < 0.6) spawnParticles(p.pos.x, 0.15, p.pos.z, 2, 0xd8ccb8, { speed: 1.5, up: 0.8, life: 0.35 });
  const base = weaponDamage('main') * c.dmg * (p.chargeMul || 1);
  for (const e of G.enemies) {
    if (e.dead || p.chargeHit.has(e) || sealedOff(e)) continue;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
    const along = dx * p.chargeDir.x + dz * p.chargeDir.z, side = Math.abs(dx * p.chargeDir.z - dz * p.chargeDir.x);
    if (along < -0.4 || along > c.width + e.r || side > c.width * 0.75 + e.r) continue;
    p.chargeHit.add(e); p.chargeHits++;
    if (p.chargeMul > 1 && p.parry) riposte();
    const red = redWindup(e);
    // fling them off to the side of the charge line, a little forward; small foes fly (hurl, see updateKnock)
    const sgn = (dx * p.chargeDir.z - dz * p.chargeDir.x) >= 0 ? 1 : -1;
    const fx = p.pos.x - p.chargeDir.z * sgn * 0.8 - p.chargeDir.x * 0.6, fz = p.pos.z + p.chargeDir.x * sgn * 0.8 - p.chargeDir.z * 0.6;
    hitEnemy(e, base, 'main', { kb: c.kb, fromX: fx, fromZ: fz, skill: 'charge' });
    if (e.dead) chargeRefund('kill', e);
    else if (!e.isBoss) {
      e.snareT = Math.max(e.snareT || 0, toughFoe(e) ? c.eliteStun : c.stun); e.snareMax = e.snareT; e.active = true;
      dmgNum(e.pos, 'Stunned', '#ffd860', false);
      if (red) breakRed(e);
      hurl(e);
    }
    hitstop(FEEL.stopHit); shake(0.18); sfx('hitHeavy');
    spawnParticles(e.pos.x, 0.9, e.pos.z, 8, [0xffe08a, 0xffffff], { tex: 'spark', speed: 6, up: 1.5, life: 0.3, size: 0.08 });
  }
  hitBreakablesArc(p.pos.x, p.pos.z, Math.atan2(p.chargeDir.x, p.chargeDir.z), c.width + 0.4, 1.6, 2);
  // a wall stops the charge
  if (moved < v * 0.3) p.chargeT = 0;
  if (p.chargeT <= 0) {
    m.body.rotation.x = 0;
    flashRing(p.pos.x, p.pos.z, 1.4, 0xffd860, 0.3);
    FX.dust(p.pos.x, p.pos.z, 6, [0xb8a890, 0x8a7a68], 1);
    makeNoise(p.pos.x, p.pos.z, 7);
    chargeSlam();
    p.momentumT = PLAYER.chargeX.after.t; // Momentum: stay in the pack
  }
}

// ---- Shield Charge as the Blade's centrepiece (ADR 0038)
// a wind-up with a red warning on the ground (a slam circle or a pounce, rush or leap mark)
const redWindup = (e) => e.state === 'windup' && !!(e.telegraph || e.gap?.mark);
const toughFoe = (e) => e.unique || e.named || e.elite || e.keybearer || e.guardian;
// The slam where the rush ends: everything around takes a blow, small foes are hurled away from the hero
function chargeSlam() {
  const p = G.player, X = PLAYER.chargeX, S = X.slam;
  const base = weaponDamage('main') * S.dmg;
  flashRing(p.pos.x, p.pos.z, S.r, 0xffc86a, 0.35);
  spawnParticles(p.pos.x, 0.2, p.pos.z, 18, [0xd8ccb8, 0xffe08a, 0x8a7a68], { speed: 6, up: 1.2, life: 0.4, size: 0.08 });
  let hits = 0;
  for (const e of G.enemies) {
    if (e.dead || e.gap?.phase === 'air' || e.glide || sealedOff(e)) continue;
    const d = Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    if (d > S.r + e.r) continue;
    hits++;
    const red = redWindup(e);
    const tough = toughFoe(e);
    hitEnemy(e, base, 'main', { kb: tough ? S.toughKb : S.kb, fromX: p.pos.x, fromZ: p.pos.z, skill: 'slam' });
    if (e.dead) { chargeRefund('kill', e); continue; }
    if (red && !e.isBoss) breakRed(e);
    hurl(e);
  }
  if (hits) { hitstop(FEEL.stopFinisher); shake(0.25 + Math.min(0.2, hits * 0.04)); sfx('hitHeavy'); }
}
// a foe the charge sends flying: walls and other foes hurt (updateKnock); the Archon and brutes stand firm
function hurl(e) {
  if (e.dead || e.isBoss || e.type === 'brute') return;
  e.hurl = { t: PLAYER.chargeX.hurl.t, base: weaponDamage('main'), bonked: new Set([e]) };
}
// kills and broken red wind-ups take time off the Shield Charge cooldown
function chargeRefund(why, e) {
  const p = G.player, k = PLAYER.chargeX.refund[why];
  if (!k || p.path !== 'sword') return;
  const before = Math.max(0, p.chargeCd);
  p.chargeCd = Math.max(0, p.chargeCd - k);
  if (before > 0) dmgNum(p.pos, `-${k}s`, '#8ad8ff', false);
  if (CL.on) logEvent({ k: 'refund', why, id: e ? foeId(e) : null, cut: k });
}
// Knockback for one foe. A hurled foe flies on time-based drag; slamming into a wall or another foe hurts.
function updateKnock(e, dt) {
  if (e.glide) return;
  if (intoLava(e)) return;
  const h = e.hurl;
  if (!h) {
    if (Math.abs(e.kbx) + Math.abs(e.kbz) > 0.05) { moveCircle(e, e.kbx * dt, e.kbz * dt); e.kbx *= 0.84; e.kbz *= 0.84; }
    return;
  }
  const H = PLAYER.chargeX.hurl, v = Math.hypot(e.kbx, e.kbz);
  h.t -= dt;
  if (h.t <= 0 || v < 2.5 || e.dead) { e.hurl = null; return; }
  const x0 = e.pos.x, z0 = e.pos.z, step = v * dt;
  moveCircle(e, e.kbx * dt, e.kbz * dt);
  const moved = Math.hypot(e.pos.x - x0, e.pos.z - z0);
  const drag = Math.exp(-6 * dt); e.kbx *= drag; e.kbz *= drag;
  if (v > 4 && moved < step * 0.4) { // into a wall
    impactFoe(e, h.base * H.wall, e.pos.x - e.kbx, e.pos.z - e.kbz);
    e.kbx = 0; e.kbz = 0; e.hurl = null;
    if (!e.dead) { e.snareT = Math.max(e.snareT || 0, H.stun); e.snareMax = e.snareT; }
    return;
  }
  for (const o of G.enemies) {
    if (o.dead || h.bonked.has(o) || o.isBoss || o.glide || o.gap?.phase === 'air') continue;
    if (Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) > e.r + o.r) continue;
    h.bonked.add(o);
    impactFoe(o, h.base * H.foe, e.pos.x, e.pos.z);
    impactFoe(e, h.base * H.foe, o.pos.x, o.pos.z);
    // bowling: the foe it hits flies on with part of the speed
    if (!o.dead && o.type !== 'brute') {
      o.kbx += e.kbx * H.pass; o.kbz += e.kbz * H.pass;
      if (!o.hurl) o.hurl = { t: H.t * 0.7, base: h.base, bonked: new Set([o, e]) };
    }
    e.kbx *= 1 - H.pass; e.kbz *= 1 - H.pass;
    break;
  }
}
// Hell's lava (ADR 0043, Chris 2026-12-20): a foe knocked or hurled into it at speed burns at once.
// The foe itself stays on the bank (so its loot stays reachable); the burst plays where it went in.
function intoLava(e) {
  if (e.dead || e.isBoss || !G.map?.lava?.length) return false;
  const v = Math.hypot(e.kbx, e.kbz);
  if (v < LAVA.hurlSpeed) return false;
  const reach = Math.min(e.r * 0.8, 0.42) + LAVA.hurlReach;
  const lx = e.pos.x + (e.kbx / v) * reach, lz = e.pos.z + (e.kbz / v) * reach;
  if (tileAt(lx, lz) !== T.LAVA) return false;
  e.kbx = 0; e.kbz = 0; e.hurl = null;
  dmgNum(e.pos, 'Burned!', '#ff7a2a', true);
  damageEnemy(e, e.hp * 20 + 99999, 'phys', { skill: 'lava', noKb: true, noMod: true, silent: true, quiet: true });
  if (e.dead) chargeRefund('kill', e);
  spawnParticles(lx, 0.1, lz, 26, [0xffd060, 0xff6a18, 0xff3a08], { glow: true, speed: 4, up: 5, grav: 9, life: 0.7, size: 0.1 });
  spawnParticles(lx, 0.1, lz, 10, [0x2a1a14, 0x4a2a1a], { speed: 1, up: 2.5, grav: -0.4, life: 1.4, size: 0.25 });
  flashRing(lx, lz, 1.3, 0xff6a18, 0.35);
  shake(0.2); sfx('burst');
  return true;
}
function impactFoe(e, dmg, fx, fz) {
  if (e.dead) return;
  const red = redWindup(e);
  damageEnemy(e, dmg, 'phys', { skill: 'impact', noKb: true, big: true });
  spawnParticles(e.pos.x, 0.6, e.pos.z, 10, [0xd8ccb8, 0x8a7a68, 0xffe08a], { speed: 4, up: 2, life: 0.35, size: 0.08 });
  shake(0.15); sfx('hitHeavy');
  if (e.dead) chargeRefund('kill', e);
  else if (red && !e.isBoss) breakRed(e);
}
// the charge broke a red wind-up: a short stun ends a pounce, rush or leap too (the hit may already have
// interrupted it by chance, ADR 0034; it still counts for the cooldown)
function breakRed(e) {
  e.snareT = Math.max(e.snareT || 0, 0.3); e.snareMax = Math.max(e.snareMax || 0, e.snareT);
  if (e.state === 'windup') interruptAttack(e);
  chargeRefund('interrupt', e);
}

const rollSpeed = (p) => PLAYER.dodgeSpeed * (p.path === 'bow' ? PLAYER.hunter.dodge : 1);
// ---- the Hunter's Fury (ADR 0038): rolling out of a red warning before it fires. It's enough to roll out:
// a warning counts if the hero stood in it up to PLAYER.fury.grace s before the roll, stands in it as the roll
// starts, or it appears under the hero during the roll; the roll (plus `after` s) must carry the hero out
// while it is still live. Warnings that vanish because the foe died or was interrupted don't count.
function noteRed() {
  const p = G.player, now = G.time, grace = PLAYER.fury.grace;
  const seen = p.redSeen || (p.redSeen = new Map());
  for (const t of telegraphsAt(p.pos.x, p.pos.z, p.r)) seen.set(t, now);
  for (const [t, at] of seen) if (now - at > grace || t.dead || t.t >= t.dur) seen.delete(t);
}
function checkFury(dt) {
  const p = G.player;
  p.rollFromT -= dt;
  for (const t of telegraphsAt(p.pos.x, p.pos.z, p.r)) p.rollFrom.add(t); // a warning laid under the rolling hero
  for (const t of p.rollFrom) {
    if (t.dead || t.t >= t.dur) { p.rollFrom.delete(t); continue; } // gone or fired: nothing left to escape
    if (!telegraphCovers(t, p.pos.x, p.pos.z, p.r * 0.5)) {
      const F = PLAYER.fury;
      p.furyT = F.t; p.rollFrom = null; p.redSeen?.clear();
      dmgNum(p.pos, 'Fury!', '#ff5a3a', true);
      flashRing(p.pos.x, p.pos.z, 1.3, 0xff4a2a, 0.3);
      spawnParticles(p.pos.x, 1, p.pos.z, 14, [0xff4a2a, 0xffb070, 0xffffff], { tex: 'spark', speed: 5, up: 2, life: 0.35, size: 0.08 });
      sfx('fury');
      if (CL.on) logEvent({ k: 'fury' });
      return;
    }
  }
  if (p.rollFromT <= 0) { p.rollFrom = null; p.redSeen?.clear(); }
}
// weapon damage bonus from timed buffs: Momentum (Blade, after a charge) and Fury (Hunter)
function buffMul() {
  const p = G.player;
  return 1 + (p.momentumT > 0 ? PLAYER.chargeX.after.dmg : 0) + (p.furyT > 0 ? PLAYER.fury.dmg : 0);
}

// The rigged hero has no loose shield arm: while blocking it holds the bow-raise frame of its shoot clip,
// which brings the left fist (and the shield on it) up in front. No rig (procedural hero): nothing to do.
const GUARD_FRAME = 4.2 / 30;
function guardPose(p) {
  const r = p.model.rig, A = r?.actions;
  if (!A?.shoot) return;
  if (p.blocking && !p.dead) {
    if (!r._guard || r.act !== 'shoot') {
      for (const n of ['shoot', 'shoot_up']) if (A[n]) { A[n].reset(); A[n].play(); A[n].time = GUARD_FRAME; A[n].timeScale = 0; }
      r.act = 'shoot'; r._guard = true;
    }
    r.actEnd = 0.25;
  } else if (r._guard) { r._guard = false; if (r.act === 'shoot') r.actEnd = 0; }
}

// Parry (ADR 0020): after a perfect block the next blow that lands deals PLAYER.block.parryMul x damage
function parryMul() { const p = G.player; return p.parry ? PLAYER.block.parryMul : 1; }
function riposte() {
  const p = G.player;
  p.parry = false;
  dmgNum(p.pos, 'Riposte!', '#ffd860', true);
  flashRing(p.pos.x, p.pos.z, 1.6, 0xffd860, 0.35);
}

// The Blade's shield against a hit from (fx, fz): returns the damage factor (0 = perfect block).
// Raised: blocks `reduce` of a hit from the front for `mana`, a fresh raise parries. Always: stops `ranged`
// of ranged damage from the front.
function shieldGuard(fx, fz, ranged) {
  const p = G.player, B = PLAYER.block;
  if (p.path !== 'sword' || p.eq.off?.kind !== 'shield' || fx === undefined) return 1;
  if (Math.abs(angDiff(dirAngle(fx - p.pos.x, fz - p.pos.z), p.face)) > B.arc) return 1;
  let k = ranged ? 1 - B.ranged : 1;
  if (!p.blocking) return k;
  p.guardHits = (p.guardHits || 0) + 1;
  const sx = p.pos.x + Math.sin(p.face) * 0.6, sz = p.pos.z + Math.cos(p.face) * 0.6;
  if (p.guardFresh && p.guardT <= B.perfect) {
    p.parry = true; p.parryT = B.parryWin;
    dmgNum(p.pos, 'Parry!', '#ffd860', true);
    spawnParticles(sx, 1, sz, 14, [0xffe08a, 0xffffff], { tex: 'spark', speed: 7, up: 2, life: 0.35, size: 0.09 });
    flashRing(sx, sz, 1.1, 0xffe08a, 0.3);
    hitstop(FEEL.stopFinisher); sfx('hitHeavy'); sfx('riposte'); // Riposte is ready (its buff bar appears)
    return 0;
  }
  if (p.mana < B.mana) {
    p.guardBreakT = B.breakT; p.blocking = false;
    dmgNum(p.pos, 'Guard broken', '#ff8a5a', true); sfx('nomana');
    return k;
  }
  p.mana -= B.mana; pmCast('block', B.mana);
  spawnParticles(sx, 1, sz, 6, [0xd8ccb8, 0xffffff], { tex: 'spark', speed: 4, up: 1.2, life: 0.25, size: 0.06 });
  sfx('hit');
  return k * (1 - B.reduce);
}

function fireArrow(a, slot = 'off', mul = 1, volley = null, shot = null) {
  const p = G.player, res = rollRes(p.stats, p.path); // Resonance procs (ADR 0076): rolled once per arrow
  const pr = spawnProj({ kind: 'arrow', owner: 'p', x: p.pos.x + Math.sin(a) * 0.5, z: p.pos.z + Math.cos(a) * 0.5, a, speed: PLAYER.arrowSpeed, dmg: weaponDamage(slot) * mul, type: 'phys', life: 0.9, r: 0.22, pierce: p.stats.pierce, src: slot, shot, ...(volley ? { volley, skill: 'multishot' } : {}) });
  if (res) { pr.res = res; pr.resHits = 0; if (res.pierce) pr.pierce = 99; }
}

// ---- Resonance procs (ADR 0076): the effects themselves; numbers in PLAYER.resonance, chances in resonance.js
// a proc's callout: the big name over the hero on the first proc of a streak, the ring bar on every one
function resProc(k) {
  const p = G.player;
  if (noteProc(p, k)) dmgNum(p.pos, `${RES_NAMES[k]}!`, RES_COLORS[k], true);
  if (CL.on) logEvent({ k: 'resonance', what: k });
}
// a jagged arc of sparks from (x1, z1) to (x2, z2)
function arcFx(x1, z1, x2, z2, color) {
  const n = Math.max(4, Math.round(Math.hypot(x2 - x1, z2 - z1) * 2.2)), nx = -(z2 - z1), nz = x2 - x1, l = Math.hypot(nx, nz) || 1;
  for (let i = 0; i <= n; i++) {
    const f = i / n, j = i === 0 || i === n ? 0 : rand(-0.35, 0.35);
    spawnParticles(x1 + (x2 - x1) * f + nx / l * j, 0.9 + rand(-0.15, 0.15), z1 + (z2 - z1) * f + nz / l * j, 2, [color, 0xffffff], { tex: 'spark', speed: 0.6, up: 0.2, life: 0.22, size: 0.09 });
  }
}
// Chain: from the first foe hit the arrow arcs on to the nearest foes it has not hit yet
function resChain(e, pr) {
  const C = PLAYER.resonance.chain;
  let from = e, n = 0;
  for (let j = 0; j < C.jumps; j++) {
    let best = null, bd = C.range;
    for (const o of G.enemies) {
      if (o.dead || pr.hit.has(o) || sealedOff(o)) continue;
      const d = Math.hypot(o.pos.x - from.pos.x, o.pos.z - from.pos.z);
      if (d < bd) { bd = d; best = o; }
    }
    if (!best) break;
    pr.hit.add(best);
    arcFx(from.pos.x, from.pos.z, best.pos.x, best.pos.z, RES_HEX.chain);
    hitEnemy(best, pr.dmg * C.dmg, pr.src || 'main', { kb: 1.5, fromX: from.pos.x, fromZ: from.pos.z, type: pr.type, skill: 'res-chain' });
    from = best; n++;
  }
  if (n) { sfx('resChain'); resProc('chain'); }
}
// Detonation: the arrow explodes on its first foe, more damage to it and a blast around it
function resDetonate(e, pr) {
  const D = PLAYER.resonance.detonate, x = e.pos.x, z = e.pos.z;
  flashRing(x, z, D.radius, RES_HEX.detonate, 0.35);
  FX.blast(x, 0.8, z, [RES_HEX.detonate, 0xffd27a, 0xffffff], 1.1);
  spawnParticles(x, 0.06, z, 1, RES_HEX.detonate, { tex: 'rune', speed: 0, up: 0, life: 0.4, size: D.radius * 0.8, spread: 0, grow: 1.4 });
  G.shake = Math.max(G.shake, 0.14);
  sfx('resDetonate');
  if (!e.dead) hitEnemy(e, pr.dmg * D.bonus, pr.src || 'main', { noKb: true, type: pr.type, skill: 'res-detonate' });
  for (const o of G.enemies) {
    if (o.dead || o === e) continue;
    if (Math.hypot(o.pos.x - x, o.pos.z - z) <= D.radius + o.r) hitEnemy(o, pr.dmg * D.splash, pr.src || 'main', { kb: 5, fromX: x, fromZ: z, type: pr.type, skill: 'res-detonate' });
  }
  hitBreakablesAt(x, z, D.radius, 1);
  resProc('detonate');
}

// Mystic spellbook: a ring of force around the player that hurls enemies back
function arcaneNova() {
  const p = G.player, s = p.stats;
  const R = PLAYER.novaRadius * s.spellArea, dmg = spellDamage() * PLAYER.novaMul;
  flashRing(p.pos.x, p.pos.z, R, 0x9a7aff, 0.5);
  spawnParticles(p.pos.x, 0.6, p.pos.z, 40, [0x9a7aff, 0xffffff, 0xd8c8ff], { tex: 'spark', speed: 11, up: 1.2, grav: 2, life: 0.45, size: 0.1 });
  spawnParticles(p.pos.x, 0.5, p.pos.z, 18, [0x9a7aff, 0xd8c8ff], { tex: 'ember', speed: 6 * s.spellArea, up: 0.6, grav: -0.5, drag: 2.5, life: 0.8, size: 0.08 });
  spawnParticles(p.pos.x, 0.06, p.pos.z, 1, 0x9a7aff, { tex: 'rune', speed: 0, up: 0, life: 0.5, size: R * 0.9, spread: 0, grow: 1.3 });
  FX.dust(p.pos.x, p.pos.z, 10, [0x8a7a98, 0x5a5068], 1.6);
  sfx('burst'); G.shake = Math.max(G.shake, 0.25);
  makeNoise(p.pos.x, p.pos.z, 8);
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= R + e.r) leech(e, damageEnemy(e, dmg, 'myth', { kb: 9, fromX: p.pos.x, fromZ: p.pos.z, skill: 'nova' }), s.lifesteal.spell);
  }
  hitBreakablesAt(p.pos.x, p.pos.z, R, 2);
}

// Life steal as leech (ADR 0046, tuning PLAYER.leech): `dealt` damage to foe `e` at `rate` (0.02 = 2 %) steals
// dealt × rate life. Small foes heal `instant` of it at once; the rest (and everything stolen from elites, at a
// lower share, and from the Archon) waits in p.leech and flows in over time in updateLeech. At full life there is
// nothing to steal.
export function leech(e, dealt, rate) {
  const p = G.player;
  if (!(rate > 0) || !(dealt > 0) || !p || p.dead) return;
  const s = p.stats, L = PLAYER.leech;
  if (p.hp >= s.maxHp) return;
  const small = !e.isBoss && !toughFoe(e);
  let amt = dealt * rate * (e.isBoss ? L.boss : small ? 1 : L.elite);
  if (small && L.instant > 0) {
    const now = Math.min(amt * L.instant, s.maxHp - p.hp);
    p.hp += now; p.leeched += now; amt -= amt * L.instant;
  }
  p.leech = Math.min(s.maxHp * L.pool, p.leech + amt);
}
// the pending leech flows into life at PLAYER.leech.rate of max life per second; full life (or death) ends it
function updateLeech(p, dt) {
  if (!(p.leech > 0)) return;
  const s = p.stats, room = s.maxHp - p.hp;
  if (room <= 0 || p.dead) { p.leech = 0; return; }
  const h = Math.min(p.leech, s.maxHp * PLAYER.leech.rate * dt, room);
  p.hp += h; p.leech -= h; p.leeched += h;
  if (p.hp >= s.maxHp) p.leech = 0;
}

// Does this weapon hit pay its mana on hit? The Hunter's normal shot pays once, however many foes it goes through; Multishot,
// chained, detonated and carried hits pay nothing (ADR 0121). The other paths are paid for every foe hit.
function paysMana(p, shot) {
  if (p.path !== 'bow') return true;
  if (!shot || shot.paid) return false;
  return (shot.paid = true);
}
// Weapon hit: physical damage + optional mythic portion + on-hit gem effects
function hitEnemy(e, base, src, o = {}) {
  const p = G.player, s = p.stats;
  if (sealedOff(e)) return;
  base *= buffMul();
  let dealt = damageEnemy(e, base, o.type || 'phys', o);
  const myth = base * s.mythic[src];
  if (myth > 0) dealt += damageEnemy(e, myth, 'myth', { silent: true, noKb: true, crit: !!e.lastCrit, skill: `${o.skill || src}+mythic` });
  leech(e, dealt, s.lifesteal[src]);
  if (s.manaOnHit[src] > 0 && paysMana(p, o.shot)) { pmMana(Math.min(s.manaOnHit[src], s.maxMana - p.mana)); p.mana = Math.min(s.maxMana, p.mana + s.manaOnHit[src]); }
  // Ruby rings (ADR 0077): the hit may carry on to the nearest other foe close by (never chains further)
  if (!o.carried && s.j.pass > 0 && Math.random() < s.j.pass * jewelShare(e)) carryHit(e, base, src, o);
}
function carryHit(e, base, src, o) {
  let best = null, bd = JEWEL.carryRange;
  for (const x of G.enemies) {
    if (x === e || x.dead || x.invuln || sealedOff(x)) continue;
    const d = Math.hypot(x.pos.x - e.pos.x, x.pos.z - e.pos.z);
    if (d < bd) { bd = d; best = x; }
  }
  if (!best) return;
  spawnParticles(e.pos.x, 0.9, e.pos.z, 6, [0xff3a52, 0xffd0d8], { speed: 2.5, up: 1, life: 0.25, size: 0.06 });
  spawnParticles(best.pos.x, 0.9, best.pos.z, 6, [0xff3a52, 0xffffff], { tex: 'star', speed: 2.8, up: 1.5, life: 0.3 });
  hitEnemy(best, base / buffMul(), src, { ...o, carried: true, kb: 0, skill: `${o.skill || src}+carry` });
}

// a cast failed for lack of mana
function noMana() { sfx('nomana'); toast('Not enough mana'); barkNoMana(); }

// `src` names who hurt the player and with what, for the death recap (recap.js foeSrc)
// opts.ranged: a shot, beam or wave (the Blade's shield stops part of it from the front, ADR 0020);
// opts.at: where it came from for the shield, if not (fromX, fromZ)
export function damagePlayer(amount, fromX, fromZ, src, opts = {}) {
  const p = G.player;
  if (src?.e && gateBetween(src.e.pos.x, src.e.pos.z, p.pos.x, p.pos.z)) return false; // the closed gate holds both ways (ADR 0105)
  if (p.dead || p.iframes > 0 || G.mode !== 'play' || G.god || heroHeld()) {
    if (CL.on && !p.dead) logEvent({ k: 'avoid', from: src?.e ? foeId(src.e) : null, what: src?.what || 'Hit', raw: Math.round(amount), why: p.iframes > 0 ? (p.dodgeT > 0 ? 'roll' : p.chargeT > 0 ? 'charge' : 'iframes') : 'god' });
    if (!p.dead && p.iframes > 0 && p.dodgeT > 0) pmDodged(src);
    return false;
  }
  if (!G.lab) amount *= trialDmgMul(src?.e, src?.what); // depth tuning: a trial's multipliers, else the shipped DEPTH_TUNE (trialmul.js)
  const guard = shieldGuard(opts.at ? opts.at.x : fromX, opts.at ? opts.at.z : fromZ, !!opts.ranged);
  if (guard === 0) { p.iframes = 0.25; if (CL.on) logHurt(src, amount, 0, { parry: true }, p); return true; }
  const blocked = guard < 1 && p.blocking;
  amount *= modTaken(amount) * guard * (p.momentumT > 0 ? 1 - PLAYER.chargeX.after.guard : 1);
  const dr = p.stats.armor / (p.stats.armor + 60);
  const dmg = Math.max(1, Math.round(amount * (1 - dr)));
  pmHurt(src, amount, dmg);
  p.sleepT = 0; // pain wakes
  p.hp -= dmg; p.hurtT = 0.2; p.iframes = 0.45; p.lastHurtT = G.time;
  rlHurt(src, dmg);
  if (TM.on) TM.taken += dmg;
  if (CL.on) logHurt(src, amount, dmg, { ...(blocked ? { blocked: true } : guard < 1 ? { shield: true } : {}), ...(opts.ranged ? { ranged: true } : {}) }, p);
  dmgNum(p.pos, `-${dmg}`, '#ff5a5a', dmg > 20);
  if (fromX !== undefined) { const dx = p.pos.x - fromX, dz = p.pos.z - fromZ, l = Math.hypot(dx, dz) || 1, kb = blocked ? 2.5 : 6; p.kbx = dx / l * kb; p.kbz = dz / l * kb; }
  spawnParticles(p.pos.x, 0.9, p.pos.z, 12, [0xff3a3a, 0xaa0000, 0x7a0000], { tex: 'drop', speed: 3, life: 0.6, size: 0.07 });
  onPlayerHurt(dmg, p.stats.maxHp, fromX !== undefined ? p.pos.x - fromX : undefined, fromX !== undefined ? p.pos.z - fromZ : undefined);
  noteHurt(dmg, p.hp, p.stats.maxHp, blocked && src ? { ...src, what: `${src.what} (blocked)` } : src);
  sfx('hurt');
  document.body.classList.remove('hurt'); void document.body.offsetWidth; document.body.classList.add('hurt');
  if (p.hp <= 0) { p.hp = 0; p.dead = true; sfx('die'); }
  return true;
}

// ================================================================ enemies
export function spawnEnemiesForLevel() {
  const map = G.map, L = map.L, T = threat(L), keyNames = new Set();
  TM.ship = G.lab ? null : runShip(RUN.tier, L, G.run?.tune, G.levelBuild); // the depth's shipped tuning (trialmul.js DEPTH_TUNE), or the run's own
  for (const r of map.rooms) {
    if (r.start || r.boss || r.secret || r.lair) continue;
    const n = Math.round((r.side ? randi(1, 2) + Math.floor(T * 0.3) : Math.min(10, randi(3, 4) + Math.floor(T * 0.6))) * RUN.diff.count * trialPack()); // side chambers: a few guards + a named elite
    for (let i = 0; i < n; i++) {
      const pos = randomRoomSpot(r, 1.5);
      if (!pos) continue;
      const e = spawnEnemy(rollEnemyType(L), pos.x, pos.z, r, foeBiomeFor(L), L);
      if (r.stairs) crownGuardian(e);
    }
    // the exit room only opens once its crowned guardians are dead
    if (r.stairs && !r.enemies.length) r.cleared = true;
    if (r.id === map.keyRoom) {
      const pos = randomRoomSpot(r, 2) || { x: r.cx, z: r.cy };
      // the keybearer: an Uber Elite with the key (ADR 0053); counted with the named elites for the top-level gate
      makeElite(pos.x, pos.z, r, L, keyNames, Math.random() < 0.5 ? 'warrior' : (T >= 3 ? 'brute' : 'warrior'), { uber: true, key: true });
    }
    // the stairs hall's second Uber Elite: a crowned guardian, so the way down opens only once it falls (ADR 0056)
    if (r.stairs && !r.boss) {
      const pos = randomRoomSpot(r, 2) || { x: r.cx, z: r.cy };
      crownGuardian(makeElite(pos.x, pos.z, r, L, keyNames, undefined, { uber: true }));
    }
  }
  spawnElites(map, keyNames); // named elites: one per side chamber, a few roaming (elites.js)
}
function crownGuardian(e) {
  e.guardian = true; if (!e.named) e.name = `Crowned ${e.name}`;
  const [y, z, s] = CROWN_AT[e.type] || [1.5, 0, 1];
  const c = makeCrown(); c.position.set(0, y, z); c.scale.setScalar(s);
  if (!crownRigged(e.model, c)) e.model.body.add(c);
  e.crown = c;
}
// ---------------------------------------------------------------- patrols & hunters (pressure)
export function spawnPatrols() {
  const map = G.map, L = map.L, biome = biomeFor(L).id;
  const st = map.rooms[map.start];
  const rooms = map.rooms.filter((r) => !r.start && !r.stairs && !r.boss && !r.branch);
  if (rooms.length < 2) return;
  const T = threat(L), n = 1 + Math.floor(T / 3);
  for (let k = 0; k < n; k++) {
    const route = [];
    const pool = [...rooms].sort(() => Math.random() - 0.5);
    for (const r of pool) { if (route.length >= 3) break; route.push(r); }
    const first = route[0];
    if (Math.hypot(first.cx - st.cx, first.cy - st.cy) < 12) continue;
    const size = randi(2, 3) + (T >= 5 ? 1 : 0);
    const kin = foeBiomeFor(L); // a patrol keeps together: all from one biome
    let leader = null;
    for (let i = 0; i < size; i++) {
      const pos = randomRoomSpot(first, 1.5); if (!pos) continue;
      const e = spawnEnemy(rollEnemyType(L), pos.x, pos.z, null, kin, L);
      e.patrol = { route: route.map((r) => ({ x: Math.floor(r.cx), z: Math.floor(r.cy) })), wi: 1, path: null, pi: 0 };
      if (!leader) leader = e; else { e.leader = leader; e.followOff = { x: rand(-1.2, 1.2), z: rand(-1.2, 1.2) }; }
    }
  }
}

export function updateHunters(dt) {
  // the threat is `th`: `T` is the tile enum, and a shadowing `T` made `T.FLOOR` undefined so no pack ever spawned
  const map = G.map, p = G.player, L = map.L, th = threat(L);
  if (!G.hunt) G.hunt = { t: Math.max(22, 48 - th * 2.5) };
  if (p.dead || G.bossActive || activeUnique()) return; // no pack from behind during a boss fight
  const busy = G.enemies.some((e) => e.active && !e.dead && !e.isBoss && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < 12);
  G.hunt.t -= busy ? dt * 0.25 : dt;
  if (G.hunt.t > 0) return;
  G.hunt.t = Math.max(18, rand(38, 58) - th * 2.5);
  const alive = G.enemies.filter((e) => e.hunter && !e.dead).length;
  if (alive >= 6) return;
  // a spot the player can't see, 16-35 steps away along the floor
  let spot = null;
  for (let tries = 0; tries < 300 && !spot; tries++) {
    const x = randi(1, W - 2), z = randi(1, H - 2);
    const d = flowDist(x, z);
    if (d < 16 || d > 35 || map.grid[z * W + x] !== T.FLOOR) continue;
    const rid = map.roomId[z * W + x];
    if (rid >= 0 && map.rooms[rid].boss) continue;
    if (lineClear(x, z, p.pos.x, p.pos.z)) continue;
    if (freeAt(x, z, 0.45)) spot = { x, z };
  }
  if (!spot) return;
  const biome = foeBiomeFor(L);
  const size = randi(2, 3) + Math.floor(th / 3);
  for (let i = 0; i < size; i++) {
    const x = spot.x + rand(-0.8, 0.8), z = spot.z + rand(-0.8, 0.8);
    if (!freeAt(x, z, 0.4)) continue;
    const e = spawnEnemy(rollEnemyType(L), x, z, null, biome, L);
    e.hunter = true; e.active = true; e.cd = rand(0.8, 1.6);
  }
  toast(pick(['You hear something coming…', 'Footsteps echo nearby…', 'Something has caught your scent…']), 'warn');
}

// alert an enemy (and its nearby friends)
export function alertEnemy(e, chain = true, delay = 0.35) {
  if (e.active || e.dead || e.isBoss) return;
  e.active = true; e.alertT = delay; e.cd = rand(0.5, 1.1); e.patrol = null;
  dmgNum({ x: e.pos.x, z: e.pos.z }, '!', '#ffd24a', true);
  if (!chain) return;
  for (const o of G.enemies) {
    if (o === e || o.active || o.dead || o.isBoss) continue;
    if (Math.hypot(o.pos.x - e.pos.x, o.pos.z - e.pos.z) < 6.5 && lineClear(o.pos.x, o.pos.z, e.pos.x, e.pos.z)) alertEnemy(o, false, 0.5 + Math.random() * 0.3);
  }
}
// combat noise draws nearby enemies, even through walls
export function makeNoise(x, z, r = 7) {
  for (const e of G.enemies) if (!e.active && !e.dead && Math.hypot(e.pos.x - x, e.pos.z - z) < r) alertEnemy(e, false, 0.4);
}

function walkDirect(e, tx, tz, speed, dt) {
  const dx = tx - e.pos.x, dz = tz - e.pos.z, l = Math.hypot(dx, dz);
  if (l < 0.05) return true;
  const st = Math.min(l, speed * dt);
  moveCircle(e, dx / l * st, dz / l * st);
  e.face = e.face + angDiff(dirAngle(dx, dz), e.face) * Math.min(1, dt * 6);
  return l < 0.35;
}

function idleStep(e, dt) {
  const p = G.player, m = e.model;
  // perception
  e.senseT -= dt;
  if (e.senseT <= 0 && !p.dead) {
    e.senseT = 0.2;
    const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    const sight = (e.def.kind === 'melee' ? 8 : 9.5) + (e.patrol ? 1 : 0);
    if (d < 3.2 || (d < sight && lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z))) { alertEnemy(e, true); return; }
  }
  const sp = e.speed;
  let moving = false;
  if (e.patrol) {
    const P = e.patrol;
    if (e.leader && !e.leader.dead && !e.leader.active && e.leader.patrol) {
      const tx = e.leader.pos.x + e.followOff.x, tz = e.leader.pos.z + e.followOff.z;
      if (Math.hypot(tx - e.pos.x, tz - e.pos.z) > 0.6 && freeAt(tx, tz, 0.4)) { walkDirect(e, tx, tz, sp * 0.62, dt); moving = true; }
    } else {
      if (!P.path || P.pi >= P.path.length) {
        const wp = P.route[P.wi % P.route.length]; P.wi++;
        P.path = findPath(e.pos.x, e.pos.z, wp.x, wp.z) || []; P.pi = 0;
      }
      const nx = P.path[P.pi];
      if (nx) { if (walkDirect(e, nx[0], nx[1], sp * 0.55, dt)) P.pi++; moving = true; }
    }
  } else {
    e.wanderT -= dt;
    if (e.wanderT <= 0) {
      e.wanderT = rand(2, 4.5);
      if (Math.random() < 0.7) {
        for (let t = 0; t < 8; t++) {
          const a = rand(0, Math.PI * 2), r = rand(0.8, e.leash);
          const x = e.home.x + Math.sin(a) * r, z = e.home.z + Math.cos(a) * r;
          if (freeAt(x, z, 0.45) && lineClear(e.pos.x, e.pos.z, x, z)) { e.wtx = x; e.wtz = z; break; }
        }
      } else { e.wtx = undefined; e.lookA = e.face + rand(-1.5, 1.5); }
    }
    if (e.wtx !== undefined) { if (walkDirect(e, e.wtx, e.wtz, sp * 0.35, dt)) e.wtx = undefined; moving = true; }
    else if (e.lookA !== undefined) e.face += angDiff(e.lookA, e.face) * Math.min(1, dt * 2);
  }
  m.body.position.y = e.type === 'shade' ? 0.2 + Math.sin(e.bob * 2) * 0.1 : moving ? Math.abs(Math.sin(e.bob * 9)) * 0.05 : 0;
}

export function randomRoomSpot(r, margin) {
  for (let t = 0; t < 30; t++) {
    const x = rand(r.x + margin, r.x + r.w - 1 - margin), z = rand(r.y + margin, r.y + r.h - 1 - margin);
    if (freeAt(x, z, 0.45)) return { x, z };
  }
  return null;
}
// body: a ready-made model instead of the type's own (the mimic wakes in the chest it already is)
export function spawnEnemy(type, x, z, room, biome, L, elite = false, body = null) {
  const def = ENEMIES[type];
  const [name, color] = SKINS[biome][type];
  const tune = SKIN_TUNE[biome]?.[type] || {};
  const rigName = body ? null : riggedFor(biome, type);
  const model = body || (rigName ? makeRiggedModel(rigName, elite ? 0xffd24a : null) : makeEnemyModel(type, biome, elite ? 0xffd24a : color));
  const sc = elite ? 1.3 : 1; // elite = the Uber Elite look (gold; 'key' adds the key); elites.js sets its size and numbers
  model.group.scale.setScalar(sc);
  const e = {
    type, def, name, base: name, pos: new THREE.Vector3(x, 0, z), r: def.r * sc,
    hp: Math.round(def.hp * (tune.hp ?? 1) * enemyHpMul(L) * RUN.diff.hp), dmg: def.dmg * (tune.dmg ?? 1) * enemyDmgMul(L) * RUN.diff.dmg,
    speed: def.speed * SCALING.move * RUN.diff.speed * rand(0.92, 1.08), room: room ? room.id : -1, active: false, state: 'chase', t: 0, cd: rand(0.4, 1.4),
    face: rand(0, Math.PI * 2), model, elite, scale: sc, flash: 0, kbx: 0, kbz: 0, dead: false, deathT: 0, bob: rand(0, 6),
    strafe: Math.random() < 0.5 ? 1 : -1, tpCd: rand(2, 4), bar: null, telegraph: null,
    home: { x, z }, leash: rand(2.2, 4.2), wanderT: rand(0, 2.5), senseT: rand(0, 0.2), alertT: 0, slot: rand(0, Math.PI * 2),
  };
  modEnemySpawn(e);
  e.maxHp = e.hp;
  model.group.position.copy(e.pos);
  if (elite === 'key') { const k = keyModel(0.55) || makeKeyMesh(); k.position.y = 2.6; k.scale.setScalar(1.6); model.group.add(k); e.keyMesh = k; }
  G.levelGroup.add(model.group);
  G.enemies.push(e);
  if (room) room.enemies.push(e);
  return e;
}

// hp bar billboard
export function barStep(e, y) {
  if (e.hp >= e.maxHp) return;
  ensureBar(e);
  e.bar.visible = true;
  e.bar.position.set(e.pos.x, y, e.pos.z);
  e.bar.quaternion.copy(G.camera.quaternion);
  const k = Math.max(0, e.hp / e.maxHp);
  e.bar.userData.fg.scale.x = Math.max(0.001, k); e.bar.userData.fg.position.x = -(1 - k) / 2;
}
// the white blink of a hit
export function flashStep(e) {
  const fl = e.flash > 0;
  if (fl === e._fl) return;
  e._fl = fl;
  e.model.group.traverse((o) => {
    if (!o.isMesh || !o.material || o.material.side === THREE.BackSide || o.userData.own || o.userData.still) return;
    if (fl) { o.userData.mat = o.userData.mat || o.material; o.material = basicC(0xffffff); }
    else if (o.userData.mat) o.material = o.userData.mat;
  });
}
const BAR_GEO = new THREE.PlaneGeometry(1, 0.12); // every life bar draws the same plane
function ensureBar(e) {
  if (e.bar) return;
  const g = new THREE.Group();
  const bg = new THREE.Mesh(BAR_GEO, new THREE.MeshBasicMaterial({ color: 0x1a0a0a, depthTest: false, transparent: true }));
  const fg = new THREE.Mesh(BAR_GEO, new THREE.MeshBasicMaterial({ color: e.barColor ?? (e.elite ? 0xffd24a : 0xff3a3a), depthTest: false, transparent: true }));
  fg.position.z = 0.001; bg.renderOrder = 10; fg.renderOrder = 11;
  g.add(bg, fg); g.userData.fg = fg;
  G.levelGroup.add(g); e.bar = g;
}

// a foe on the other side of the closed gate: the hero's blows, shots, spells and procs stop at the bars (ADR 0105)
const sealedOff = (e) => !!G.player && gateBetween(G.player.pos.x, G.player.pos.z, e.pos.x, e.pos.z);
export function damageEnemy(e, amount, type, o = {}) {
  if (e.dead) return 0;
  if (o.skill && !o.noMod && sealedOff(e)) return 0; // omens and lava (noMod) are not the hero's doing
  if (e.invuln) { if (e.unique && !o.silent && !e.ghost && G.time - (e._immT || 0) > 0.6) { e._immT = G.time; dmgNum(e.pos, 'Immune', '#c8c0b0', false); } return 0; }
  let mult = type === 'phys' ? 1 - (e.def?.resPhys ?? 0) : (e.def?.myth ?? 1);
  if (e.isBoss && e.shield) mult *= 0.3;
  if (e.takeMul) mult *= e.takeMul; // a Unique's windows (uniques.js)
  if (!o.noMod) mult *= modDealt() * (G.player ? pathTune(G.player.path).power : 1);
  // an elite held in the Hunter's trap is exposed (ADR 0045); trap.js sets and runs down e.exposedT
  const exposed = e.exposedT > 0;
  if (exposed) mult *= 1 + TRAP.eliteBonus;
  // critical hit (ADR 0060): every hero hit and spell rolls the crit chance; a share that rides along with a hit
  // (the mythic part) passes the main hit's roll in o.crit, so one blow never crits half
  // jewellery (ADR 0077): full against normal foes, a third against the tough ones
  const js = !o.noMod && G.player?.stats?.j, jsh = js ? jewelShare(e) : 0;
  if (js) mult *= 1 + js.dmg * jsh;
  const crit = !o.noMod && G.player?.stats ? (o.crit ?? Math.random() < G.player.stats.critChance + (js ? js.critChance * jsh : 0)) : false;
  if (crit) mult *= G.player.stats.critMul + (js ? js.critMul * jsh : 0);
  const dmg = Math.max(1, Math.round(amount * mult * rand(0.92, 1.08)));
  const lethal = e.hp - dmg <= 0;
  noteHit(e); escapeHit(e);
  e.overkill = lethal ? (dmg - Math.max(0, e.hp)) / (e.maxHp || 1) : 0;
  e.hp -= dmg; e.flash = 0.12; pmHit(e, dmg);
  rlHit(e, dmg, o); // run log (runlog.js)
  if (e.onDamage) e.onDamage(dmg);
  e.lastCrit = crit;
  if (CL.on) logHit(e, dmg, type, { ...o, crit }, lethal);
  if (!o.silent && crit) { critNum(e.pos, dmg, type === 'myth' ? '#e7a6ff' : '#ffe14a', lethal); critHitFx(e); sfx('crit'); if (exposed) exposedHitFx(e); }
  else if (!o.silent && exposed) { dmgNum(e.pos, `${dmg}`, '#9dffb0', true, lethal ? 'kill' : 'exposed'); exposedHitFx(e); }
  else if (!o.silent) dmgNum(e.pos, `${dmg}`, type === 'myth' ? '#d88aff' : '#fff2c8', dmg >= 40 || o.big, lethal && !e.isBoss ? 'kill' : mult < 0.7 ? 'resist' : mult > 1.2 ? 'weak' : '');
  else if (!o.quiet) dmgNum(e.pos, `${dmg}`, '#d88aff', false); // quiet: no number at all (lava burns)
  sfx(type === 'myth' ? 'hitMyth' : 'hit');
  onEnemyHit(e, o);
  // a landed hit can break a red-telegraphed wind-up (ADR 0034); the myth share rides along silently, so it doesn't roll twice
  if (!o.silent && e.state === 'windup' && e.telegraph && !lethal && rollInterrupt(e)) interruptAttack(e);
  // sparks fly away from the attacker; big hits get a shock ring and a deeper squash (juice.js)
  if (!o.silent) e.lastHeavy = impactFx(e, dmg, type, o.big || crit);
  if (!o.noKb && o.kb && !e.isBoss && !e.unique && !e.prop && e.type !== 'brute') {
    const dx = e.pos.x - o.fromX, dz = e.pos.z - o.fromZ, l = Math.hypot(dx, dz) || 1;
    e.kbx += dx / l * o.kb; e.kbz += dz / l * o.kb;
  }
  if (!e.active && !e.isBoss) { alertEnemy(e, true, 0.15); if (e.room >= 0) activateRoom(e.room); }
  if (e.hp <= 0 && !(e.onLethal && e.onLethal())) killEnemy(e);
  return dmg;
}

// how much of the jewellery gems works on this foe (ADR 0077): all of it on normal foes, JEWEL.eliteShare on named
// elites, Uber Elites, guardians and bosses
export const jewelShare = (e) => (e.isBoss || toughFoe(e) ? JEWEL.eliteShare : 1);

// a critical hit (ADR 0060): a golden star burst on the foe, under the big number
function critHitFx(e) {
  spawnParticles(e.pos.x, 0.9, e.pos.z, 8, [0xffe14a, 0xff9a2a, 0xfff6d0], { tex: 'star', speed: 4.2, up: 2.8, life: 0.38 });
  spawnParticles(e.pos.x, 0.9, e.pos.z, 1, 0xffd860, { tex: 'flare', speed: 0, up: 0, life: 0.2, size: 1.4 + (e.r || 0.5), spread: 0 });
}

// a hit on a trap-exposed elite: green-gold shards burst out of the jaws so the +damage reads at a glance
function exposedHitFx(e) {
  spawnParticles(e.pos.x, 0.25, e.pos.z, 5, [0x7dff9a, 0xffd860], { speed: 3.2, up: 2.2, life: 0.35 });
  spawnParticles(e.pos.x, 0.9, e.pos.z, 1, 0xb8ffc8, { tex: 'flare', speed: 0, up: 0, life: 0.22, size: 1.2 + (e.r || 0.5), spread: 0 });
}

function killEnemy(e) {
  e.dead = true; e.deathT = 0;
  if (e.onDeath) e.onDeath(e);
  if (e.prop) return; // a lantern, a cradle: no kill, no XP, no drops
  if (CL.on) logEvent({ k: 'kill', id: foeId(e), name: e.name });
  G.run.kills++; rlKill(e);
  noteKill(e); // kill streaks (massacre.js)
  if (!e.isBoss) jewelKill(e);
  if (!e.isBoss && e.def) gainXp((e.def.xp ?? 4) * xpMul(G.level) * (e.guardian && !e.named ? 2 : 1) * (e.xpMul ?? 1));
  if (e.telegraph) e.telegraph.dead = true;
  if (e.gap) endPressure(e, false);
  const col = new THREE.Color(SKINS[G.biome.id]?.[e.type] ? SKINS[G.biome.id][e.type][1] : 0xffffff).getHex();
  if (e.isBoss) spawnParticles(e.pos.x, 0.6, e.pos.z, 22, [col, 0xffffff, G.biome.accent], { speed: 4.5, up: 4, life: 0.8 });
  else killBurst(e, col, e.overkill || 0);
  sfx('enemyDie');
  if (e.isBoss) return;
  rlSource(e); // the loot below is this foe's
  if (e.unique) { onUniqueDeath(e); return; }
  modEnemyKill(e); rlSource(e); // again: a volatile burst may have killed others in between
  if (e.mimic) { chestLoot(e.pos.x, e.pos.z); return; } // exactly what the chest would have held (mimic.js)
  // drops (omens scale the chances)
  const r = Math.random(), dm = modDrops();
  if (r < 0.28 * dm.hp) spawnPickup('hp', e.pos.x, e.pos.z);
  else if (r >= 0.28 && r < 0.28 + 0.24 * dm.mana) spawnPickup('mana', e.pos.x, e.pos.z);
  if (!e.summoned && Math.random() < 0.09 * dm.item) spawnPickup('item', e.pos.x + rand(-0.4, 0.4), e.pos.z + rand(-0.4, 0.4), rollDrop());
  if (e.keybearer) spawnPickup('key', e.pos.x, e.pos.z); // its items come with the named elite's loot (elites.js)
  if (e.named) onEliteDeath(e);
  const room = G.map.rooms[e.room];
  if (room && !room.cleared && room.enemies.every((x) => x.dead)) roomCleared(room);
}

// jewellery kill effects (ADR 0077): Emerald heals, Topaz speeds up or frees the roll, Sapphire eases cooldowns
function jewelKill(e) {
  const p = G.player, j = p?.stats?.j;
  if (!j || p.dead || !p.stats.resonant) return;
  const sh = jewelShare(e), s = p.stats;
  if (j.lifeKill > 0) p.hp = Math.min(s.maxHp, p.hp + j.lifeKill * sh);
  if (j.wind > 0 && Math.random() < j.wind * sh) {
    const h = Math.round(s.maxHp * JEWEL.windHeal);
    p.hp = Math.min(s.maxHp, p.hp + h);
    dmgNum(p.pos, `+${h}`, '#7dffa0', false);
    spawnParticles(p.pos.x, 0.9, p.pos.z, 8, [0x7dffa0, 0x2fd67a], { speed: 1.5, up: 2.5, life: 0.5, size: 0.07 });
  }
  if (j.rush > 0) { p.jRushT = JEWEL.rushT; p.jRush = j.rush * sh; }
  if (j.roll > 0 && p.dodgeCd > 0 && Math.random() < j.roll * sh) {
    p.dodgeCd = 0;
    spawnParticles(p.pos.x, 0.2, p.pos.z, 8, [0xffc23a, 0xfff2b0], { speed: 2.5, up: 1.2, life: 0.35, size: 0.06 });
  }
  if (j.cdKill > 0) for (const k of JEWEL.cds) if (p[k] > 0) p[k] = Math.max(0, p[k] - j.cdKill * sh);
  if (j.cdReset > 0 && Math.random() < j.cdReset * sh) {
    const k = JEWEL.cds.filter((c) => p[c] > 0).sort((a, b) => p[a] - p[b])[0];
    if (k) { p[k] = 0; spawnParticles(p.pos.x, 1.2, p.pos.z, 8, [0x3a8cff, 0xbfe0ff], { tex: 'star', speed: 2.2, up: 2, life: 0.4 }); }
  }
}

export function activateRoom(id) {
  const room = G.map.rooms[id];
  if (!room) return;
  for (const e of room.enemies) if (!e.active) alertEnemy(e, false, rand(0.2, 0.6));
}

function roomCleared(room) {
  room.cleared = true;
  if (G.biome.id === 'heaven') {
    room.cleanseT = 0; sfx('cleanse'); toast('Room cleansed — the light returns', 'gold');
    for (let i = 0; i < 6; i++) setTimeout(() => spawnParticles(room.cx + rand(-room.w / 3, room.w / 3), 0.3, room.cy + rand(-room.h / 3, room.h / 3), 24, [0xfff2a0, 0xffffff, 0xffd860], { speed: 2, up: 5, grav: -1, life: 1.4, size: 0.12 }), i * 120);
  } else { sfx('clear'); toast('Room cleared'); }
  if (room.stairs && !room.boss) {
    sfx('door');
    setTimeout(() => toast(`The crowned guardians have fallen — the way ${G.map.L === 6 || G.biome.id === 'heaven' ? 'onward' : 'down'} is open`, 'gold'), 400);
    spawnParticles(Math.floor(room.cx), 0.5, Math.floor(room.cy), 50, [G.biome.accent, 0xffffff, 0xffd860], { speed: 3, up: 5, life: 1.2 });
  }
  if (!room.stairs && !room.boss) spawnChest(room);
}

export function updateEnemies(dt) {
  const p = G.player;
  const pRoom = roomAt(p.pos.x, p.pos.z);
  if (pRoom >= 0) { const r = G.map.rooms[pRoom]; r.visited = true; if (!r.activated) { r.activated = true; activateRoom(pRoom); } }
  const cam = G.camera;
  updateAfterimages(dt);
  updateCorpses(dt);
  for (let i = G.enemies.length - 1; i >= 0; i--) {
    const e = G.enemies[i];
    if (e.isBoss) continue;
    const m = e.model;
    if (e.dead && m.rig) { // rigged: the body plays its death clip and lingers as a corpse (rigged.js)
      leaveCorpse(e);
      if (e.bar) G.levelGroup.remove(e.bar);
      G.enemies.splice(i, 1);
      continue;
    }
    if (e.dead) {
      e.deathT += dt;
      // pop: swell for a blink, then collapse fast; the gibs and splat sell the rest
      const bs = e._bs ?? e.scale ?? 1, k = e.deathT;
      m.group.scale.setScalar(Math.max(0.01, k < 0.05 ? bs * (1 + k * 6) : bs * 1.3 * (1 - (k - 0.05) * 7)));
      if (e.bar) e.bar.visible = false;
      if (e.deathT > 0.2) { G.levelGroup.remove(m.group); retire(m.group); if (e.bar) G.levelGroup.remove(e.bar); G.enemies.splice(i, 1); }
      continue;
    }
    if (e.unique) { stepUnique(e, dt); continue; }
    if (e.prop) { stepProp(e, dt); continue; }
    e.flash -= dt; e.cd -= dt; e.bob += dt;
    squashEnemy(e, dt);
    // knockback
    updateKnock(e, dt);
    if (e.gap && !p.dead && (e.gap.phase === 'air' || !(e.snareT > 0))) updatePressure(e, dt, damagePlayer); // pounce, rush, leap (pressure.js)
    else if (e.snareT > 0) { // stunned by the Shield Charge or held by the Hunter's trap: no moving, no attacking
      e.snareT -= dt; e.face += Math.sin(G.time * 30) * 0.02; if (e.gap) endPressure(e, false);
      if (e.state === 'windup') interruptAttack(e);
    }
    else if (e.glide && !p.dead) updateGlide(e, dt);
    else if (e.active && !p.dead) { if (!e.mind?.(e, dt)) aiStep(e, dt); }
    else if (!p.dead) idleStep(e, dt);
    m.group.position.set(e.pos.x, e.lift || 0, e.pos.z);
    m.group.rotation.y = e.face;
    if (m.rig) updateRig(e, dt);
    else e.anim?.(e, dt); // the mimic's jaws (mimic.js)
    // flash
    const fl = e.flash > 0;
    if (fl !== e._fl) {
      e._fl = fl;
      m.group.traverse((o) => {
        if (!o.isMesh || !o.material || o.material.side === THREE.BackSide) return;
        if (fl) { o.userData.mat = o.userData.mat || o.material; o.material = basicC(0xffffff); }
        else if (o.userData.mat) o.material = o.userData.mat;
      });
    }
    if (e.keyMesh) e.keyMesh.rotation.y += dt * 2;
    // hp bar
    if (e.hp < e.maxHp) {
      ensureBar(e);
      e.bar.visible = true;
      e.bar.position.set(e.pos.x, (e.type === 'brute' ? 2.3 : 1.85) * (e.scale || 1), e.pos.z);
      e.bar.quaternion.copy(cam.quaternion);
      const k = Math.max(0, e.hp / e.maxHp);
      e.bar.userData.fg.scale.x = Math.max(0.001, k); e.bar.userData.fg.position.x = -(1 - k) / 2;
    }
  }
  // separation
  const act = G.enemies;
  for (let i = 0; i < act.length; i++) {
    const a = act[i]; if (a.dead || a.ghost || a.glide?.phase === 'dash' || a.gap?.phase === 'air') continue;
    for (let j = i + 1; j < act.length; j++) {
      const b = act[j]; if (b.dead || b.ghost || b.glide?.phase === 'dash' || b.gap?.phase === 'air') continue;
      const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = a.r + b.r;
      if (d < min && d > 0.001) {
        const push = (min - d) * 0.5;
        const wa = a.isBoss || a.unique ? 0 : 1, wb = b.isBoss || b.unique ? 0 : 1;
        moveCircle(a, -dx / d * push * wa, -dz / d * push * wa); moveCircle(b, dx / d * push * wb, dz / d * push * wb);
      }
    }
    if (!p.dead && p.dodgeT <= 0) {
      const dx = p.pos.x - a.pos.x, dz = p.pos.z - a.pos.z, d = Math.hypot(dx, dz), min = a.r + p.r;
      if (d < min && d > 0.001) { const push = (min - d); moveCircle(p, dx / d * push * 0.6, dz / d * push * 0.6); if (!a.isBoss && !a.unique) moveCircle(a, -dx / d * push * 0.4, -dz / d * push * 0.4); }
    }
  }
}

export function moveToward(e, tx, tz, speed, dt) {
  // unstick: if we barely moved for a while, sidestep for a moment
  if (e._side > 0) {
    e._side -= dt;
    moveCircle(e, e._sx * speed * dt, e._sz * speed * dt);
    return;
  }
  const ox = e.pos.x, oz = e.pos.z;
  moveTowardRaw(e, tx, tz, speed, dt);
  const moved = Math.hypot(e.pos.x - ox, e.pos.z - oz);
  if (moved < speed * dt * 0.3) e._stuck = (e._stuck || 0) + dt; else e._stuck = Math.max(0, (e._stuck || 0) - dt);
  if (e._stuck > 0.5) {
    e._stuck = 0; e._side = rand(0.3, 0.55);
    const a = rand(0, Math.PI * 2); e._sx = Math.sin(a); e._sz = Math.cos(a);
  }
}
function moveTowardRaw(e, tx, tz, speed, dt) {
  const d = Math.hypot(tx - e.pos.x, tz - e.pos.z);
  let gx = tx, gz = tz;
  if (d > 1.6 && !lineClear(e.pos.x, e.pos.z, tx, tz)) {
    const step = flowStep(e.pos.x, e.pos.z);
    if (step) { gx = step[0]; gz = step[1]; }
  }
  const dx = gx - e.pos.x, dz = gz - e.pos.z, l = Math.hypot(dx, dz);
  if (l < 0.01) return;
  moveCircle(e, dx / l * speed * dt, dz / l * speed * dt);
  e.face = e.face + angDiff(dirAngle(dx, dz), e.face) * Math.min(1, dt * 10);
}

function aiStep(e, dt) {
  const p = G.player, def = e.def, m = e.model;
  const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, d = Math.hypot(dx, dz);
  const toP = dirAngle(dx, dz);
  m.body.position.y = 0;
  if (e.alertT > 0) {
    e.alertT -= dt;
    e.face = e.face + angDiff(toP, e.face) * Math.min(1, dt * 10);
    m.body.position.y = Math.max(0, Math.sin((0.4 - e.alertT) * 16)) * 0.25; // startled hop
    return;
  }
  // a caster in the hero's sights glides away to safety (pressure.js, ADR 0049)
  if (e.type === 'caster' && tryEscape(e, d, dt, casterColor(e))) return;
  if (e.state === 'windup') {
    e.t -= dt;
    // telegraph: wobble + lean back
    m.body.rotation.x = -0.25;
    m.body.position.y = Math.sin(e.t * 60) * 0.03;
    if (def.kind !== 'slam') e.face = e.face + angDiff(toP, e.face) * Math.min(1, dt * 6);
    if (e.t <= 0) { strike(e, d, toP); e.state = 'recover'; e.t = 0.35; m.body.rotation.x = 0.35; }
    return;
  }
  if (e.state === 'recover') { e.t -= dt; m.body.rotation.x *= 0.85; if (e.t <= 0) { e.state = 'chase'; m.body.rotation.x = 0; } return; }
  m.body.rotation.x = 0;
  const sp = e.speed;
  if (def.kind === 'melee' || def.kind === 'slam') {
    // out of reach: pounce, rush or leap at the hero (pressure.js)
    if (tryPressure(e, d, toP, dt)) return;
    // spread out around the player instead of queueing up behind each other
    let tx = p.pos.x, tz = p.pos.z;
    if (d > 2.2 && d < 9) { const r = def.range * 0.9; const ax = p.pos.x + Math.sin(e.slot) * r, az = p.pos.z + Math.cos(e.slot) * r; if (walkable(ax, az)) { tx = ax; tz = az; } }
    if (d > def.range * 0.85) { const ox = e.pos.x, oz = e.pos.z; moveToward(e, tx, tz, sp * (d > 7 ? 1.15 : 1), dt); e._stuckLong = Math.hypot(e.pos.x - ox, e.pos.z - oz) < sp * dt * 0.3 ? (e._stuckLong || 0) + dt : 0; }
    else e.face = e.face + angDiff(toP, e.face) * Math.min(1, dt * 8);
    if ((d <= def.range || (def.kind === 'slam' && d <= def.range + 1.2 && e._stuckLong > 1)) && e.cd <= 0) {
      e.state = 'windup'; e.t = def.windup;
      if (def.kind === 'slam') {
        const cx = e.pos.x + Math.sin(toP) * 1.1, cz = e.pos.z + Math.cos(toP) * 1.1;
        e.slamAt = { x: cx, z: cz }; e.face = toP;
        e.telegraph = addTelegraph({ shape: 'circle', x: cx, z: cz, r: def.aoe, dur: def.windup });
      }
    }
    if (e.type === 'swarmer') m.body.position.y = Math.abs(Math.sin(e.bob * 14)) * 0.06;
  } else if (def.kind === 'ranged' || def.kind === 'shade') {
    const keep = def.keep ?? 5;
    const los = lineClear(e.pos.x, e.pos.z, p.pos.x, p.pos.z);
    if (d > def.range || !los) moveToward(e, p.pos.x, p.pos.z, sp, dt);
    else if (d < keep - 1) {
      const ax = -dx / d, az = -dz / d;
      moveCircle(e, ax * sp * dt, az * sp * dt);
      e.face = toP;
    } else {
      // strafe
      const sx = -dz / d * e.strafe, sz = dx / d * e.strafe;
      const before = e.pos.x + e.pos.z;
      moveCircle(e, sx * sp * 0.6 * dt, sz * sp * 0.6 * dt);
      if (Math.abs(e.pos.x + e.pos.z - before) < 1e-4) e.strafe *= -1;
      e.face = toP;
    }
    if (def.kind === 'shade') {
      m.body.position.y = 0.2 + Math.sin(e.bob * 2) * 0.12;
      e.tpCd -= dt;
      if (e.tpCd <= 0 && d < 12) {
        e.tpCd = rand(3.5, 5.5);
        for (let t = 0; t < 12; t++) {
          const a = rand(0, Math.PI * 2), r = rand(3.5, 6);
          const nx = p.pos.x + Math.sin(a) * r, nz = p.pos.z + Math.cos(a) * r;
          if (Math.hypot(nx - e.pos.x, nz - e.pos.z) < 2) continue;
          if (freeAt(nx, nz, 0.45) && roomAt(nx, nz) === e.room && lineClear(e.pos.x, e.pos.z, nx, nz)) {
            startGlide(e, nx, nz);
            return;
          }
        }
      }
    }
    if (d <= def.range && los && e.cd <= 0) { e.state = 'windup'; e.t = def.windup; }
  }
}

// A stun or snare during a wind-up breaks the attack (ADR 0027): the red telegraph goes, nothing lands later,
// and the foe has to wind up again after half its cooldown. Before this the attack only paused and struck,
// unannounced, the moment the hold ended.
// chance that one landed hit breaks a red wind-up (PLAYER.interrupt); the Archon never
export function rollInterrupt(e) {
  if (e.isBoss || e.unique) return false;
  const c = PLAYER.interrupt, tough = e.named || e.elite || e.keybearer || e.guardian;
  return Math.random() < (tough ? c.tough : c.chance);
}

export function interruptAttack(e) {
  if (e.telegraph) { e.telegraph.dead = true; e.telegraph = null; }
  e.state = 'chase'; e.t = 0; e.slamAt = null;
  e.cd = Math.max(e.cd, (e.snareT || 0) + (e.def?.cd ?? 1) * 0.5); // half a cooldown after the stun ends
  if (e.model?.body) e.model.body.rotation.x = 0;
  if (e.brokeShown) e.brokeShown = false; // the trap already showed its own bigger "broken" burst
  else dmgNum(e.pos, 'Interrupted', '#ffd860', true);
}

// the colour of a ranged foe's bolts (and of a caster's escape glide)
const casterColor = (e) => e.def.kind === 'shade' ? 0x8a4ad0 : G.biome.id === 'hell' ? 0xff7a20 : G.biome.id === 'heaven' ? 0xe27aff : G.biome.id === 'forest' ? 0xa8ff5a : 0x7ac8ff;

function strike(e, d, toP) {
  const p = G.player, def = e.def;
  if (CL.on) logEvent({ k: 'attack', id: foeId(e), what: attackName(e), dist: Math.round(d * 100) / 100 });
  e.cd = def.cd * rand(0.85, 1.15) * (e.cdMul ?? 1);
  e.telegraph = null;
  if (def.kind === 'melee') {
    // short lunge
    moveCircle(e, Math.sin(e.face) * 0.35, Math.cos(e.face) * 0.35);
    const dx = p.pos.x - e.pos.x, dz = p.pos.z - e.pos.z, dd = Math.hypot(dx, dz);
    if (dd <= def.range + 0.35 + p.r && Math.abs(angDiff(dirAngle(dx, dz), e.face)) < 1.2) damagePlayer(e.dmg, e.pos.x, e.pos.z, foeSrc(e, attackName(e)));
    slashArc(e.pos.x, e.pos.z, e.face, def.range, 1.6, 0xff6a5a);
    if (e.type === 'swarmer') { e._side = 0.35; const a = e.face + Math.PI + rand(-0.8, 0.8); e._sx = Math.sin(a); e._sz = Math.cos(a); e.slot = rand(0, Math.PI * 2); }
  } else if (def.kind === 'slam') {
    const c = e.slamAt;
    flashRing(c.x, c.z, def.aoe * 1.1, 0xffaa60, 0.4);
    spawnParticles(c.x, 0.1, c.z, 26, [0x8a6a50, 0xd0b090, 0xff9a40], { speed: 5, up: 3, life: 0.6 });
    G.shake = Math.max(G.shake, 0.4); sfx('slam');
    if (Math.hypot(p.pos.x - c.x, p.pos.z - c.z) <= def.aoe + p.r * 0.5) damagePlayer(e.dmg, c.x, c.z, foeSrc(e, attackName(e)));
  } else {
    // lead the target a little
    const lead = 0.35;
    const tx = p.pos.x + (In.move.x ? stickToWorld(In.move.x, In.move.y).x * p.stats.speed * lead : 0);
    const tz = p.pos.z + (In.move.y ? stickToWorld(In.move.x, In.move.y).z * p.stats.speed * lead : 0);
    const a = dirAngle(tx - e.pos.x, tz - e.pos.z);
    const color = casterColor(e);
    // every second cast of a caster is a fan of bolts (pressure.js)
    // a named elite caster fires a salvo on every cast (ELITES.salvo; one bolt as shipped, more in experiments)
    const vol = volleyFor(e) || (e.affixes && ELITES.salvo.shots > 1 ? ELITES.salvo : null);
    const shots = vol ? vol.shots : 1, by = foeSrc(e, vol ? ATTACK_NAMES.volley : attackName(e));
    for (let i = 0; i < shots; i++) {
      const ai = a + (i - (shots - 1) / 2) * (vol ? vol.spread : 0);
      spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(ai) * 0.5, z: e.pos.z + Math.cos(ai) * 0.5, a: ai, speed: def.projSpeed, dmg: e.dmg * (vol ? vol.dmg : 1), life: 3, r: 0.25, color, homing: def.kind === 'shade' ? 0.8 : 0, by });
    }
    if (e.uber) uberStream(e); // Uber Elites: faster follow-up bolts (ELITES.uber.stream)
    sfx('enemyShoot');
  }
}

// ================================================================ projectiles
const arrowGeo = new THREE.BoxGeometry(0.06, 0.06, 0.7);
export function spawnProj(o) {
  let mesh;
  if (o.kind === 'arrow') {
    mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(arrowGeo, toonC(0xe8d8b0)));
    const tip = new THREE.Mesh(GEO.cone, toonC(0xd0d8e0)); tip.scale.set(0.06, 0.16, 0.06); tip.rotation.x = Math.PI / 2; tip.position.z = 0.4; mesh.add(tip);
  } else if (o.kind === 'wave') {
    mesh = new THREE.Mesh(new THREE.RingGeometry(0.5, 1.0, 16, 1, -0.9, 1.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    mesh.userData.ownGeo = true;
  } else {
    const color = o.kind === 'burst' ? 0xc35cff : o.color ?? 0xff40ff;
    mesh = new THREE.Group();
    const core = new THREE.Mesh(GEO.sphere, basicC(o.core ?? 0xffffff)); core.scale.setScalar(o.r * 0.55); mesh.add(core);
    const glow = new THREE.Mesh(GEO.sphere, basicC(color, 0.65, true)); glow.scale.setScalar(o.r * 1.15); mesh.add(glow);
  }
  mesh.position.set(o.x, o.kind === 'wave' ? 0.6 : 0.85, o.z);
  mesh.rotation.y = o.kind === 'wave' ? o.a - Math.PI / 2 : o.a;
  G.levelGroup.add(mesh);
  const pr = { ...o, vx: Math.sin(o.a) * o.speed, vz: Math.cos(o.a) * o.speed, mesh, hit: new Set(), pierce: o.pierce ?? 0 };
  // shots from the player's hand are swept from the player on their first frame (see updateProjs)
  if (o.owner === 'p' && !o.mini && G.player && Math.hypot(o.x - G.player.pos.x, o.z - G.player.pos.z) < 1) { pr.lx = G.player.pos.x; pr.lz = G.player.pos.z; }
  G.projs.push(pr);
  return pr;
}

function explodeBurst(pr) {
  const R = PLAYER.spellRadius * G.player.stats.spellArea;
  flashRing(pr.mesh.position.x, pr.mesh.position.z, R, 0xc35cff, 0.4);
  FX.blast(pr.mesh.position.x, 0.7, pr.mesh.position.z, [0xc35cff, 0xff9aff], pr.mini ? 0.6 : 1.2);
  sfx('burst'); G.shake = Math.max(G.shake, 0.2);
  makeNoise(pr.mesh.position.x, pr.mesh.position.z, 8);
  if (!pr.mini) hitCracksAt(pr.mesh.position.x, pr.mesh.position.z, 0.6, 3);
  hitBreakablesAt(pr.mesh.position.x, pr.mesh.position.z, R, pr.mini ? 1 : 2);
  const p = G.player;
  for (const e of G.enemies) {
    if (e.dead) continue;
    if (Math.hypot(e.pos.x - pr.mesh.position.x, e.pos.z - pr.mesh.position.z) <= R + e.r) leech(e, damageEnemy(e, pr.dmg * (pr.mini ? 0.5 : 1), 'myth', { kb: 4, fromX: pr.mesh.position.x, fromZ: pr.mesh.position.z, skill: pr.mini ? 'burst-split' : 'burst' }), p.stats.lifesteal.spell);
  }
  if (!pr.mini && p.stats.resonant && p.path === 'magic') {
    for (let i = 0; i < 3; i++) {
      const a = pr.a + (i - 1) * 0.9;
      spawnProj({ kind: 'burst', owner: 'p', mini: true, x: pr.mesh.position.x, z: pr.mesh.position.z, a, speed: 9, dmg: pr.dmg, type: 'myth', life: 0.35, r: 0.2 });
    }
  }
}

export function updateProjs(dt) {
  const p = G.player;
  for (let i = G.projs.length - 1; i >= 0; i--) {
    const pr = G.projs[i];
    pr.life -= dt;
    if (pr.homing && !p.dead) {
      const want = dirAngle(p.pos.x - pr.mesh.position.x, p.pos.z - pr.mesh.position.z);
      pr.a += clamp(angDiff(want, pr.a), -pr.homing * dt, pr.homing * dt);
      pr.vx = Math.sin(pr.a) * pr.speed; pr.vz = Math.cos(pr.a) * pr.speed;
    }
    let nx = pr.mesh.position.x + pr.vx * dt, nz = pr.mesh.position.z + pr.vz * dt;
    let dead = pr.life <= 0;
    // the whole way of this frame counts, or a slow frame carries the shot through the gate (ADR 0105)
    const wall = pr.kind === 'wave' ? null : shotBlocked(pr.lx ?? pr.mesh.position.x, pr.lz ?? pr.mesh.position.z, nx, nz);
    if (wall) {
      nx = wall.x; nz = wall.z;
      dead = true;
      if (pr.kind === 'arrow') sfx('arrowHit');
      if (pr.owner === 'p' && pr.kind !== 'burst') hitCracksAt(nx, nz, 0.1, 1);
      if (pr.kind === 'arrow') { spawnParticles(nx, 0.8, nz, 6, [0xd8c8a0, 0x8a7a68], { speed: 2, life: 0.3 }); spawnParticles(nx, 0.8, nz, 4, 0xfff2c0, { tex: 'spark', speed: 4, up: 1, life: 0.2, size: 0.06 }); }
      else if (pr.kind !== 'burst') FX.blast(nx, 0.8, nz, [pr.color ?? 0xc35cff], 0.4);
    }
    pr.mesh.position.x = nx; pr.mesh.position.z = nz;
    if (pr.kind === 'wave') { pr.mesh.material.opacity = Math.max(0, pr.life * 1.6); }
    if (pr.kind === 'burst') FX.trail(nx, 0.85, nz, Math.random() < 0.5 ? 0xc35cff : 0xff9aff, pr.mini ? 0.2 : 0.32);
    if (pr.kind === 'bolt' || (pr.kind === 'orb' && !pr.tear) || pr.kind === 'wandbolt') pr.mesh.rotation.y += dt * 8;
    if (pr.kind === 'wandbolt') FX.trail(nx, 0.85, nz, 0xb88aff, 0.2);
    if (pr.res) FX.trail(nx, 0.85, nz, RES_HEX[pr.res.detonate ? 'detonate' : pr.res.chain ? 'chain' : 'pierce'], 0.22); // a Resonance arrow glows
    else if (pr.owner === 'e' && pr.kind === 'bolt' && Math.random() < 0.7) FX.trail(nx, 0.85, nz, pr.color ?? 0xff40ff, 0.3);
    // player shots splinter crates and barrels; arrows and bolts stop in the wood, waves cut through
    // the player's shots hit what they overlap on screen, whatever the height (screenhit.js), swept from
    // where they were last frame (the first frame from the hand, so point-blank targets count too)
    const ox = pr.lx ?? pr.mesh.position.x - pr.vx * dt, oz = pr.lz ?? pr.mesh.position.z - pr.vz * dt, py = pr.mesh.position.y;
    pr.lx = nx; pr.lz = nz;
    if (!dead && pr.owner === 'p' && pr.kind !== 'wave' && hitBreakablesShot(ox, oz, nx, nz, py, pr.r, 1)) {
      dead = true; if (pr.kind === 'arrow') sfx('arrowHit');
    }
    if (!dead) {
      if (pr.owner === 'p') {
        for (const e of G.enemies) {
          if (e.dead || pr.hit.has(e) || sealedOff(e)) continue;
          const hit = pr.kind === 'wave' ? Math.hypot(e.pos.x - nx, e.pos.z - nz) <= e.r + pr.r
            : shotHits(ox, oz, nx, nz, py, pr.r, e.pos.x, e.pos.z, e.r, 1.6 * (e.scale || 1));
          if (hit) {
            if (pr.kind === 'burst') { dead = true; break; }
            pr.hit.add(e);
            let dmg = pr.dmg;
            if (pr.volley) { const n = pr.volley.hits.get(e) || 0; dmg *= PLAYER.multishot.repeat ** n; pr.volley.hits.set(e, n + 1); }
            if (pr.src) hitEnemy(e, dmg, pr.src, { kb: 2.5, fromX: nx - pr.vx, fromZ: nz - pr.vz, type: pr.type, skill: pr.skill || pr.kind, shot: pr.shot });
            else damageEnemy(e, dmg, pr.type, { kb: 2.5, fromX: nx - pr.vx, fromZ: nz - pr.vz, skill: pr.skill || pr.kind });
            shotLanded(pr.vx, pr.vz, e.lastHeavy);
            if (pr.res) {
              pr.resHits++;
              if (pr.resHits === 1 && pr.res.detonate) resDetonate(e, pr);
              if (pr.resHits === 1 && pr.res.chain) resChain(e, pr);
              // Pierce shows once it carries the arrow past the foes it would have stopped in
              if (pr.res.pierce && pr.resHits === (p.stats.pierce || 0) + 2) { sfx('resPierce'); resProc('pierce'); spawnParticles(e.pos.x, 0.9, e.pos.z, 10, [RES_HEX.pierce, 0xffffff], { tex: 'spark', speed: 5, up: 0.6, life: 0.25, size: 0.08 }); }
            }
            if (pr.pierce-- <= 0) { dead = true; break; }
          }
        }
      } else if (!p.dead && Math.hypot(p.pos.x - nx, p.pos.z - nz) <= p.r + pr.r) {
        if (p.iframes <= 0) { if (damagePlayer(pr.dmg, nx - pr.vx, nz - pr.vz, pr.by, { ranged: true })) pr.onHero?.(); dead = true; }
      }
    }
    if (dead) {
      if (pr.kind === 'burst') explodeBurst(pr);
      else if (pr.owner === 'e') FX.blast(nx, 0.8, nz, [pr.color ?? 0xff40ff], 0.45);
      G.levelGroup.remove(pr.mesh);
      if (pr.mesh.userData.ownGeo) { pr.mesh.geometry.dispose(); pr.mesh.material.dispose(); }
      G.projs.splice(i, 1);
    }
  }
}

// ================================================================ pickups
const gemGeo = new THREE.OctahedronGeometry(0.22);
// Generated item models: [name, largest dimension, lift]. Centred on the hover point.
const PICKUP_MODELS = {
  hp: ['potion_hp', 0.55], mana: ['potion_mana', 0.55], key: ['key', 0.75],
  armor: ['armor', 0.8], ring: ['ring', 0.5], amulet: ['amulet', 0.6], gem: ['gem', 0.45],
};
function centred(m) { if (m) m.position.y = -m.userData.dims.y / 2; return m; }
function keyModel(size) { const m = getModel('key', size); if (!m) return null; const g = new THREE.Group(); g.add(centred(m)); return g; }
// Weapons and off hands drop as the heroes' gear models (assets/models/gear_*): stood upright, a little
// tilted, centred, `[largest dimension, lies along z]` (z: the gear frame's working end, turned up).
const GEAR_PICKUPS = {
  sword: [1.0, true], axe: [0.85, true], wand: [0.65, true], crossbow: [0.85, true],
  bow: [1.0, false], quiver: [0.75, false], tome: [0.5, false], shield: [0.75, false],
};
const _gb = new THREE.Box3(), _gs = new THREE.Vector3(), _gc = new THREE.Vector3();
function gearPickup(k) {
  const m = getModel(k === 'shield' ? 'gear_shield_warrior' : `gear_${k}`, 1);
  if (!m) return null;
  const [size, long] = GEAR_PICKUPS[k];
  const tilt = new THREE.Group(); tilt.add(m);
  if (long) m.rotation.x = -Math.PI / 2;
  tilt.rotation.z = 0.35;
  const g = new THREE.Group(); g.add(tilt);
  g.updateMatrixWorld(true);
  _gb.setFromObject(tilt); _gb.getSize(_gs); _gb.getCenter(_gc);
  const k2 = size / Math.max(_gs.x, _gs.y, _gs.z);
  tilt.scale.setScalar(k2); tilt.position.copy(_gc).multiplyScalar(-k2);
  return g;
}
function pickupModel(kind, item) {
  const k = kind === 'item' ? item.kind : kind;
  if (GEAR_PICKUPS[k]) return gearPickup(k);
  const spec = PICKUP_MODELS[k];
  if (!spec) return null;
  if (k === 'gem' && item.gem2) {
    // legendary gem: two stones of its two colours, fused
    const a = centred(getTinted('gem', spec[1], GEMS[item.gem].hex, 0.45)), b = centred(getTinted('gem', spec[1] * 0.8, GEMS[item.gem2].hex, 0.45));
    if (!a || !b) return null;
    const g = new THREE.Group(); a.position.x -= 0.11; b.position.x += 0.13; b.rotation.z = 0.5; g.add(a, b);
    return g;
  }
  const m = k === 'gem' ? getTinted('gem', spec[1], GEMS[item.gem].hex, 0.45) : getModel(spec[0], spec[1]);
  return centred(m);
}
export function spawnPickup(kind, x, z, item, quiet = false) {
  if (!quiet) rlDrop(kind, item);
  const g = new THREE.Group();
  let color = 0xffffff;
  const model = pickupModel(kind, item);
  if (kind === 'hp' || kind === 'mana') {
    color = kind === 'hp' ? 0xff3a4a : 0x3a8cff;
    if (model) g.add(model);
    else { const s = new THREE.Mesh(GEO.sphere, basicC(color)); s.scale.setScalar(0.17); g.add(s); }
    const gl = new THREE.Mesh(GEO.sphere, basicC(color, model ? 0.22 : 0.4, true)); gl.scale.setScalar(0.3); g.add(gl);
  } else if (kind === 'key') {
    color = 0xffd24a; if (model) g.add(model); else { const k = makeKeyMesh(); k.scale.setScalar(1.8); g.add(k); }
  } else {
    const it = item;
    if (it.kind === 'gem') color = GEMS[it.gem].hex;
    else color = ITEM_COLOR[it.kind];
    if (model) g.add(model);
    else if (it.kind === 'gem') {
      g.add(new THREE.Mesh(gemGeo, toonC(color, color, 0.5)));
      if (it.gem2) { const c2 = GEMS[it.gem2].hex, m2 = new THREE.Mesh(gemGeo, toonC(c2, c2, 0.5)); m2.scale.setScalar(0.75); m2.position.x = 0.22; g.add(m2); }
    }
    else {
      if (it.kind === 'sword') { const s = part(GEO.box, toonC(0xeef3f8), 0.07, 0.04, 0.8, 0, 0, 0); s.rotation.x = Math.PI / 2.4; g.add(s); g.add(part(GEO.box, toonC(0xf2c048), 0.3, 0.06, 0.07, 0, -0.25, 0.1, false)); }
      else if (it.kind === 'bow') { const b = new THREE.Mesh(new THREE.TorusGeometry(0.35, 0.035, 6, 14, Math.PI), toonC(0xb07a3a)); b.rotation.z = Math.PI / 2; g.add(b); }
      else if (it.kind === 'axe') { const h = part(GEO.cyl, toonC(0x6a4426), 0.035, 0.8, 0.035, 0, 0, 0); h.rotation.x = Math.PI / 2.4; g.add(h); g.add(part(GEO.box, toonC(0xd8dde4, 0x606878, 0.2), 0.05, 0.3, 0.26, 0, 0.3, 0.1, false)); }
      else if (it.kind === 'wand') { const w = part(GEO.cyl, toonC(0x5a3a6a), 0.03, 0.6, 0.03, 0, 0, 0); w.rotation.x = Math.PI / 2.4; g.add(w); const o = new THREE.Mesh(GEO.sphere, basicC(0xb88aff, 0.9, true)); o.scale.setScalar(0.1); o.position.set(0, 0.24, 0.12); g.add(o); }
      else if (it.kind === 'tome') { g.add(part(GEO.box, toonC(0x7a3a2a), 0.36, 0.46, 0.12, 0, 0, 0)); g.add(part(GEO.box, toonC(0xf2e6c8), 0.32, 0.42, 0.13, 0.02, 0, 0, false)); g.add(part(GEO.box, toonC(0xf2c048, 0x704a00, 0.3), 0.1, 0.1, 0.14, 0, 0, 0, false)); }
      else if (it.kind === 'crossbow') { g.add(part(GEO.box, toonC(0x6a4426), 0.08, 0.06, 0.7, 0, 0, 0)); const lb = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 12, Math.PI), toonC(0x9a9aa4, 0x303038, 0.3)); lb.position.z = 0.22; g.add(lb); }
      else if (it.kind === 'shield') { const f = part(GEO.cyl, toonC(0xb02a30), 0.32, 0.05, 0.32, 0, 0, 0); f.rotation.x = Math.PI / 2.4; g.add(f); const r = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.03, 6, 20), toonC(0xc8ccd4, 0x505860, 0.3)); r.rotation.x = Math.PI / 2.4 - Math.PI / 2; g.add(r); g.add(part(GEO.sphere, toonC(0xf2c048, 0x704a00, 0.3), 0.09, 0.09, 0.09, 0, 0.03, 0.02, false)); }
      else if (it.kind === 'quiver') { const q = part(GEO.cyl, toonC(0x8a5a30), 0.13, 0.5, 0.13, 0, 0, 0); q.rotation.z = 0.5; g.add(q); for (let i = 0; i < 3; i++) g.add(part(GEO.cone, toonC(0xeae0cc), 0.06, 0.12, 0.03, -0.14 + i * 0.05, 0.28, (i - 1) * 0.05, false)); }
      else if (it.kind === 'armor') { g.add(part(GEO.box, toonC(0xa8b4c4), 0.45, 0.5, 0.25, 0, 0, 0)); }
      else { const r = new THREE.Mesh(GEO.torus, toonC(0xffd24a, 0x806000, 0.4)); r.scale.setScalar(it.kind === 'ring' ? 0.16 : 0.22); g.add(r); if (it.kind === 'amulet') { const s = new THREE.Mesh(gemGeo, toonC(0xff6ad8, 0xff6ad8, 0.4)); s.scale.setScalar(0.5); s.position.y = -0.22; g.add(s); } }
    }
  }
  // beam, ring and sound scale with the drop grade (see juice.js)
  let fx = null;
  if (kind !== 'hp' && kind !== 'mana') {
    fx = dropFx(g, color, quiet ? 0 : kind === 'item' ? dropGrade(item) : 1);
    if (quiet) fx.quiet = true; else sfx('loot');
  }
  g.position.set(x, 0.5, z);
  G.levelGroup.add(g);
  // scatter a bit, staying on walkable ground
  let tx = x, tz = z;
  for (let t = 0; t < 6; t++) { const nx = x + rand(-0.7, 0.7), nz = z + rand(-0.7, 0.7); if (walkable(nx, nz)) { tx = nx; tz = nz; break; } }
  // drops are tossed: they fly up, fall and bounce once (h = height above the hover point)
  const pk = { kind, item, mesh: g, x: tx, z: tz, t: 0, y0: kind === 'hp' || kind === 'mana' ? 0.35 : 0.55, fx, h: 0.2, vy: rand(4.5, 6), bounced: false, landed: false };
  G.pickups.push(pk);
  return pk;
}

// Pickup reach (ADR 0071): gear, gems and keys within `magnet` metres glide to the hero and are taken at
// `grab`; orbs keep their own shorter pull. A full bag stops gear from gliding in (it would stick to the hero).
// A dropped item only re-arms once the hero is past `rearm`, so it does not fly straight back.
export const PICKUP = { grab: 1.3, magnet: 2.8, pull: 7, orbGrab: 0.9, orbMagnet: 3.4, orbPull: 6, rearm: 3.4 };

export function updatePickups(dt) {
  const p = G.player;
  tickLuck(dt);
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const pk = G.pickups[i]; pk.t += dt;
    const k = Math.min(1, pk.t * 4);
    const m = pk.mesh;
    m.position.x += (pk.x - m.position.x) * k * 0.3; m.position.z += (pk.z - m.position.z) * k * 0.3;
    if (!pk.landed) {
      pk.vy -= 22 * dt; pk.h += pk.vy * dt;
      if (pk.h <= 0) {
        pk.h = 0;
        if (!pk.bounced) { pk.bounced = true; pk.vy *= -0.35; if (pk.kind !== 'hp' && pk.kind !== 'mana' && !pk.fx?.quiet) dropLanded(pk); }
        else { pk.landed = true; pk.t0 = pk.t; }
      }
      m.position.y = pk.y0 + pk.h;
      m.rotation.y += dt * 9;
    } else {
      m.position.y = pk.y0 + Math.sin((pk.t - pk.t0) * 3) * 0.1;
      m.rotation.y += dt * 1.6;
    }
    updateDropFx(pk, dt);
    if (pk.kind === 'item') updateUpgradeMark(pk, dt);
    if (p.dead || pk.t < 0.35) continue;
    const dx = p.pos.x - m.position.x, dz = p.pos.z - m.position.z, d = Math.hypot(dx, dz);
    if (pk.armed === false) { if (d > PICKUP.rearm) pk.armed = true; else continue; }
    const orb = pk.kind === 'hp' || pk.kind === 'mana';
    const full = pk.kind === 'item' && pk.item.kind !== 'gem' && gearCount(p.bag) >= PLAYER.bagSize;
    if (pk.called && (!full || pk.item.relic)) { // the Archon's spoils come from anywhere in the sanctum, over the edge if they must
      const k = Math.min(1, dt * PICKUP.pull); pk.x += dx * k; pk.z += dz * k; m.position.x += dx * k; m.position.z += dz * k;
      if (d < PICKUP.grab) collectPickup(pk);
      continue;
    }
    const reach = orb ? PICKUP.orbMagnet : PICKUP.magnet;
    if (d < reach && !full && (orb || pk.landed)) {
      // ease in: slow at the edge of the reach, quick close to the hero; never through a wall
      const k = Math.min(1, dt * (orb ? PICKUP.orbPull : PICKUP.pull) * (1.6 - d / reach));
      if (walkable(pk.x + dx * k, pk.z + dz * k)) { pk.x += dx * k; pk.z += dz * k; m.position.x += dx * k; m.position.z += dz * k; }
    }
    if (d > (orb ? PICKUP.orbGrab : full ? 0.95 : PICKUP.grab)) continue;
    let taken = true;
    if (orb) rlOrb(pk.kind);
    if (pk.kind === 'hp') { const a = Math.round(p.stats.maxHp * 0.15); p.hp = Math.min(p.stats.maxHp, p.hp + a); if (CL.on) logCast('orb-life', p, { amt: a }); dmgNum(p.pos, `+${a}`, '#6dff8a'); sfx('pickup'); }
    else if (pk.kind === 'mana') { const a = Math.round(p.stats.maxMana * 0.25); p.mana = Math.min(p.stats.maxMana, p.mana + a); if (CL.on) logCast('orb-mana', p, { amt: a }); dmgNum(p.pos, `+${a}`, '#6ab0ff'); sfx('pickup'); }
    else if (pk.kind === 'key') { G.keyHeld = true; toast('You found the key! Find the sealed gate.', 'gold'); sfx('key'); keyOmen(); } // the key stirs an omen (ADR 0082)
    else {
      // pickupToast first: it compares against the bag as it was (a gem joining a stack is still news)
      // gems go to the pouch, which has no limit (ADR 0031)
      if (pk.item.kind !== 'gem' && gearCount(p.bag) >= PLAYER.bagSize) {
        taken = false; if (!pk.warned) { toast('Bag is full — open the inventory to discard'); pk.warned = true; }
      } else { collectPickup(pk); continue; }
    }
    if (taken) {
      spawnParticles(m.position.x, m.position.y, m.position.z, 8, 0xffffff, { speed: 2, life: 0.3 });
      G.levelGroup.remove(m); G.pickups.splice(i, 1);
    }
  }
}

// An item pickup goes into the bag (gems into the pouch) and leaves the floor. Also used by the companion
// (js/companion.js), which fetches gems for the hero.
export function collectPickup(pk, quiet = false) { // quiet: the Archon's opening says it once for all of them (opening.js)
  const p = G.player, m = pk.mesh;
  rlPicked(pk.item); if (!quiet) pickupToast(pk.item); bagAdd(p.bag, pk.item, pk.called && pk.item.relic ? Infinity : PLAYER.bagSize); // the relic is never left behind (ADR 0150)
  if (pk.item.gem2 && !quiet) legendaryFly(pk.item); // a legendary sweeps across the screen (ADR 0068)
  // valuable = the drop announced itself (notable or glorious grade, ADR 0044)
  if (!quiet) sfx((pk.fx?.grade ?? 0) >= 1 && !pk.fx?.quiet ? 'pickValuable' : 'pickItem'); onInventoryChanged();
  spawnParticles(m.position.x, m.position.y, m.position.z, 8, 0xffffff, { speed: 2, life: 0.3 });
  G.levelGroup.remove(m);
  const i = G.pickups.indexOf(pk);
  if (i >= 0) G.pickups.splice(i, 1);
}

export function dropItem(item) {
  const p = G.player;
  const pk = spawnPickup('item', p.pos.x, p.pos.z, item, true);
  pk.armed = false; // only pick up again after walking away
  pk.discarded = true; // it does not follow the hero into the sanctum either (opening.js)
  return pk;
}

// ================================================================ chests
// mimic: this chest is a monster in disguise (mimic.js, ADR 0096); rolled unless the caller knows (a restored save)
export function spawnChest(room, mimic = rollMimic()) {
  let pos = null;
  for (let t = 0; t < 20 && !pos; t++) {
    const x = Math.floor(room.cx) + randi(-1, 1), z = Math.floor(room.cy) + randi(-1, 1);
    if (freeAt(x, z, 0.6)) pos = { x, z };
  }
  if (!pos) pos = { x: room.cx, z: room.cy };
  let g = new THREE.Group();
  const biome = G.biome?.id === 'hell' || G.biome?.id === 'heaven' ? G.biome.id : 'cellar';
  const beast = mimic ? makeMimicModel(biome) : null; // null: no generated chest to hide in, so it stays a chest
  const model = beast ? null : getModel(`chest_${biome}`, 1.2);
  let lid = model && model.getObjectByName('lid'), openAxis = 'z', openTo = 1.15;
  if (beast) { g = beast.group; g.rotation.y = Math.PI / 6 + rand(-0.35, 0.35); lid = beast.mimic.lid; } // same angles: its front is +Z
  else if (lid) {
    // generated chest: front (lock) faces local +X, the lid pivots on its back edge
    g.add(model); g.rotation.y = -Math.PI / 3 + rand(-0.35, 0.35);
  } else {
    const wood = toonC(0x8a4e24), gold = toonC(0xf2c048, 0x805000, 0.3);
    g.add(part(GEO.box, wood, 0.9, 0.5, 0.6, 0, 0.25, 0));
    g.add(part(GEO.box, gold, 0.95, 0.08, 0.1, 0, 0.3, 0.27, false));
    lid = new THREE.Group(); lid.position.set(0, 0.5, -0.3); g.add(lid);
    lid.add(part(GEO.box, wood, 0.9, 0.22, 0.6, 0, 0.11, 0.3));
    lid.add(part(GEO.box, gold, 0.16, 0.12, 0.08, 0, 0.0, 0.62, false));
    g.rotation.y = Math.PI / 4; openAxis = 'x'; openTo = -1.9;
  }
  g.position.set(pos.x, 0, pos.z);
  g.scale.setScalar(0.01);
  G.levelGroup.add(g);
  spawnParticles(pos.x, 0.5, pos.z, 20, [0xffd860, 0xffffff], { speed: 3, up: 3, life: 0.7 });
  G.chests.push({ g, lid, openAxis, openTo, x: pos.x, z: pos.z, open: false, t: 0, room: room.id, ...(beast ? { mimic: true, model: beast } : {}) });
}
// what a chest holds; a slain mimic drops the same
function chestLoot(x, z) {
  const n = Math.random() < 0.35 ? 2 : 1;
  for (let i = 0; i < n; i++) spawnPickup('item', x + rand(-0.6, 0.6), z + rand(-0.6, 0.6), rollDrop());
  spawnPickup(Math.random() < 0.5 ? 'hp' : 'mana', x, z);
}
export function updateChests(dt) {
  const p = G.player;
  for (const c of G.chests) {
    if (c.foe) { c.x = c.foe.pos.x; c.z = c.foe.pos.z; continue; } // an awake mimic: updateEnemies runs it
    c.t += dt;
    c.g.scale.setScalar(Math.min(1, c.t * 4));
    if (c.mimic) { stepDisguise(c, dt); continue; }
    if (c.open) {
      // ease the lid open on its hinge, with a little overshoot-free settle
      c.ot = Math.min(1, (c.ot || 0) + dt * 2.2);
      const e = 1 - Math.pow(1 - c.ot, 3);
      c.lid.rotation[c.openAxis] = c.openTo * e;
      continue;
    }
    if (!p.dead && Math.hypot(p.pos.x - c.x, p.pos.z - c.z) < 1.25) {
      c.open = true; G.run.chests = (G.run.chests || 0) + 1; sfx('chest'); rlSource('chest'); rlCount('chests opened');
      chestLoot(c.x, c.z);
      spawnParticles(c.x, 0.7, c.z, 24, [0xffd860, 0xffffff], { speed: 3, up: 5, life: 0.8 });
    }
  }
}

// ================================================================ doors
export function updateDoors(dt) {
  const p = G.player, map = G.map;
  const near = G.doors.some((d) => Math.hypot(p.pos.x - d.x, p.pos.z - d.z) < 1.9);
  // the Archon's gate, the point of no return (ADR 0133): kept before the key turns, each time the hero comes to stand there
  if (map.isBoss) {
    const at = near && !p.dead && (G.keyHeld || map.doorsOpen) && !!G.boss && !G.boss.dead && !G.boss.active && roomAt(p.pos.x, p.pos.z) !== G.boss.room;
    if (at && !G.atGate) bossHooks.gate?.();
    G.atGate = at;
  }
  if (!map.doorsOpen && G.doors.length) {
    if (near) {
      if (G.keyHeld) {
        map.doorsOpen = true; G.keyHeld = false; sfx('door'); toast('The gate opens…', 'gold');
        G.shake = 0.3;
      } else if (!G._doorHintT || G.time - G._doorHintT > 4) { G._doorHintT = G.time; toast('Sealed. An Uber Elite carries the key somewhere on this floor.'); }
    }
  }
  for (const d of G.doors) {
    if (map.doorsOpen && d.open < 1) {
      d.open = Math.min(1, d.open + dt * 0.8);
      d.group.position.y = -d.open * 1.6;
      if (Math.random() < 0.5) spawnParticles(d.x, 0.1, d.z, 1, 0x9a8a70, { speed: 1.5, up: 1, life: 0.5 });
    }
  }
}

// ================================================================ boss
// The Fallen Archon, the end boss in heaven (horror concept: https://claude.ai/artifact/WquQoMoQnf6TZLbGX7czSM).
//   Form 1, the Archon, in three phases by life:
//     1 The Serene Mask   tear rings, the halo's spiral, feather rain, a gliding charge
//     2 The Choir Within  (65 %) the mask cracks, every wing eye opens, the ribs open: the Hymn (cone),
//                         Offering (summons), light lances, and the Gaze: a Judgement meter fills while
//                         it can see you; pillars break its line of sight
//     3 (30 %)            the choir screams: faster, and the cross of judgement
//   Form 2, Seraphfall: at 0 life its wings tear off and it falls. Fresh life, it crawls on four limbs in a
//   sanctum gone dark but for a few pools of light, lunges, vanishes into the dark, and the halo's fingers
//   lie on the floor as grasping hands. In death the mask reforms and it says: "Thank you."
//   Both changes are staged in archonscenes.js (ADR 0123).
export const BOSS = {
  hp: 3900,            // form 1 life (times the tier's bossHp, also ARCHON_TUNE); was 2600 before the threat shift
  dmg: 1.18,           // all Archon damage; follows depth 8's foes (enemyDmgMul at threat 10 vs 8)
  unboundHp: 1.2,      // form 2 life as a fraction of form 1 (0.6 before its three acts, ADR 0122)
  unboundDmg: 0.9,     // form 2 damage, as the fight takes longer
  gazeFill: 0.2, gazeDrain: 0.45, gazeDmg: 46, // the Gaze (phase 2+ of form 1)
  hands: 8, handRoot: 0.9, handCd: 4,          // grasping hands (form 2)
  pools: 4, poolR: 3.0,                        // pools of light in the dark (form 2)
};
const bd = (x) => x * BOSS.dmg * archonTune(RUN.tier, 'dmg') * RUN.diff.dmg * (G.boss?.thorough ? THOROUGH.bossDmg : 1) * (G.boss?.form === 2 ? BOSS.unboundDmg : 1);

export function spawnBoss(room) {
  warmArchonFx(G.levelGroup); warmPyro(G.levelGroup);
  const model = makeArchonModel();
  const hp = Math.round(BOSS.hp * archonTune(RUN.tier, 'hp') * RUN.diff.bossHp);
  const b = {
    isBoss: true, name: 'The Fallen Archon', type: 'boss', def: { resPhys: 0, myth: 1 },
    pos: new THREE.Vector3(room.cx - 0.5, 0, room.cy - 0.5), r: 1.0, hp, maxHp: hp, form: 1,
    room: room.id, arena: room, active: false, dead: false, deathT: 0, face: 0, model, flash: 0, kbx: 0, kbz: 0,
    ai: { t: 2.2, phase: 1, pat: null, pt: 0, n: 0, spin: 0, last: '' }, contactCd: 0, bob: 0, fx: [],
  };
  b.onLethal = () => {
    if (b.form !== 1) return lethalAct(b);
    b.hp = 1; beginSeraphfall(b); return true;
  };
  G.gaze = 0;
  model.group.position.copy(b.pos);
  model.group.scale.setScalar(1.4);
  G.levelGroup.add(model.group);
  G.enemies.push(b);
  room.enemies.push(b);
  G.boss = b;
  return b;
}

// form 1 fires black tears, form 2 bleeds red
function bossShot(b, a, speed = 7, dmg = 18, r = 0.28) {
  const f2 = b.form === 2;
  const pr = spawnProj({ kind: 'orb', tear: true, owner: 'e', x: b.pos.x + Math.sin(a) * 1.2, z: b.pos.z + Math.cos(a) * 1.2, a, speed, dmg: bd(dmg), life: 4, r, color: b.act === 3 ? PALE : f2 ? 0xff2a3a : 0x8a3ab0, core: f2 ? 0x2a0006 : 0x050008, by: foeSrc(b, f2 ? 'Blood tear' : 'Black tear') });
  pr.mesh.remove(pr.mesh.children[1]); pr.mesh.add(tearFlame(bossPal(b), r)); // the dark bead keeps its size, a torn flame trails behind it
}
const bossPal = (b) => (b.act === 3 ? PAL.pale : b.form === 2 ? PAL.blood : PAL.choir);
const bossColor = (b) => (b.act === 3 ? PALE : b.form === 2 ? 0xff2a3a : 0xd040ff);

// short-lived boss props (stuck feathers, torn wings): removed after `life` seconds
function bossFx(b, mesh, life, upd) { G.levelGroup.add(mesh); b.fx.push({ mesh, t: 0, life, upd }); }
function updateBossFx(b, dt) {
  for (let i = b.fx.length - 1; i >= 0; i--) {
    const f = b.fx[i]; f.t += dt;
    if (f.upd) f.upd(f, dt);
    if (f.t >= f.life) { G.levelGroup.remove(f.mesh); b.fx.splice(i, 1); }
  }
}
function featherMesh() {
  const g = new THREE.Group();
  g.add(part(GEO.box, toonC(0xd6d0c6), 0.08, 0.06, 1.1, 0, 0, 0));
  g.add(part(GEO.box, toonC(0x3a2a2c), 0.09, 0.07, 0.3, 0, 0, -0.45, false));
  return g;
}

// a telegraphed line strike; hits if the player stands inside the line when it fires
function lineStrike(b, x, z, angle, len, width, dur, dmg) {
  const color = bossColor(b);
  addTelegraph({
    shape: 'line', x, z, angle, len, width, dur, color,
    onFire: () => {
      const p = G.player, dx = p.pos.x - x, dz = p.pos.z - z;
      const along = dx * Math.sin(angle) + dz * Math.cos(angle), side = Math.abs(dx * Math.cos(angle) - dz * Math.sin(angle));
      beam(x, z, angle, len, width, bossPal(b));
      sfx('slam'); G.shake = Math.max(G.shake, 0.2);
      if (along > -0.4 && along < len + 0.4 && side < width / 2 + p.r * 0.5) damagePlayer(bd(dmg), p.pos.x - Math.cos(angle), p.pos.z + Math.sin(angle), foeSrc(b, 'Lance of light'), { ranged: true, at: { x, z } });
    },
  });
}

const HYMN_VOL = 0.45; // the choir in his chest sings under the song, not over it (Chris: too loud)
// ---------------------------------------------------------------- phase 2: the mask cracks
const _mask = new THREE.Vector3();
function choirReveal(b) {
  const m = b.model;
  duckMusic(1.8); sfx('porcelain');
  m.crack = 1; m.stage = 1;
  pulseVignette(0.9, 1.6);
  setTimeout(() => sfx('heartbeat'), 500);
  m.head.getWorldPosition(_mask);
  spawnParticles(_mask.x, _mask.y, _mask.z, 16, [0xf4f0e8, 0xffffff, 0xd8d0c4], { tex: 'shard', speed: 3.4, up: 2, life: 1.3, size: 0.08 });
  spawnParticles(_mask.x, _mask.y, _mask.z, 1, 0xe2b0ff, { tex: 'flare', speed: 0, up: 0, life: 0.5, size: 1.6, spread: 0 });
  toast('The mask cracks. Every eye opens.', 'boss');
}

// ---------------------------------------------------------------- the Gaze
function updateGaze(b, dt) {
  const p = G.player;
  if (b.form !== 1 || b.ai.phase < 2 || p.dead) { G.gaze = Math.max(0, (G.gaze || 0) - dt * BOSS.gazeDrain * 2); return; }
  const seen = lineClear(b.pos.x, b.pos.z, p.pos.x, p.pos.z);
  b.seen = seen;
  G.gaze = Math.max(0, Math.min(1, G.gaze + (seen ? BOSS.gazeFill * (b.ai.phase >= 3 ? 1.3 : 1) : -BOSS.gazeDrain) * dt));
  if (G.gaze >= 1) {
    G.gaze = 0; sfx('scream'); G.shake = 0.4;
    toast('JUDGEMENT', 'boss');
    addTelegraph({
      shape: 'circle', x: p.pos.x, z: p.pos.z, r: 2.4, dur: 0.85, color: 0xfff2c0,
      onFire: (t) => {
        pillar(t.x, t.z, 1.7, 13);
        spawnParticles(t.x, 0.3, t.z, 26, PAL.holy.spark, { tex: 'spark', speed: 7, up: 8, grav: 10, life: 0.8, size: 0.1, spread: 1.4 });
        spawnParticles(t.x, 0.3, t.z, 22, PAL.holy.spark, { tex: 'ember', speed: 1.6, up: 4, grav: -1, life: 1.6, size: 0.09, spread: 2.4 });
        sfx('slam'); G.shake = 0.5;
        if (Math.hypot(G.player.pos.x - t.x, G.player.pos.z - t.z) < 2.4 + G.player.r * 0.5) damagePlayer(bd(BOSS.gazeDmg), t.x, t.z, foeSrc(G.boss, 'Judgement'));
      },
    });
  }
}
// screen-edge darkness: the Gaze meter, plus short pulses for the big moments
let vigPulse = 0, vigPulseT = 0;
function pulseVignette(k, sec) { vigPulse = k; vigPulseT = sec; }
function updateVignette(dt) {
  vigPulseT -= dt; if (vigPulseT <= 0) vigPulse = Math.max(0, vigPulse - dt);
  const v = Math.max(vigPulse, (G.gaze || 0) * 0.8, G.boss?.form === 2 && !G.boss.dead ? 0.35 : 0);
  const el = typeof document !== 'undefined' && document.getElementById('vignette');
  if (el) el.style.opacity = v.toFixed(2);
}

// ---------------------------------------------------------------- form 2: Seraphfall
function beginSeraphfall(b) {
  const ai = b.ai;
  b.transT = 0; b.invuln = true; ai.pat = null; b.trans = { tore: false, fell: false };
  for (const t of G.telegraphs) t.dead = true;
  for (const pr of G.projs) if (pr.owner === 'e') pr.life = 0;
  // adds die silently (no XP pop-ups in the middle of the scene)
  for (const e of G.enemies) if (!e.dead && !e.isBoss) { e.dead = true; e.deathT = 0; if (e.telegraph) e.telegraph.dead = true; }
  G.gaze = 0;
  G.shake = 0.8; sfx('scream'); G.hitstop = 0.25;
  pulseVignette(1, 1.2);
  // three flames of heaven (archonscenes.js, ADR 0123): the lights go out behind the third
  startChange(b, { dark: () => goDark(b), hands: () => spawnHands(b), done: () => finishSeraphfall(b) });
}
const CHANGE_CLOCK = 4.2; // what the change took before it was staged, so times stay comparable
function finishSeraphfall(b) {
  if (G.trial?.t0 != null) G.trial.t0 += b.transT - CHANGE_CLOCK; // watched or skipped, a trial counts the change alike
  b.form = 2; b.invuln = false; b.transT = undefined;
  b.name = 'Seraphfall';
  b.maxHp = Math.round(b.maxHp * BOSS.unboundHp); b.hp = b.maxHp;
  b.ai.phase = 4; b.ai.t = 1.0; b.shield = 0; b.r = 1.1;
  b.flash = 0; b._fl = false;
  b.model.group.traverse((o) => { if (o.userData.mat) o.material = o.userData.mat; });
  sfx('crawl');
  toast('Seraphfall. It crawls.', 'boss');
  beginActs(b);
}

// the lights go out but for a few cold pools; the player's own light still carries
function goDark(b) {
  const r = b.arena, cx = r.cx - 0.5, cz = r.cy - 0.5;
  b.lightSave = { hemi: G.hemi.intensity, sun: G.sun.intensity };
  b.dark = 0; b.pools = [];
  const spots = [[-0.28, -0.3], [0.3, -0.25], [-0.25, 0.3], [0.28, 0.28], [0, 0]].slice(0, BOSS.pools);
  for (const [fx, fz] of spots) {
    const x = cx + fx * r.w, z = cz + fz * r.h;
    const light = new THREE.PointLight(0xbcd4ff, 0, 7, 1.4); light.position.set(x, 3.2, z);
    const disc = lightPool(BOSS.poolR); disc.position.set(x, 0.05, z);
    G.levelGroup.add(light, disc);
    b.pools.push({ x, z, light, disc });
  }
}
function updateDark(b, dt) {
  if (!b.pools) return;
  const target = b.dead ? Math.max(0, 1 - Math.max(0, b.deathT - DEATH.light[0]) / 1.6) : 1;
  b.dark += (target - b.dark) * Math.min(1, dt * (b.dead ? 2 : 1.2));
  const k = b.dark, s = b.lightSave;
  updateEyes(b, dt);
  G.hemi.intensity = s.hemi * (1 - 0.85 * k);
  G.sun.intensity = s.sun * (1 - 0.9 * k);
  G._bossDark = k; // main.js darkens the heaven sky by this
  for (const pl of b.pools) {
    pl.k = (pl.k ?? 1) + ((pl.out ? 0 : 1) - (pl.k ?? 1)) * Math.min(1, dt * 5); // a dying pool (seraphfall.js)
    pl.light.intensity = 26 * k * pl.k * poolGlow(b, pl) * (0.9 + Math.sin(b.bob * 7 + pl.x) * 0.1);
    pl.disc.material.opacity = 0.34 * k * pl.k * poolGlow(b, pl);
  }
}
const inLight = (b, x, z) => b.pools && b.pools.some((pl) => !pl.out && Math.hypot(x - pl.x, z - pl.z) < BOSS.poolR);

// grasping hands: the halo's fingers scattered on the floor; touch one and it holds your ankle
function handMesh() {
  const g = new THREE.Group(), model = getModel('prop_hand', 0.95);
  if (model) { g.add(model); g.userData.hand = model; return g; }
  const skin = toonC(0x8f8a86);
  g.add(part(GEO.sphereLo, skin, 0.22, 0.08, 0.26, 0, 0.05, 0));
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group(); f.position.set((i - 1.5) * 0.1, 0.05, 0.2); f.rotation.x = -0.4; g.add(f);
    f.add(part(GEO.cyl, skin, 0.035, 0.42, 0.035, 0, 0.21, 0, false));
  }
  return g;
}
function spawnHands(b) {
  const r = b.arena; b.hands = [];
  for (let t = 0; t < 60 && b.hands.length < BOSS.hands; t++) {
    const x = rand(r.x + 1.5, r.x + r.w - 2.5), z = rand(r.y + 1.5, r.y + r.h - 2.5);
    if (!freeAt(x, z, 0.5) || Math.hypot(x - G.player.pos.x, z - G.player.pos.z) < 2.5) continue;
    if (b.hands.some((h) => Math.hypot(h.x - x, h.z - z) < 2)) continue;
    const m = handMesh(); m.position.set(x, 0, z); m.rotation.y = rand(0, Math.PI * 2);
    G.levelGroup.add(m);
    b.hands.push({ x, z, m, cd: 0, grip: 0 });
  }
}
function updateHands(b, dt) {
  if (!b.hands) return;
  const p = G.player;
  for (const h of b.hands) {
    h.cd -= dt; h.grip = Math.max(0, h.grip - dt);
    const hand = h.m.userData.hand; // it gropes about, and closes over the ankle
    if (hand) { const k = h.grip > 0 ? 1 : 0; hand.rotation.x = Math.sin(b.bob * 2.3 + h.x) * 0.07 * (1 - k); hand.rotation.z = Math.cos(b.bob * 1.9 + h.z) * 0.07 * (1 - k) - 0.12 * k; hand.scale.y = 0.95 * (1 + 0.2 * k); }
    else h.m.children.slice(1).forEach((f, i) => { f.rotation.x = h.grip > 0 ? -1.6 : -0.4 + Math.sin(b.bob * 4 + i + h.x) * 0.25; });
    if (b.dead) { h.m.scale.setScalar(Math.max(0.01, 1 - b.deathT)); continue; }
    if (h.cd <= 0 && p.dodgeT <= 0 && !p.dead && Math.hypot(p.pos.x - h.x, p.pos.z - h.z) < 0.75) {
      h.cd = BOSS.handCd; h.grip = BOSS.handRoot; p.rootT = BOSS.handRoot;
      sfx('crawl'); damagePlayer(bd(8), undefined, undefined, foeSrc(b, 'Grasping hand'));
      toast('A hand grips your ankle! Dodge to break free.', 'warn');
    }
  }
}

// ---------------------------------------------------------------- the thorough hero's reward
// One extra relic: a main-hand weapon of the hero's own kind with a top roll, at the item level that
// depth THOROUGH.relicDepth of the next tier would drop.
function dropRelic(b) {
  const p = G.player;
  const il = relicLevel();
  const kind = p.eq.main?.kind || SLOT_KINDS.main[p.path][0];
  const it = makeWeapon(kind, il, { roll: 1.22, name: `Seraphfall ${WEAPONS[kind].nouns[0]}` });
  it.relic = true;
  spawnPickup('item', b.pos.x, b.pos.z + 1.2, it);
  flashRing(b.pos.x, b.pos.z + 1.2, 2.4, 0xffd860, 0.8);
  toast(`The Archon leaves a relic behind: ${it.name} (item level ${il})`, 'gold');
}

// What lies in the sanctum after his end comes to the hero by itself (Chris, 2026-12-28, ADR 0150), as long as the hero goes
// on to another difficulty; the companion empties a full bag first. `now`: the win is here, take the rest at once.
export function claimSpoils(now = false) {
  if (!G.boss?.dead || !DIFFICULTIES[RUN.tier + 1]) return;
  const p = G.player, l = G.pickups.filter((pk) => pk.kind === 'item' && !pk.discarded && roomAt(pk.x, pk.z) === G.boss.room);
  l.sort((a, b) => !!b.item.relic - !!a.item.relic || (b.fx?.grade ?? 0) - (a.fx?.grade ?? 0));
  const gear = l.filter((pk) => pk.item.kind !== 'gem').length;
  if (gear && gearCount(p.bag) + gear > PLAYER.bagSize) makeRoom(gear);
  for (const pk of l) {
    pk.called = true;
    if (now && (pk.item.kind === 'gem' || pk.item.relic || gearCount(p.bag) < PLAYER.bagSize)) collectPickup(pk, true);
  }
}

// The Apotheosis: after a win on the last tier that earned the secret ending, the hero rises in a pillar of light,
// crowned with a halo and wings of their own.
function updateApotheosis(b, dt) {
  const p = G.player, t = b.deathT - (ARCHON_FADE.apotheosis + 0.6); // after the whisper and the gold dissolve
  if (t < 0) return;
  const m = p.model;
  if (!b.apo) {
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.6, 40, 24, 1, true), basicC(0xfff2a0, 0, true));
    pillar.position.set(p.pos.x, 20, p.pos.z); pillar.renderOrder = 5;
    G.levelGroup.add(pillar);
    const halo = new THREE.Mesh(GEO.torus, basicC(0xffe9a0, 0.95, true));
    halo.rotation.x = Math.PI / 2; halo.position.y = 2.05; halo.scale.setScalar(0.001); m.body.add(halo);
    const wings = new THREE.Group(); wings.position.set(0, 1.3, -0.25); m.body.add(wings);
    for (const side of [-1, 1]) for (let i = 0; i < 5; i++) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(0.28, 1.1 - i * 0.12), basicC(i % 2 ? 0xfff2c0 : 0xffffff, 0.92, true));
      f.material.side = THREE.DoubleSide;
      f.position.set(side * (0.35 + i * 0.22), 0.25 - i * 0.05, 0); f.rotation.z = side * (0.5 + i * 0.28);
      wings.add(f);
    }
    wings.scale.setScalar(0.001);
    b.apo = { pillar, halo, wings };
    p.rootT = 99;
    sfx('cleanse'); setTimeout(() => sfx('victory'), 1200);
    G.shake = 0.5;
    setTimeout(() => showBanner('Apotheosis', 'You left no one behind. Heaven has run out of names for what you are.'), 600);
  }
  const k = Math.min(1, t / 2.5), { pillar, halo, wings } = b.apo;
  pillar.material.opacity = Math.min(0.32, t * 0.25) * (0.85 + Math.sin(t * 6) * 0.15);
  pillar.scale.x = pillar.scale.z = 0.6 + k * 0.6;
  halo.scale.setScalar(0.32 * k); halo.rotation.z += dt * 1.5;
  wings.scale.setScalar(k); wings.rotation.x = Math.sin(t * 2) * 0.12;
  m.body.position.y = k * 1.4 + Math.sin(t * 2) * 0.08;
  m.body.rotation.y += dt * 0.6 * (1 - k * 0.7);
  if (Math.random() < 0.8) spawnParticles(p.pos.x + rand(-1.2, 1.2), rand(0, 1), p.pos.z + rand(-1.2, 1.2), 2, [0xffffff, 0xfff2a0, 0xffd860], { speed: 1, up: 7, life: 1.6, grav: 1 });
}

// Seraphfall skitters around the hero
function crawl(b, dt) {
  const p = G.player, toP = toHero(b), want = 4.5, sa = b.bob * 0.9;
  const tx = p.pos.x - Math.sin(toP + Math.sin(sa) * 1.2) * want, tz = p.pos.z - Math.cos(toP + Math.sin(sa) * 1.2) * want;
  const ex = tx - b.pos.x, ez = tz - b.pos.z, el = Math.hypot(ex, ez) || 1;
  if (el > 0.4) moveCircle(b, ex / el * 4.2 * dt, ez / el * 4.2 * dt);
  if (Math.random() < dt * 0.8) sfx('crawl');
  b.face = b.face + angDiff(toP, b.face) * Math.min(1, dt * 6);
}
const toHero = (b) => dirAngle(G.player.pos.x - b.pos.x, G.player.pos.z - b.pos.z);
// what the acts of Seraphfall need from here
const actKit = {
  bd, crawl, toHero, angDiff: (a, c) => angDiff(a, c), shot: (...a) => bossShot(...a), line: (...a) => lineStrike(...a),
  feather(b, x, z) { const f = featherMesh(); f.position.set(x, 0.55, z); f.rotation.set(-1.1, rand(0, 6.28), 0); bossFx(b, f, 1.2, (fx) => { fx.mesh.position.y = 0.55 - Math.max(0, fx.t - 0.9) * 2; }); },
};

function cleanupBossScene(b) {
  if (b.hands) for (const h of b.hands) G.levelGroup.remove(h.m);
  if (b.pools) for (const pl of b.pools) G.levelGroup.remove(pl.light, pl.disc);
  if (b.lightSave) { G.hemi.intensity = b.lightSave.hemi; G.sun.intensity = b.lightSave.sun; }
  G._bossDark = 0; clearActs(b);
  b.hands = null; b.pools = null;
}

export const bossHooks = { opening: null, gate: null }; // main.js puts the staged opening and the checkpoint before the gate in; the Lab and tools go without

export function updateBoss(dt) {
  updateVignette(dt);
  const b = G.boss; if (!b) return;
  const p = G.player, m = b.model, ai = b.ai;
  b.bob += dt; b.flash -= dt;
  updateBossFx(b, dt); updateArchonFx(dt);
  updateStage(b, dt, { mended: !!b.risen, pulse: b.sing?.pulse || 0 }); // fire in the bowls and around the hall (pyro.js, ADR 0124)
  updateDark(b, dt);
  updateHands(b, dt);
  if (b.dead) {
    // he stands there once more, the mask mends, he thanks you and dissolves into gold (archonscenes.js, ADR 0123)
    if (!b.mended) {
      b.mended = true;
      // the secret ending on the last tier: a different whisper, and the Apotheosis
      b.apotheosis = b.secret && !DIFFICULTIES[RUN.tier + 1];
      const last = archonLastWordsVoice(DIFFICULTIES[RUN.tier]?.id);
      b.fade = b.apotheosis ? ARCHON_FADE.apotheosis : ARCHON_FADE.normal; // Judgement: he holds until the whisper ends
      // a hero who earned the secret ending hears one more line once the thanks has faded
      startDeath(b, { voice: b.apotheosis ? last : 'thanks', whisper: b.secret && !b.apotheosis ? last : null, fade: b.fade, win: archonWinAt(b) });
    }
    b.deathT += dt;
    animateArchon(m, dt, b.bob, p.pos, b);
    deathTick(b, dt);
    if (b.deathT > b.fade + 0.4 && b.thorough && !b.relic) { b.relic = true; dropRelic(b); }
    if (b.deathT > b.fade + 1.8 && !b.claimed) { b.claimed = true; claimSpoils(); } // the relic has landed
    if (b.apotheosis) updateApotheosis(b, dt);
    if (b.deathT > b.fade + 0.5 && b.pools) cleanupBossScene(b);
    return;
  }
  // activation
  if (!b.active) {
    // the depth was built before the Archon's models had loaded (a quick descent, a resumed save):
    // swap the stand-in for the rigged model while the fight hasn't begun
    if (!m.rigged && archonRigReady()) {
      const nm = makeArchonModel();
      nm.group.position.copy(m.group.position); nm.group.scale.copy(m.group.scale); nm.group.rotation.copy(m.group.rotation);
      G.levelGroup.remove(m.group); G.levelGroup.add(nm.group); b.model = nm;
      return;
    }
    if (roomAt(p.pos.x, p.pos.z) === b.room) {
      // the staged opening comes first and hands back here when it is over (opening.js, ADR 0120)
      if (!b.opened && !b.skipForm) { b.opened = true; if (bossHooks.opening?.(b)) return; }
      b.active = true; G.bossActive = true; G.shake = 0.4; ai.t = 2.6;
      endOmens(); // his fight is fought without omens (ADR 0114)
      setTrack('boss');
      // a thorough hero (every named elite slain) meets a stronger Archon, and is paid for it
      b.thorough = isThorough(); b.secret = earnedSecretEnding();
      if (b.thorough) { b.hp = b.maxHp = Math.round(b.maxHp * THOROUGH.bossHp); }
      if (b.skipForm) { beginSeraphfall(b); return; } // the boss test (bosstest.js) starts at the fall, as form 1 would have ended
      showBanner('The Fallen Archon', b.thorough && !b.secret
        ? 'It watched you hunt them down. But something old still breathes above, and it knows.'
        : b.thorough ? 'It watched you hunt down every one of them. It has been waiting for someone like you.'
        : 'He was the most beautiful thing in heaven. Hell did not kill him. It moved in.');
    }
    m.body.position.y = 0.3 + Math.sin(b.bob * 1.5) * 0.15;
    animateArchon(m, dt, b.bob, p.pos, b);
    return;
  }
  animateArchon(m, dt, b.bob, p.pos, b);
  // the Seraphfall
  if (b.transT !== undefined) { b.transT += dt; changeTick(b, dt); return; }
  updateGaze(b, dt);
  const frac = b.hp / b.maxHp;
  if (b.form === 1) {
    const newPhase = frac < 0.3 ? 3 : frac < 0.65 ? 2 : 1;
    if (newPhase > ai.phase) {
      ai.phase = newPhase; ai.pat = null; ai.t = 1.8; b.shield = 1.8; G.shake = 0.5;
      if (newPhase === 2) choirReveal(b);
      else { sfx('scream'); toast('The choir within begins to scream.', 'boss'); pulseVignette(0.7, 0.8); }
      burnRing(b.pos.x, b.pos.z, 8, PAL.choir, 1);
      spawnParticles(b.pos.x, 2.6, b.pos.z, 26, [0xf4eee2, 0xd6d0c6], { tex: 'mote', speed: 4.5, up: 2.5, grav: 1.4, drag: 1.4, life: 2.2, size: 0.13, spread: 1.6 });
      for (let i = 0; i < 24; i++) bossShot(b, i / 24 * Math.PI * 2, 6);
    }
  }
  if (b.shield > 0) b.shield -= dt; else b.shield = 0;
  const dx = p.pos.x - b.pos.x, dz = p.pos.z - b.pos.z, d = Math.hypot(dx, dz) || 0.001, toP = dirAngle(dx, dz);
  const spd = b.form === 2 ? 1.4 + (1 - frac) * 0.4 : 1 + (ai.phase - 1) * 0.25;
  const ph = Math.min(3, ai.phase);

  // contact damage (not while it hides in the dark)
  b.contactCd -= dt;
  if (!b.hidden && d < b.r + p.r + 0.2 && b.contactCd <= 0) { if (damagePlayer(bd(22), b.pos.x, b.pos.z, foeSrc(b, 'Touch'))) b.contactCd = 0.8; }

  if (b.form === 2 && updateActs(b, dt, actKit)) { /* a change of act, or act 3: seraphfall.js leads */ } else if (!ai.pat) {
    // form 1 glides at a distance; Seraphfall skitters around you
    if (b.form === 2) {
      crawl(b, dt);
    } else if (d > 7) moveCircle(b, dx / d * 1.6 * dt, dz / d * 1.6 * dt);
    else if (d < 3.5) moveCircle(b, -dx / d * 1.3 * dt, -dz / d * 1.3 * dt);
    if (b.form === 1) b.face = b.face + angDiff(toP, b.face) * Math.min(1, dt * 3);
    ai.t -= dt * spd;
    if (ai.t <= 0) {
      let opts;
      if (b.form === 2) {
        opts = ['lunge', 'lunge', 'dark', 'eclipse', 'cross', 'rain', 'spiral'];
        if (b.act === 2 && ai.last !== 'dark') opts.push('dark', 'dark', 'dark', 'dark'); // it hunts
      } else {
        opts = ['burst', 'rain', 'charge', 'spiral'];
        if (ai.phase >= 2) opts.push('summon', 'hymn', 'hymn', 'lances');
        if (ai.phase >= 3) opts.push('cross', 'lances');
      }
      let pat; do { pat = pick(opts); } while (pat === ai.last && opts.length > 1);
      if (pat === 'summon' && G.enemies.filter((e) => !e.dead && !e.isBoss).length > 4) pat = 'burst';
      ai.pat = pat; ai.last = pat; ai.pt = 0; ai.n = 0; ai.spin = toP;
    }
  } else {
    ai.pt += dt * spd;
    const P = ai.pat;
    if (P === 'burst') {
      // Benediction: rings of black tears (in Seraphfall one weak, last ring)
      const waves = b.form === 2 ? 1 : ph === 3 ? 4 : 3;
      if (ai.pt > ai.n * 0.55 && ai.n < waves) {
        const N = b.form === 2 ? 12 : 14 + ph * 2, off = ai.n * 0.5 * (Math.PI * 2 / N);
        for (let i = 0; i < N; i++) bossShot(b, off + i / N * Math.PI * 2, b.form === 2 ? 4.5 : 6.5);
        ai.n++; sfx('bossShot'); m.body.position.y += 0.3; muzzle(b.pos.x, b.pos.z, b.form === 2 ? 1.2 : 2.6, bossPal(b));
      }
      if (ai.pt > waves * 0.55 + 0.4) endPattern(b);
    } else if (P === 'spiral') {
      const dur = 3.2;
      while (ai.n * 0.09 < ai.pt && ai.pt < dur) {
        ai.spin += 0.32;
        const arms = b.form === 2 ? 4 : ph >= 2 ? 3 : 2;
        for (let k = 0; k < arms; k++) bossShot(b, ai.spin * (b.form === 2 && k % 2 ? -1 : 1) + k * Math.PI * 2 / arms, 5.8, 16, 0.24);
        ai.n++; if (ai.n % 3 === 0) sfx('bossShot');
        if (ai.n % 6 === 1) muzzle(b.pos.x, b.pos.z, b.form === 2 ? 1.2 : 3, bossPal(b), 1.6);
      }
      if (ai.pt > dur + 0.3) endPattern(b);
    } else if (P === 'rain') {
      // Feather Rain: the marks are the shadows of falling blade feathers
      if (ai.n === 0) {
        ai.n = 1;
        const count = 4 + ph * 2 + (b.form === 2 ? 1 : 0);
        for (let i = 0; i < count; i++) {
          const tx = i === 0 ? p.pos.x : p.pos.x + rand(-5, 5), tz = i === 0 ? p.pos.z : p.pos.z + rand(-5, 5);
          if (!walkable(tx, tz)) continue;
          // the feather itself drops in the last third of a second, strikes as the mark fills, and stays stuck for a moment
          const f = featherMesh(), hits = 1.1 + i * 0.08; f.rotation.set(-1.1, rand(0, 6.28), 0); f.visible = false;
          bossFx(b, f, hits + 1.2, (fx) => { const k = (fx.t - hits) / 0.32, q = fx.mesh; q.visible = k > -1; q.position.set(tx, k < 0 ? 0.55 - k * 13 : 0.55 - Math.max(0, fx.t - hits - 0.9) * 2, tz); if (k > -1 && k < 0 && Math.random() < 0.6) spawnParticles(tx, q.position.y + 0.6, tz, 1, bossPal(b).spark, { tex: 'ember', speed: 0.3, up: 0, grav: 0, life: 0.5, size: 0.08 }); });
          addTelegraph({
            shape: 'circle', x: tx, z: tz, r: 1.5, dur: hits, color: b.form === 2 ? 0xff2a3a : 0x2a1030,
            onFire: (t) => {
              featherHit(t.x, t.z, bossPal(b));
              sfx('slam'); G.shake = Math.max(G.shake, 0.2);
              if (Math.hypot(G.player.pos.x - t.x, G.player.pos.z - t.z) < 1.5 + G.player.r * 0.5) damagePlayer(bd(30), t.x, t.z, foeSrc(G.boss, 'Feather rain'));
            },
          });
        }
      }
      if (ai.pt > 1.9) endPattern(b);
    } else if (P === 'charge' || P === 'lunge') {
      // Approach glides; Seraphfall lunges with almost no warning
      const lunge = P === 'lunge', warn = lunge ? 0.5 : 0.95, speed = lunge ? 24 : 20;
      if (ai.n === 0) {
        ai.n = 1; ai.dir = toP; ai.len = Math.min(lunge ? 11 : 16, d + (lunge ? 2.5 : 4));
        addTelegraph({ shape: 'line', x: b.pos.x, z: b.pos.z, len: ai.len, width: lunge ? 1.8 : 2.2, angle: ai.dir, dur: warn, color: lunge ? 0xff2a3a : 0x2a1030 });
        b.face = ai.dir;
        if (lunge) sfx('crawl'); // no silence before the Approach: the song never breaks off (ADR 0128)
      }
      if (ai.pt > warn && ai.pt < warn + ai.len / speed) {
        moveCircle(b, Math.sin(ai.dir) * speed * dt, Math.cos(ai.dir) * speed * dt);
        wake(b.pos.x, b.pos.z, lunge ? 0.7 : 1.8, bossPal(b), ai.dir);
        if (Math.hypot(p.pos.x - b.pos.x, p.pos.z - b.pos.z) < 1.6 && b.contactCd <= 0) { if (damagePlayer(bd(lunge ? 32 : 38), b.pos.x, b.pos.z, foeSrc(b, lunge ? 'Lunge' : 'Charge'))) b.contactCd = 0.8; }
        if (ai.n === 1) { ai.n = 2; sfx('dodge'); burnRing(b.pos.x, b.pos.z, 2.6, bossPal(b), 0.5); }
      }
      if (ai.pt > warn + ai.len / speed + (lunge ? 0.15 : 0.3)) {
        if (!lunge && ph >= 2) for (let i = 0; i < 12; i++) bossShot(b, i / 12 * Math.PI * 2, 5.5);
        if (lunge && ai.lunges === undefined) ai.lunges = randi(1, 2); // chain a few lunges
        if (lunge && ai.lunges > 0) { ai.lunges--; ai.n = 0; ai.pt = 0; } else { ai.lunges = undefined; endPattern(b); }
      }
    } else if (P === 'summon') {
      // Offering: it reaches into its own chest and pulls out crawling cherubs
      if (ai.n === 0) {
        ai.n = 1; sfx('scream');
        for (let i = 0; i < 3; i++) {
          const a = b.face + rand(-0.8, 0.8), x = b.pos.x + Math.sin(a) * 1.8, z = b.pos.z + Math.cos(a) * 1.8;
          if (!freeAt(x, z, 0.4)) continue;
          const e = spawnEnemy(i === 0 ? 'warrior' : 'swarmer', x, z, null, 'heaven', G.level);
          e.active = true; e.room = b.room; e.xpMul = 0.3; e.summoned = true;
          rupture(x, z, 1.5, PAL.choir);
          spawnParticles(x, 1.4, z, 14, [0x5a0c14, 0x8a1a20], { tex: 'drop', speed: 2, up: 2.4, life: 0.8, size: 0.09 });
        }
      }
      if (ai.pt > 1.0) endPattern(b);
    } else if (P === 'hymn') {
      // The Hymn: the choir inhales, then a cone of sound from the chest
      if (ai.n === 0) {
        ai.n = 1; ai.dir = toP; b.face = toP;
        sfx('choirInhale', HYMN_VOL);
        addTelegraph({
          shape: 'cone', x: b.pos.x, z: b.pos.z, r: 10, half: 0.5, angle: ai.dir, dur: 1.0, color: 0xe8dcff,
          onFire: (t) => {
            sfx('scream', HYMN_VOL); G.shake = 0.5; pulseVignette(0.5, 0.2);
            songCone(t.x, t.z, t.r, t.half, t.angle);
            const pp = G.player.pos, ddx = pp.x - t.x, ddz = pp.z - t.z;
            if (Math.hypot(ddx, ddz) < t.r && Math.abs(angDiff(dirAngle(ddx, ddz), t.angle)) < t.half + 0.05) damagePlayer(bd(36), t.x, t.z, foeSrc(G.boss, 'The Hymn'), { ranged: true });
          },
        });
      }
      // the breath drawn in: motes from the whole cone run to the open chest
      if (ai.pt < 0.8 && Math.random() < dt * 60) { const a = ai.dir + rand(-0.5, 0.5), r = rand(3, 8); spawnParticles(b.pos.x + Math.sin(a) * r, rand(0.3, 1.6), b.pos.z + Math.cos(a) * r, 1, PAL.choir.spark, { tex: 'mote', speed: r * 1.5, dir: -Math.PI / 2 - a, cone: 0.05, up: 0.9, grav: 0, life: 0.6, size: 0.08 }); }
      if (ai.pt > 1.5) endPattern(b);
    } else if (P === 'lances') {
      if (ai.n === 0) {
        ai.n = 1; sfx('bossShot');
        const n = 3 + (ph >= 3 ? 1 : 0), spread = 0.32;
        for (let i = 0; i < n; i++) {
          const a = toP + (i - (n - 1) / 2) * spread;
          lineStrike(b, b.pos.x + Math.sin(a) * 1.1, b.pos.z + Math.cos(a) * 1.1, a, 16, 1.1, 0.9 + Math.abs(i - (n - 1) / 2) * 0.12, 26);
        }
      }
      if (ai.pt > 1.5) endPattern(b);
    } else if (P === 'cross') {
      const fire = (rot) => {
        for (let k = 0; k < 2; k++) {
          const a = rot + k * Math.PI / 2;
          lineStrike(b, p.pos.x - Math.sin(a) * 11, p.pos.z - Math.cos(a) * 11, a, 22, 1.5, 1.05, 30);
        }
      };
      if (ai.n === 0) { ai.n = 1; ai.rot = rand(0, Math.PI / 2); fire(ai.rot); }
      if (ai.n === 1 && b.form === 2 && ai.pt > 0.8) { ai.n = 2; fire(ai.rot + Math.PI / 4); }
      if (ai.pt > (b.form === 2 ? 2.2 : 1.6)) endPattern(b);
    } else if (P === 'eclipse') {
      if (ai.n === 0) { b.shield = 0.8; ai.gap = toP + Math.PI; }
      const waves = 4;
      if (ai.pt > 0.5 + ai.n * 0.65 && ai.n < waves) {
        ai.gap += rand(-0.9, 0.9);
        const N = 28;
        for (let i = 0; i < N; i++) {
          const a = i / N * Math.PI * 2;
          if (Math.abs(angDiff(a, ai.gap)) < 0.45) continue;
          bossShot(b, a, 5, 20, 0.3);
        }
        ai.n++; sfx('bossShot'); muzzle(b.pos.x, b.pos.z, 1.2, PAL.blood, 3);
      }
      if (ai.pt > 0.5 + waves * 0.65 + 0.5) endPattern(b);
    } else if (P === 'dark') {
      // Into the Dark: it slips out of the light and comes for you unseen; only the clicking gives it away
      if (ai.n === 0) { ai.n = 1; b.hidden = true; sfx('crawl'); }
      if (ai.n === 1) {
        const sp = 5.5;
        if (d > 1.8) moveCircle(b, dx / d * sp * dt, dz / d * sp * dt);
        if (Math.random() < dt * 3) sfx('crawl');
        if (Math.random() < dt * 7) spawnParticles(b.pos.x + rand(-0.6, 0.6), 0.15, b.pos.z + rand(-0.6, 0.6), 1, [0x0c0408, 0x2a0810], { tex: 'smoke', speed: 0.4, up: 0.4, life: 1.1, size: 0.5, alpha: 0.6 });
        if ((ai.pt > 2.4 && d < 3) || ai.pt > 4) {
          ai.n = 2; ai.pt2 = ai.pt; b.hidden = false;
          sfx('scream'); G.shake = 0.5;
          const [sx, sz] = ahead(b, 0.45); // act 2: where the hero is running to
          addTelegraph({ shape: 'circle', x: sx, z: sz, r: 1.7, dur: 0.45, color: 0xff2a3a, onFire: (t) => {
            rupture(t.x, t.z, 2.2, bossPal(b)); sfx('slam');
            if (Math.hypot(G.player.pos.x - t.x, G.player.pos.z - t.z) < 1.7 + G.player.r * 0.5) damagePlayer(bd(34), t.x, t.z, foeSrc(G.boss, 'Strike from the dark'));
          } });
        }
      }
      if (ai.n === 2 && ai.pt > ai.pt2 + 0.7) {
        if (b.act === 2 && !ai.again) { ai.again = true; ai.n = 0; ai.pt = 0.8; } // act 2: back into the dark, a second strike
        else { ai.again = false; endPattern(b); }
      }
    }
  }
  // visuals
  m.group.position.set(b.pos.x, 0, b.pos.z);
  m.group.rotation.y = b.face;
  // in the dark it is invisible unless it stands in a pool of light
  m.group.visible = !(b.form === 2 && b.hidden && !inLight(b, b.pos.x, b.pos.z));
  if (b.form === 1) {
    m.body.position.y = 0.3 + Math.sin(b.bob * 1.5) * 0.15;
    if (!m.rigged) { // the rigged wings and halo move in animateArchon
      m.wings.rotation.x = Math.sin(b.bob * 3) * 0.12;
      m.wings.children.forEach((w, i) => { w.rotation.y = (i ? 1 : -1) * (0.35 + Math.sin(b.bob * 3) * 0.15); });
      m.halo.rotation.z += dt * (ai.phase >= 2 ? 2.6 : 1.2);
    }
  } else {
    m.body.position.y = m.rigged ? 0 : 0.5 + Math.abs(Math.sin(b.bob * 9)) * 0.08; // the crawl clips carry the body
  }
  const fl = b.flash > 0;
  if (fl !== b._fl) {
    b._fl = fl;
    m.group.traverse((o) => {
      if (!o.isMesh || !o.material || o.material.side === THREE.BackSide) return;
      if (fl) { o.userData.mat = o.userData.mat || o.material; o.material = basicC(0xffffff); }
      else if (o.userData.mat) o.material = o.userData.mat;
    });
  }
}
function endPattern(b) {
  b.ai.pat = null; b.hidden = false;
  b.ai.t = b.form === 2 ? 0.55 : b.ai.phase === 1 ? 1.5 : b.ai.phase === 2 ? 1.0 : 0.6;
}
