// Seraphfall — static game data, loot generation and tuning constants.
// Everything balance-related lives here so it can be tweaked in one place.

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let uid = 1;
export const nextId = () => uid++;

export const MAX_LEVEL = 8;

// ---------------------------------------------------------------- difficulty tiers
// Winning on a tier unlocks the next one. Multipliers stack on top of ENEMIES / enemyHpMul / enemyDmgMul.
//   il:       item levels added to every drop (as a fraction of MAX_LEVEL, so loot keeps scaling if depths change);
//             1 per tier, so depth 1 of a tier drops better than the last depth of the one before
//   seraphic: Seraphic gems drop in the dungeon with this chance (instead of a Perfect gem) and
//             gain `awaken` extra tiers of power: they only really shine on the harder tiers
export const DIFFICULTIES = [
  { id: 'normal', name: 'Normal', css: '#e8dcc0', hp: 1, dmg: 1, speed: 1, count: 1, bossHp: 1, il: 0, seraphic: 0, awaken: 0,
    blurb: 'The first descent.' },
  { id: 'nightmare', name: 'Nightmare', css: '#c35cff', hp: 2.3, dmg: 1.6, speed: 1.08, count: 1.2, bossHp: 2.4, il: 1, seraphic: 0.12, awaken: 1,
    blurb: 'Stronger, faster, more numerous foes. Better loot. Seraphic gems drop in heaven and awaken.' },
  { id: 'judgement', name: 'Judgement', css: '#ff5a3a', hp: 4.2, dmg: 2.3, speed: 1.15, count: 1.4, bossHp: 4.5, il: 2, seraphic: 0.25, awaken: 2,
    blurb: 'The last trial. Everything hits like the Archon. Seraphic gems blaze at full power.' },
];
// the tier of the current run (set by main.js when a run starts or ascends)
export const RUN = { diff: DIFFICULTIES[0], tier: 0 };
// item level of drops on depth L for the current tier
export const lootLevel = (L) => L + ilShift();
const ilShift = (d = RUN.diff) => Math.round(d.il * MAX_LEVEL);
// item level of a thorough hero's relic: what depth `relicDepth` of the next tier would drop
export const relicLevel = () => THOROUGH.relicDepth + Math.round((DIFFICULTIES[RUN.tier + 1]?.il ?? RUN.diff.il + 1) * MAX_LEVEL);
// power tier of a socketed gem: Seraphic gems (tier 4) awaken on the harder tiers
export const gemPower = (gm) => (gm.t >= 4 ? gm.t + RUN.diff.awaken : gm.t);
const UNLOCK_KEY = 'seraphfall.unlocked';
export function unlockedTier() {
  try { return Math.min(DIFFICULTIES.length - 1, Math.max(0, +localStorage.getItem(UNLOCK_KEY) || 0)); } catch (e) { return 0; }
}
export function unlockTier(t) {
  if (t <= unlockedTier()) return false;
  try { localStorage.setItem(UNLOCK_KEY, String(Math.min(DIFFICULTIES.length - 1, t))); } catch (e) { /* storage unavailable */ }
  return true;
}

// ---------------------------------------------------------------- biomes
export const BIOMES = {
  cellar: {
    id: 'cellar', title: 'The Cellars',
    floor: 0xc2a27a, wall: 0x8a6c4c, corridor: 0xa88c68,
    bg: 0x120d09, hemiSky: 0xffe2b8, hemiGround: 0x3a2818, hemiI: 1.15,
    sun: 0xffd6a0, sunI: 1.5, plight: 0xffaa55, plightI: 30,
    accent: 0xffa040, bars: 0x55555f, music: 'cellar',
    // textured look: variants in assets/textures/<biome>/, tints multiply the texture
    tex: { floor: 'a', wall: 'a', tint: { floor: 0xffffff, wall: 0xffffff, corridor: 0xd8ccbc } },
  },
  hell: {
    id: 'hell', title: 'The Burning Deep',
    floor: 0x7a3a2c, wall: 0x3e1a14, corridor: 0x5e2a20,
    bg: 0x1c0503, hemiSky: 0xff9a70, hemiGround: 0x2a0402, hemiI: 1.05,
    sun: 0xffa070, sunI: 1.35, plight: 0xff6a30, plightI: 34,
    accent: 0xff4a10, bars: 0x2b1b1b, music: 'hell',
    tex: { floor: 'a', wall: 'a', tint: { floor: 0xffffff, wall: 0xffffff, corridor: 0xd0c0b8 } },
  },
  heaven: {
    id: 'heaven', title: 'The Shattered Heavens',
    floor: 0xf6eedc, wall: 0xffffff, corridor: 0xeadfc6,
    bg: 0x8ec4f2, hemiSky: 0xffffff, hemiGround: 0xd8c8a0, hemiI: 1.35,
    sun: 0xfff2d0, sunI: 1.7, plight: 0xfff0c8, plightI: 18,
    accent: 0xffd860, bars: 0xe8c050, music: 'heaven',
    // heaven keeps its palette as tint: corruption (violet) and cleansing (gold-white) recolour the marble
    tex: { floor: 'a', wall: 'b' },
    corrupt: {
      floor: 0x4c2a56, wall: 0x2e1838, corridor: 0x3c2046,
      bg: 0x170a20, hemiSky: 0xc070ff, hemiGround: 0x1c0420,
    },
  },
};
export const biomeFor = (L) => (L <= 3 ? BIOMES.cellar : L <= 6 ? BIOMES.hell : BIOMES.heaven);

// ---------------------------------------------------------------- enemies
// Five archetypes; each biome reskins them.
// Tougher since the progression update: ~30% more life, ~25% more damage, ~12% faster.
// xp: experience for a kill at depth 1 (scaled by xpMul(L)).
export const ENEMIES = {
  swarmer: { hp: 18, speed: 4.9, dmg: 7.5, range: 1.05, windup: 0.3, cd: 0.95, r: 0.35, kind: 'melee', resPhys: 0, myth: 1, xp: 3 },
  warrior: { hp: 47, speed: 3.0, dmg: 14, range: 1.5, windup: 0.46, cd: 1.25, r: 0.45, kind: 'melee', resPhys: 0, myth: 1, xp: 5 },
  caster:  { hp: 31, speed: 2.6, dmg: 12.5, range: 8.5, keep: 5.5, windup: 0.65, cd: 2.1, r: 0.4, kind: 'ranged', projSpeed: 8.4, resPhys: 0, myth: 1, xp: 5 },
  brute:   { hp: 124, speed: 2.0, dmg: 30, range: 2.3, aoe: 2.4, windup: 0.95, cd: 2.6, r: 0.75, kind: 'slam', resPhys: 0.15, myth: 1, xp: 12 },
  shade:   { hp: 42, speed: 2.5, dmg: 11, range: 7.5, windup: 0.55, cd: 2.4, r: 0.4, kind: 'shade', projSpeed: 5.8, resPhys: 0.6, myth: 1.5, xp: 7 },
};

export const SKINS = {
  cellar: {
    swarmer: ['Cellar Rat', 0x8c7a6a], warrior: ['Skeleton', 0xe6ddc6], caster: ['Bone Mage', 0xcfc8ff],
    brute: ['Ghoul Brute', 0x7d8c5a], shade: ['Wraith', 0x8fb4d8],
  },
  hell: {
    swarmer: ['Hellhound', 0xc8441c], warrior: ['Demon', 0xb22a1a], caster: ['Imp Pyromancer', 0xff7a22],
    brute: ['Pit Fiend', 0x741212], shade: ['Shadow', 0x4a2030],
  },
  heaven: {
    swarmer: ['Fallen Cherub', 0xb478d6], warrior: ['Corrupted Seraph', 0x8e54b4], caster: ['Heretic Oracle', 0xe27aff],
    brute: ['Defiled Colossus', 0x643488], shade: ['Void Angel', 0x34183e],
  },
};

export function rollEnemyType(L) {
  const w = [['swarmer', 3], ['warrior', 2.4], ['shade', L >= 2 ? 0.9 : 0.5], ['caster', L >= 2 ? 1.6 : 0.9]];
  if (L >= 2) w.push(['brute', L === 2 ? 0.45 : 0.9 + L * 0.08]);
  const total = w.reduce((s, x) => s + x[1], 0);
  let r = Math.random() * total;
  for (const [k, v] of w) { if ((r -= v) <= 0) return k; }
  return 'swarmer';
}

export const enemyHpMul = (L) => 1 + 0.38 * (L - 1);
export const enemyDmgMul = (L) => 1 + 0.24 * (L - 1);
export const xpMul = (L) => 1 + 0.25 * (L - 1);

// ---------------------------------------------------------------- character levels
// Start at level 1, reach level 4 by about depth 6. XP_TABLE[n] = total XP needed for level n + 1.
export const XP_TABLE = [0, 550, 1800, 3900];
export const MAX_CHAR_LEVEL = 4;

// ---------------------------------------------------------------- thoroughness (level 4 as a reward)
// The Archon is tuned for a level-3 hero. Level 4 can only be reached while every named elite of the run
// (side chambers and roaming ones) has been slain; until then XP stops just short of it.
// A thorough hero (all elites slain) faces a stronger Archon, who drops one extra relic rolled like loot
// from `relicDepth` of the next tier. On Judgement, a thorough win ends in the Apotheosis.
export const THOROUGH = { bossHp: 1.25, bossDmg: 1.15, relicDepth: 2 };
// TODO(Chris): the Archon's last whisper after a thorough Judgement win. Chris is writing this line;
// until then the game shows this placeholder instead of "Thank you".
export const ARCHON_LAST_WORDS = '[placeholder: the Archon’s last whisper, still to be written]';
// One small choice per level-up. Blade gets armor where the others get mana.
export const LEVEL_CHOICES = {
  sword: [
    { id: 'life', name: 'Vitality', text: '+25 max life' },
    { id: 'might', name: 'Might', text: '+15% melee damage' },
    { id: 'armor', name: 'Bulwark', text: '+12 armor' },
  ],
  bow: [
    { id: 'life', name: 'Vitality', text: '+25 max life' },
    { id: 'might', name: 'Deadeye', text: '+15% bow damage' },
    { id: 'mana', name: 'Focus', text: '+25 max mana, +1.5 mana per second' },
  ],
  magic: [
    { id: 'life', name: 'Vitality', text: '+25 max life' },
    { id: 'might', name: 'Arcane Might', text: '+15% spell and wand damage' },
    { id: 'mana', name: 'Wellspring', text: '+25 max mana, +1.5 mana per second' },
  ],
};

// ---------------------------------------------------------------- paths
export const PATHS = {
  sword: { name: 'Blade', title: 'The Blade', color: 0xc8323c, css: '#e2475a',
    perks: ['+30% sword damage', '+30 max life', 'Resonance: 3rd combo hit unleashes a shockwave'] },
  bow: { name: 'Hunter', title: 'The Hunter', color: 0x2f8a4a, css: '#46c06a',
    perks: ['+30% bow damage', '+25% bow attack speed, arrows pierce', 'Resonance: triple shot'] },
  magic: { name: 'Mystic', title: 'The Mystic', color: 0x3a6ad8, css: '#5b8cff',
    perks: ['+30% mythic spell damage', '+40 max mana, faster mana regen', 'Resonance: bursts split into 3 more'] },
};
export const SCHOOL_NAME = { sword: 'the Blade', bow: 'the Hunt', magic: 'Arcana' };

// ---------------------------------------------------------------- gems
export const GEM_TIERS = ['Chipped', 'Flawless', 'Perfect', 'Seraphic'];
export const GEM_NUMERALS = ['I', 'II', 'III', 'IV'];
export const MAX_GEM_TIER = 4; // tier 4 (Seraphic) only comes from the Altar of Chance
// best gem tier the dungeon itself can drop at a depth
export const dropTierFor = (L) => (L <= 3 ? 1 : L <= 6 ? 2 : 3);
export const GEMS = {
  ruby:     { name: 'Ruby', css: '#ff3a52', hex: 0xff3a52,
    w: (t) => `+${10 * t}% weapon damage`, a: (t) => `+${15 * t} max life`, b: (t) => `+${10 * t}% spell damage` },
  sapphire: { name: 'Sapphire', css: '#3a8cff', hex: 0x3a8cff,
    w: (t) => `+${2 * t} mana on hit`, a: (t) => `+${15 * t} max mana`, b: (t) => `-${6 * t}% spell mana cost` },
  emerald:  { name: 'Emerald', css: '#2fd67a', hex: 0x2fd67a,
    w: (t) => `${2 * t}% life steal`, a: (t) => `+${(0.6 * t).toFixed(1)} life per second`, b: (t) => `${2 * t}% spell life steal` },
  topaz:    { name: 'Topaz', css: '#ffc23a', hex: 0xffc23a,
    w: (t) => `+${8 * t}% attack speed`, a: (t) => `-${10 * t}% dodge cooldown, +${4 * t}% move speed`, b: (t) => `+${t} mana per second` },
  amethyst: { name: 'Amethyst', css: '#c35cff', hex: 0xc35cff,
    w: (t) => `+${15 * t}% of hits as bonus mythic damage`, a: (t) => `+${10 * t}% spell damage`, b: (t) => `+${12 * t}% spell area` },
};

// ---------------------------------------------------------------- items
export const scaleFor = (il) => 1 + 0.32 * (il - 1);
const MAT = (il) => (il <= 3 ? 'Iron' : il <= 6 ? 'Infernal' : 'Seraphic');
const ADJ = ['Keen', 'Grim', 'Sturdy', 'Gilded', 'Ancient', 'Brutal', 'Swift', 'Hallowed', 'Notched', 'Runed'];

// Weapons. Main hand: sword or axe (Blade, Hunter) or wand (Mystic). Off hand: bow (Blade, Hunter)
// or spellbook (Mystic). spd = attacks per second relative to the sword.
// Axe vs sword: the axe hits ~30% harder per blow (alpha strike), the sword keeps ~7% more damage per second.
export const WEAPONS = {
  sword: { slot: 'main', base: 14, spd: 1, sockets: 1, nouns: ['Sword', 'Blade', 'Falchion', 'Longsword'] },
  axe:   { slot: 'main', base: 18.2, spd: 0.72, sockets: 1, nouns: ['Axe', 'Hatchet', 'Cleaver', 'Bearded Axe'] },
  wand:  { slot: 'main', base: 9, spd: 1, sockets: 1, nouns: ['Wand', 'Rod', 'Scepter', 'Focus'] },
  bow:   { slot: 'off', base: 10, spd: 1, sockets: 1, nouns: ['Bow', 'Longbow', 'Recurve', 'Warbow'] },
  tome:  { slot: 'off', sockets: 2, nouns: ['Spellbook', 'Grimoire', 'Codex', 'Tome'] },
};
export const SLOT_KINDS = {
  main: { sword: ['sword', 'axe'], bow: ['sword', 'axe'], magic: ['wand'] },
  off: { sword: ['bow'], bow: ['bow'], magic: ['tome'] },
};
export const isWeapon = (it) => !!(it && WEAPONS[it.kind]);
export const canEquip = (it, path) => {
  const w = WEAPONS[it.kind];
  return !w || SLOT_KINDS[w.slot][path].includes(it.kind);
};
export function makeWeapon(kind, il, opts = {}) {
  const w = WEAPONS[kind];
  const roll = opts.roll ?? rand(0.9, 1.18);
  const name = opts.name || `${pick(ADJ)} ${MAT(il)} ${pick(w.nouns)}`;
  const it = { id: nextId(), kind, il, gems: Array(w.sockets).fill(null), name };
  if (kind === 'tome') it.power = Math.max(1, Math.round((8 + 3 * il) * roll));
  else it.dmg = Math.max(1, Math.round(w.base * scaleFor(il) * roll));
  return it;
}
export function makeArmor(il, opts = {}) {
  const roll = opts.roll ?? rand(0.9, 1.18);
  const armor = Math.max(1, Math.round(12 * scaleFor(il) * roll));
  const noun = pick(['Mail', 'Cuirass', 'Plate', 'Hauberk', 'Brigandine']);
  return { id: nextId(), kind: 'armor', il, armor, gems: [null, null, null], name: opts.name || `${pick(ADJ)} ${MAT(il)} ${noun}` };
}
export function makeJewel(kind, il, school) {
  const power = kind === 'ring'
    ? Math.round((6 + 2.5 * il) * rand(0.85, 1.15))
    : Math.round((10 + 4 * il) * rand(0.85, 1.15));
  return { id: nextId(), kind, il, school, power, name: `${kind === 'ring' ? 'Ring' : 'Amulet'} of ${SCHOOL_NAME[school]}` };
}
export function makeGem(il, forceTier) {
  let t = dropTierFor(il);
  if (t > 1 && Math.random() < 0.3) t--;
  // harder tiers: a Perfect drop deep enough can be a Seraphic gem instead
  if (t === 3 && il - ilShift() >= 5 && Math.random() < RUN.diff.seraphic) t = 4;
  if (forceTier) t = forceTier;
  const gem = pick(Object.keys(GEMS));
  return { id: nextId(), kind: 'gem', gem, t, il, name: `${GEM_TIERS[t - 1]} ${GEMS[gem].name}` };
}
export function rollLoot(il, path) {
  const r = Math.random();
  const school = () => (Math.random() < 0.55 ? path : pick(['sword', 'bow', 'magic']));
  const yours = [...SLOT_KINDS.main[path], ...SLOT_KINDS.off[path]];
  if (r < 0.40) return makeGem(il);
  if (r < 0.70) return makeWeapon(Math.random() < 0.7 ? pick(yours) : pick(Object.keys(WEAPONS)), il);
  if (r < 0.83) return makeArmor(il);
  if (r < 0.94) return makeJewel('ring', il, school());
  return makeJewel('amulet', il, school());
}

export const ITEM_COLOR = {
  sword: 0xdfe6ee, axe: 0xc8ccd4, wand: 0xb88aff, tome: 0x8a5a3a, bow: 0xc89a5a, armor: 0x9aa8b8, ring: 0xffd65a, amulet: 0xff9ad8, key: 0xffd24a,
};

// ---------------------------------------------------------------- player tuning
export const PLAYER = {
  baseHp: 100, baseMana: 60, manaRegen: 1.6, speed: 5.4,
  dodgeTime: 0.32, dodgeSpeed: 13.5, dodgeCd: 0.8, iframes: 0.3,
  swordTime: 0.30, swordRange: 1.9, swordArc: 2.2,
  bowCd: 0.5, arrowSpeed: 21,
  axeTime: 0.30 / 0.72, boltCd: 0.38, boltSpeed: 17, wandSpell: 2.0,
  novaCost: 18, novaCd: 1.4, novaRadius: 3.2, novaMul: 0.7,
  spellCost: 22, spellBase: 22, spellRadius: 2.3, spellSpeed: 13, spellCd: 0.55, offPathSpell: 0.55,
  healCost: 28, healFrac: 0.35,
  // heal cooldown per path: long for the Blade, medium for the Hunter, short for the Mystic
  healCd: { sword: 12, bow: 7, magic: 3 },
  bagSize: 16,
};

// ---------------------------------------------------------------- town
// Town portal, Fountain of Renewal, Altar of Sacrifice (items -> dust), Altar of Chance (dust -> gem).
export const TOWN = {
  portalChannel: 3.0,      // seconds standing still to open a town portal
  portalAlertRange: 16,    // no portal while an alerted enemy is this close
  // dust per sacrificed item: base + perLevel * item level; gems by tier
  dust: {
    sword: [4, 2], axe: [4, 2], wand: [4, 2], tome: [5, 2.2], bow: [4, 2], armor: [5, 2.4], ring: [5, 2.5], amulet: [7, 3],
    gem: [0, 12, 30, 70, 160],
  },
  // Altar of Chance stakes. Odds are relative to the best tier the dungeon drops at your deepest depth:
  //   capChance: one tier above that (the cap; Seraphic in heaven)
  //   topChance: the best dungeon tier; the rest is one tier lower
  stakes: [
    { name: 'Small offering', cost: 40, capChance: 0, topChance: 0.25 },
    { name: 'Generous offering', cost: 110, capChance: 0.015, topChance: 0.55 },
    { name: 'Grand offering', cost: 260, capChance: 0.05, topChance: 0.75 },
  ],
};
export function dustValue(it) {
  if (it.kind === 'gem') return TOWN.dust.gem[it.t] || 0;
  const d = TOWN.dust[it.kind]; if (!d) return 0;
  return Math.round(d[0] + d[1] * (it.il || 1));
}
// Roll a gem tier for a stake. `deepest` = deepest depth reached this run.
export function rollGambleTier(stake, deepest) {
  const top = dropTierFor(deepest);
  const cap = Math.min(MAX_GEM_TIER, top + 1);
  const r = Math.random();
  if (r < stake.capChance) return cap;
  if (r < stake.capChance + stake.topChance) return top;
  return Math.max(1, top - 1);
}
