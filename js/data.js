// Seraphfall — static game data, loot generation and tuning constants.
// Everything balance-related lives here so it can be tweaked in one place.

// What the title screen says about this build (ADR 0148). Raise version and date with every public build. `feedback` is
// the address of our itch.io page: as soon as it is set, the title menu offers "Feedback".
export const PREVIEW = { version: '0.9.0', date: '2026-12-28', feedback: '' };

export const rand = (a, b) => a + Math.random() * (b - a);
export const randi = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
let uid = 1;
export const nextId = () => uid++;
// after loading a saved run: new items continue after the highest saved id
export const bumpId = (top) => { uid = Math.max(uid, top + 1); };

export const MAX_LEVEL = 8;

// ---------------------------------------------------------------- difficulty tiers
// Winning on a tier unlocks the next one. Multipliers stack on top of ENEMIES / enemyHpMul / enemyDmgMul.
//   il:       item levels added to every drop (as a fraction of MAX_LEVEL, so loot keeps scaling if depths change);
//             1 per tier, so depth 1 of a tier drops better than the last depth of the one before
//   seraphic: Seraphic gems drop in the dungeon with this chance (instead of a Perfect gem) and
//             gain `awaken` extra tiers of power: they only really shine on the harder tiers
// Gem tiers above Seraphic (ADR 0021, Chris 2026-12-19): each harder tier unlocks one more gem tier.
//   high:     [tier, chance] pairs: a dungeon gem drop is that tier with chance base + perDepth * (depth - 1),
//             from depth 1 on (rare at first, likelier the deeper you go); checked highest tier first
//   legendaryMin: legendary gems from the Altar of Chance come at least at this tier (Judgement: Seraphic)
//   refineTo: [up to depth, tier] pairs: the highest tier a legendary gem can be refined to, by deepest depth
//             of the run; Halcyonic from Nightmare depth 3, Empyrean from Judgement depth 3
export const DIFFICULTIES = [
  { id: 'normal', name: 'Normal', css: '#e8dcc0', hp: 1, dmg: 1, speed: 1, count: 1, bossHp: 1, il: 0, seraphic: 0, awaken: 0,
    high: [], legendaryMin: 1, refineTo: [[Infinity, 4]], fuseTo: 0,
    blurb: 'The first descent.' },
  { id: 'nightmare', name: 'Nightmare', css: '#c35cff', hp: 2.3, dmg: 1.6, speed: 1.08, count: 1.2, bossHp: 2.4, il: 1, seraphic: 0.12, awaken: 1,
    high: [[5, { base: 0.01, perDepth: 0.005 }]], legendaryMin: 3, refineTo: [[2, 4], [Infinity, 5]], fuseTo: 5,
    blurb: 'Stronger, faster, more numerous foes. Better loot. Seraphic gems drop in heaven and awaken; the first Halcyonic gems appear.' },
  { id: 'judgement', name: 'Judgement', css: '#ff5a3a', hp: 4.2, dmg: 2.3, speed: 1.15, count: 1.4, bossHp: 4.5, il: 2, seraphic: 0.25, awaken: 2,
    high: [[6, { base: 0.01, perDepth: 0.005 }], [5, { base: 0.03, perDepth: 0.01 }]], legendaryMin: 4, refineTo: [[2, 5], [Infinity, 6]], fuseTo: 6,
    blurb: 'The last trial. Everything hits like the Archon. Seraphic gems blaze at full power; Empyrean gems wait in the deep.' },
];
// the tier of the current run (set by main.js when a run starts or ascends)
export const RUN = { diff: DIFFICULTIES[0], tier: 0 };
// item level of drops on depth L for the current tier
export const lootLevel = (L) => L + ilShift();
const ilShift = (d = RUN.diff) => Math.round(d.il * MAX_LEVEL);
// item level of a thorough hero's relic: what depth `relicDepth` of the next tier would drop
export const relicLevel = () => THOROUGH.relicDepth + Math.round((DIFFICULTIES[RUN.tier + 1]?.il ?? RUN.diff.il + 1) * MAX_LEVEL);
// power tier of a socketed gem: Seraphic gems and above (tier 4+) awaken on the harder tiers
export const gemPower = (gm) => (gm.t >= 4 ? gm.t + RUN.diff.awaken : gm.t);
// The furthest tier any hero of this browser has opened. It gates nothing (ADR 0134: each hero climbs for themselves),
// it only tells a first victory from a later one, and achievements read it once.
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
  // depths 1-2: a night forest above, then the root hollows beneath it (organic layout, see js/forest.js)
  forest: {
    id: 'forest', title: 'The Moonless Wood', organic: true,
    lightsOut: true, // near-black, the hero's own light carries the scene (modifiers.js DARK, ADR 0107)
    floor: 0x5a6a44, wall: 0x3a3226, corridor: 0x4e5c3c, cap: 0x2e3a22,
    bg: 0x05080a, hemiSky: 0x8aa8ff, hemiGround: 0x1a2414, hemiI: 0.42,
    sun: 0xa8c0ff, sunI: 0.6, plight: 0xffb070, plightI: 20,
    accent: 0x9affc8, bars: 0x4a3420, music: 'forest',
    tex: { set: 'forest', floor: 'a', wall: 'b', tint: { floor: 0xd8e0d0, wall: 0xd0ccc4, corridor: 0xc4ccb8 } },
  },
  cellar: {
    id: 'cellar', title: 'The Cellars',
    lightsOut: true,
    floor: 0xc2a27a, wall: 0x8a6c4c, corridor: 0xa88c68,
    // darker and scarier (Chris, 2026-12-19): ambient, hero light and wall lights all turned down
    bg: 0x120d09, hemiSky: 0xffe2b8, hemiGround: 0x3a2818, hemiI: 0.13,
    sun: 0xffd6a0, sunI: 0.17, plight: 0xffaa55, plightI: 14, lightK: 0.65,
    // flames swing hard and sometimes gutter (lighting.js FLICKER, Chris 2026-12-20, ADR 0058)
    flicker: 1,
    accent: 0xffa040, bars: 0x55555f, music: 'cellar',
    // textured look: variants in assets/textures/<biome>/, tints multiply the texture
    tex: { floor: 'a', wall: 'a', tint: { floor: 0xffffff, wall: 0xffffff, corridor: 0xd8ccbc } },
  },
  hell: {
    id: 'hell', title: 'The Burning Deep',
    lightsOut: true,
    floor: 0x7a3a2c, wall: 0x3e1a14, corridor: 0x5e2a20,
    bg: 0x1c0503, hemiSky: 0xff9a70, hemiGround: 0x2a0402, hemiI: 0.22,
    sun: 0xffa070, sunI: 0.28, plight: 0xff6a30, plightI: 22,
    accent: 0xff4a10, bars: 0x2b1b1b, music: 'hell',
    // glow: lava seams pulse (js/textures.js GLOW); variants per depth picked by Chris 2026-12-19
    tex: { floor: 'a', wall: 'a', glow: true, tint: { floor: 0xffffff, wall: 0xffffff, corridor: 0xd0c0b8 } },
  },
  heaven: {
    id: 'heaven', title: 'The Shattered Heavens',
    floor: 0xf6eedc, wall: 0xffffff, corridor: 0xeadfc6,
    bg: 0x8ec4f2, hemiSky: 0xffffff, hemiGround: 0xd8c8a0, hemiI: 0.8,
    sun: 0xfff2d0, sunI: 0.9, plight: 0xfff0c8, plightI: 16,
    accent: 0xffd860, bars: 0xe8c050, music: 'heaven',
    // floating marble islands joined by bridges of light over a sea of clouds (heaven.js, ADR 0012)
    islands: true,
    // heaven keeps its palette as tint: corruption (violet) and cleansing (gold-white) recolour the marble
    tex: { floor: 'b', wall: 'b' },
    corrupt: {
      floor: 0x4c2a56, wall: 0x2e1838, corridor: 0x3c2046,
      bg: 0x170a20, hemiSky: 0xc070ff, hemiGround: 0x1c0420,
    },
  },
};
// Depth layout (Chris, 2026-12-19, ADR 0011): 1-2 forest, 3-4 cellar, 5-6 hell, 7-8 heaven.
// The second depth of every biome is a TRANSITION depth: it already leads into the next biome.
//   2 The Root Hollows        under the forest; old masonry of the cellars breaks through the roots
//   4 The Smouldering Cellars hellfire breaks through the flagstones
//   6 The Threshold of Light  heavenly light falls into hell
// On a transition depth some foes already come from the next biome (`TRANSITION.mix`).
// `biomeTier` is the POWER band (gem drop tier, elite affixes via the threat) and deliberately keeps its old
// thresholds, so loot and difficulty are unchanged by the new look.
export const biomeTier = (L) => (L <= 2 ? 0 : L <= 6 ? 1 : 2);
export const BLEED = { 2: 'cellar', 4: 'hell', 6: 'heaven' };
export const TRANSITION = { mix: 0.3 };
const BLEED_BIOMES = {
  2: { ...BIOMES.forest, title: 'The Root Hollows', variant: 'roots', bleed: 'cellar',
    floor: 0x6a5440, wall: 0x3a2a1e, corridor: 0x5a4636, cap: 0x2a2018,
    bg: 0x050403, hemiSky: 0x7a9ab0, hemiGround: 0x2a1a0e, hemiI: 0.36, sun: 0x9ab0c8, sunI: 0.28,
    accent: 0x6affd8,
    tex: { set: 'roots', floor: 'a', wall: 'a', tint: { floor: 0xe0d8cc, wall: 0xd8ccc0, corridor: 0xccc0b0 } } },
  4: { ...BIOMES.cellar, title: 'The Smouldering Cellars', bleed: 'hell',
    hemiGround: 0x4a2010, accent: 0xff7a30, bg: 0x160a06,
    tex: { ...BIOMES.cellar.tex, floor: 'b' } },
  // Chris (2026-12-19): depth 6 looks exactly like depth 5; only the foe mix still leads into heaven.
  6: { ...BIOMES.hell, title: 'The Threshold of Light', bleed: 'heaven', bleedLook: false },
};
const BIOME_AT = [null, 'forest', 'forest', 'cellar', 'cellar', 'hell', 'hell', 'heaven', 'heaven'];
export const biomeFor = (L) => BLEED_BIOMES[L] ?? BIOMES[BIOME_AT[Math.max(1, Math.min(MAX_LEVEL, L))]];
// which biome's foes to spawn: on a transition depth some already come from the next biome
export const foeBiomeFor = (L) => {
  const b = biomeFor(L);
  return b.bleed && b.bleed !== b.id && Math.random() < TRANSITION.mix ? b.bleed : b.id;
};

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
  forest: {
    swarmer: ['Briar Wolf', 0x4a4436], warrior: ['Hollow Woodsman', 0x7a6648], caster: ['Sporecaller', 0x8aa86a],
    brute: ['Antlered Horror', 0x5a4c3e], shade: ['Pale Dryad', 0xc8dcc0],
  },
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

// Per-skin tuning on top of the role's numbers (Chris, 2026-12-19, ADR 0026): the Antlered Horror (forest
// brute) took a level-1 Blade ~12 blows while each slam took a quarter of its life; it is the depth-1 outlier.
export const SKIN_TUNE = {
  // hp 0.5 (was 0.7, Chris' playtest the same evening): it still shrugged off Volatile Dead blasts that kill other foes
  forest: { brute: { hp: 0.5, dmg: 0.8 } },
};

// ---------------------------------------------------------------- threat (difficulty per depth)
// How hard a depth fights, apart from how it looks. Recalibrated 2026-12-19 (Chris): depth 1 now fights like
// the old depth 3 and every depth after it climbs from there. The biome split (cellar 1-2, hell 3-6,
// heaven 7-8), loot levels and gem tiers still follow the depth itself; only the foes read the threat:
// their life and damage, the roster mix, how many there are and how often packs hunt you.
export const THREAT_SHIFT = 2;
// Depth 1 eases in (Chris, 2026-12-19, ADR 0014): with the full shift a fresh hero with starter gear died more
// often on depth 1 than on any later depth. Depth 1 now fights at threat 2.25 (between the old depths 2 and 3);
// from depth 2 on the full shift applies. Fractional threats are fine: every reader scales or floors it.
export const THREAT_RAMP = { 1: 2.25 };
export const threat = (L) => THREAT_RAMP[L] ?? L + THREAT_SHIFT;

// `L` is the depth; the mix follows its threat
export function rollEnemyType(L) {
  const T = threat(L);
  const w = [['swarmer', 3], ['warrior', 2.4], ['shade', T >= 2 ? 0.9 : 0.5], ['caster', T >= 4 ? 1.9 : T >= 2 ? 1.6 : 0.9]];
  if (T >= 2) w.push(['brute', T === 2 ? 0.45 : 0.9 + T * 0.08]);
  const total = w.reduce((s, x) => s + x[1], 0);
  let r = Math.random() * total;
  for (const [k, v] of w) { if ((r -= v) <= 0) return k; }
  return 'swarmer';
}

// enemy life and damage on depth L (read through its threat)
// slopes in SCALING so the Balancing Lab can tune them (js/tuning.js)
// move: base move speed of the hero and of every foe (x1.1 since ADR 0047: halls are ~25 % bigger, so walking
// them must not get tedious). Dodge rolls, gap closers and projectiles keep their own speeds.
export const SCALING = { hp: 0.38, dmg: 0.30, move: 1.1 };
export const enemyHpMul = (L) => 1 + SCALING.hp * (threat(L) - 1);
// damage slope 0.30 (was 0.24; Chris, 2026-12-19, ADR 0022): with eight levels and the Blade's block the game had
// become too easy; the game should be relatively hard and keep the player engaged. The Archon is not affected.
export const enemyDmgMul = (L) => 1 + SCALING.dmg * (threat(L) - 1);
export const xpMul = (L) => 1 + 0.25 * (L - 1);

// ---------------------------------------------------------------- character levels
// Start at level 1. XP_TABLE[n] = total XP needed for level n + 1. Eight levels over three runs with the same
// hero (ADR 0024), spread evenly since 2026-12-23 (Chris, ADR 0098): Normal gives level 2 early in depth 3, 3 in the
// second half of depth 5 and 4 near the end of depth 7; Nightmare 5 in depth 3 and 6 late in depth 6; Judgement 7 early
// in depth 2 and 8 around the middle. One level about every 2.3 depths on Normal and every 3.4 after it.
// XP carries over when the hero ascends. Yardstick: the kill XP per depth in the balance simulator, which matches
// Chris' recorded fights on depths 1-4 within a few percent.
export const XP_TABLE = [0, 3300, 11000, 24000, 32500, 45500, 58500, 68500];
export const MAX_CHAR_LEVEL = 8;

// ---------------------------------------------------------------- thoroughness (the top level as a reward)
// The top level (MAX_CHAR_LEVEL, reached on Judgement) can only be reached while every named elite of the run
// (side chambers and roaming ones) has been slain; until then XP stops just short of it.
// A thorough hero (all elites slain) faces a stronger Archon, who drops one extra relic rolled like loot
// from `relicDepth` of the next tier. On Judgement, a thorough win ends in the Apotheosis.
export const THOROUGH = { bossHp: 1.25, bossDmg: 1.15, relicDepth: 2 };
// The Archon per difficulty, on top of BOSS (entities.js) and the difficulty's own factors: Normal ADR 0093, Nightmare
// ADR 0131 (as many hits as on Normal for the average hero who arrives there), 5 % more damage since Chris' run (ADR 0139);
// Judgement ADR 0140, not played yet: as long as on Nightmare for the average hero there, and as much life lost per second
export const ARCHON_TUNE = [{ hp: 1.8, dmg: 2.25 }, { hp: 2.3, dmg: 2.415 }, { hp: 2.92, dmg: 2.8 }];
export const archonTune = (tier, k) => ARCHON_TUNE[tier]?.[k] ?? 1;
// The Archon's last whisper after a thorough win (Chris, 2026-12-20). Only heroes who left no named elite
// alive hear it. On Normal and Nightmare it follows the "Thank you"; on Judgement it replaces it and the
// Apotheosis follows. The Judgement line bridges Seraphfall to Chris' Firsavaai mythos: keep it verbatim.
export const ARCHON_LAST_WORDS = {
  default: 'There is so much more.',
  judgement: 'The symmetry broken... mis... under... stood.',
};
export const archonLastWords = (tierId) => ARCHON_LAST_WORDS[tierId] ?? ARCHON_LAST_WORDS.default;
// spoken by the same broken voice as "Thank you" (ElevenLabs v4, sfx/lastWords*.mp3)
export const archonLastWordsVoice = (tierId) => (tierId === 'judgement' ? 'lastWordsJudgement' : 'lastWords');
// seconds after its death until the Archon dissolves into gold; on Judgement it holds until the whisper ends
export const ARCHON_FADE = { normal: 14, apotheosis: 16 };
// ... and from there until the run is won: the gold drifts over the empty place, after the whisper of the secret ending, after the Apotheosis
export const archonWinAt = (b) => (b.apotheosis ? ARCHON_FADE.apotheosis + 8 : ARCHON_FADE.normal + (b.secret ? 10 : 6.5));
// The level-up choice waits until the fight is over (ADR 0075): it opens only after the hero has been
// out of combat for `calm` seconds. In combat = an alerted foe within `range` m, the Archon fight,
// or the hero was hit less than `calm` seconds ago.
export const LEVELUP = {
  calm: 1.5,   // seconds of quiet before the choice opens
  range: 16,   // alerted foes this close count as a fight (same as the portal's alert range)
};
// Swift stride (Chris 2026-12-24, stride.js, ADR 0102): out of danger the hero walks faster, with a faint trail.
export const STRIDE = {
  boost: 0.75,  // +75 % walking speed at full stride (50 % until Chris asked for more on 2026-12-24)
  // The fastest a hero ever walks (m/s), whatever adds up: gems, omens, stride. Chris 2026-12-24: what three topazes
  // could reach at the most that day, i.e. three Empyrean ones awakened on Judgement (power 8: +84 %) with the 50 %
  // stride: 5.94 x 1.84 x 1.5. A plain number, so later tuning of gems or stride does not move the limit.
  cap: 16.4,
  calm: 1.2,    // s without danger before the hero picks up speed again (keeps the pace steady at the edge of a fight)
  short: 0.35,  // s of normal pace after an attack or a spell, and on the threshold of a new room
  rise: 0.7,    // s to reach full stride
  brake: 0.18,  // s back to normal pace when danger shows up
  stop: 0.35,   // s the stride lasts when the hero stands still
  see: 13,      // sleeping foes in plain view this close (m) end the stride before they wake
  ahead: 4,     // m before a room never entered
  tilt: 0.6,    // a stick pushed less than this means: walk slowly
  trail: { from: 0.55, every: 0.085, color: 0xa8c4ff }, // afterimages: from this share of the stride on, one every so many s
};
// Omen fountains and healing springs (shrines.js, ADR 0085): small, glowing, one use each, placed per depth.
// Chris 2026-12-21: 1-2 omen fountains per dungeon depth, each lays one of our positive omens (boons,
// modifiers.js) on the hero for a minute, with a countdown at the top that blinks in its last seconds;
// plus 2-3 healing springs. Each biome has its own look.
export const SHRINES = {
  boosts: [1, 2],         // omen fountains per depth (min, max), each a different omen
  springs: [2, 3],        // healing springs per depth
  touch: 1.15,            // m from the centre: walking into it uses it
  promptAt: 3.2,          // m: its name and effect show from here
  minGap: 9,              // m between two fountains/springs
  omen: {
    t: 60,                // seconds an omen from a fountain lasts
    blink: 5,             // its countdown blinks in the last seconds
    // the boons a fountain can give, and the colour of its orb, light and countdown
    pool: { bloodthirst: 0xff3a4a, arcane: 0x5a8aff, haste: 0x7affd8, hoard: 0xffc23a },
  },
  spring: { name: 'Healing Spring', life: 1, mana: 1, text: 'restores life and mana' },
};
// remaining seconds of an omen a fountain gave the hero (0 when it is not running)
export const omenT = (p, id) => (p?.boost?.[id] > 0 ? p.boost[id] : 0);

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
    { id: 'roll', name: 'Fleetfoot', text: '-15% dodge roll cooldown' },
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
    perks: ['+30% sword and axe damage, +20% attack speed, +30 max life', 'Shield: Cleave sweeps a wide arc, Shield Charge stuns', 'Resonance: 3rd combo hit unleashes a shockwave'] },
  bow: { name: 'Hunter', title: 'The Hunter', color: 0x2f8a4a, css: '#46c06a',
    perks: ['+30% bow and crossbow damage', '+25% attack speed, arrows pierce, +20 max life, 50% longer dodge roll', 'Resonance: 25% triple shot; arrows pierce, chain or detonate (one more effect per difficulty)'] },
  magic: { name: 'Mystic', title: 'The Mystic', color: 0x3a6ad8, css: '#5b8cff',
    perks: ['+30% mythic spell damage', '+40 max mana, faster mana regen', 'Resonance: bursts split into 3 more'] },
};
// Six heroes, a he and a she per path. Same path = same rules; the hero is look and feel only.
export const HEROES = {
  warrior:  { name: 'The Warrior',  path: 'sword', img: 'assets/heroes/warrior.jpg' },
  valkyrie: { name: 'The Valkyrie', path: 'sword', img: 'assets/heroes/valkyrie.jpg' },
  archer:   { name: 'The Archer',   path: 'bow',   img: 'assets/heroes/archer.jpg' },
  ranger:   { name: 'The Ranger',   path: 'bow',   img: 'assets/heroes/ranger.jpg' },
  mage:     { name: 'The Mage',     path: 'magic', img: 'assets/heroes/mage.jpg' },
  witch:    { name: 'The Witch',    path: 'magic', img: 'assets/heroes/witch.jpg' },
};
export const HERO_ORDER = ['warrior', 'valkyrie', 'archer', 'ranger', 'mage', 'witch'];
// The paths players can pick outside dev mode (ADR 0057). We balance the whole game against the Hunter first;
// Blade and Mystic stay "work in progress" until they are tuned to it. Dev mode opens every path.
export const RELEASED_PATHS = ['bow'];
export const heroName = (p) => (p.hero && HEROES[p.hero] ? HEROES[p.hero].name.replace(/^The /, '') : PATHS[p.path].name);
export const SCHOOL_NAME = { sword: 'the Blade', bow: 'the Hunt', magic: 'Arcana' };

// ---------------------------------------------------------------- gems
export const GEM_TIERS = ['Chipped', 'Flawless', 'Perfect', 'Seraphic', 'Halcyonic', 'Empyrean'];
export const GEM_NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI'];
// tier 4 (Seraphic): Altar of Chance, deep drops on harder tiers, or refining a legendary gem.
// Tier 5 (Halcyonic) from Nightmare on, tier 6 (Empyrean) on Judgement: rare drops or refining (DIFFICULTIES.high)
export const MAX_GEM_TIER = 6;
// highest tier the Altar of Chance can ever grant (the higher tiers only drop or are refined)
export const MAX_ALTAR_TIER = 4;
// best gem tier the dungeon itself can drop at a depth
export const dropTierFor = (L) => biomeTier(L) + 1;
// What a gem colour gives per slot kind ('w' weapon or quiver, 'a' armor, 'b' spellbook, 's' shield), as structured
// stats so the
// inventory can add them up and compare two gems stat by stat. `GEMS[c].w(t)` etc. still return the effect text.
// GEM_STATS: label, unit, d = decimals, fixed = always show the decimals, inv = shown with a minus (a reduction
// that helps), plain = no sign in the effect text. `short` = the label where space is tight (statShort, ADR 0089),
// with sUnit / sInv in place of unit / inv there; the Compendium has the full sentences.
export const GEM_STATS = {
  wdmg:      { label: 'weapon damage', unit: '%', d: 1 },
  manaHit:   { label: 'mana on hit', unit: '', d: 1 },
  lsteal:    { label: 'life steal', unit: '%', d: 1, plain: true },
  aspd:      { label: 'attack speed', unit: '%', d: 1 },
  critDmg:   { label: 'critical hit damage', short: 'crit damage', unit: '%', d: 1 },
  critChance: { label: 'critical hit chance', short: 'crit chance', unit: '%', d: 1 },
  life:      { label: 'max life', unit: '', d: 0 },
  mana:      { label: 'max mana', unit: '', d: 0 },
  regen:     { label: 'life per second', unit: '', d: 1, fixed: true },
  rollRec:   { label: 'dodge roll recovery', short: 'dodge recovery', unit: '%', d: 1 },
  move:      { label: 'move speed', unit: '%', d: 1 },
  sdmg:      { label: 'spell damage', unit: '%', d: 1 },
  manaCost:  { label: 'spell mana cost', unit: '%', d: 1, inv: true },
  slsteal:   { label: 'spell life steal', unit: '%', d: 1, plain: true },
  manaRegen: { label: 'mana per second', unit: '', d: 1 },
  area:      { label: 'spell area', unit: '%', d: 1 },
  // jewellery ("Schmuck", ADR 0077): full against normal foes, JEWEL.eliteShare against the tough ones
  jDmg:      { label: 'damage', unit: '%', d: 1 },
  jPass:     { label: 'chance a hit carries on to one more foe', short: 'hit reaches one more foe', unit: '%', d: 1 },
  jLifeKill: { label: 'life per kill', unit: '', d: 1 },
  jWind:     { label: 'chance on kill to restore 5% life', short: 'restore 5% life on kill', unit: '%', d: 1 },
  jRush:     { label: 'move speed for 2 s after a kill', unit: '%', d: 1 },
  jRoll:     { label: 'chance on kill to reset the dodge roll', short: 'dodge roll reset on kill', unit: '%', d: 1 },
  jCritDmg:  { label: 'critical hit damage', short: 'crit damage', unit: '%', d: 1 },
  jCritChance: { label: 'critical hit chance', short: 'crit chance', unit: '%', d: 1 },
  jCdKill:   { label: 's off running skill cooldowns per kill', short: 'skill cooldowns per kill', sUnit: ' s', sInv: true, unit: '', d: 2 },
  jCdReset:  { label: 'chance on kill to reset the shortest skill cooldown', short: 'cooldown reset on kill', unit: '%', d: 1 },
};
// Jewellery sockets (Chris, 2026-12-21, ADR 0077): every ring and the amulet carry one socket, open only while the
// hero is resonant (two rings and the amulet of their own path). The amulet says how much, the rings say how
// often (as with crits: weapon = multiplier, armor = chance); the two rings add up. Everything works in full
// against normal foes and at `eliteShare` against named elites, Uber Elites, guardians and bosses.
export const JEWEL = { eliteShare: 1 / 3, windHeal: 0.05, rushT: 2, carryRange: 3.5,
  // skill cooldowns the Sapphire touches (never the heal, the dodge roll or the basic attack)
  cds: ['multiCd', 'trapCd', 'cleaveCd', 'chargeCd', 'novaCd', 'spellCd'] };
// the socket kind of a jewellery slot
export const jewelSockKind = (slot) => (slot === 'amulet' ? 'am' : 'rg');
export const JEWEL_SLOTS = ['amulet', 'ring1', 'ring2'];
// old saves and old drops: give every ring and amulet its one socket
export function ensureJewelSocket(it) {
  if (it && (it.kind === 'ring' || it.kind === 'amulet') && !Array.isArray(it.gems)) it.gems = [null];
  return it;
}
const roundTo = (v, d) => { const m = 10 ** d; return Math.round(v * m) / m; };
const numText = (st, v) => (st.fixed ? Math.abs(v).toFixed(st.d) : String(Math.abs(roundTo(v, st.d))));
// effect text of one stat: "+15 max life", "-6% spell mana cost", "2% life steal"
export const statText = (id, v) => { const st = GEM_STATS[id]; return `${st.plain ? '' : st.inv ? '-' : '+'}${numText(st, v)}${st.unit} ${st.label}`; };
// one stat in short form: { num: "+3.2%", label: "cooldown reset on kill" }. `delta`: v is a change in "more is
// better" terms and always carries its sign
export function statShort(id, v, delta = false) {
  const st = GEM_STATS[id], minus = (st.sInv ?? st.inv) ? v > 0 : v < 0;
  const sign = !delta && st.plain ? '' : minus ? '-' : '+';
  return { num: `${sign}${numText(st, v)}${st.sUnit ?? st.unit}`, label: st.short ?? st.label };
}
// change of one stat, `d` in "more is better" terms: { text: "+7.1% weapon damage", sign: 1 | -1 | 0 }
export function statDelta(id, d) {
  const st = GEM_STATS[id], r = roundTo(d, st.d), sign = Math.sign(r);
  const shown = st.inv ? -sign : sign;
  return { text: `${shown > 0 ? '+' : shown < 0 ? '-' : '±'}${numText(st, r)}${st.unit} ${st.label}`, sign };
}
// exported so the Balancing Lab can tune a gem's numbers (js/tuning.js); computeStats reads them from here.
// A colour without its own `s` (shield) works there as in armor ('a').
// ADR 0060 (Chris, 2026-12-20): amethyst is the critical hit gem. In anything on the weapon side (weapon, quiver,
// shield, spellbook) it raises the crit multiplier (`critDmg`, % added to PLAYER.crit.mul), in body armor the crit
// chance (`critChance`, percentage points added to PLAYER.crit.chance). One alone does little; both together make
// the build. It replaced ADR 0052's damage-vs-elites bonus, so no gem works against only some foes any more.
// ADR 0052: topaz in armor was split: the dodge roll was cut hard, move speed only gently. Both armor stats add up over all sockets (no compounding): rollRec shortens the
// roll cooldown to cd / (1 + sum), move adds to speed.
export const GEM_SPEC = {
  ruby:     { name: 'Ruby', css: '#ff3a52', hex: 0xff3a52,
    w: { wdmg: 10 }, a: { life: 15 }, b: { sdmg: 10 }, am: { jDmg: 6 }, rg: { jPass: 4 } },
  emerald:  { name: 'Emerald', css: '#2fd67a', hex: 0x2fd67a,
    w: { lsteal: 2 }, a: { regen: 0.6 }, b: { slsteal: 2 }, am: { jLifeKill: 2 }, rg: { jWind: 3 } },
  topaz:    { name: 'Topaz', css: '#ffc23a', hex: 0xffc23a,
    w: { aspd: 8 }, a: { rollRec: 4.5, move: 3.5 }, b: { manaRegen: 1 }, am: { jRush: 2 }, rg: { jRoll: 3 } },
  amethyst: { name: 'Amethyst', css: '#c35cff', hex: 0xc35cff,
    w: { critDmg: 20 }, a: { critChance: 2 }, b: { critDmg: 20 }, s: { critDmg: 20 }, am: { jCritDmg: 20 }, rg: { jCritChance: 2 } },
  sapphire: { name: 'Sapphire', css: '#3a8cff', hex: 0x3a8cff,
    w: { manaHit: 2 }, a: { mana: 15 }, b: { manaCost: 6 }, am: { jCdKill: 0.05 }, rg: { jCdReset: 1.5 } },
};
// socket kinds, and what one colour gives in one of them (a shield falls back to armor)
export const GEM_KINDS = ['w', 'a', 'b', 's', 'am', 'rg'];
export const gemSpec = (c, k) => GEM_SPEC[c][k] ?? (k === 's' ? GEM_SPEC[c].a : {});
// GEMS[c].stats[k](t) -> { statId: value }; GEMS[c][k](t) -> effect text
// gem colours in pouch order (the fixed rows of the gem pouch; Chris 2026-12-20: red, green, yellow, violet, blue)
export const GEM_COLOURS = Object.keys(GEM_SPEC);
// A legendary pair always names (and shows on top) the colour that comes first in GEM_COLOURS: Ruby-Sapphire,
// never Sapphire-Ruby (Chris 2026-12-20, ADR 0050). Returns the two colours in that order.
export const pairOrder = (a, b) => (GEM_COLOURS.indexOf(a) <= GEM_COLOURS.indexOf(b) ? [a, b] : [b, a]);
export const GEMS = Object.fromEntries(Object.entries(GEM_SPEC).map(([c, g]) => {
  const stats = Object.fromEntries(GEM_KINDS.map((k) => [k, (t) => Object.fromEntries(Object.entries(gemSpec(c, k)).map(([id, per]) => [id, per * t]))]));
  const text = Object.fromEntries(GEM_KINDS.map((k) => [k, (t) => Object.entries(stats[k](t)).map(([id, v]) => statText(id, v)).join(', ')]));
  return [c, { name: g.name, css: g.css, hex: g.hex, stats, ...text }];
}));

// Legendary gems (Altar of Chance only): two colours in one stone. Each colour works at 1/sqrt(2) (~71%) of a
// normal gem of the same tier, so the pair is worth ~1.41 gems: stronger than any single gem, but no two full gems.
// ADR 0021 (Chris, 2026-12-19): a legendary gem comes at a fixed tier (ADR 0050: never below Perfect, `min`) and is then
// *refined* one tier at a time at the
// Altar of Sacrifice for dust, up to Seraphic. `refine[t]` = dust to go from tier t to t+1: a rising curve,
// ~3700 dust from Chipped to Seraphic, so a legendary is an investment you save up for.
// Past Seraphic the curve keeps doubling (Halcyonic, Empyrean); how far a gem may go depends on the difficulty
// tier and depth (`DIFFICULTIES[].refineTo`), and harder tiers grant legendaries higher (`legendaryMin`).
export const LEGENDARY = {
  split: Math.SQRT1_2, dust: 1.5,
  // Chris 2026-12-20 (ADR 0050): legendaries are never below Perfect (III); tiers I and II are worth nobody's time
  min: 3,
  refine: [0, 500, 1050, 2150, 4400, 9000],
};
// tier of a legendary gem the altar grants at a depth (of the current difficulty tier)
export const legendaryTierFor = (L, d = RUN.diff) => Math.max(d.legendaryMin || 1, LEGENDARY.min);
// highest tier a legendary gem can be refined to right now: by difficulty tier and deepest depth of the run
export const refineCap = (deepest, d = RUN.diff) => (d.refineTo || [[Infinity, 4]]).find(([x]) => deepest <= x)[1];
// dust to refine a legendary gem one tier up; 0 = not a legendary, or at the cap (see refineCap)
export const refineCost = (gm, deepest = Infinity) => (gm && gm.gem2 && gm.t < refineCap(deepest) ? LEGENDARY.refine[gm.t] : 0);
// total dust still needed to bring a legendary gem to the cap
export const refineTotal = (gm, deepest = Infinity) => (gm && gm.gem2 ? LEGENDARY.refine.slice(gm.t, refineCap(deepest)).reduce((a, b) => a + b, 0) : 0);
// where refining past tier `t` unlocks: { diff, depth } (the first difficulty tier, from the current one on, and
// the depth of it where the cap rises above t), or null when nothing ever goes past t
export function refineUnlock(t, from = RUN.diff) {
  for (const d of DIFFICULTIES.slice(DIFFICULTIES.indexOf(from))) {
    let prev = 0;
    for (const [x, cap] of d.refineTo || []) { if (cap > t) return { diff: d, depth: prev + 1 }; prev = x; }
  }
  return null;
}
// the name a legendary gem carries at a tier
export const legendaryName = (gm, t = gm.t) => `Legendary ${GEM_TIERS[t - 1]} ${GEMS[gm.gem].name}-${GEMS[gm.gem2].name}`;
// a preview copy of a legendary gem one tier higher (the altar refines the real gem in place)
export const refinedGem = (gm) => ({ ...gm, t: gm.t + 1, name: legendaryName(gm, gm.t + 1) });
// [colour, power] pairs a gem contributes; power already includes Seraphic awakening
export const gemParts = (gm) => (gm.gem2
  ? [[gm.gem, gemPower(gm) * LEGENDARY.split], [gm.gem2, gemPower(gm) * LEGENDARY.split]]
  : [[gm.gem, gemPower(gm)]]);
// one number to compare gems by: total power over its colours
export const gemScore = (gm) => (gm ? gemParts(gm).reduce((s, [, t]) => s + t, 0) : 0);
// effect text of a gem in a slot kind: 'w' weapon, 'a' armor, 'b' spellbook, 's' shield
export const gemEffect = (gm, k) => gemParts(gm).map(([c, t]) => GEMS[c][k](t)).join(', ');
// Gem effects a path never uses: the Mystic's wand bolts ignore weapon damage. Sapphire was listed for the Blade and
// the Hunter until ADR 0094: their skills and their heal cost mana, so mana on hit and max mana count for every path.
// Keyed by socket kind: 'w' weapon (and quiver), 'a' armor, 's' shield,
// 'b' spellbook. Such a gem still works in the socket, it just doesn't count as an upgrade.
export const DEAD_GEMS = {
  magic: { w: ['ruby'] },
};
export const gemUseful = (path, colour, k) => !DEAD_GEMS[path]?.[k]?.includes(colour);
// a gem's power in one socket kind, counting only the colours the path can use there
// a stat (GEM_STATS id) the path never uses in that socket kind: every colour giving it there is dead
export const deadStat = (path, k, id) => GEM_COLOURS.every((c) => !(id in gemSpec(c, k)) || !gemUseful(path, c, k));
export const gemValue = (gm, path, k) => (gm ? gemParts(gm).reduce((s, [c, t]) => s + (gemUseful(path, c, k) ? t : 0), 0) : 0);

// Identical gems stack in the bag (Chris, 2026-12-19): same colour(s) and tier share one stack, `n` counts them.
// Gems live in their own pouch (ADR 0031): they share `p.bag` with the gear but never count against the bag's
// places and stacks have no cap, so one colour and tier is always exactly one stack.
export const gemStackKey = (gm) => `${gemKind(gm)}:${gm.t}`;
// the colour(s) of a gem without its tier: 'ruby', or 'ruby+topaz' for a legendary (colours sorted)
export const gemKind = (gm) => [gm.gem, gm.gem2].filter(Boolean).sort().join('+');
export const stackCount = (it) => it?.n || 1;
// gear in a bag: the places that count against PLAYER.bagSize (gems don't)
export const gearCount = (bag) => bag.reduce((n, it) => n + (it.kind === 'gem' ? 0 : 1), 0);
// Put an item into a bag: a gem joins its stack (or starts one) and always fits. Returns false if there is no room.
export function bagAdd(bag, it, size) {
  if (it.kind === 'gem') {
    const k = gemStackKey(it);
    const st = bag.find((b) => b !== it && b.kind === 'gem' && gemStackKey(b) === k);
    // a locked gem keeps the stack it joins locked (ADR 0028): collecting for fusion stays safe from sacrifice
    if (st) { st.n = stackCount(st) + stackCount(it); if (it.locked) st.locked = true; return true; }
    bag.push(it); return true;
  }
  if (gearCount(bag) >= size) return false;
  bag.push(it); return true;
}
// Saves from before the pouch could hold two stacks of one kind (the old cap of 99): merge them into one.
// Older legendaries are brought in line with ADR 0050 first: colours in pair order, tier at least LEGENDARY.min.
export function mergeGemStacks(bag) {
  for (const it of bag) {
    if (it.kind !== 'gem' || !it.gem2) continue;
    [it.gem, it.gem2] = pairOrder(it.gem, it.gem2);
    it.t = Math.max(it.t, LEGENDARY.min);
    it.name = legendaryName(it);
  }
  for (let i = bag.length - 1; i >= 0; i--) {
    const it = bag[i]; if (it.kind !== 'gem') continue;
    const st = bag.find((b, j) => j < i && b.kind === 'gem' && gemStackKey(b) === gemStackKey(it));
    if (st) { st.n = stackCount(st) + stackCount(it); if (it.locked) st.locked = true; bag.splice(i, 1); }
  }
  return bag;
}
// take one gem off a bag stack: the stack itself if it was the last one, else a fresh single copy
export function takeOneGem(bag, st) {
  if (stackCount(st) <= 1) { bag.splice(bag.indexOf(st), 1); delete st.n; return st; }
  st.n -= 1;
  const one = { ...st, id: nextId() }; delete one.n; return one;
}
export const gemCss = (gm) => GEMS[gm.gem].css;
// summed stats of a gem in a slot kind (both colours of a legendary gem; same stat adds up)
export function gemStats(gm, k) {
  const out = {};
  if (gm) for (const [c, t] of gemParts(gm)) for (const [id, v] of Object.entries(GEMS[c].stats[k](t))) out[id] = (out[id] || 0) + v;
  return out;
}
// what changes when gem `next` replaces gem `cur` (either may be null) in a slot kind, biggest gain first:
// [{ id, d, text, sign }], `d` in "more is better" terms
export function gemSwapDelta(cur, next, k) {
  const a = gemStats(cur, k), b = gemStats(next, k);
  return [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .map((id) => ({ id, d: (b[id] || 0) - (a[id] || 0) }))
    .map((x) => ({ ...x, ...statDelta(x.id, x.d) }))
    .filter((x) => x.sign !== 0)
    .sort((x, y) => y.sign - x.sign);
}
export const gemName = (gm) => (gm.gem2 ? `${GEMS[gm.gem].name}-${GEMS[gm.gem2].name}` : GEMS[gm.gem].name);

// ---------------------------------------------------------------- items
// Loot on a depth that was reset (stairs.js / ADR 0012: the hero went two depths further, so the depth was
// forgotten and rebuilt): the usual amount, but none of the best a depth can give, so walking back up to farm
// pays less than going on. main.js sets `il` to the depth's normal item level there and 0 everywhere else.
//   no item above `il` (the +1 of elites and secret rooms is gone), no top rolls (`roll` caps the stat roll
//   below the 1.14 "top roll" mark), and gems one tier below the best the depth drops
export const LOOT_CAP = { il: 0, roll: 1.1, jewel: 1.05 };
export const scaleFor = (il) => 1 + 0.32 * (il - 1);
const MAT = (il) => (il <= 3 ? 'Iron' : il <= 6 ? 'Infernal' : 'Seraphic');
const ADJ = ['Keen', 'Grim', 'Sturdy', 'Gilded', 'Ancient', 'Brutal', 'Swift', 'Hallowed', 'Notched', 'Runed'];

// Weapons. Main hand: sword or axe (Blade), bow or crossbow (Hunter) or wand (Mystic). Off hand: shield
// (Blade), quiver (Hunter) or spellbook (Mystic). spd = attacks per second relative to the sword.
// The quiver is passive like the spellbook: it adds bow damage (`power`, %) and has two sockets whose
// gems work like gems in the bow. The shield (ADR 0013) is passive too: it adds `armor` and has two
// sockets whose gems work like gems in body armor; it carries the Blade's Shield Charge.
// Axe vs sword: the axe hits ~30% harder per blow (alpha strike), the sword keeps ~7% more damage per second.
export const WEAPONS = {
  sword: { slot: 'main', base: 14, spd: 1, sockets: 1, nouns: ['Sword', 'Blade', 'Falchion', 'Longsword'] },
  axe:   { slot: 'main', base: 18.2, spd: 0.72, sockets: 1, nouns: ['Axe', 'Hatchet', 'Cleaver', 'Bearded Axe'] },
  wand:  { slot: 'main', base: 9, spd: 1, sockets: 1, nouns: ['Wand', 'Rod', 'Scepter', 'Focus'] },
  bow:   { slot: 'main', base: 10, spd: 1, sockets: 1, nouns: ['Bow', 'Longbow', 'Recurve', 'Warbow'] },
  // the Hunter's other weapon (Chris): crossbow vs bow is axe vs sword, higher alpha strike, ~7% less damage per second
  crossbow: { slot: 'main', base: 13, spd: 0.72, sockets: 1, nouns: ['Crossbow', 'Arbalest', 'Repeater', 'Latchbow'] },
  tome:  { slot: 'off', sockets: 2, nouns: ['Spellbook', 'Grimoire', 'Codex', 'Tome'] },
  quiver: { slot: 'off', sockets: 2, nouns: ['Quiver', 'Arrow Case', 'Fletcher\'s Quiver', 'Bolt Sheath'] },
  shield: { slot: 'off', sockets: 2, nouns: ['Shield', 'Buckler', 'Kite Shield', 'Heater', 'Round Shield'] },
};
// passive off-hand items: no attack of their own, `power` (tome, quiver) or `armor` (shield) instead of `dmg`
export const isPassive = (kind) => kind === 'tome' || kind === 'quiver' || kind === 'shield';
// shield armor per item level step: about 40 % of a body armor of the same level
export const SHIELD_ARMOR = 5;
// weapons that shoot arrows / bolts
export const isRanged = (kind) => kind === 'bow' || kind === 'crossbow';
// which hand a weapon kind goes into (the path argument stays for callers; since the Blade lost its bow
// sidearm every kind has one fixed hand)
export const slotOf = (kind, _path) => WEAPONS[kind].slot;
// the damage multiplier that bow-school jewelry feeds: the Hunter's weapon hand; for the other paths an
// unused one, so off-path Hunt jewelry does nothing for them (it used to feed the Blade's sidearm)
export const bowSlot = (path) => (path === 'bow' ? 'main' : 'off');
export const SLOT_KINDS = {
  main: { sword: ['sword', 'axe'], bow: ['bow', 'crossbow'], magic: ['wand'] },
  off: { sword: ['shield'], bow: ['quiver'], magic: ['tome'] },
};
export const isWeapon = (it) => !!(it && WEAPONS[it.kind]);
// The character level an item asks for (ADR 0131). Items of Nightmare (item level 9 up) need level 3, those of Judgement
// (17 up) level 5: every hero who ascends is past that, but a fresh one cannot pick up a bow there and walk through.
export const ITEM_LEVELS = [[17, 5], [9, 3]];
export const levelNeeded = (it) => (it && it.kind !== 'gem' ? ITEM_LEVELS.find(([il]) => (it.il || 1) >= il)?.[1] ?? 1 : 1);
export const canEquip = (it, path) => {
  const w = WEAPONS[it.kind];
  return !w || SLOT_KINDS[slotOf(it.kind, path)][path].includes(it.kind);
};
export function makeWeapon(kind, il, opts = {}) {
  const w = WEAPONS[kind];
  const roll = opts.roll ?? rand(0.9, LOOT_CAP.il ? LOOT_CAP.roll : 1.18);
  const name = opts.name || `${pick(ADJ)} ${MAT(il)} ${pick(w.nouns)}`;
  const it = { id: nextId(), kind, il, gems: Array(w.sockets).fill(null), name };
  if (kind === 'shield') it.armor = Math.max(1, Math.round(SHIELD_ARMOR * scaleFor(il) * roll));
  else if (isPassive(kind)) it.power = Math.max(1, Math.round((8 + 3 * il) * roll));
  else it.dmg = Math.max(1, Math.round(w.base * scaleFor(il) * roll));
  return it;
}
export function makeArmor(il, opts = {}) {
  const roll = opts.roll ?? rand(0.9, LOOT_CAP.il ? LOOT_CAP.roll : 1.18);
  const armor = Math.max(1, Math.round(12 * scaleFor(il) * roll));
  const noun = pick(['Mail', 'Cuirass', 'Plate', 'Hauberk', 'Brigandine']);
  return { id: nextId(), kind: 'armor', il, armor, gems: [null, null, null], name: opts.name || `${pick(ADJ)} ${MAT(il)} ${noun}` };
}
export function makeJewel(kind, il, school) {
  const hi = LOOT_CAP.il ? LOOT_CAP.jewel : 1.15;
  const power = kind === 'ring'
    ? Math.round((6 + 2.5 * il) * rand(0.85, hi))
    : Math.round((10 + 4 * il) * rand(0.85, hi));
  return { id: nextId(), kind, il, school, power, gems: [null], name: `${kind === 'ring' ? 'Ring' : 'Amulet'} of ${SCHOOL_NAME[school]}` };
}
export function makeGem(il, forceTier) {
  let t = dropTierFor(il);
  if (t > 1 && Math.random() < 0.3) t--;
  // harder tiers: a Perfect drop deep enough can be a Seraphic gem instead
  if (t === 3 && il - ilShift() >= 5 && Math.random() < RUN.diff.seraphic) t = 4;
  // tiers above Seraphic (Nightmare: Halcyonic, Judgement: Empyrean too): rare from depth 1, likelier deeper
  const L = Math.max(1, il - ilShift());
  for (const [ht, c] of RUN.diff.high || []) if (Math.random() < c.base + c.perDepth * (L - 1)) { t = Math.max(t, ht); break; }
  if (LOOT_CAP.il) t = Math.max(1, dropTierFor(il) - 1); // reset depth: never its best gems
  if (forceTier) t = forceTier;
  const gem = pick(Object.keys(GEMS));
  return { id: nextId(), kind: 'gem', gem, t, il, name: `${GEM_TIERS[t - 1]} ${GEMS[gem].name}` };
}
// The best gem tier a dungeon drop at item level `il` can be right now (mirrors makeGem): the depth's own top tier,
// Seraphic where it can replace a Perfect gem, the harder tiers' rare high tiers, one less on reset depths.
// Drives the medium light beam over a top-tier gem (juice.js dropGrade, ADR 0081).
export function gemTopTier(il) {
  if (LOOT_CAP.il) return Math.max(1, dropTierFor(il) - 1);
  let t = dropTierFor(il);
  if (t === 3 && il - ilShift() >= 5 && RUN.diff.seraphic > 0) t = 4;
  for (const [ht] of RUN.diff.high || []) t = Math.max(t, ht);
  return t;
}
export function makeLegendaryGem(il, t) {
  const keys = Object.keys(GEMS);
  const [gem, gem2] = pairOrder(...((a) => [a, pick(keys.filter((k) => k !== a))])(pick(keys)));
  const gm = { id: nextId(), kind: 'gem', gem, gem2, legendary: true, t, il };
  gm.name = legendaryName(gm);
  return gm;
}
// Smart loot (Chris, 2026-12-21, ADR 0078): a dropped weapon kind or ring/amulet school of your own class is
// `own` times as likely as one of another class. Gems and armor are class-neutral and never weighted.
// weapon 7.2 / jewel 4.7 keep the odds rollLoot had before (Hunter: 81 % own weapons, 70 % own-school jewelry).
export const SMART_LOOT = { weapon: 7.2, jewel: 4.7 };
const ownPick = (all, mine, w) => {
  let r = Math.random() * all.reduce((s, k) => s + (mine.includes(k) ? w : 1), 0);
  for (const k of all) if ((r -= mine.includes(k) ? w : 1) < 0) return k;
  return all[all.length - 1];
};
// chance that a dropped weapon / ring or amulet is for `path` (the Lab and the README quote these)
export const smartLootOdds = (path) => {
  const kinds = Object.keys(WEAPONS), mine = [...SLOT_KINDS.main[path], ...SLOT_KINDS.off[path]];
  const w = SMART_LOOT.weapon * mine.length, j = SMART_LOOT.jewel;
  return { weapon: w / (w + kinds.length - mine.length), jewel: j / (j + 2) };
};
export function rollLoot(il, path) {
  if (LOOT_CAP.il) il = Math.min(il, LOOT_CAP.il);
  const r = Math.random();
  const school = () => ownPick(['sword', 'bow', 'magic'], [path], SMART_LOOT.jewel);
  const yours = [...SLOT_KINDS.main[path], ...SLOT_KINDS.off[path]];
  if (r < 0.40) return makeGem(il);
  if (r < 0.70) return makeWeapon(ownPick(Object.keys(WEAPONS), yours, SMART_LOOT.weapon), il);
  if (r < 0.83) return makeArmor(il);
  if (r < 0.94) return makeJewel('ring', il, school());
  return makeJewel('amulet', il, school());
}

export const ITEM_COLOR = {
  sword: 0xdfe6ee, axe: 0xc8ccd4, wand: 0xb88aff, tome: 0x8a5a3a, quiver: 0x9a6a3a, shield: 0xb8c4d4, bow: 0xc89a5a, crossbow: 0x8a6a4a, armor: 0x9aa8b8, ring: 0xffd65a, amulet: 0xff9ad8, key: 0xffd24a,
};

// ---------------------------------------------------------------- player tuning
export const PLAYER = {
  baseHp: 100, baseMana: 60, manaRegen: 1.6, speed: 5.4,
  dodgeTime: 0.32, dodgeSpeed: 13.5, dodgeCd: 0.8, iframes: 0.3,
  swordTime: 0.30, swordRange: 1.9, swordArc: 2.2,
  bowCd: 0.5, arrowSpeed: 21,
  // the Hunter's Multishot (X): a fan of weaker arrows on its own cooldown
  multishot: { arrows: 3, spread: 0.32, dmg: 0.55, cd: 1.1, cost: 12, repeat: 1 }, // cost: mana (Chris; 8 until ADR 0121), its hits bring none; repeat: damage x for each further arrow of the same fan on one foe (1 = none)
  axeTime: 0.30 / 0.72, boltCd: 0.38, boltSpeed: 17, wandSpell: 2.0,
  novaCost: 18, novaCd: 1.4, novaRadius: 3.2, novaMul: 0.7,
  spellCost: 22, spellBase: 22, spellRadius: 2.3, spellSpeed: 13, spellCd: 0.55, offPathSpell: 0.55,
  healCost: 28, healFrac: 0.35,
  // critical hits (Chris, 2026-12-20, ADR 0060): every hero hit and spell rolls `chance` (a natural 20 on a d20) to
  // deal `mul` x damage. Amethyst raises both: in armor the chance, on the weapon side the multiplier.
  crit: { chance: 0.05, mul: 1.15 },
  // life steal (Emerald) as leech, after Path of Exile (Chris, 2026-12-20, ADR 0046): a hit does not heal at once.
  // What it steals goes into a pool that flows into life at no more than `rate` of max life per second; the pool
  // holds at most `pool` of max life and empties the moment life is full, so leech never banks healing and a big
  // burst still hurts. Small foes give `instant` of their leech right away (so you see it work); elites, named
  // foes, guardians and keybearers give only `elite` of the normal leech, the Archon `boss`.
  leech: { rate: 0.06, pool: 0.35, instant: 0.2, elite: 0.5, boss: 0.3 },
  // heal cooldown per path: long for the Blade, medium for the Hunter, short for the Mystic
  healCd: { sword: 12, bow: 7, magic: 3 },
  // the Hunter's path bonus (Hunter buff 2026-12-19: was +30% damage and no life, the weakest path by far
  // in the balance simulator and the one the threat shift hit hardest)
  // dodge: the Hunter's roll is this much faster, so it covers 150% of the distance in the same time (Chris'
  // idea: the roll becomes the Hunter's own way to open distance and keep shooting)
  // dodgeCd: the Hunter's base roll cooldown is longer (Chris, in exchange for Fleetfoot); roll: cooldown cut per
  // Fleetfoot level-up (multiplies), so 0.92 s -> 0.78 / 0.66 / 0.56 s
  // power: a multiplier on every hit the path deals, vigor: on its max life (both 1; for experiments in the
  // Balancing Lab, js/tuning.js, so "this path 20 % stronger" is one number)
  hunter: { bowDmg: 0.3, bowSpd: 0.25, life: 20, dodge: 1.5, dodgeCd: 1.15, roll: 0.15, power: 1, vigor: 1 },
  // the Blade's kit (ADR 0013): X = Cleave, a wide sweeping blow that hits everything in a broad arc;
  // Y = Shield Charge, a short dash shield-first that bowls foes over and stuns them
  cleave: { arc: 4.4, range: 2.7, dmg: 1.1, kb: 7.5, time: 0.38, cd: 2.5, cost: 12 },
  // the Blade's path bonus on top of +30 % damage (Chris, 2026-12-19, ADR 0026): +20 % attack speed for
  // sword and axe (combo, Cleave), about +20 % damage per second; it played "like wading through tar"
  // dmg (+30 % sword and axe damage) and life (+30) are the rest of its path bonus; power and vigor as for the Hunter
  blade: { atkSpd: 0.2, dmg: 0.3, life: 30, power: 1, vigor: 1 },
  // the Mystic's path bonus: +30 % magic damage, +40 mana, +5 mana per second, cheaper burst and heal, a 1.3 x
  // heal and a shorter burst cooldown; power and vigor as for the Hunter
  mystic: { dmg: 0.3, mana: 40, manaRegen: 5, spellCost: 15, healCost: 22, heal: 1.3, spellCd: 0.4, power: 1, vigor: 1 },
  charge: { dist: 4.6, time: 0.26, width: 1.05, dmg: 0.9, kb: 14, stun: 1.2, eliteStun: 0.5, cd: 6, cost: 16 },
  // the Shield Charge as the Blade's centrepiece (Chris, 2026-12-19, ADR 0038):
  // slam: where the rush ends, the shield slams the ground; every foe within `r` takes `dmg` weapon damage and
  //   small foes are hurled away at `kb` (tough ones at `toughKb`, brutes and the Archon stand firm)
  // hurl: a foe the charge flings or the slam hurls flies for up to `t` s; hitting a wall deals `wall` weapon
  //   damage and stuns for `stun` s, hitting another foe deals `foe` to both and passes `pass` of the speed on
  // refund: each kill by the charge (rush, slam or a hurled impact) and each red wind-up it breaks takes this
  //   much off the cooldown, so a good charge chains into the next one
  // after: Momentum, right after the rush: `t` s of `dmg` more weapon damage and `guard` less damage taken
  chargeX: {
    slam: { r: 2.4, dmg: 0.5, kb: 22, toughKb: 9 },
    hurl: { t: 0.5, wall: 0.7, foe: 0.45, stun: 0.7, pass: 0.6 },
    refund: { kill: 1.5, interrupt: 2 },
    after: { t: 2.5, dmg: 0.25, guard: 0.25 },
  },
  // the Hunter's Fury (Chris, 2026-12-19, ADR 0038): rolling out of a red warning before it fires makes the Hunter
  // furious for `t` s: `dmg` more weapon damage. Rolling out is enough (Chris, 2026-12-20): a warning counts if the
  // hero stood in it up to `grace` s before the roll, or it covers the hero during the roll; the hero must be out
  // of it by the end of the roll plus `after` s
  fury: { t: 1.2, dmg: 0.4, grace: 0.4, after: 0.2 },
  // Resonance procs of the Hunter (ADR 0076, js/resonance.js): with a full 3/3 set every arrow rolls each unlocked
  // effect on its own. The chance climbs from `from` to `to` with the set's strength (amulet + both rings of the
  // path, RES_STRENGTH) and each difficulty unlocks one: Normal pierce, Nightmare chain, Judgement detonate.
  //   pierce:   the arrow passes through every foe in its line
  //   chain:    on its first hit the arrow arcs on to `jumps` foes within `range` m at `dmg` of its damage
  //   detonate: on its first hit the arrow explodes: +`bonus` on the target, `splash` to foes within `radius` m
  //   triple:   a flat `chance` that a normal shot fires two more arrows `spread` rad to the sides (any difficulty)
  //   show:     seconds a proc stays on the hero ring (its bar), repeats within it stack (Chain ×3)
  resonance: { triple: { chance: 0.25, spread: 0.2 }, pierce: { from: 0.05, to: 0.25 }, chain: { from: 0.05, to: 0.25, jumps: 2, dmg: 0.75, range: 5 },
    detonate: { from: 0.05, to: 0.2, bonus: 0.6, splash: 0.6, radius: 2.5 }, show: 1.4 },
  // the Blade's shield (ADR 0020): Y raises a block at once; let go within `tap` s and it was a Shield Charge.
  // Holding blocks hits from the front (within `arc` rad of where the hero faces): `reduce` of the damage is
  // stopped for `mana` per blocked hit (no mana: the guard breaks for `breakT` s). A hit inside the first
  // `perfect` s of a fresh raise is a perfect block: nothing gets through, and the next blow that lands
  // within `parryWin` s after the shield comes down deals `parryMul` x damage. While blocking the hero moves at
  // `move` x speed and turns at `turn` rad/s. `ranged`: the shield always stops that share of ranged damage
  // from the front, raised or not.
  // a normal hit on a foe winding up a red-telegraphed attack breaks it with this chance (ADR 0034);
  // named elites, keybearers and crowned guardians use `tough`; the Archon can't be interrupted
  interrupt: { chance: 0.2, tough: 0.08 },
  block: { tap: 0.2, perfect: 0.15, arc: 1.22, reduce: 0.7, mana: 4, breakT: 0.8, move: 0.45, turn: 7, parryMul: 1.5, parryWin: 1.0, ranged: 0.3 },
  bagSize: 16,
};

// The Hunter's snare trap (Y), see js/trap.js. Elites break free sooner, but while held they take extra
// damage (Chris 2026-12-20, ADR 0045): the trap is the Hunter's answer to elite fights.
export const TRAP = {
  cost: 18,        // mana
  cd: 6,           // seconds between traps
  hintRange: 16,   // HUD: the trap slot blinks while a named elite or Uber Elite within this reach (m) is awake and the trap is ready
  max: 2,          // traps on the ground at once (the oldest goes when you set a third)
  arm: 0.5,        // seconds before it bites
  radius: 0.85,    // trigger reach around the trap
  hold: 2.5,       // seconds an ordinary foe is held (no damage bonus on them)
  eliteHold: 2.0,  // named elites, Uber Elites, crowned guardians, Uniques (Chris 2026-12-22: was 1.5)
  eliteBonus: 0.32, // extra damage a held elite takes from every hit (+32 %); ordinary foes get none
  life: 40,        // seconds an unsprung trap lies around
  // the snap is a small vortex (ADR 0036): ordinary small foes around it are dragged into the jaws and held,
  // so a Multishot fan catches the whole knot. Named elites, keybearers, crowned guardians, big foes
  // (brutes, r > maxR) and the Archon are not pulled.
  pull: { radius: 4.5, time: 0.4, hold: 2.1, maxR: 0.6 }, // time + hold = the 2.5 s small foes are held
  // emergency switch: set the trap while a foe within snapReach winds up a red attack (or tells a pounce,
  // rush or leap) and it is flung under that foe and bites at once, breaking the attack. A tough foe caught
  // like this is held breakHold instead of eliteHold (and takes eliteBonus all that time).
  snapReach: 3.5,
  breakHold: 2.7,
};

// ---------------------------------------------------------------- town
// Town portal, Fountain of Renewal, Altar of Sacrifice (items -> dust), Altar of Chance (dust -> gem).
export const TOWN = {
  portalChannel: 3.0,      // seconds standing still to open a town portal
  portalAlertRange: 16,    // no portal while an alerted enemy is this close
  // dust per sacrificed item: base + perLevel * item level; gems by tier
  dust: {
    sword: [4, 2], axe: [4, 2], wand: [4, 2], tome: [5, 2.2], quiver: [5, 2.2], shield: [5, 2.2], bow: [4, 2], crossbow: [4, 2], armor: [5, 2.4], ring: [5, 2.5], amulet: [7, 3],
    gem: [0, 12, 30, 70, 160, 360, 800],
  },
  // Altar of Chance stakes. Odds are relative to the best tier the dungeon drops at your deepest depth:
  //   capChance: one tier above that (the cap; Seraphic in heaven)
  //   topChance: the best dungeon tier; the rest is one tier lower
  //   legendary: chance that the gem is a two-colour legendary gem instead; its tier follows the depth
  //              (`legendaryTierFor`), not the roll, see LEGENDARY
  // Gem fusion at the Altar of Sacrifice, Fuse tab (Chris, 2026-12-19): three identical gems of tier t become one of tier t+1,
  // for fuse[t] dust. Deterministic, so a fusion into the top tier costs more than the Grand offering's gamble.
  // Capped like the altar's gifts: never above one tier beyond the best gem of your deepest depth.
  // Nightmare and Judgement (DIFFICULTIES[].fuseTo, Chris 2026-12-20): Mother Wenna fuses up to tier V / VI from
  // depth 1 on, whatever the depth; the two extra steps cost fuse[4] / fuse[5].
  fuse: [0, 30, 130, 340, 900, 2400],
  fuseCount: 3,
  //   costPerfect: the price once Perfect gems are the best drop (ADR 0115). Sold back, a Small offering returns ~39
  //              dust there, so at 40 a legendary would be nearly free. See stakeCost.
  stakes: [
    { name: 'Small offering', cost: 40, costPerfect: 70, capChance: 0, topChance: 0.25, legendary: 0.03 },
    { name: 'Generous offering', cost: 110, capChance: 0.015, topChance: 0.55, legendary: 0.08 },
    { name: 'Grand offering', cost: 260, capChance: 0.05, topChance: 0.75, legendary: 0.16 },
  ],
};
export function dustValue(it) {
  if (it.kind === 'gem') return Math.round((TOWN.dust.gem[it.t] || 0) * (it.gem2 ? LEGENDARY.dust : 1)) * stackCount(it);
  const d = TOWN.dust[it.kind]; if (!d) return 0;
  return Math.round(d[0] + d[1] * (it.il || 1));
}
// best gem tier the dungeon drops at the deepest depth reached this run, on the current difficulty tier
// (item level, not the raw depth: after ascending, Nightmare depth 2 already drops Perfect gems)
export const gemTopFor = (deepest) => dropTierFor(lootLevel(deepest));
// highest tier the Altar of Chance grants or the Altar of Sacrifice fuses, given the deepest depth reached this run
export const altarGemCap = (deepest) => Math.min(MAX_ALTAR_TIER, gemTopFor(deepest) + 1);
// first depth of this run at which a stack of tier t may be fused (null: never, t is at the altar ceiling)
export function fuseDepthFor(t) {
  for (let L = 1; L <= 99; L++) if (fuseCap(L) > t) return L;
  return null;
}
// highest tier Mother Wenna fuses into: the altar cap on Normal, a fixed tier on Nightmare (V) and Judgement (VI)
export const fuseCap = (deepest) => Math.max(altarGemCap(deepest), RUN.diff.fuseTo || 0);
// can this bag stack be fused right now? (enough gems, below the cap)
export const canFuse = (it, deepest) => it.kind === 'gem' && stackCount(it) >= TOWN.fuseCount && it.t < fuseCap(deepest);
// the gem three of `st` fuse into: same colour(s), one tier higher
export function fusedGem(st) {
  const t = st.t + 1;
  const name = st.gem2 ? `Legendary ${GEM_TIERS[t - 1]} ${GEMS[st.gem].name}-${GEMS[st.gem2].name}` : `${GEM_TIERS[t - 1]} ${GEMS[st.gem].name}`;
  return { id: nextId(), kind: 'gem', gem: st.gem, ...(st.gem2 ? { gem2: st.gem2, legendary: true } : {}), t, il: st.il, name, ...(st.locked ? { locked: true } : {}) };
}
// dust for a stake, given the deepest depth reached this run (ADR 0115)
export const stakeCost = (stake, deepest) => (stake.costPerfect && gemTopFor(deepest) >= 3 ? stake.costPerfect : stake.cost);
// Roll a gem tier for a stake. `deepest` = deepest depth reached this run.
export function rollGambleTier(stake, deepest) {
  const top = gemTopFor(deepest);
  const cap = altarGemCap(deepest);
  const r = Math.random();
  if (r < stake.capChance) return cap;
  if (r < stake.capChance + stake.topChance) return top;
  return Math.max(1, top - 1);
}

// ---------------------------------------------------------------- upgrade signals and bad-luck protection
// Presentation of upgrades (arrow, label, sound) lives in js/upgrades.js. LUCK is the one balance lever there:
// if no real upgrade for your class (gear, not gems) has dropped for a while, the next item drop is
// re-forged into one. Game time in the dungeon only; the town and menus don't count.
export const LUCK = {
  softAfter: 100,   // seconds without a class upgrade before protection starts to kick in
  hardAfter: 210,   // ... and by now the next item drop is guaranteed to be one
  minGain: 0.05,    // what counts as a real upgrade: at least 5% better than what you wear (or an empty slot)
  labelRange: 6.5,  // ground labels show for items this close to the hero
  labelMax: 4,      // ... at most this many at once
};
