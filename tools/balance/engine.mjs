// Seraphfall balance engine: plays whole runs with the real game code (js/), minus rendering.
//
// What is real (imported from js/, unchanged): dungeon generation incl. side chambers and secret rooms,
// enemy rosters, named elites and affixes, patrols, omens, every number in data.js, player stats
// (computeStats), weapon and spell damage, damageEnemy / damagePlayer (armor, resistances, glass cannon),
// kills, XP and level-ups incl. the top-level gate, drops (rollDrop with bad-luck protection, rollLoot,
// elite loot, chests, secret rooms), upgrade comparison (compareItem) and the town's dust and gamble maths.
//
// What is modelled (no positions, no AI): who fights whom and when. A room is one encounter; enemies close
// in, attack on their real cooldowns and wind-ups, and each attack is dodged with a chance that depends on
// the player's skill (SKILLS below). The player attacks with the real attack rates of their path and picks
// the weakest engaged enemy. Area hits land on extra enemies with fixed odds (AREA below).
import * as THREE from 'three';
import { G } from '../../js/state.js';
import {
  DIFFICULTIES, RUN, PLAYER, ENEMIES, MAX_LEVEL, XP_TABLE, MAX_CHAR_LEVEL, TOWN, THOROUGH, LUCK,
  biomeFor, biomeTier, rand, randi, pick, dustValue, xpMul, rollGambleTier, makeGem, makeLegendaryGem, legendaryTierFor, gemScore, enemyDmgMul, slotOf, TRAP,
} from '../../js/data.js';
import { generate } from '../../js/dungeon.js';
import {
  createPlayer, computeStats, spawnEnemiesForLevel, spawnPatrols, spawnEnemy, damageEnemy, damagePlayer, rollInterrupt,
  weaponDamage, weaponSpeed, spellDamage, mainSwingTime, applyLevelChoice, BOSS,
} from '../../js/entities.js';
import { rollModifiers, populateModifiers, hasMod } from '../../js/modifiers.js';
import { isClassUpgrade } from '../../js/upgrades.js';
// tickLuck without its ground labels: the bad-luck clock runs on dungeon time only
const tickLuck = (dt) => { (G.run.luck ??= { dry: 0, forged: 0 }).dry += dt; };
import { compareItem } from '../../js/inventory.js';
import { hitCracksAt } from '../../js/branches.js';
import { PRESSURE, PATIENCE, pressureMove, volleyFor } from '../../js/pressure.js';

// ---------------------------------------------------------------- assumptions (all in one place)
// avoid: chance that one enemy attack of that kind misses (dodge roll, stepping out, a wall in between).
// aim: share of the player's projectiles that hit. kite: share of melee attacks a ranged hero denies by
// keeping distance. uptime: share of melee swings that connect (positioning, chasing). secretFind: chance a crumbling wall is found and broken. healAt: life share at which
// the heal is cast. block (Blade only): share of the melee blows that hit which meet a raised shield (ADR 0020);
// perfect: share of those that are perfect blocks (parries: nothing gets through). The parry's damage bonus is
// not modelled.
export const SKILLS = {
  novice:  { avoid: { melee: 0.15, slam: 0.35, ranged: 0.25, shade: 0.15, aura: 0.1, burst: 0.3, leap: 0.3 }, block: 0.1, perfect: 0.1, aim: 0.7, uptime: 0.65, kite: 0.1, orbDelay: 3, healAt: 0.35, secretFind: 0.25 },
  average: { avoid: { melee: 0.35, slam: 0.6, ranged: 0.5, shade: 0.35, aura: 0.3, burst: 0.5, leap: 0.5 }, block: 0.3, perfect: 0.25, aim: 0.85, uptime: 0.8, kite: 0.35, orbDelay: 1.5, healAt: 0.45, secretFind: 0.5 },
  expert:  { avoid: { melee: 0.6, slam: 0.85, ranged: 0.75, shade: 0.55, aura: 0.5, burst: 0.75, leap: 0.75 }, block: 0.5, perfect: 0.45, aim: 0.95, uptime: 0.92, kite: 0.6, orbDelay: 0.8, healAt: 0.55, secretFind: 0.85 },
  // semi-AFK: holds attack and stands in it. No dodging (only walls and bad enemy aim miss), no kiting,
  // no blocking, heals late, picks orbs up slowly. The yardstick for "can you play this half asleep?"
  afk:     { avoid: { melee: 0.1, slam: 0.15, ranged: 0.15, shade: 0.1, aura: 0.05, burst: 0.1, leap: 0.1 }, block: 0, perfect: 0, aim: 0.75, uptime: 0.75, kite: 0, orbDelay: 4, healAt: 0.3, secretFind: 0.2 },
};
// The Hunter's longer dodge roll (PLAYER.hunter.dodge): each roll opens dodge times the gap, so melee foes need
// that much longer to close in again. Modelled as more of the kiting share: kite' = 1 - (1 - kite) / (1 + (dodge - 1) * kite),
// so it helps a hero who already kites (expert) more than one who doesn't (novice).
// A shorter roll cooldown (Fleetfoot, topaz) rolls more often: the gap opened per second scales with
// dodge / (cooldown relative to the default), g below.
const kiteOf = (p, sk) => {
  if (p.path !== 'bow') return sk.kite;
  const g = PLAYER.hunter.dodge * PLAYER.dodgeCd / p.stats.dodgeCd;
  return 1 - (1 - sk.kite) / (1 + (g - 1) * sk.kite);
};

// odds that an area attack also catches another engaged enemy
// multi: chance that each extra Multishot arrow finds another engaged enemy
// spin: chance that Cleave's wide arc also catches each other engaged melee foe (ranged ones: half that)
// bowl: chance that the Shield Charge also runs over each other engaged melee foe
// Gap closers (js/pressure.js, ADR 0022). A pounce, rush or leap shortens the walk in and, against a ranged hero,
// takes back part of the distance kiting buys: CUT is the share of the kiting denial each move cancels.
// A pounce that lands bites (avoided with avoid.leap); a leap comes down as the brute's slam (avoid.slam: the
// same big ring, with an even longer warning). VOLLEY_SIDE: chance each outer bolt of a volley
// also catches the hero once the middle one does (close range, rolling the wrong way).
const CUT = { pounce: 0.25, rush: 0.35, leap: 0.15 };
const VOLLEY_SIDE = 0.35;
const AREA = { spin: 0.8, bowl: 0.35, cleave: 0.45, finisher: 0.6, wave: 0.5, pierce: 0.3, triple: 0.45, burst: 0.5, mini: 0.35, nova: 0.9, multi: 0.55 };
const MELEE_SLOTS = 4;   // melee enemies that can hit you at the same time
const DT = 0.05;         // simulation step (s)
const WALK = 1.35;       // corridor detour factor over the straight line between rooms
const TOWN_TRIP = 25;    // seconds per town visit (portal channel, walk, altars)
const LEVEL_POLICY = {   // level-up picks in order
  balanced: ['might', 'life', 'cap'],
  offense: ['might', 'might', 'might'],
  defense: ['life', 'cap', 'life'],
};

// ---------------------------------------------------------------- helpers
const kindOf = (e) => (e.def.kind === 'slam' ? 'slam' : e.def.kind === 'ranged' ? 'ranged' : e.def.kind === 'shade' ? 'shade' : 'melee');
const isMeleeKind = (k) => k === 'melee' || k === 'slam';

function newRunState(path, tier, opts) {
  RUN.diff = DIFFICULTIES[tier]; RUN.tier = tier;
  G.mode = 'play'; G.zone = 'dungeon'; G.time = 0; G.mods = [];
  G.levelGroup = new THREE.Group(); G.enemies = []; G.pickups = []; G.chests = []; G.projs = [];
  G.map = null; G.level = 1; G.biome = biomeFor(1);
  G.run = { kills: 0, dust: 0 };
  G.deepest = 1; G.fountainUsed = new Set();
  if (!opts.keepPlayer || !G.player) createPlayer(path);
  const p = G.player;
  p.dead = false; p.iframes = 0; p.healCd = 0;
  computeStats(); p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
}

function levelUps(stats, opts) {
  const p = G.player;
  while (p.levelUps > 0) {
    const order = LEVEL_POLICY[opts.levels] || LEVEL_POLICY.balanced;
    let id = order[(p.lvl - 1) % order.length];
    if (id === 'cap') id = { sword: 'armor', bow: 'roll', magic: 'mana' }[p.path];
    applyLevelChoice(id);
    stats.levelAt.push({ lvl: p.lvl, depth: G.level, t: stats.t, xp: p.xp });
  }
}

// equip whatever is better; returns true if anything changed
function autoEquip() {
  const p = G.player, e = p.eq;
  let changed = false;
  for (let pass = 0; pass < 2; pass++) {
    for (const it of [...p.bag]) {
      const c = compareItem(it);
      if (!(c.gain > 0)) continue;
      const bi = p.bag.indexOf(it); if (bi < 0) continue;
      if (it.kind === 'gem') {
        // put it into the socket that holds the weakest gem
        let best = null, low = Infinity;
        for (const k of ['main', 'off', 'armor']) e[k].gems.forEach((g, i) => { const s = gemScore(g); if (s < low) { low = s; best = [k, i]; } });
        if (!best) continue;
        const old = e[best[0]].gems[best[1]];
        e[best[0]].gems[best[1]] = it; p.bag.splice(bi, 1);
        if (old) p.bag.push(old);
      } else {
        let slot;
        if (it.kind === 'ring') {
          const worth = (j) => (j && j.school === p.path ? j.power : 0);
          slot = worth(e.ring1) <= worth(e.ring2) ? 'ring1' : 'ring2';
        } else if (it.kind === 'amulet') slot = 'amulet';
        else if (it.kind === 'armor') slot = 'armor';
        else slot = slotOf(it.kind, p.path);
        const old = e[slot];
        // gems move over to the new item where they fit
        if (old?.gems && it.gems) { for (let i = 0; i < Math.min(old.gems.length, it.gems.length); i++) if (!it.gems[i]) { it.gems[i] = old.gems[i]; old.gems[i] = null; } }
        e[slot] = it; p.bag.splice(bi, 1);
        if (old) p.bag.push(old);
      }
      changed = true;
      computeStats();
    }
  }
  return changed;
}

// ---------------------------------------------------------------- pickups
function collectPickups(stats, now, delay, all = false) {
  const p = G.player;
  for (let i = G.pickups.length - 1; i >= 0; i--) {
    const pk = G.pickups[i];
    pk._born ??= now;
    if (!all && now - pk._born < delay) continue;
    if (pk.kind === 'hp') { if (!all && p.hp > p.stats.maxHp * 0.8) continue; const a = Math.round(p.stats.maxHp * 0.15); stats.orbHeal += Math.min(a, p.stats.maxHp - p.hp); p.hp = Math.min(p.stats.maxHp, p.hp + a); }
    else if (pk.kind === 'mana') { p.mana = Math.min(p.stats.maxMana, p.mana + Math.round(p.stats.maxMana * 0.25)); }
    else if (pk.kind === 'key') { G.keyHeld = true; }
    else if (pk.kind === 'item') {
      if (!all) continue; // loot is picked up once the fight is over
      if (G.lootPolicy === 'upgrades' && pk.item.kind !== 'gem' && !(compareItem(pk.item).gain > 0)) { G.pickups.splice(i, 1); continue; }
      if (p.bag.length >= PLAYER.bagSize) { autoEquip(); if (p.bag.length >= PLAYER.bagSize) townTrip(stats, 'bag'); }
      p.bag.push(pk.item);
    }
    G.pickups.splice(i, 1);
  }
  if (all) autoEquip();
}

// every item drop passes through here once, to count what dropped
function noteDrops(stats) {
  for (const pk of G.pickups) {
    if (pk._seen) continue;
    pk._seen = true;
    if (pk.kind !== 'item') continue;
    const it = pk.item, d = stats.depth[G.level];
    d.items++;
    if (it.kind === 'gem') { d.gems[it.t] = (d.gems[it.t] || 0) + 1; if (it.gem2) d.legendary++; }
    else if (isClassUpgrade(it)) d.classUps++;
  }
}

// ---------------------------------------------------------------- town
function townTrip(stats, why) {
  const p = G.player;
  stats.town[why] = (stats.town[why] || 0) + 1;
  stats.t += TOWN_TRIP; stats.depth[G.level].time += TOWN_TRIP;
  autoEquip();
  // sacrifice everything that is no upgrade
  for (const it of [...p.bag]) {
    if (compareItem(it).gain > 0) continue;
    G.run.dust += dustValue(it); stats.dustIn += dustValue(it);
    const dd = stats.depth[G.level]; if (it.kind === 'gem') dd.dustGems += dustValue(it); else dd.dustItems += dustValue(it);
    p.bag.splice(p.bag.indexOf(it), 1);
  }
  // gamble: always the grand offering
  const s = TOWN.stakes[TOWN.stakes.length - 1];
  while (G.run.dust >= s.cost) {
    G.run.dust -= s.cost;
    const t = rollGambleTier(s, G.deepest);
    const gem = Math.random() < (s.legendary || 0) ? makeLegendaryGem(G.deepest, legendaryTierFor(G.deepest)) : makeGem(G.deepest, t);
    stats.gambles.push({ depth: G.level, t, legendary: !!gem.gem2 });
    p.bag.push(gem);
  }
  autoEquip();
  if (why === 'heal' && !G.fountainUsed.has(G.level)) {
    G.fountainUsed.add(G.level); stats.fountains++;
    p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  }
}

// ---------------------------------------------------------------- combat
// One encounter: `foes` close in and fight until one side is dead.
function fight(foes, stats, opts, ambush = false) {
  const p = G.player, s = () => p.stats, sk = opts.skill;
  const ranged = p.path !== 'sword';
  const d = stats.depth[G.level];
  for (const e of foes) {
    e.active = true;
    const k = kindOf(e);
    // melee enemies need time to reach you; you meet ranged ones where they stand
    const dist = ambush ? rand(1.5, 4) : ranged ? rand(5, 9) : rand(3, 6);
    e._arrive = isMeleeKind(k) ? dist / Math.max(1, e.speed) : rand(0.3, 0.8);
    // a pounce, rush or leap cuts the walk in short (pressure.js)
    // (only against a ranged hero: a Blade walks up to them and never lets their patience run out)
    e._gap = isMeleeKind(k) && ranged ? pressureMove(e.type, G.level) : null;
    if (e._gap) {
      const P = PRESSURE[e._gap];
      if (dist >= P.min && !ambush) {
        const via = PATIENCE + (e._gap === 'rush' ? P.tell + dist / Math.max(1, e.speed * P.speed) : P.tell + P.air);
        if (via < e._arrive) { e._arrive = via; e._land = e._gap !== 'rush'; }
        else e._land = e._gap !== 'rush' && Math.random() < kiteOf(p, sk); // fast foes: only if the hero backs off
      }
      e._gapT = rand(P.cd[0], P.cd[1]);
    }
    e._wind = -1;
    e._t0 = null;
  }
  const pending = new Set(foes);
  let t = 0, swingT = 0, combo = 0, comboT = 0, boltT = 0, spellT = 0, novaT = 0, hunt = 0, multiT = 0, trapT = 0, cleaveT = 0, chargeT = 0;
  const fightStart = stats.t;
  while (true) {
    // enemies that joined mid-fight (brood spawn, summons) fight too
    for (const e of G.enemies) if (!e.dead && e.active && !pending.has(e) && e._arrive === undefined) { e._arrive = t + 0.5; e._wind = -1; pending.add(e); }
    const alive = [...pending].filter((e) => !e.dead);
    if (!alive.length || p.dead) break;
    if (t > 240) { stats.stalls++; for (const e of alive) e.dead = true; break; }
    t += DT; stats.t += DT; d.fightTime += DT; d.time += DT;
    tickLuck(DT);
    // timers and regeneration
    p.iframes -= DT; p.healCd -= DT; swingT -= DT; comboT -= DT; boltT -= DT; spellT -= DT; novaT -= DT; multiT -= DT; trapT -= DT; cleaveT -= DT; chargeT -= DT;
    p.hp = Math.min(s().maxHp, p.hp + s().regen * DT);
    p.mana = Math.min(s().maxMana, p.mana + s().manaRegen * DT);
    collectPickups(stats, stats.t, sk.orbDelay);

    const engaged = alive.filter((e) => t >= e._arrive);
    const melee = engaged.filter((e) => isMeleeKind(kindOf(e)));
    // ---- the player
    const healCd = PLAYER.healCd?.[p.path] ?? 1;
    if (p.hp < s().maxHp * sk.healAt && p.healCd <= 0 && p.mana >= s().healCost) {
      p.mana -= s().healCost; p.healCd = healCd;
      const amt = Math.round(s().maxHp * PLAYER.healFrac * (p.path === 'magic' ? 1.3 : 1));
      stats.healed += Math.min(amt, s().maxHp - p.hp); stats.heals++;
      p.hp = Math.min(s().maxHp, p.hp + amt);
    }
    const reserve = s().healCost; // keep mana for a heal
    const target = engaged.length ? engaged.reduce((a, b) => (b.hp < a.hp ? b : a)) : null;
    const others = (x) => engaged.filter((e) => e !== x && !e.dead);
    const hit = (e, base, src, type = 'phys', pays = true) => { // pays: mana on hit (the Hunter's normal shot once, Multishot never, ADR 0121)
      if (e.dead) return;
      e._t0 ??= stats.t; e._hits = (e._hits || 0) + 1;
      let dealt = damageEnemy(e, base, type, { fromX: p.pos.x, fromZ: p.pos.z });
      const myth = src && type === 'phys' ? base * s().mythic[src] : 0;
      if (myth > 0) dealt += damageEnemy(e, myth, 'myth', { silent: true, noKb: true });
      // a hit during a red (slam) wind-up may break it, as in the game (ADR 0034)
      if (!e.dead && e._wind > 0 && e.def?.kind === 'slam' && rollInterrupt(e)) { e._wind = -1; e.cd = e.def.cd * 0.5; stats.interrupts = (stats.interrupts || 0) + 1; }
      if (src && s().lifesteal[src] > 0) { const h = Math.min(dealt * s().lifesteal[src], s().maxHp - p.hp); p.hp += h; stats.leech += h; }
      if (src && pays && s().manaOnHit[src] > 0) p.mana = Math.min(s().maxMana, p.mana + s().manaOnHit[src]);
      if (!src && type === 'myth' && s().lifesteal.spell > 0) { const h = Math.min(dealt * s().lifesteal.spell, s().maxHp - p.hp); p.hp += h; stats.leech += h; }
      stats.dealt += dealt;
      if (e.dead && !e._rec) record(e, stats);
    };
    const splash = (x, odds, f) => { for (const o of others(x)) if (Math.random() < odds) f(o); };
    if (target) {
      if (p.path === 'sword') {
        if (swingT <= 0) {
          combo = comboT > 0 ? (combo + 1) % 3 : 0;
          const dur = mainSwingTime() * (combo === 2 ? 1.25 : 1);
          swingT = dur; comboT = dur + 0.4;
          // ranged foes back off: chasing them costs swings
          const reach = sk.uptime * (isMeleeKind(kindOf(target)) || target._pinned > t ? 1 : 0.6); // a charged foe is pinned next to you
          if (Math.random() < reach) {
            const base = weaponDamage('main') * (combo === 2 ? 1.8 : 1);
            hit(target, base, 'main');
            splash(target, combo === 2 ? AREA.finisher : AREA.cleave, (o) => isMeleeKind(kindOf(o)) && hit(o, base, 'main'));
            if (combo === 2 && s().resonant) { hit(target, base * 0.8, 'main'); splash(target, AREA.wave, (o) => hit(o, base * 0.8, 'main')); }
          }
        }
        // Cleave (X): whenever two or more foes are in reach; it takes the place of a swing
        const cl = PLAYER.cleave;
        if (cleaveT <= 0 && swingT <= 0.05 && engaged.length >= 2 && p.mana >= s().cleaveCost + reserve) {
          p.mana -= s().cleaveCost; cleaveT = cl.cd; swingT = cl.time / s().atkSpd.main; stats.casts++;
          const base = weaponDamage('main') * cl.dmg;
          if (Math.random() < sk.uptime) hit(target, base, 'main');
          splash(target, 1, (o) => Math.random() < AREA.spin * (isMeleeKind(kindOf(o)) ? 1 : 0.5) && hit(o, base, 'main'));
        }
        // Shield Charge (Y): opens on a fresh foe (a ranged one first: the charge closes the gap), stuns it
        const ch = PLAYER.charge;
        const fresh = engaged.filter((e) => !e.dead && !(e._snare > t) && !e.isBoss);
        if (chargeT <= 0 && fresh.length && p.mana >= s().chargeCost + reserve && Math.random() < sk.aim) {
          p.mana -= s().chargeCost; chargeT = ch.cd; stats.casts++;
          const first = fresh.find((e) => !isMeleeKind(kindOf(e))) || fresh[0];
          const run = [first, ...fresh.filter((e) => e !== first && isMeleeKind(kindOf(e)) && Math.random() < AREA.bowl)];
          for (const e of run) {
            hit(e, weaponDamage('main') * ch.dmg, 'main');
            if (!e.dead) { e._snare = t + (e.named || e.elite || e.keybearer || e.guardian ? ch.eliteStun : ch.stun); e._wind = -1; e._pinned = t + 3; }
          }
        }
      } else if (p.path === 'bow') {
        // bow or crossbow in the weapon hand (main), the quiver passive
        if (boltT <= 0) {
          boltT = PLAYER.bowCd / weaponSpeed('main');
          const arrows = s().resonant ? 3 : 1; let paid = false;
          for (let i = 0; i < arrows; i++) {
            const tg = i === 0 ? target : engaged[randi(0, engaged.length - 1)];
            if (Math.random() < (i === 0 ? sk.aim : AREA.triple)) {
              hit(tg, weaponDamage('main'), 'main', 'phys', !paid); paid = true;
              if (s().pierce) splash(tg, AREA.pierce, (o) => hit(o, weaponDamage('main'), 'main', 'phys', false));
            }
          }
        }
        // Multishot (X): a fan of weaker arrows whenever two or more foes are in the fight
        if (multiT <= 0 && engaged.length >= 2 && p.mana >= Math.round(PLAYER.multishot.cost * s().costMul) + reserve) {
          p.mana -= Math.round(PLAYER.multishot.cost * s().costMul); stats.casts++;
          const ms = PLAYER.multishot, n = ms.arrows + (s().resonant ? 2 : 0), dmg = weaponDamage('main') * ms.dmg;
          multiT = ms.cd / s().atkSpd.main;
          for (let i = 0; i < n; i++) {
            const tg = i === 0 ? target : engaged[randi(0, engaged.length - 1)];
            if (Math.random() < (i === 0 ? sk.aim : AREA.multi)) hit(tg, dmg, 'main', 'phys', false);
          }
        }
        // snare trap (Y): holds the nearest melee foe; it can't reach or hit you meanwhile
        const free = melee.filter((e) => !e.dead && !(e._snare > t));
        if (trapT <= 0 && free.length && p.mana >= TRAP.cost + reserve && Math.random() < sk.aim) {
          p.mana -= TRAP.cost; trapT = TRAP.cd; stats.casts++;
          const e = free[0], hold = e.named || e.elite || e.keybearer || e.guardian ? TRAP.eliteHold : TRAP.hold;
          e._snare = t + hold; e._wind = -1;
        }
      } else {
        if (boltT <= 0) {
          boltT = PLAYER.boltCd / s().atkSpd.main;
          if (Math.random() < sk.aim) hit(target, weaponDamage('main'), 'main', 'myth');
        }
        if (melee.length >= 2 && novaT <= 0 && p.mana >= s().novaCost + reserve) {
          p.mana -= s().novaCost; novaT = PLAYER.novaCd; stats.casts++;
          const dmg = spellDamage() * PLAYER.novaMul;
          for (const e of melee) if (Math.random() < AREA.nova) { hit(e, dmg, null, 'myth'); e._arrive = Math.max(e._arrive, t + 0.7); e._wind = -1; }
        }
      }
      // Mythic Burst: everyone has it; the Mystic leans on it
      const want = p.path === 'magic' ? engaged.length >= 2 || target.hp > weaponDamage('main') * 4 : false; // only the Mystic casts the Burst
      if (want && spellT <= 0 && p.mana >= s().spellCost + reserve) {
        p.mana -= s().spellCost; spellT = p.path === 'magic' ? 0.4 : PLAYER.spellCd; stats.casts++;
        if (Math.random() < sk.aim) {
          const dmg = spellDamage();
          hit(target, dmg, null, 'myth'); splash(target, AREA.burst, (o) => hit(o, dmg, null, 'myth'));
          if (p.path === 'magic' && s().resonant) for (let i = 0; i < 3; i++) splash(null, AREA.mini / 2, (o) => hit(o, dmg * 0.5, null, 'myth'));
        }
      }
    }
    // ---- the enemies
    let slots = MELEE_SLOTS;
    for (const e of engaged) {
      if (e.dead || e._snare > t) continue; // snared foes neither hit nor take a melee slot
      const k = kindOf(e);
      if (isMeleeKind(k)) { if (slots <= 0) continue; slots--; }
      // gap closers: the landing bite on arrival, then against a kiting hero every few seconds
      if (e._gap) {
        const P = PRESSURE[e._gap];
        let land = false;
        if (e._land) { e._land = false; land = true; }
        else if ((e._gapT -= DT) <= 0) { e._gapT = rand(P.cd[0], P.cd[1]); land = e._gap !== 'rush' && Math.random() < kiteOf(p, sk); }
        if (land && Math.random() >= (e._gap === 'leap' ? sk.avoid.slam : sk.avoid.leap)) takeHit(e, Math.round(e.dmg * P.dmg), stats, e.named ? 'elite' : e._gap, 'gap');
      }
      // affixes that act on their own
      if (e.affixes?.includes('searing') && isMeleeKind(k)) {
        e._sear = (e._sear ?? 0) - DT;
        const near = p.path === 'sword' ? 1 : 1 - kiteOf(p, sk);
        if (e._sear <= 0) { e._sear = 0.8; if (Math.random() < near * (1 - sk.avoid.aura)) takeHit(e, Math.round(e.dmg * 0.3), stats, 'searing'); }
      }
      if (e.affixes?.includes('regenerating')) { e._since = e.flash > 0 ? 0 : (e._since || 0) + DT; e.flash = Math.max(0, (e.flash || 0) - DT); if (e._since > 2.5 && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.03 * DT); }
      if (e._wind < 0) {
        e.cd -= DT;
        if (e.cd <= 0) e._wind = e.def.windup;
        continue;
      }
      e._wind -= DT;
      if (e._wind > 0) continue;
      e._wind = -1;
      e.cd = e.def.cd * rand(0.85, 1.15) * (e.cdMul ?? 1);
      let miss = sk.avoid[k];
      if (isMeleeKind(k) && p.path !== 'sword') miss = 1 - (1 - miss) * (1 - kiteOf(p, sk) * (1 - (CUT[e._gap] ?? 0)));
      const vol = k === 'ranged' ? volleyFor(e) : null;
      if (vol) { // a fan of bolts: the middle one as usual, the outer ones only now and then
        if (Math.random() >= miss) {
          let n = 1; for (let i = 1; i < vol.shots; i++) if (Math.random() < VOLLEY_SIDE) n++;
          takeHit(e, Math.round(e.dmg * vol.dmg * n), stats, e.named ? 'elite' : 'volley', 'ranged');
        }
      } else if (Math.random() >= miss) takeHit(e, e.dmg, stats, e.named ? 'elite' : e.type);
    }
    for (const e of alive) if (e.dead && !e._rec) record(e, stats);
    // omen: Volatile Dead corpses and elite Volatile bursts
    for (const e of alive) if (e.dead && !e._boom) {
      e._boom = true;
      if (hasMod('volatile') && !e.isBoss && Math.random() < 0.5 && Math.random() >= sk.avoid.burst) takeHit(e, 13 * enemyDmgMul(G.level) * (e.type === 'brute' ? 1.4 : 1), stats, 'volatile omen');
      if (e.affixes?.includes('volatile') && Math.random() >= sk.avoid.burst) takeHit(e, Math.round(e.dmg * 0.6) * randi(1, 2), stats, 'volatile elite');
    }
    if (p.levelUps > 0) levelUps(stats, opts);
    noteDrops(stats);
  }
  // after the fight: pick everything up, equip, top up
  collectPickups(stats, stats.t, 0, true);
  noteDrops(stats);
  if (!p.dead) d.minHp = Math.min(d.minHp, stats.fightMin);
  stats.fightMin = 1;
  return stats.t - fightStart;
}

function takeHit(e, dmg, stats, cause, kind) {
  const p = G.player;
  const before = p.hp;
  // ranged shots: the Blade's shield stops part of them from the front (ADR 0020). The sim has no facing,
  // so the hero faces the shooter half of the time; blocking itself is a skill the sim does not model.
  const ranged = e.def && kindOf(e) === 'ranged';
  if (ranged) p.face = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z) + (Math.random() < 0.5 ? 0 : Math.PI);
  // the Blade's block (ADR 0020): the real shieldGuard decides what gets through (mana cost, guard break, parry)
  const sk = SKILLS[stats.skill] ?? SKILLS.average;
  if (p.path === 'sword' && !ranged && e.def && Math.random() < sk.block) {
    p.blocking = true; p.face = Math.atan2(e.pos.x - p.pos.x, e.pos.z - p.pos.z);
    p.guardFresh = true; p.guardT = Math.random() < sk.perfect ? 0 : 1;
    stats.blocks = (stats.blocks || 0) + 1;
  }
  const hurt = damagePlayer(dmg, e.pos.x, e.pos.z, undefined, { ranged });
  p.blocking = false; p.guardFresh = false; p.parry = false;
  if (!hurt) return;
  const d = stats.depth[G.level];
  const lost = before - Math.max(0, p.hp);
  d.taken += lost;
  // where the damage comes from: the attack kind, or the affix/omen that caused it
  const src = kind ?? (cause === 'searing' ? 'aura' : cause.startsWith('volatile') ? 'burst' : e.def ? kindOf(e) : 'other');
  d.takenBy[src] = (d.takenBy[src] || 0) + lost;
  d.bigHit = Math.max(d.bigHit, lost / p.stats.maxHp);
  stats.fightMin = Math.min(stats.fightMin, Math.max(0, p.hp) / p.stats.maxHp);
  if (p.dead) { stats.death = { depth: G.level, cause, t: stats.t, lvl: p.lvl }; }
}

function record(e, stats) {
  e._rec = true;
  const d = stats.depth[G.level];
  d.kills++;
  // the XP this kill is worth, also past the level cap (same formula as killEnemy)
  if (e.def && !e.isBoss) d.xpRaw += (e.def.xp ?? 4) * xpMul(G.level) * (e.guardian && !e.named ? 2 : 1) * (e.xpMul ?? 1);
  const key = e.uber ? 'uber' : e.named ? 'elite' : e.type;
  const ttk = e._t0 != null ? stats.t - e._t0 : 0;
  (d.ttk[key] ||= []).push(ttk);
  (d.htk[key] ||= []).push(e._hits || 0);
}

// sustained single-target damage per second (no movement, no misses) for the TTK table
export function sheetDps(seconds = 20) {
  const p = G.player, s = p.stats;
  const dummy = spawnEnemy('warrior', p.pos.x + 1, p.pos.z, null, biomeFor(G.level).id, G.level);
  G.enemies.splice(G.enemies.indexOf(dummy), 1);
  dummy.def = { ...dummy.def, resPhys: 0, myth: 1 }; dummy.hp = dummy.maxHp = 1e9; dummy.active = true;
  const saved = { hp: p.hp, mana: p.mana, luck: G.run.luck ? { ...G.run.luck } : null, kills: G.run.kills };
  let dealt = 0, t = 0, swingT = 0, combo = 0, comboT = 0, boltT = 0, spellT = 0;
  const hit = (base, type, src) => {
    dealt += damageEnemy(dummy, base, type, {});
    if (src && type === 'phys' && s.mythic[src] > 0) dealt += damageEnemy(dummy, base * s.mythic[src], 'myth', { silent: true });
  };
  p.mana = s.maxMana;
  while (t < seconds) {
    t += DT; swingT -= DT; comboT -= DT; boltT -= DT; spellT -= DT;
    p.mana = Math.min(s.maxMana, p.mana + s.manaRegen * DT);
    if (p.path === 'sword' && swingT <= 0) { combo = comboT > 0 ? (combo + 1) % 3 : 0; const dur = mainSwingTime() * (combo === 2 ? 1.25 : 1); swingT = dur; comboT = dur + 0.4; hit(weaponDamage('main') * (combo === 2 ? 1.8 : 1), 'phys', 'main'); }
    if (p.path === 'bow' && boltT <= 0) { boltT = PLAYER.bowCd / weaponSpeed('main'); hit(weaponDamage('main'), 'phys', 'main'); }
    if (p.path === 'magic' && boltT <= 0) { boltT = PLAYER.boltCd / s.atkSpd.main; hit(weaponDamage('main'), 'myth', null); }
    if (p.path === 'magic' && spellT <= 0 && p.mana >= s.spellCost) { p.mana -= s.spellCost; spellT = 0.4; hit(spellDamage(), 'myth', null); }
  }
  p.hp = saved.hp; p.mana = saved.mana; G.run.kills = saved.kills; if (saved.luck) G.run.luck = saved.luck;
  return dealt / seconds;
}

// ---------------------------------------------------------------- one depth
function newDepthStats(L) {
  return { L, time: 0, fightTime: 0, kills: 0, taken: 0, takenBy: {}, bigHit: 0, minHp: 1, items: 0, classUps: 0, gems: {}, legendary: 0, ttk: {}, htk: {}, xpRaw: 0, mods: [], enemies: 0, elites: 0, dps: 0, lvlIn: 0, lvlOut: 0, xpOut: 0, forged: 0, maxDry: 0, dustItems: 0, dustGems: 0 };
}

function playDepth(L, stats, opts) {
  const p = G.player, sk = opts.skill;
  G.enemies = []; G.pickups = []; G.chests = []; G.projs = []; G.levelGroup = new THREE.Group();
  G.deepest = Math.max(G.deepest, L);
  const map = generate(L);
  G.map = map; G.level = L; G.biome = biomeFor(L); G.keyHeld = false; G.hunt = null;
  rollModifiers(L, map.isBoss);
  if (opts.mods === false) G.mods = [];
  computeStats();
  const st = map.rooms[map.start];
  p.pos.set(Math.floor(st.cx), 0, Math.floor(st.cy));
  spawnEnemiesForLevel(); spawnPatrols(); populateModifiers();
  const d = stats.depth[L] = newDepthStats(L);
  d.mods = [...G.mods]; d.enemies = G.enemies.length; d.elites = G.enemies.filter((e) => e.named).length; d.lvlIn = p.lvl;
  d.dps = sheetDps();
  const luckForged0 = G.run.luck?.forged || 0;

  // route: thorough players clear every room; rushers skip the side chambers and a third of the halls
  let rooms = map.rooms.filter((r) => !r.start && !r.boss && !r.secret);
  if (opts.route === 'rush') rooms = rooms.filter((r) => r.stairs || r.id === map.keyRoom || (!r.side && Math.random() < 0.67));
  // greedy nearest-room tour, the exit hall last
  const exit = rooms.find((r) => r.stairs);
  const todo = rooms.filter((r) => r !== exit);
  const tour = [];
  let at = st;
  while (todo.length) {
    let bi = 0, bd = Infinity;
    todo.forEach((r, i) => { const dd = Math.hypot(r.cx - at.cx, r.cy - at.cy); if (dd < bd) { bd = dd; bi = i; } });
    tour.push(todo.splice(bi, 1)[0]); at = tour[tour.length - 1];
  }
  if (exit) tour.push(exit);
  // patrols join the fight in a random hall on the way, or meet you in a corridor
  const patrols = G.enemies.filter((e) => e.patrol && !e.named);
  const groups = new Map();
  for (const e of patrols) { const lead = e.leader || e; if (!groups.has(lead)) groups.set(lead, []); groups.get(lead).push(e); }
  const patrolAt = new Map();
  for (const g of groups.values()) { const i = randi(0, Math.max(0, tour.length - 1)); if (!patrolAt.has(i)) patrolAt.set(i, []); patrolAt.get(i).push(...g); }

  at = st;
  for (let i = 0; i < tour.length && !p.dead; i++) {
    const r = tour[i];
    // walk there (regen, mana, the bad-luck clock and hunting packs all run while walking)
    const walk = Math.hypot(r.cx - at.cx, r.cy - at.cy) * WALK / p.stats.speed;
    walkFor(walk, stats, opts);
    at = r;
    if (p.dead) break;
    // low on life and nothing to heal with: the fountain (once per depth)
    if (p.hp < p.stats.maxHp * 0.4 && !G.fountainUsed.has(L)) townTrip(stats, 'heal');
    let foes = r.enemies.filter((e) => !e.dead);
    if (patrolAt.has(i)) foes = foes.concat(patrolAt.get(i).filter((e) => !e.dead));
    if (foes.length) fight(foes, stats, opts);
    if (p.dead) break;
    // chests: the room's own (opened by walking up) and any left by a cleared room
    openChests(stats);
    // secret rooms next to this one
    for (const c of map.cracks || []) {
      if (c.broken || c._tried) continue;
      if (c.parent !== r.id) continue;
      c._tried = true;
      if (Math.random() < sk.secretFind) { const [x, y] = c.tiles[0]; hitCracksAt(x, y, 1.5, 99); stats.secrets++; openChests(stats); collectPickups(stats, stats.t, 0, true); noteDrops(stats); }
    }
    opts.onRoom?.({ L, done: i + 1, rooms: tour.length, player: p }); // for studies that look at the hero half way down
  }
  // the boss: a damage race estimate (form 1 + the Seraphfall form)
  if (map.isBoss && !p.dead) {
    const thorough = (G.run.eliteTotal || 0) > 0 && (G.run.elites || 0) >= G.run.eliteTotal;
    const hp = Math.round(BOSS.hp * RUN.diff.bossHp) * (thorough ? THOROUGH.bossHp : 1) * (1 + BOSS.unboundHp);
    const dps = sheetDps();
    stats.boss = { hp, dps, ttk: hp / dps, lvl: p.lvl, thorough, maxHp: p.stats.maxHp, armor: p.stats.armor };
  }
  d.lvlOut = p.lvl; d.xpOut = p.xp;
  d.forged = (G.run.luck?.forged || 0) - luckForged0;
  // end of depth: a town visit to sell and gamble before the stairs
  if (!p.dead) townTrip(stats, 'stairs');
}

function walkFor(seconds, stats, opts) {
  const p = G.player, d = stats.depth[G.level];
  let t = 0;
  while (t < seconds && !p.dead) {
    const step = Math.min(0.25, seconds - t);
    t += step; stats.t += step; d.time += step;
    tickLuck(step);
    d.maxDry = Math.max(d.maxDry, G.run.luck?.dry || 0);
    p.healCd -= step;
    p.hp = Math.min(p.stats.maxHp, p.hp + p.stats.regen * step);
    p.mana = Math.min(p.stats.maxMana, p.mana + p.stats.manaRegen * step);
    // top up between fights with the heal
    if (p.hp < p.stats.maxHp * 0.7 && p.healCd <= 0 && p.mana >= p.stats.healCost) {
      p.mana -= p.stats.healCost; p.healCd = PLAYER.healCd?.[p.path] ?? 1;
      const amt = Math.round(p.stats.maxHp * PLAYER.healFrac * (p.path === 'magic' ? 1.3 : 1));
      stats.healed += Math.min(amt, p.stats.maxHp - p.hp); stats.heals++;
      p.hp = Math.min(p.stats.maxHp, p.hp + amt);
    }
    // hunting packs (same timer as updateHunters)
    huntTick(step, stats, opts);
  }
}

function huntTick(dt, stats, opts) {
  const L = G.level, T = threat(L);
  if (G.map.isBoss) return;
  if (!G.hunt) G.hunt = { t: Math.max(22, 48 - T * 2.5) };
  G.hunt.t -= dt;
  if (G.hunt.t > 0) return;
  G.hunt.t = Math.max(18, rand(38, 58) - T * 2.5);
  const alive = G.enemies.filter((e) => e.hunter && !e.dead).length;
  if (alive >= 6) return;
  const size = randi(2, 3) + Math.floor(T / 3);
  const pack = [];
  for (let i = 0; i < size; i++) {
    const e = spawnEnemy(pickType(L), G.player.pos.x + rand(-3, 3), G.player.pos.z + rand(-3, 3), null, biomeFor(L).id, L);
    e.hunter = true; e.active = true; pack.push(e);
  }
  stats.depth[L].enemies += pack.length; stats.hunts++;
  fight(pack, stats, opts, true);
}
// rollEnemyType without importing it twice
import { rollEnemyType as pickType, threat } from '../../js/data.js';

function openChests(stats) {
  for (const c of G.chests) {
    if (c.open) continue;
    c.open = true; stats.chests++;
    const n = Math.random() < 0.35 ? 2 : 1;
    for (let i = 0; i < n; i++) G.pickups.push({ kind: 'item', item: rollDropReal(), x: c.x, z: c.z });
    G.pickups.push({ kind: Math.random() < 0.5 ? 'hp' : 'mana', x: c.x, z: c.z });
  }
  noteDrops(stats);
}
import { rollDrop as rollDropReal } from '../../js/upgrades.js';

// ---------------------------------------------------------------- one run
export function simulateRun(opts) {
  const { path, tier = 0 } = opts;
  newRunState(path, tier, opts);
  G.lootPolicy = opts.loot || 'all';
  const stats = {
    path, tier, skill: opts.skillName, t: 0, depth: {}, levelAt: [], death: null, boss: null,
    healed: 0, heals: 0, leech: 0, orbHeal: 0, dealt: 0, casts: 0, fountains: 0, town: {}, gambles: [], dustIn: 0,
    secrets: 0, chests: 0, hunts: 0, stalls: 0, fightMin: 1,
  };
  for (let L = opts.start || 1; L <= MAX_LEVEL && !G.player.dead; L++) playDepth(L, stats, opts);
  const p = G.player;
  stats.win = !p.dead;
  stats.final = {
    lvl: p.lvl, xp: p.xp, maxHp: p.stats.maxHp, armor: p.stats.armor, dust: G.run.dust,
    elites: G.run.elites || 0, eliteTotal: G.run.eliteTotal || 0, forged: G.run.luck?.forged || 0,
    gear: Object.fromEntries(Object.entries(p.eq).map(([k, it]) => [k, it ? { kind: it.kind, il: it.il, v: it.dmg ?? it.power ?? it.armor, gems: (it.gems || []).map((g) => (g ? g.t : 0)) } : null])),
  };
  return stats;
}
