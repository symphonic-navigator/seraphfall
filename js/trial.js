// Depth Trials (ADR 0059): play one depth for real, as often as it takes, to tune how hard it is.
//
// Chris, 2026-12-20: "We tune the game on one class (the Hunter) so that every depth is crisp with the best gear a
// player could have by the end of the depth before. Start a depth straight away with a gear set, play it, turn four
// knobs, play it again." A trial is a real run of one depth (real level, real foes, real game code), with:
//
//   a hero      path, hero, character level, level-up picks and every piece of gear: the depth's default set
//               (the best gear realistically reachable by the end of the depth before), a named set (the Balancing
//               Lab's character library, so the Lab can fight with it too) or a snapshot of a dev run
//   a depth     1-8 on a difficulty tier, built from a seed that is kept, so a replay meets the same layout, the same
//               foes in the same places (a new layout is one button away)
//   four knobs  multipliers on top of the shipped numbers (trialmul.js): damage and life of normal foes, damage and
//               life of elites + Uber Elites. They are kept per difficulty tier and depth, and can be turned during
//               the trial (F7): damage applies at once, life rescales every living foe.
//
// A trial ends when the hero takes the stairs down (cleared), dies, or beats the Archon. The result (time, damage
// taken, lowest life, heals, kills, the multipliers, Chris' verdict) is kept in this browser and saved to the
// artifact database (collection `trials`) for Claude. The multipliers of every depth together are the tuning table
// that later goes into the game's own numbers.
//
// In dev mode every new depth of a normal run is also snapshotted (hero and gear at the depth's start), so a depth
// that just felt wrong can be replayed as a trial. A trial never touches the save slots; a reload during a trial
// starts it again from the depth's start.
import { G } from './state.js';
import { TM, trialFitHp, shipFor, runShip, proposedFor, curveFor } from './trialmul.js';
import {
  PATHS, PLAYER, HEROES, HERO_ORDER, DIFFICULTIES, RUN, MAX_LEVEL, MAX_GEM_TIER, SLOT_KINDS, GEMS, GEM_TIERS, LEVEL_CHOICES, XP_TABLE, dropTierFor,
  LEGENDARY, pairOrder, legendaryName, nextId, bumpId, bagAdd, biomeFor,
} from './data.js';
import { heroSheet, characterFromHero, characterKit, defaultCharacter, listLib, getLib, putLib, deleteLib } from './lab.js';
import { gearSheet, SIM_COLOURS } from './gearsim.js';
import { SCALE, SCALE_SET, scaleTrial, scaleSet, scaledMults, isAnchor } from './scaletrial.js';
import { computeStats, setHeroWeapons } from './entities.js';
import { DEV } from './dev.js';
import { In } from './input.js';
import { show, toast } from './ui.js';
import { sfx } from './audio.js';
import { MODIFIERS, omenFits, syncOmenFoes } from './modifiers.js';
import { UNIQUES, UNIQUE_DEPTHS, uniquesFor, uniqueLabel } from './uniques.js';
import { recOn, setRec, flushFightRec } from './fightrec.js';
import { BOSS_REF, isArchonTest, isBossTest, testDepth, testLabel, bossSets, bossPick, bossTestHtml, bossNextHtml, placeBossTest, bossTestWon } from './bosstest.js';

// ---------------------------------------------------------------- constants
export const TRIAL = {
  keepHeroes: 24, // heroes kept automatically at the end of a depth
  store: 'seraphfall.trial',     // localStorage: multipliers, setup, seeds, snapshots, results
  live: 'seraphfall.trial.live', // sessionStorage: a trial is being played in this tab (a reload restarts it)
  collection: 'trials',          // artifact database collection for results and the tuning table
  min: 0.25, max: 20,            // multiplier range (elite life: x6.75 on Normal, about x10 on Nightmare, ADR 0116)
  keepResults: 300,              // results kept in this browser
  // character level a hero could have by the end of the depth before (index = depth - 1), per difficulty tier;
  // XP_TABLE's plan (ADR 0098): 2 in depth 3, 3 in depth 5, 4 late in depth 7 on Normal, 5-6 on Nightmare, 7-8 on Judgement
  level: [[1, 1, 1, 2, 2, 3, 3, 4], [4, 4, 4, 5, 5, 5, 6, 6], [6, 6, 7, 7, 7, 8, 8, 8]],
  roll: 1.12, jewelRoll: 1.1,    // "best realistically": good rolls, not perfect ones (drops roll 0.9-1.18)
  // level-up picks in order, per path
  picks: { sword: ['might', 'life', 'armor'], bow: ['might', 'life', 'roll'], magic: ['might', 'mana', 'life'] },
  // Gem tiers per socket a fairly good player carries into each Normal depth (index = depth - 1; 0 = empty socket):
  // tools/curve/gemset.py (ADR 0067), the median of 20,000 simulated runs where the player keeps the gear
  // simulator's colours and gets 80 % of the keep / sacrifice / fuse calls right, fusing by the Rule of Three up to
  // the altar's cap (II on depths 1-2, III on 3-6, IV on 7-8). The colours still come from the gear simulator.
  gems: [
    null,
    { main: [2], off: [2, 1], armor: [2, 1, 0] },
    { main: [2], off: [2, 2], armor: [2, 2, 1] },
    { main: [3], off: [3, 2], armor: [3, 2, 1] },
    { main: [3], off: [3, 3], armor: [3, 3, 2] },
    { main: [3], off: [3, 3], armor: [3, 3, 3] },
    { main: [3], off: [3, 3], armor: [3, 3, 3] },
    { main: [4], off: [4, 4], armor: [4, 4, 4] },
  ],
  // the same half way down a depth with a Unique (ADR 0088): half of that depth's drops too (tools/curve/bossgear.mjs)
  bossGems: { 2: { main: [2], off: [2, 1], armor: [2, 1, 0] }, 4: { main: [3], off: [3, 3], armor: [3, 3, 2] }, 6: { main: [3], off: [3, 3], armor: [3, 3, 3] }, 8: { main: [4], off: [4, 4], armor: [4, 4, 4] } },
  // a reference set taken from a real run instead of the gem model, which came out too strong for depth 4: what Chris wore
  // half way down it on 2026-12-22 (recorded fights 846-865), less what five gems leaked from the depth 2 good set had
  // added (one topaz and the amulet's amethyst a tier lower). Hunter on Normal only.
  bossReal: { 4: { lvl: 3, picks: { might: 2 }, roll: 1.1, il: { amulet: 3 }, gems: {
    main: [['sapphire', 3]], off: [['emerald', 3], ['emerald', 1]], armor: [['ruby', 3], ['topaz', 3], ['topaz', 2]],
    ring1: [['amethyst', 3]], ring2: [['amethyst', 3]], amulet: [['amethyst', 1]] } } },
  // the good set: the same pieces, but a player who has worked out the gems (Chris' own pick for depth 2, with a sapphire
  // in the bow, or there is no mana to heal with on a boss without orbs): colours per socket, all of tier `goodTier`
  goodTier: { 2: 2 },
  goodGems: { 2: { main: ['sapphire'], off: ['emerald', 'emerald'], armor: ['ruby', 'topaz', 'topaz'], ring1: ['amethyst'], ring2: ['amethyst'], amulet: ['amethyst'] } },
};
const KNOB_ROWS = [
  { k: 'nd', label: 'Normal foes · damage' }, { k: 'nh', label: 'Normal foes · life' },
  { k: 'ed', label: 'Elites + Uber Elites · damage' }, { k: 'eh', label: 'Elites + Uber Elites · life' },
  { k: 'ud', label: 'Uber Elites only · damage', note: 'on top of the elite knob' }, { k: 'uh', label: 'Uber Elites only · life', note: 'on top of the elite knob' },
  { k: 'pk', label: 'Pack size · foes per hall', note: 'on the next (re)start' },
  { k: 'sm', label: 'Uber Elite reinforcements', note: 'x 3 foes per call for aid (0.34 = 1, 0.67 = 2); 0 = none' },
];
// omens that act while the depth is built (spawned foes, extra packs): a change shows on the next (re)start
const OMEN_ON_BUILD = { frenzy: 1, ironhide: 1, horde: 1 };
const BAG0 = PLAYER.bagSize; // the bag as the game ships it (16 places)
const ONE = () => ({ nd: 1, nh: 1, ed: 1, eh: 1, ud: 1, uh: 1, pk: 1, sm: 1, bag: BAG0 });
const clone = (o) => JSON.parse(JSON.stringify(o));
const r2 = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const $ = (id) => document.getElementById(id);
const key = (tier, depth) => `${tier}:${depth}`;
const mulTxt = (m) => `×${m.toFixed(2)}`;
const pctTxt = (m) => { const p = Math.round((m - 1) * 100); return p === 0 ? '±0 %' : `${p > 0 ? '+' : ''}${p} %`; };
const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ---------------------------------------------------------------- store
let data = null;
function load() {
  if (data) return data;
  try { data = JSON.parse(localStorage.getItem(TRIAL.store) || 'null'); } catch (e) { data = null; }
  if (!data || typeof data !== 'object') data = {};
  data.v = 1; data.mults ||= {}; data.seeds ||= {}; data.snaps ||= {}; data.results ||= [];
  data.setup ||= { path: 'bow', hero: 'archer', tier: 0, depth: 1, set: 'default' };
  return data;
}
function persist() { try { localStorage.setItem(TRIAL.store, JSON.stringify(data)); } catch (e) { console.warn('[trial] not saved', e); } }
// a depth's trial values: what Chris set, else what the game ships for it (DEPTH_TUNE), else the difficulty
// curve's proposal (DEPTH_CURVE, ADR 0067), else 1
export function multsFor(tier, depth) { return { ...ONE(), ...proposedFor(tier, depth), ...(load().mults[key(tier, depth)] || {}) }; }
function setMults(tier, depth, m) {
  const clean = {};
  for (const { k } of KNOB_ROWS) clean[k] = k === 'sm' && +m[k] === 0 ? 0 : Math.min(TRIAL.max, Math.max(TRIAL.min, r2(+m[k] || 1)));
  clean.bag = Math.min(64, Math.max(4, Math.round(+m.bag || BAG0)));
  clean.om = Array.isArray(m.om) ? [...new Set(m.om.filter((k) => MODIFIERS[k]))] : null; // null = rolled as in a run
  load().mults[key(tier, depth)] = clean; persist();
  if (T && T.tier === tier && T.depth === depth) engage();
  return clean;
}

// ---------------------------------------------------------------- the scaling test (scaletrial.js, ADR 0116)
const refHero = (tier, depth) => scaleSet(defaultSet('bow', depth, tier), tier, depth);
// the values a depth of the test starts from: the anchor as it ships, the others by the formula from the anchor's
// values as they stand now, so a correction of the anchor carries over. No omens, so every try is the same fight.
export function scalePrepared(tier, depth) {
  const A = SCALE.anchor;
  if (isAnchor(tier, depth)) return { ...ONE(), ...shipFor(tier, depth), om: [] };
  const am = load().scaled?.[key(A.tier, A.depth)] ? multsFor(A.tier, A.depth) : scalePrepared(A.tier, A.depth);
  return { ...ONE(), ...scaledMults(am, tier, depth, refHero), om: [] };
}
const sameMults = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// changed by hand since it was prepared?
const scaleTouched = (tier, depth) => { const k = key(tier, depth), was = load().scaled?.[k]; return !!was && !sameMults(was, data.mults[k]); };
// put the prepared values in force, unless Chris has turned a knob since (`fresh`: also then)
function scalePrepare(tier, depth, fresh = false) {
  if (!fresh && scaleTouched(tier, depth)) return multsFor(tier, depth);
  const m = setMults(tier, depth, scalePrepared(tier, depth));
  (data.scaled ||= {})[key(tier, depth)] = clone(m); persist();
  return m;
}
function startScale(tier, depth, fresh = false) {
  if (!scaleTrial(tier, depth)) return null;
  scalePrepare(tier, depth, fresh);
  const s = load().setup;
  Object.assign(s, { path: 'bow', hero: HEROES[s.hero]?.path === 'bow' ? s.hero : 'archer', tier, depth, set: SCALE_SET }); persist();
  return begin({ ...s, uq: 'none' }); // the same foes on every scaling test: no boss
}
function scaleHtml() {
  const rows = SCALE.trials.map(({ tier, depth }) => {
    const D = DIFFICULTIES[tier], hand = scaleTouched(tier, depth), n = load().results.filter((r) => r.tierI === tier && r.depth === depth && r.setId === SCALE_SET).length;
    return `<button class="go" data-act="scale" data-tier="${tier}" data-d="${depth}"><span style="color:${D.css}">${D.name}</span> ${depth}${n ? ` <small>(${n} played)</small>` : ''}</button>${hand ? `<button data-act="scalereset" data-tier="${tier}" data-d="${depth}" title="your own values are in force; go back to the prepared ones">your values ↺</button>` : ''}`;
  });
  return `<div class="tcol" style="margin-bottom:12px"><h4 style="margin-top:0">Scaling test</h4><div class="tbar">${rows.join('')}</div>
    <small class="muted">Hunter in a fixed reference set, no omens. Start with Normal 8: Nightmare 1, 4 and 8 are calculated from it, and follow if you change its values. They should feel about as hard. The Archon is not scaled.</small></div>`;
}

// ---------------------------------------------------------------- the artifact database (as fightrec.js)
let dbP = null;
function database() {
  if (!dbP) dbP = (async () => { try { return (await window.claude?.use?.('db')) || null; } catch (e) { return null; } })();
  return dbP;
}
async function dbSave(id, doc) {
  const db = await database();
  if (!db) return false;
  try { await db.collection(TRIAL.collection).doc(id).set(doc); return true; } catch (e) { console.warn('[trial] db save failed', e); return false; }
}

// ---------------------------------------------------------------- gear sets
// the depth's default set: what a hero could carry by the end of the depth before (depth 1: a fresh hero)
const studyCache = new Map();
export function defaultSet(path, depth, tier = 0) {
  const hero = HERO_ORDER.find((h) => HEROES[h].path === path);
  const lvl = TRIAL.level[tier]?.[depth - 1] ?? 1;
  const order = TRIAL.picks[path], picks = {};
  for (let i = 0; i < lvl - 1; i++) picks[order[i % order.length]] = (picks[order[i % order.length]] || 0) + 1;
  if (depth === 1 && tier === 0) return { path, hero, lvl, picks, life: 1, mana: 1, gear: { ring1: null, ring2: null, amulet: null }, fresh: true, from: 'Fresh hero (depth 1)' };
  const il = Math.max(1, depth - 1 + Math.round(DIFFICULTIES[tier].il * MAX_LEVEL));
  const t = Math.min(MAX_GEM_TIER, dropTierFor(il));
  const ch = defaultCharacter(path);
  const wr = TRIAL.roll, jr = TRIAL.jewelRoll;
  ch.lvl = lvl; ch.picks = picks; ch.hero = hero;
  ch.gear.main = { kind: SLOT_KINDS.main[path][0], il, roll: wr, gems: [] };
  ch.gear.off = { kind: SLOT_KINDS.off[path][0], il, roll: wr, gems: [] };
  ch.gear.armor = { il, roll: wr, gems: [] };
  ch.gear.ring1 = { kind: 'ring', school: path, il, roll: jr };
  ch.gear.ring2 = depth >= 3 || tier > 0 ? { kind: 'ring', school: path, il, roll: jr } : null;
  ch.gear.amulet = depth >= 4 || tier > 0 ? { kind: 'amulet', school: path, il, roll: jr } : null;
  // the best colour per socket group from the gear simulator: weapon and off hand by damage per second, armor by
  // effective life. The groups depend on each other (blue in the weapon pays most while the mana runs short), so
  // each group is chosen with the others filled as chosen so far, twice round.
  const ck = `${path}:${il}:${t}:${lvl}:${tier}`;
  let best = studyCache.get(ck);
  if (!best) {
    best = {};
    const N = { main: 1, off: 2, armor: 3 };
    const fillAll = () => { for (const g of Object.keys(N)) ch.gear[g].gems = best[g] ? Array.from({ length: N[g] }, () => ({ c: best[g], t })) : []; };
    try {
      for (let pass = 0; pass < 2; pass++) {
        for (const g of Object.keys(N)) {
          const by = g === 'armor' ? 'ehp' : 'dps';
          let top = -Infinity, pickC = best[g];
          for (const c of SIM_COLOURS) {
            best[g] = c; fillAll();
            const v = gearSheet(ch)[by];
            if (v > top + 1e-6) { top = v; pickC = c; }
          }
          best[g] = pickC;
        }
      }
    } catch (e) { console.warn('[trial] gem choice failed', e); }
    studyCache.set(ck, best);
  }
  // tiers: the 80 % gem model on Normal (TRIAL.gems), else the best tier the depth before drops, in every socket
  const tiers = tier === 0 ? TRIAL.gems[depth - 1] : null;
  const fill = (g, n, c) => (c ? Array.from({ length: n }, (_, i) => ({ c, t: tiers ? tiers[g][i] : t })).filter((x) => x.t > 0) : []);
  ch.gear.main.gems = fill('main', 1, best.main); ch.gear.off.gems = fill('off', 2, best.off); ch.gear.armor.gems = fill('armor', 3, best.armor);
  ch.from = `Default for depth ${depth}: end of depth ${depth - 1}${tiers ? ', 80 % gem set' : ''}`;
  return ch;
}
// the reference set the Unique bosses of a Normal depth are tuned against: half way down it, a hero wears finds of the
// depth itself in every slot (tools/curve/bossgear.mjs: item level = depth, both rings, the amulet)
export function bossSet(path, depth, kind = 'ref') {
  if (kind === 'good' && !TRIAL.goodGems[depth]) return null;
  const gems = TRIAL.bossGems[depth]; if (!gems) return null;
  const ch = defaultSet(path, depth + 1, 0), il = depth, order = TRIAL.picks[path];
  ch.lvl = TRIAL.level[0][depth - 1]; ch.picks = {};
  for (let i = 0; i < ch.lvl - 1; i++) ch.picks[order[i % order.length]] = (ch.picks[order[i % order.length]] || 0) + 1;
  for (const k of ['ring1', 'ring2', 'amulet']) ch.gear[k] = { kind: k === 'amulet' ? 'amulet' : 'ring', school: path, il, roll: TRIAL.jewelRoll };
  for (const [k, tiers] of Object.entries(gems)) { const c = ch.gear[k].gems[0]?.c; ch.gear[k].gems = c ? tiers.filter((t) => t > 0).map((t) => ({ c, t })) : []; }
  const real = kind === 'ref' && path === 'bow' ? TRIAL.bossReal[depth] : null;
  if (real) {
    ch.lvl = real.lvl; ch.picks = { ...real.picks };
    for (const [k, list] of Object.entries(real.gems)) Object.assign(ch.gear[k], { il: real.il[k] ?? il, roll: real.roll, gems: list.map(([c, t]) => ({ c, t })) });
  }
  if (kind === 'good') for (const [k, cs] of Object.entries(TRIAL.goodGems[depth])) ch.gear[k].gems = cs.map((c) => ({ c, t: TRIAL.goodTier[depth] }));
  ch.from = `${kind === 'good' ? 'Good set' : 'Reference'} for the bosses of depth ${depth}`;
  return ch;
}
// The planned hero of Normal depths 7 and 8 (ADR 0093) and of every Nightmare depth (ADR 0131): what a careful player without lucky finds arrives with, to check
// the values against someone in plainer gear than Chris'. Average rolls, items of the depth before, no legendary gems.
export const PLANNED_SET = 'planned';
const planNm = (lvl, il, main, off, armor, ring1, ring2, amulet) => ({ lvl, il, gems: { main: [main], off, armor, ring1: [ring1], ring2: [ring2], amulet: [amulet] } });
const PLANNED = [{
  7: { lvl: 3, il: 6, gems: { main: [3], off: [3, 3], armor: [3, 3, 3], ring1: [3], ring2: [3], amulet: [3] } },
  8: { lvl: 4, il: 7, gems: { main: [4], off: [4, 4], armor: [4, 3, 4], ring1: [4], ring2: [3], amulet: [4] } },
}, { // Nightmare: it arrives with tier IV everywhere (Normal's cap) and fuses tier V from depth 3 on (tools/curve/gemset_nm.py)
  1: planNm(4, 8, 4, [4, 4], [4, 4, 4], 4, 4, 4),
  2: planNm(4, 9, 4, [4, 4], [4, 4, 4], 4, 4, 4),
  3: planNm(4, 10, 5, [4, 4], [4, 4, 4], 4, 4, 4),
  4: planNm(5, 11, 5, [5, 4], [5, 4, 4], 5, 4, 4),
  5: planNm(5, 12, 5, [5, 5], [5, 4, 4], 5, 4, 5),
  6: planNm(5, 13, 5, [5, 5], [5, 4, 5], 5, 5, 5),
  7: planNm(6, 14, 5, [5, 5], [5, 5, 5], 5, 5, 5),
  8: planNm(6, 15, 5, [5, 5], [5, 5, 5], 5, 5, 5),
}, { // Judgement: tier V everywhere, tier VI from depth 3 on (tools/curve/gemset_nm.py --tier 2), ADR 0140
  1: planNm(7, 16, 5, [5, 5], [5, 5, 5], 5, 5, 5),
  2: planNm(7, 17, 5, [5, 5], [5, 5, 5], 5, 5, 5),
  3: planNm(7, 18, 6, [5, 5], [5, 5, 5], 5, 5, 5),
  4: planNm(8, 19, 6, [5, 5], [6, 5, 5], 5, 5, 5),
  5: planNm(8, 20, 6, [6, 5], [6, 5, 5], 6, 5, 5),
  6: planNm(8, 21, 6, [6, 6], [6, 5, 5], 6, 5, 6),
  7: planNm(8, 22, 6, [6, 6], [6, 5, 6], 6, 6, 6),
  8: planNm(8, 23, 6, [6, 6], [6, 6, 6], 6, 6, 6),
}];
const PLANNED_COL = { main: ['sapphire'], off: ['emerald', 'emerald'], armor: ['ruby', 'topaz', 'ruby'], ring1: ['amethyst'], ring2: ['amethyst'], amulet: ['amethyst'] };
export const hasPlanned = (path, tier, depth) => path === 'bow' && !!PLANNED[tier]?.[depth];
export function plannedSet(depth, tier = 0) {
  const P = PLANNED[tier][depth], ch = defaultSet('bow', depth, tier);
  ch.lvl = P.lvl; ch.picks = { might: P.lvl - 1 };
  for (const [k, tiers] of Object.entries(P.gems)) Object.assign(ch.gear[k], { il: P.il, roll: 1, gems: tiers.map((t, i) => ({ c: PLANNED_COL[k][i], t })) });
  ch.from = `Planned hero: average gear on arrival at depth ${depth}`;
  return ch;
}
// the sets to choose from for a path / tier / depth: [{ id, label, ch }]
export function setChoices(path, tier, depth) {
  const out = [...(path === 'bow' && scaleTrial(tier, depth) ? [{ id: SCALE_SET, label: 'Scaling test: fixed reference set' }] : []), { id: 'default', label: depth === 1 && tier === 0 ? 'Default: fresh hero' : `Default: best gear by the end of depth ${depth - 1}` }];
  if (hasPlanned(path, tier, depth)) out.push({ id: PLANNED_SET, label: `Planned hero: average gear on arrival at depth ${depth}, no legendaries` });
  const snap = load().snaps[`${path}:${tier}:${depth}`];
  if (path === 'bow' && tier === 0 && TRIAL.bossGems[depth]) out.push({ id: BOSS_REF, label: `Reference set for the bosses of depth ${depth}` });
  if (snap) out.push({ id: 'snap', label: `Your last dev run: start of depth ${depth} (${new Date(snap.at).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })})` });
  // heroes kept at the end of a depth (keepHero): the ones coming from the depth before this one first, newest on top
  const lib = listLib('characters').map((name) => ({ name, ch: getLib('characters', name) })).filter((x) => x.ch?.path === path);
  const from = (x) => !!x.ch.kept && x.ch.kept.next === key(tier, depth);
  const newest = (a, b) => (a.ch.kept.at < b.ch.kept.at ? 1 : -1);
  for (const x of lib.filter(from).sort(newest)) out.push({ id: `lib:${x.name}`, label: `Your hero: ${x.name}` });
  for (const x of lib.filter((x) => !x.ch.kept)) out.push({ id: `lib:${x.name}`, label: `Set: ${x.name}` });
  for (const x of lib.filter((x) => x.ch.kept && !from(x)).sort(newest)) out.push({ id: `lib:${x.name}`, label: `Other depth: ${x.name}` });
  return out;
}
function resolveSet(id, path, tier, depth) {
  if (id === SCALE_SET && path === 'bow' && scaleTrial(tier, depth)) return refHero(tier, depth);
  if (id === BOSS_REF && path === 'bow' && tier === 0) { const ch = bossSet(path, depth); if (ch) return ch; }
  if (id === PLANNED_SET && hasPlanned(path, tier, depth)) return plannedSet(depth, tier);
  if (id === 'snap') { const s = load().snaps[`${path}:${tier}:${depth}`]; if (s) return clone(s.ch); }
  if (id?.startsWith('lib:')) { const ch = getLib('characters', id.slice(4)); if (ch?.path === path) return ch; }
  return defaultSet(path, depth, tier);
}

// the live hero's build by name: into the character library (Depth Trials and Balancing Lab list it as a set) and the
// artifact database, for Claude: `trials`, id build-..., kind 'build'. Resolves to whether the database took it.
export function saveBuild(name, depth) {
  const p = G.player, at = new Date();
  const ch = { ...characterFromHero(p), from: name };
  putLib('characters', name, ch);
  const gems = p.bag.filter((it) => it.kind === 'gem').map((g) => ({ name: g.name, t: g.t, n: g.n || 1 }));
  return dbSave(`build-${at.getTime().toString(36)}`, clone({
    kind: 'build', name, at: at.toISOString(), tier: DIFFICULTIES[RUN.tier].name, depth: G.level, path: p.path, hero: p.hero, lvl: p.lvl,
    run: { hardcore: !!G.run?.hardcore, deaths: G.run?.deaths || 0, dust: G.run?.dust || 0 }, foes: depth, sheet: heroSheet(p), gems, ch,
  }));
}

// The hero as they leave a depth (runlog.js, ADR 0101): everything they own, kept in the character library so that the
// next depth can be tuned with exactly this hero. `carry` holds what a plain gear set does not: bag, gem pouch, dust, XP.
export const heroCarry = (p) => clone({ bag: p.bag, gemLocks: p.gemLocks || [], dust: G.run?.dust || 0, xp: p.xp, levelUps: p.levelUps || 0 });
export function keepHero() {
  const p = G.player; if (!p) return null;
  const d = new Date(), two = (n) => String(n).padStart(2, '0'), L = G.level, last = L >= MAX_LEVEL;
  const name = `${RUN.tier ? `${DIFFICULTIES[RUN.tier].name} ` : ''}end of depth ${L} · ${(HEROES[p.hero]?.name || p.path).replace('The ', '')} L${p.lvl + (p.levelUps || 0)} · ${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`;
  putLib('characters', name, { ...characterFromHero(p), from: name, carry: heroCarry(p), kept: { at: d.toISOString(), next: last ? key(RUN.tier + 1, 1) : key(RUN.tier, L + 1) } });
  // only the newest stay; named sets are never touched
  const old = listLib('characters').map((n) => [n, getLib('characters', n)?.kept?.at]).filter((x) => x[1]).sort((a, b) => (a[1] < b[1] ? 1 : -1)).slice(TRIAL.keepHeroes);
  for (const [n] of old) deleteLib('characters', n);
  return name;
}

// a character spec onto the live hero (level, picks, gear, full life and mana)
export function applyKit(p, ch) {
  if (!ch.fresh) {
    const kit = characterKit(ch, p.path, p.eq);
    p.lvl = kit.lvl; p.picks = kit.picks; Object.assign(p.eq, kit.eq);
  } else {
    p.lvl = Math.max(1, ch.lvl | 0 || 1);
    for (const [k, v] of Object.entries(ch.picks || {})) p.picks[k] = v;
  }
  const c = ch.carry;
  p.xp = c?.xp ?? XP_TABLE[p.lvl - 1] ?? 0; p.levelUps = c?.levelUps || 0;
  p.bag = c ? clone(c.bag || []) : [];
  if (c) { // a kept hero brings everything: bag, pouch with its locks, dust
    p.gemLocks = [...(c.gemLocks || [])];
    if (G.run) G.run.dust = c.dust || 0;
    let top = 0; for (const it of [...p.bag, ...Object.values(p.eq)]) if (typeof it?.id === 'number') top = Math.max(top, it.id);
    bumpId(top);
  }
  if (T?.setId !== SCALE_SET) for (const g of load().setup.gems || []) giveGems(p, g); // the setup's "gems to bring" land in the pouch
  computeStats(); setHeroWeapons();
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
}

// ---------------------------------------------------------------- the trial in play
let host = null;
let T = null; // { path, hero, tier, depth, seed, setId, setLabel, ch, t0, taken, low, heals, kills0, elites0, healCd, ended }
export const trialActive = () => !!T;
export function initTrial(h) {
  host = h;
  injectDom();
  addEventListener('keydown', (e) => {
    if (e.code !== 'F7' || !DEV) return;
    e.preventDefault();
    if (G.mode === 'play' && G.player && G.map && !G.lab) { if (T) openPanel(); else host.runTools(); } // a normal run: the playtest tools (runtools.js)
    else if (G.mode === 'trial' && ui.view === 'run') closePanel();
  });
  window.__trial = {
    state: () => (T ? { ...T, ch: undefined, mults: multsFor(T.tier, T.depth), time: r2(G.time - T.t0) } : null),
    setup: () => clone(load().setup), mults: multsFor, setMults, table: tuningTable, results: () => clone(load().results),
    start: (o = {}) => { const s = { ...load().setup, ...o }; load().setup = s; persist(); return begin(s); },
    boss: startBoss, defaultSet, bossSet, scale: startScale, scalePrepared, refHero, plannedSet, setChoices, open: () => openSetup(), panel: () => openPanel(), end: (o = 'given up') => finish(o), replay: (fresh) => replay(fresh),
  };
}

// put the multipliers of the trial's depth in force
// the pause menu's last two rows lead to the trial's settings and out of the trial while a trial runs
function pauseRows(on) {
  const o = document.querySelectorAll('#pause .opt');
  const n = o.length; // always the last two rows, however many rows sit above them
  if (n < 2) return;
  o[n - 2].textContent = on ? 'Trial settings (F7)' : 'Save and quit to title';
  if (on || !o[n - 1].dataset.armed) o[n - 1].textContent = on ? 'Leave the trial (to title)' : 'Abandon run';
}
function engage() {
  pauseRows(!!T);
  if (!T) { TM.on = false; TM.tag = null; PLAYER.bagSize = BAG0; return; }
  TM.on = true; TM.m = { ...multsFor(T.tier, T.depth), ...(T.boss ? { om: [] } : {}) }; // a boss test has no omens
  PLAYER.bagSize = TM.m.bag; // bag size: live (the HUD ring and inventory read it every time)
  syncOmens();
  TM.tag = { depth: T.depth, tier: DIFFICULTIES[T.tier].name, set: T.setLabel, mults: { ...TM.m } };
  badge();
}

// the omens of the depth in play follow the trial's choice at once (rolled = what the dice gave on entry)
function syncOmens() {
  if (!T || T.t0 == null || G.zone === 'town' || G.level !== T.depth || !G.map || !host.omens) return; // t0: the depth is built
  const want = Array.isArray(TM.m.om) ? TM.m.om.filter((k) => omenFits(k)) : (G.modsRolled || G.mods || []);
  const cur = G.mods || [];
  if (want.length === cur.length && want.every((k) => cur.includes(k))) return;
  host.omens([...want]);
}

// start a trial from a setup { path, hero, tier, depth, set, seed?, ch? }
function begin(s) {
  if (T) flushFightRec('given up'); // started over in the middle of a fight: that try keeps its own log
  const tier = Math.min(DIFFICULTIES.length - 1, Math.max(0, s.tier | 0));
  const depth = Math.min(MAX_LEVEL, Math.max(1, s.depth | 0));
  const path = PATHS[s.path] ? s.path : 'bow';
  const hero = HEROES[s.hero]?.path === path ? s.hero : HERO_ORDER.find((h) => HEROES[h].path === path);
  const ch = s.ch ? clone(s.ch) : resolveSet(s.set, path, tier, depth);
  const boss = isBossTest(s.boss) && testDepth(s.boss) === depth ? s.boss : null;
  const k = boss ? `boss:${boss}` : key(tier, depth);
  const seed = s.seed ?? load().seeds[k] ?? ((Math.random() * 4294967296) >>> 0);
  load().seeds[k] = seed;
  const setLabel = s.setLabel || ch.from || (s.set?.startsWith('lib:') ? s.set.slice(4) : 'Default');
  const uq = boss ? 'none' : s.uq || 'drawn'; // the depth's Unique boss (uniques.js trialUnique)
  T = { path, hero, tier, depth, seed, uq, setId: s.set || 'default', setLabel, ch, t0: null, taken: 0, low: 1, heals: 0, kills0: 0, elites0: 0, healCd: 0, ended: null, boss, bossName: boss ? testLabel(boss) : null, wonAt: null };
  data.current = { path, hero, tier, depth, seed, uq, set: T.setId, setLabel, ch, ...(boss ? { boss } : {}) };
  persist();
  try { sessionStorage.setItem(TRIAL.live, '1'); } catch (e) { /* no session storage */ }
  closeUi();
  G.trial = T;
  engage();
  host.begin({ path, hero, tier, depth, seed, ch }); // main.js: a fresh hero with the kit on that depth
  return window.__trial.state();
}
// called by main.js at the end of loadLevel for every new (not revisited) depth
export function trialDepthStart(L, opts = {}) {
  TM.ship = G.lab ? null : runShip(RUN.tier, L, G.run?.tune, G.levelBuild); // also for a kept depth revisited (no new spawn)
  const p = G.player;
  if (!p || G.lab) return;
  if (T) { // also on a kept depth walked into again: the trial follows the hero to it
    // a trial that goes on to the next depth with the same hero: that depth is now the trial
    if (T.depth !== L) {
      const from = T.depth; T.depth = L; T.ch = characterFromHero(p); T.ch.from = T.setLabel = `Carried on from depth ${from}`; T.setId = 'carried';
      load().seeds[key(T.tier, L)] = G.levelSeed;
      data.current = { path: T.path, hero: T.hero, tier: T.tier, depth: L, seed: G.levelSeed, uq: T.uq, set: 'carried', setLabel: T.setLabel, ch: T.ch };
      persist();
    }
    T.seed = G.levelSeed;
    T.t0 = G.time; T.taken = 0; T.low = 1; T.heals = 0; T.ended = null;
    T.kills0 = G.run?.kills || 0; T.elites0 = G.run?.elites || 0; T.healCd = 0;
    engage();
    if (T.boss && !placeBossTest()) toast('No boss chamber here: try a new layout', 'warn');
    return;
  }
  if (!DEV) return;
  // a dev run: keep the hero as it enters this depth, to replay it as a trial
  const ch = characterFromHero(p);
  ch.from = `Dev run snapshot: start of depth ${L}`;
  load().snaps[`${p.path}:${RUN.tier}:${L}`] = { at: new Date().toISOString(), seed: G.levelSeed, uq: G.levelBuild?.uq || 'none', ch };
  persist();
}
// per frame while playing (main.js updatePlay)
export function trialTick() {
  if (!T) { // a normal run: new foes get the depth's shipped life tuning (DEPTH_TUNE)
    // and follow the playtest tools when they change it mid-depth (runtools.js)
    if (TM.ship && !G.lab) { syncOmenFoes(); for (const e of G.enemies) if (!e.dead) trialFitHp(e); }
    return;
  }
  if (T.ended) return;
  const p = G.player; if (!p) return;
  T.low = Math.min(T.low, Math.max(0, p.hp) / (p.stats.maxHp || 1));
  if (p.healCd > T.healCd + 0.01) T.heals++;
  T.healCd = p.healCd;
  T.taken += TM.taken || 0; TM.taken = 0;
  for (const e of G.enemies) if (!e.dead) trialFitHp(e);
  badgeTick();
  // a boss test ends a moment after the boss has fallen; the clock stops at its last breath
  if (T.boss && bossTestWon() && G.mode === 'play') { T.wonAt ??= G.time; if (!isArchonTest(T.boss) && G.time - T.wonAt > 2.5 && !p.dead) finish('slain'); } // the Archon speaks its last words first (main.js showWin)
}
// damage the hero took (after armor), counted by damagePlayer through trialmul.js
TM.taken = 0;

// the trial ends: 'cleared' (stairs down), 'died', 'won' (the Archon), 'given up'. Returns true when it was a trial.
export function trialOutcome(outcome) {
  if (!T) return false;
  if (T.ended) return true;
  finish(T.boss && outcome === 'won' ? 'slain' : outcome);
  return true;
}
function finish(outcome) {
  if (!T) return null;
  const p = G.player;
  T.ended = outcome;
  flushFightRec(outcome); // the result screen stops play before the recorder's quiet seconds are over
  const res = {
    id: `trial-${Date.now().toString(36)}`, at: new Date().toISOString(), outcome,
    tier: DIFFICULTIES[T.tier].name, tierI: T.tier, depth: T.depth, path: T.path, hero: T.hero, set: T.setLabel, setId: T.setId, seed: T.seed,
    level: p?.lvl ?? null, mults: multsFor(T.tier, T.depth), omens: [...(G.modsEnded || G.mods || [])],
    ...(T.boss ? { boss: T.boss } : {}), ...(!T.boss && G.levelBuild?.uq ? { unique: G.levelBuild.uq, uniqueSlain: G.run?.uniques?.dead?.[key(T.tier, T.depth)] === G.levelBuild.uq } : {}), ...(T.path === 'bow' ? { scarceMana: true } : {}), // the mana rules of ADR 0121; older results lack it
    time: r2((T.wonAt ?? G.time) - T.t0), taken: Math.round(T.taken + (TM.taken || 0)), low: r2(T.low), heals: T.heals,
    kills: (G.run?.kills || 0) - T.kills0, elites: (G.run?.elites || 0) - T.elites0,
    maxHp: p?.stats?.maxHp ?? null, verdict: null, note: '',
  };
  TM.taken = 0;
  load().results.push(res);
  if (data.results.length > TRIAL.keepResults) data.results.splice(0, data.results.length - TRIAL.keepResults);
  persist();
  dbSave(res.id, res);
  ui.result = res;
  openPanel();
  sfx(outcome === 'died' ? 'die' : 'victory');
  return res;
}
// leave the trial (back to the title or into the setup): the multipliers stop
export function trialStop() { if (T) stop(); }
function stop() {
  T = null; G.trial = null; engage();
  try { sessionStorage.removeItem(TRIAL.live); } catch (e) { /* no session storage */ }
  if (data) { delete data.current; persist(); }
  $('trialBadge')?.classList.remove('show');
}
// the same depth again: same hero and gear, same layout (or a new one)
function replay(newLayout = false) {
  if (!T) return null;
  const s = { path: T.path, hero: T.hero, tier: T.tier, depth: T.depth, uq: T.uq, set: T.setId, setLabel: T.setLabel, ch: T.ch, ...(T.boss ? { boss: T.boss } : {}) };
  if (newLayout) { delete load().seeds[T.boss ? `boss:${T.boss}` : key(T.tier, T.depth)]; } else s.seed = T.seed;
  return begin(s);
}
// a boss test with the hero picked for its depth, or with the hero of the trial that just ended
// (on the difficulty of the setup)
const bossChoices = (depth) => setChoices('bow', load().setup.tier | 0, depth);
function startBoss(id, same = false) {
  if (!isBossTest(id)) return null;
  const depth = testDepth(id);
  if (same && T) return begin({ path: T.path, hero: T.hero, tier: T.tier, depth, set: T.setId, setLabel: T.setLabel, ch: T.ch, boss: id });
  const pick = bossPick(bossSets(bossChoices(depth)), load().setup.bossSet?.[depth]), tier = load().setup.tier | 0, ch = resolveSet(pick.id, 'bow', tier, depth);
  return begin({ path: 'bow', hero: ch.hero || load().setup.hero, tier, depth, set: pick.id, setLabel: pick.label, ch, boss: id });
}
// a reload during a trial: the trial to start again (main.js: trialPending, then trialResume once the rigs are in)
export function trialPending() {
  let live = false;
  try { live = sessionStorage.getItem(TRIAL.live) === '1'; } catch (e) { /* no session storage */ }
  return !!(live && DEV && load().current);
}
export function trialResume() {
  if (!trialPending()) return false;
  const c = load().current;
  begin({ ...c });
  setTimeout(() => toast('Trial restarted from the start of the depth (the page reloaded).', 'gold'), 900);
  return true;
}

// the multipliers of every depth, per difficulty tier: the table that goes into the game's numbers later
export function tuningTable() {
  const out = {};
  for (const [k, m] of Object.entries(load().mults)) {
    const [tier, depth] = k.split(':').map(Number);
    const name = DIFFICULTIES[tier]?.name || tier;
    (out[name] ||= {})[depth] = { normal: { dmg: m.nd, life: m.nh }, elite: { dmg: m.ed, life: m.eh }, uber: { dmg: m.ud ?? 1, life: m.uh ?? 1 }, pack: m.pk ?? 1, reinforcements: m.sm ?? 1, bag: m.bag ?? BAG0, omens: Array.isArray(m.om) ? m.om : 'rolled' };
  }
  return out;
}

// ---------------------------------------------------------------- screen
const ui = { view: null, result: null, sheet: null, sheetKey: '', saveName: '' };
export function openSetup() {
  load();
  for (const id of ['title', 'slots', 'classSel', 'dead', 'win', 'pause', 'inv', 'debug']) { const el = $(id); if (el) show(id, false); }
  ui.view = 'setup'; ui.result = null;
  G.mode = 'trial';
  $('trial').classList.add('show');
  render();
}
// in play (F7): the trial's multipliers and buttons; in a normal dev run: replay this depth as a trial
export function trialPanel() { openPanel(); }
function openPanel() {
  ui.view = 'run'; ui.runSet = null;
  G.mode = 'trial';
  $('trial').classList.add('show');
  render();
}
function closePanel() {
  if (T?.ended) return; // a finished trial waits for a choice
  closeUi();
  G.mode = 'play';
}
function closeUi() { ui.view = null; $('trial')?.classList.remove('show'); }

// main.js loop, mode 'trial'
export function handleTrialInput() {
  const typing = document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName);
  if (typing) return;
  if (In.pressed.back || In.pressed.pause) {
    if (ui.view === 'run' && !T?.ended && G.player) closePanel();
    else if (ui.view === 'setup') { closeUi(); host.openTitle(); }
  } else if (In.pressed.confirm) {
    if (ui.view === 'setup') act('start');
    else if (T?.ended) act('replay');
    else if (ui.view === 'run') closePanel();
  }
}

function knobRows(tier, depth, live) {
  const m = multsFor(tier, depth);
  return `<table class="tknobs">${KNOB_ROWS.map(({ k, label, note }) => `<tr><td>${label}${note ? `<br><small class="muted">${note}</small>` : ''}</td>
    <td><button data-act="mul" data-k="${k}" data-d="-0.1">−10</button><button data-act="mul" data-k="${k}" data-d="-0.05">−5</button></td>
    <td class="tv"><input data-k="${k}" class="tmul" value="${m[k].toFixed(2)}" size="4"><small>${pctTxt(m[k])}</small></td>
    <td><button data-act="mul" data-k="${k}" data-d="0.05">+5</button><button data-act="mul" data-k="${k}" data-d="0.1">+10</button><button data-act="mul" data-k="${k}" data-d="0.25">+25</button></td></tr>`).join('')}
    <tr><td>Bag size · places for gear<br><small class="muted">applies at once (shipped: ${BAG0})</small></td>
    <td><button data-act="bag" data-d="-4">−4</button><button data-act="bag" data-d="-1">−1</button></td>
    <td class="tv"><input data-k="bag" class="tmul" value="${m.bag}" size="4"><small>${m.bag === BAG0 ? 'as shipped' : `${m.bag > BAG0 ? '+' : ''}${m.bag - BAG0}`}</small></td>
    <td><button data-act="bag" data-d="1">+1</button><button data-act="bag" data-d="4">+4</button></td></tr></table>
    <p class="muted">Uber Elites always enrage at half life (phase 2), follow each attack with a red circle (combo), stream their bolts (casters, shades) and call for aid when left alone.</p>
    ${omenRows(m, live, depth)}
    <div class="tbar"><button data-act="reset" title="the values the game ships for this depth">As shipped</button>${curveFor(tier, depth) ? `<button data-act="curve" title="the difficulty curve's proposal for this depth (ADR 0067)">Curve proposal</button>` : ''}${depth > 1 ? `<button data-act="copyprev">Copy depth ${depth - 1}</button>` : ''}
    <small class="muted">${live ? 'Applies now: damage at once, every living foe\'s life is rescaled.' : 'Kept for this depth and difficulty.'}</small></div>`;
}
// omens (level modifiers) of this depth: rolled as in a run, or a fixed choice (none is a choice too)
function omenRows(m, live, depth) {
  const fixed = Array.isArray(m.om), on = fixed ? m.om : (live ? G.mods || [] : []);
  const btn = (k) => {
    const o = MODIFIERS[k];
    return `<button data-act="omen" data-v="${k}" class="tomen ${o.kind} ${on.includes(k) ? 'on' : ''}" title="${esc(o.desc)}${OMEN_ON_BUILD[k] ? ' (on the next (re)start)' : ''}">${o.icon} ${o.name}${OMEN_ON_BUILD[k] ? '*' : ''}</button>`;
  };
  const ids = Object.keys(MODIFIERS).filter((k) => omenFits(k, biomeFor(depth)));
  return `<h4>Omens</h4>
    <div class="tbar"><button data-act="omenroll" class="${fixed ? '' : 'on'}">Rolled, as in a run</button><button data-act="omennone" class="${fixed && !m.om.length ? 'on' : ''}">None</button>
      <small class="muted">${fixed ? 'Fixed for this depth.' : live ? `Rolled on entry: ${on.length ? on.map((k) => MODIFIERS[k].name).join(', ') : 'none'}. Click one to fix your own set.` : 'Each try rolls its own. Click one to fix your own set.'}</small></div>
    <div class="tbar tomens">${ids.filter((k) => MODIFIERS[k].kind !== 'boon').map(btn).join('')}</div>
    <div class="tbar tomens">${ids.filter((k) => MODIFIERS[k].kind === 'boon').map(btn).join('')}</div>
    <small class="muted">${live ? 'Applies now; * only on the next (re)start (they act while the depth is built).' : '* acts while the depth is built.'}</small>`;
}
function resultsFor(tier, depth, n = 8) {
  const rs = load().results.filter((r) => r.tierI === tier && r.depth === depth).slice(-n).reverse();
  if (!rs.length) return '<p class="muted">No trials of this depth yet.</p>';
  const v = { easy: 'too easy', crisp: 'crisp', hard: 'too hard' };
  return `<table class="tres"><tr><th>When</th><th>Outcome</th><th>Time</th><th>Taken</th><th>Low</th><th>Heals</th><th>Kills</th><th>Multipliers</th><th>Life</th><th>Verdict</th></tr>${rs.map((r) => `<tr>
    <td>${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</td><td class="o-${r.outcome.replace(' ', '')}">${r.outcome}</td><td>${fmtTime(r.time)}</td>
    <td>${r.taken}</td><td>${Math.round(r.low * 100)} %</td><td>${r.heals}</td><td>${r.kills}${r.elites ? ` (${r.elites} elite${r.elites > 1 ? 's' : ''})` : ''}</td>
    <td title="${esc(r.set)}">${mulTxt(r.mults.nd)} / ${mulTxt(r.mults.nh)}<br>${mulTxt(r.mults.ed)} / ${mulTxt(r.mults.eh)}</td><td>${r.maxHp ?? ''}</td><td>${v[r.verdict] || '·'}</td></tr>`).join('')}</table>
    <small class="muted">Multipliers: damage / life, normal foes above, elites below.</small>`;
}
function tableHtml(tier) {
  const rows = [];
  for (let d = 1; d <= MAX_LEVEL; d++) {
    const m = multsFor(tier, d), n = load().results.filter((r) => r.tierI === tier && r.depth === d).length;
    rows.push(`<tr class="${d === load().setup.depth ? 'cur' : ''}" data-act="depth" data-d="${d}"><td>${d}</td><td>${mulTxt(m.nd)}</td><td>${mulTxt(m.nh)}</td><td>${mulTxt(m.ed)}</td><td>${mulTxt(m.eh)}</td><td>${mulTxt(m.ud)}</td><td>${mulTxt(m.uh)}</td><td>${mulTxt(m.pk)}</td><td>${m.bag}</td><td title="${Array.isArray(m.om) ? esc(m.om.map((k) => MODIFIERS[k].name).join(', ') || 'none') : 'rolled'}">${Array.isArray(m.om) ? (m.om.map((k) => MODIFIERS[k].icon).join(' ') || '–') : '🎲'}</td><td>${n || ''}</td></tr>`);
  }
  return `<table class="ttab"><tr><th>Depth</th><th>Foe dmg</th><th>Foe life</th><th>Elite dmg</th><th>Elite life</th><th>Uber dmg</th><th>Uber life</th><th>Pack</th><th>Bag</th><th>Omens</th><th>Trials</th></tr>${rows.join('')}</table>
    <div class="tbar"><button data-act="export">Copy table (JSON)</button><button data-act="push">Save table for Claude</button></div>`;
}
function sheetHtml(ch) {
  const k = JSON.stringify(ch);
  if (ui.sheetKey !== k) {
    ui.sheetKey = k;
    try { ui.sheet = ch.fresh ? null : gearSheet(ch); } catch (e) { ui.sheet = null; }
  }
  const g = ch.gear || {}, line = (slot, label) => {
    const s = g[slot];
    if (!s) return ch.fresh && /main|off|armor/.test(slot) ? `<div><b>${label}</b> starting gear</div>` : `<div class="muted"><b>${label}</b> none</div>`;
    if (s.item) { const it = s.item; return `<div><b>${label}</b> ${esc(it.name)} <small>il ${it.il}${it.dmg ? ` · ${it.dmg} dmg` : ''}${it.armor ? ` · ${it.armor} armor` : ''}${it.power ? ` · ${it.power} power` : ''}${it.gems?.length ? ` · ${it.gems.map((x) => (x ? `${GEM_TIERS[x.t - 1]} ${GEMS[x.gem]?.name || x.gem}${x.gem2 ? `+${GEMS[x.gem2]?.name}` : ''}` : 'empty')).join(', ')}` : ''}</small></div>`; }
    const gems = s.gems?.length ? ` · ${s.gems.map((x) => `${GEM_TIERS[x.t - 1]} ${GEMS[x.c]?.name || x.c}`).join(', ')}` : '';
    return `<div><b>${label}</b> ${esc(s.kind || (slot === 'armor' ? 'armor' : ''))}${s.school ? ` of ${esc(s.school)}` : ''} <small>il ${s.il} · roll ${s.roll}${gems}</small></div>`;
  };
  const picks = Object.entries(ch.picks || {}).filter(([, v]) => v).map(([k, v]) => `${LEVEL_CHOICES[ch.path].find((c) => c.id === k)?.name || k} ×${v}`).join(', ');
  const sh = ui.sheet;
  return `<div class="tsheet"><div><b>Level ${ch.lvl}</b>${picks ? ` · ${picks}` : ''}</div>
    ${line('main', 'Weapon')}${line('off', 'Off hand')}${line('armor', 'Armor')}${line('ring1', 'Ring')}${line('ring2', 'Ring')}${line('amulet', 'Amulet')}
    ${sh ? `<div class="tstats">DPS <b>${Math.round(sh.dps)}</b> · alpha <b>${Math.round(sh.alpha)}</b> · life <b>${Math.round(sh.life ?? sh.maxHp ?? 0)}</b> · armor <b>${Math.round(sh.armor ?? 0)}</b> · effective life <b>${Math.round(sh.ehp)}</b></div>` : ''}</div>`;
}

// the trial's gear set, changeable during the run: the hero gets the new kit where they stand (full life and mana),
// the depth and its foes stay as they are; replays use the new set from then on
// ---------------------------------------------------------------- gems for the trial (Chris, 2026-12-20)
// { c, c2, t, n }: colour, a second colour for a legendary pair ('' = plain gem), tier, how many
function gemItem({ c, c2, t }) {
  if (c2 && c2 !== c) {
    const [gem, gem2] = pairOrder(c, c2);
    const gm = { id: nextId(), kind: 'gem', gem, gem2, legendary: true, t: Math.max(t, LEGENDARY.min), il: t };
    gm.name = legendaryName(gm);
    return gm;
  }
  return { id: nextId(), kind: 'gem', gem: c, t, il: t, name: `${GEM_TIERS[t - 1]} ${GEMS[c].name}` };
}
function giveGems(p, g) {
  if (!GEMS[g.c]) return;
  const it = gemItem(g); it.n = Math.max(1, Math.min(99, g.n | 0 || 1));
  bagAdd(p.bag, it, 999);
}
const gemLabel = (g) => `${g.n}× ${gemItem(g).name}`;
function gemPicker(live) {
  const s = load().setup, g = s.gemPick ||= { c: 'emerald', c2: '', t: 2, n: 2 };
  const cols = Object.keys(GEMS);
  const list = s.gems || [];
  return `<h4>Gems${live ? '' : ' to bring'}</h4>
    <div class="tbar"><select id="tgC">${cols.map((c) => `<option value="${c}"${c === g.c ? ' selected' : ''}>${GEMS[c].name}</option>`).join('')}</select>
      <select id="tgC2" title="a second colour makes a legendary gem"><option value="">plain</option>${cols.map((c) => `<option value="${c}"${c === g.c2 ? ' selected' : ''}>+ ${GEMS[c].name} (legendary)</option>`).join('')}</select>
      <select id="tgT">${GEM_TIERS.slice(0, MAX_GEM_TIER).map((n, i) => `<option value="${i + 1}"${i + 1 === g.t ? ' selected' : ''}>${n}</option>`).join('')}</select>
      <input id="tgN" value="${g.n}" size="2" title="how many">
      ${live ? '<button class="go" data-act="gemnow">Give them now</button>' : ''}<button data-act="gemadd">${live ? 'Bring on every (re)start' : 'Add to the list'}</button></div>
    ${list.length ? `<div class="tbar">${list.map((x, i) => `<span class="tchip">${esc(gemLabel(x))} <button data-act="gemdel" data-v="${i}" title="remove">✕</button></span>`).join('')}</div>
      <small class="muted">These land in the pouch on every start, replay and "Equip it now"; socket them in the inventory.</small>` : '<small class="muted">Gems you add land in the pouch on every start and replay; socket them in the inventory.</small>'}`;
}
function readGemPick() {
  const g = { c: $('tgC')?.value || 'emerald', c2: $('tgC2')?.value || '', t: Math.min(MAX_GEM_TIER, Math.max(1, +$('tgT')?.value || 1)), n: Math.min(99, Math.max(1, +$('tgN')?.value | 0 || 1)) };
  load().setup.gemPick = g;
  return g;
}

// the Unique boss half way down (ADR 0088): drawn by the layout as in a run, a certain one, or none
function uniqueRow(s) {
  if (!UNIQUE_DEPTHS.includes(s.depth)) return '';
  const cur = s.uq === 'none' || UNIQUES[s.uq]?.depth === s.depth ? s.uq : 'drawn';
  return `<h4>Boss half way down</h4><select id="trialUq">${[['drawn', 'One of the three, drawn with the layout'], ...uniquesFor(s.depth).map((id) => [id, uniqueLabel(id)]), ['none', 'No boss']]
    .map(([v, l]) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
}
function gearPanel(live) {
  const cur = ui.runSet ?? T.setId;
  const sets = setChoices(T.path, T.tier, T.depth);
  if (!sets.some((x) => x.id === T.setId)) sets.unshift({ id: T.setId, label: `Current: ${T.setLabel}` });
  const ch = cur === T.setId ? T.ch : resolveSet(cur, T.path, T.tier, T.depth);
  return `<h4>Gear set</h4><select id="trialRunSet">${sets.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? ' selected' : ''}>${esc(x.id === T.setId ? `${x.label} (in use)` : x.label)}</option>`).join('')}</select>
    ${sheetHtml(ch)}
    ${cur !== T.setId ? `<div class="tbar"><button class="go" data-act="applyset">${live ? 'Equip it now (stay where you are)' : 'Use it for the next try'}</button></div>` : ''}
    <div class="tbar"><input id="trialSetName" placeholder="name for the hero's current gear" value="${esc(ui.saveName)}"><button data-act="savehero">Save as named set</button></div>
    ${live ? gemPicker(true) : ''}`;
}

function render() {
  const el = $('trialBody'); if (!el) return;
  const s = load().setup;
  if (ui.view === 'setup') {
    const heroes = HERO_ORDER.filter((h) => HEROES[h].path === s.path);
    const sets = setChoices(s.path, s.tier, s.depth);
    if (!sets.some((x) => x.id === s.set)) s.set = 'default';
    const ch = resolveSet(s.set, s.path, s.tier, s.depth);
    const seedKept = load().seeds[key(s.tier, s.depth)] !== undefined;
    el.innerHTML = `<h3>Depth Trials <small class="muted">dev mode · play one depth for real, tune it, play it again</small></h3>
      ${bossTestHtml(bossChoices, s.bossSet, load().results, s.tier, DIFFICULTIES[s.tier])}
      ${scaleHtml()}
      <div class="tcols"><div class="tcol">
        <h4>Hero</h4><div class="tbar">${Object.keys(PATHS).map((p) => `<button data-act="path" data-v="${p}" class="${p === s.path ? 'on' : ''}">${PATHS[p].name}${p === 'bow' ? ' ★' : ''}</button>`).join('')}</div>
        <div class="tbar">${heroes.map((h) => `<button data-act="hero" data-v="${h}" class="${h === s.hero ? 'on' : ''}">${HEROES[h].name.replace('The ', '')}</button>`).join('')}</div>
        <h4>Difficulty</h4><div class="tbar">${DIFFICULTIES.map((d, i) => `<button data-act="tier" data-v="${i}" class="${i === s.tier ? 'on' : ''}" style="color:${d.css}">${d.name}</button>`).join('')}</div>
        <h4>Depth</h4><div class="tbar">${Array.from({ length: MAX_LEVEL }, (_, i) => `<button data-act="depth" data-d="${i + 1}" class="${i + 1 === s.depth ? 'on' : ''}">${i + 1}</button>`).join('')}</div>
        ${uniqueRow(s)}
        <h4>Gear set</h4><select id="trialSet">${sets.map((x) => `<option value="${esc(x.id)}"${x.id === s.set ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>
        ${sheetHtml(ch)}
        <div class="tbar"><input id="trialSetName" placeholder="name for this set" value="${esc(ui.saveName)}"><button data-act="saveset">Save as named set</button></div>
        <small class="muted">Named sets live in the Balancing Lab's character library: edit them there piece by piece.</small>
        ${gemPicker(false)}
        <h4>Layout</h4><div class="tbar"><span>${seedKept ? 'The same layout as the last trial of this depth.' : 'A new layout.'}</span>${seedKept ? '<button data-act="newseed">New layout</button>' : ''}</div>
        <div class="tbar tgo"><button class="go" data-act="start">▶ Start depth ${s.depth}</button><button data-act="title">Back to title</button></div>
      </div><div class="tcol">
        <h4>Multipliers: depth ${s.depth}, ${DIFFICULTIES[s.tier].name}</h4>${knobRows(s.tier, s.depth, false)}
        <h4>Last trials of this depth</h4>${resultsFor(s.tier, s.depth)}
        <h4>Tuning table: ${DIFFICULTIES[s.tier].name}</h4>${tableHtml(s.tier)}
      </div></div>`;
    return;
  }
  // in the trial (F7), or a trial that just ended
  const r = ui.result && T?.ended ? ui.result : null;
  const bossOf = T?.boss ? ` · ${testLabel(T.boss)}` : '';
  if (!T) {
    const p = G.player, snap = p && load().snaps[`${p.path}:${RUN.tier}:${G.level}`];
    el.innerHTML = `<h3>Depth Trials</h3><p>This is a normal run. ${snap ? `Replay depth ${G.level} as a trial, from its start with the hero as it entered (the run stays saved in its slot).` : 'No snapshot of this depth yet (dev mode takes one on every new depth).'}</p>
      <div class="tbar">${snap ? `<button class="go" data-act="fromsnap">Replay depth ${G.level} as a trial</button>` : ''}<button data-act="setup">Open the trial setup (leaves this run, saved)</button><button data-act="close">Close</button></div>`;
    return;
  }
  const head = r
    ? `<h3 class="o-${r.outcome.replace(' ', '')}">${{ cleared: `Depth ${r.depth} cleared`, died: `Fallen on depth ${r.depth}`, won: 'The Archon falls', slain: `${testLabel(r.boss)} slain`, 'given up': `Depth ${r.depth} given up` }[r.outcome] || r.outcome}</h3>
      <div class="tsum">Time <b>${fmtTime(r.time)}</b> · damage taken <b>${r.taken}</b> (life ${r.maxHp}) · lowest life <b>${Math.round(r.low * 100)} %</b> · heals <b>${r.heals}</b> · foes <b>${r.kills}</b> · elites <b>${r.elites}</b></div>
      <h4>How did it feel?</h4><div class="tbar">${[['easy', 'Too easy'], ['crisp', 'Crisp, just right'], ['hard', 'Too hard']].map(([v, l]) => `<button data-act="verdict" data-v="${v}" class="${r.verdict === v ? 'on' : ''}">${l}</button>`).join('')}
      <input id="trialNote" placeholder="a note for Claude (optional)" value="${esc(r.note)}" size="34"><button data-act="note">Save note</button></div>`
    : `<div class="tbar"><h3 style="margin:0 12px 0 0">Trial settings: depth ${T.depth} · ${DIFFICULTIES[T.tier].name}${bossOf}</h3><button class="go" data-act="close">▶ Back to the fight (F7 / Esc)</button></div>
      <small class="muted">The game is paused. Everything here applies to this run straight away, no restart needed.</small>
      <div class="tsum">Time <b>${fmtTime(G.time - T.t0)}</b> · damage taken <b>${Math.round(T.taken)}</b> · lowest life <b>${Math.round(T.low * 100)} %</b> · heals <b>${T.heals}</b> · foes <b>${(G.run?.kills || 0) - T.kills0}</b></div>`;
  const top = r && T.boss ? `<div class="tbar tgo"><button class="go" data-act="replay">↻ ${testLabel(T.boss)} again</button>${bossNextHtml(T.boss)}<button data-act="setup">All bosses</button></div>` : '';
  el.innerHTML = `${head}${top}
    <div class="tbar"><span>Fight recorder for Claude: <b style="color:${recOn() ? '#7fe08a' : '#ff6a6a'}">${recOn() ? 'ON' : 'OFF, fights are not saved'}</b></span><button data-act="rec">${recOn() ? 'Turn off' : 'Turn on'}</button><small class="muted">Shift+F6</small></div>
    ${T.boss ? `<div class="tcol">${gearPanel(!r)}</div>` : `<div class="tcols"><div class="tcol">
    <h4>Multipliers: depth ${T.depth} ${r ? '(for the next try)' : ''}</h4>${knobRows(T.tier, T.depth, !r)}
    </div><div class="tcol">${gearPanel(!r)}</div></div>`}
    <div class="tbar tgo"><button class="go" data-act="replay">↻ ${T.boss ? `${testLabel(T.boss)} again` : `Replay depth ${T.depth}`} (same layout)</button><button data-act="replaynew">Replay, new layout</button>
      ${r && r.outcome === 'cleared' && T.depth < MAX_LEVEL ? `<button data-act="next">Depth ${T.depth + 1} with this hero</button><button data-act="nextdefault">Depth ${T.depth + 1}, default set</button>` : ''}
      ${!r ? '<button data-act="giveup">End and record</button>' : ''}
      <button data-act="setup">Setup</button><button data-act="title">Title</button></div>
    <h4>Last trials of this depth</h4>${resultsFor(T.tier, T.depth, 6)}`;
}

function act(a, el) {
  const s = load().setup;
  const d = el?.dataset || {};
  switch (a) {
    case 'path': s.path = d.v; s.hero = HERO_ORDER.find((h) => HEROES[h].path === d.v); s.set = 'default'; break;
    case 'hero': s.hero = d.v; break;
    case 'tier': s.tier = +d.v; s.set = 'default'; break;
    case 'depth': if (ui.view !== 'setup') return; s.depth = +d.d; if (s.set === 'snap') s.set = 'default'; break;
    case 'newseed': delete data.seeds[key(s.tier, s.depth)]; break;
    case 'mul': {
      const tt = ui.view === 'setup' ? s : T; if (!tt) return;
      const m = multsFor(tt.tier, tt.depth); m[d.k] = r2(m[d.k] + +d.d); setMults(tt.tier, tt.depth, m); break;
    }
    case 'bag': {
      const tt = ui.view === 'setup' ? s : T; if (!tt) return;
      const m = multsFor(tt.tier, tt.depth); m.bag += +d.d; setMults(tt.tier, tt.depth, m); break;
    }
    case 'rec': setRec(!recOn()); break;
    case 'gemadd': { const g = readGemPick(); (load().setup.gems ||= []).push(g); persist(); toast(`${gemLabel(g)} added`, 'gold'); break; }
    case 'gemdel': { const l = load().setup.gems || []; l.splice(+d.v, 1); persist(); break; }
    case 'gemnow': {
      const g = readGemPick(); persist();
      if (G.player) { giveGems(G.player, g); toast(`${gemLabel(g)} in your pouch`, 'gold'); sfx('pickValuable'); }
      break;
    }
    case 'omen': case 'omenroll': case 'omennone': {
      const tt = ui.view === 'setup' ? s : T; if (!tt) return;
      const m = multsFor(tt.tier, tt.depth);
      if (a === 'omenroll') m.om = null;
      else if (a === 'omennone') m.om = [];
      else {
        const live = ui.view !== 'setup' && T && !T.ended && G.level === T.depth;
        const cur = Array.isArray(m.om) ? m.om : live ? [...(G.mods || [])] : [];
        m.om = cur.includes(d.v) ? cur.filter((k) => k !== d.v) : [...cur, d.v];
      }
      setMults(tt.tier, tt.depth, m); break;
    }
    case 'reset': { const tt = ui.view === 'setup' ? s : T; if (tt) setMults(tt.tier, tt.depth, { ...ONE(), ...shipFor(tt.tier, tt.depth) }); break; }
    case 'curve': { const tt = ui.view === 'setup' ? s : T; if (tt) setMults(tt.tier, tt.depth, { ...ONE(), ...shipFor(tt.tier, tt.depth), ...(curveFor(tt.tier, tt.depth) || {}) }); break; }
    case 'copyprev': { const tt = ui.view === 'setup' ? s : T; if (tt) setMults(tt.tier, tt.depth, multsFor(tt.tier, tt.depth - 1)); break; }
    case 'saveset': {
      const name = ($('trialSetName')?.value || '').trim();
      if (!name) { toast('Give the set a name first', 'warn'); return; }
      const ch = resolveSet(s.set, s.path, s.tier, s.depth), wasFresh = ch.fresh; delete ch.fresh;
      if (wasFresh) Object.assign(ch, characterFromHeroLike(s.path, ch));
      putLib('characters', name, ch); s.set = `lib:${name}`; ui.saveName = ''; toast(`Set "${name}" saved`, 'gold'); break;
    }
    case 'start': persist(); begin(s); sfx('confirm'); return;
    case 'scale': startScale(+d.tier, +d.d); sfx('confirm'); return;
    case 'scalereset': scalePrepare(+d.tier, +d.d, true); break;
    case 'boss': startBoss(d.v); sfx('confirm'); return;
    case 'bossnext': startBoss(d.v, true); sfx('confirm'); return;
    case 'title': stop(); closeUi(); host.teardown(); host.openTitle(); return;
    case 'setup': if (!T) host.leaveRun(); stop(); host.teardown(); openSetup(); return;
    case 'close': closePanel(); return;
    case 'replay': replay(false); sfx('confirm'); return;
    case 'replaynew': replay(true); sfx('confirm'); return;
    case 'giveup': finish('given up'); return;
    case 'next': if (T) { T.ended = null; closeUi(); G.mode = 'play'; TM.m = multsFor(T.tier, T.depth + 1); host.descend(); } return;
    case 'nextdefault': if (T) { const n = { path: T.path, hero: T.hero, tier: T.tier, depth: T.depth + 1, uq: T.uq, set: 'default' }; Object.assign(s, { ...n }); persist(); begin(n); } return;
    case 'fromsnap': {
      const p = G.player, snap = p && load().snaps[`${p.path}:${RUN.tier}:${G.level}`]; if (!snap) return;
      const t = { path: p.path, hero: p.hero, tier: RUN.tier, depth: G.level, set: 'snap', setLabel: snap.ch.from, ch: snap.ch, seed: snap.seed, uq: snap.uq };
      host.leaveRun(); begin(t); return;
    }
    case 'applyset': {
      if (!T || !ui.runSet) return;
      const ch = resolveSet(ui.runSet, T.path, T.tier, T.depth);
      T.ch = ch; T.setId = ui.runSet; T.setLabel = ch.from || (ui.runSet.startsWith('lib:') ? ui.runSet.slice(4) : 'Default');
      data.current = { ...(data.current || {}), set: T.setId, setLabel: T.setLabel, ch };
      ui.runSet = null;
      if (!T.ended && G.player) { applyKit(G.player, ch); toast(`Equipped: ${T.setLabel}`, 'gold'); }
      engage(); break;
    }
    case 'savehero': {
      const name = ($('trialSetName')?.value || '').trim();
      if (!name || !G.player) { toast('Give the set a name first', 'warn'); return; }
      putLib('characters', name, { ...characterFromHero(G.player), from: name }); ui.saveName = ''; toast(`Set "${name}" saved`, 'gold'); break;
    }
    case 'verdict': if (ui.result) { ui.result.verdict = d.v; saveResult(ui.result); } break;
    case 'note': if (ui.result) { ui.result.note = ($('trialNote')?.value || '').trim(); saveResult(ui.result); toast('Note saved', 'gold'); } break;
    case 'export': {
      const txt = JSON.stringify(tuningTable(), null, 2);
      navigator.clipboard?.writeText(txt).then(() => toast('Tuning table copied', 'gold'), () => toast('Could not copy: see the console', 'warn'));
      console.log('[trial] tuning table', txt); return;
    }
    case 'push': dbSave('table', { at: new Date().toISOString(), table: tuningTable() }).then((ok) => toast(ok ? 'Tuning table saved for Claude' : 'No database here: use Copy table', ok ? 'gold' : 'warn')); return;
    default: return;
  }
  persist(); render();
}
// a fresh-hero set has no gear entries: give it the starting kit explicitly when it is saved as a named set
function characterFromHeroLike(path, ch) {
  const base = defaultCharacter(path);
  return { gear: { ...base.gear, ring1: null }, lvl: ch.lvl, picks: ch.picks };
}
function saveResult(r) {
  const i = load().results.findIndex((x) => x.id === r.id);
  if (i >= 0) data.results[i] = r;
  persist(); dbSave(r.id, r);
}

// ---------------------------------------------------------------- HUD badge
function badge() {
  const b = $('trialBadge'); if (!b) return;
  if (!T) { b.classList.remove('show'); return; }
  const m = TM.m;
  b.innerHTML = `<b>TRIAL</b> depth ${T.depth} · ${DIFFICULTIES[T.tier].name} · ${T.boss ? `<b>${testLabel(T.boss)}</b> · ${esc(T.setLabel)} · <span id="trialClock"></span> · settings: F7 or Pause` : `foes ${mulTxt(m.nd)} dmg ${mulTxt(m.nh)} life · elites ${mulTxt(m.ed)} dmg ${mulTxt(m.eh)} life · <span id="trialClock"></span> · settings: F7 or Pause`}`;
  b.classList.add('show');
}
let clockT = 0;
function badgeTick() {
  if ((clockT -= 1 / 60) > 0) return; clockT = 0.25;
  const c = $('trialClock'); if (c && T) c.textContent = fmtTime(G.time - T.t0);
}

function injectDom() {
  const css = document.createElement('style');
  css.textContent = `
#trial{position:fixed;inset:0;z-index:25;display:none;background:linear-gradient(180deg,#0b0810f2,#0b0810e8);color:var(--ink);font-size:14px;text-align:left;padding:14px 18px;overflow:auto}
#trial.show{display:block}
#trial h3{font-family:Cinzel,serif;color:var(--gold2);font-size:18px;margin:0 0 8px}
#trial h4{font-family:Cinzel,serif;color:var(--gold);font-size:13px;margin:12px 0 5px}
#trial .tcols{display:grid;grid-template-columns:minmax(360px,1fr) minmax(420px,1.2fr);gap:14px}
#trial .tcol{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:10px 12px}
#trial .tbar{display:flex;flex-wrap:wrap;gap:6px;align-items:center;margin:4px 0}
#trial .tgo{margin-top:12px}
#trial button{font:inherit;font-weight:700;color:var(--ink);background:#2a2040;border:1px solid #f2c04866;border-radius:8px;padding:4px 9px;cursor:pointer}
#trial button:hover{border-color:var(--gold2);color:var(--gold2)}
#trial button.on{background:#5a3a10;border-color:var(--gold2)}
#trial button.go{background:#5a3a10;border-color:var(--gold);font-size:15px;padding:6px 14px}
#trial input,#trial select{font:inherit;color:var(--ink);background:#120e22;border:1px solid #f2c04844;border-radius:6px;padding:3px 5px;user-select:text;-webkit-user-select:text}
#trial select{max-width:100%}
#trial .muted{color:#a89c88}
#trial table{border-collapse:collapse;width:100%}
#trial td,#trial th{padding:3px 6px;border-bottom:1px solid #ffffff14;text-align:left}
#trial table.tknobs{width:auto}#trial .tknobs td:first-child{white-space:nowrap;padding-right:14px}
#trial .tknobs button{padding:2px 6px;margin-right:2px}
#trial .tv input{width:52px;text-align:right}#trial .tv small{margin-left:6px;color:#a89c88}
#trial .ttab tr[data-act]{cursor:pointer}#trial .ttab tr.cur td{background:#f2c04822}
#trial .tres{font-size:12px}
#trial .tchip{display:inline-block;border:1px solid #ffffff22;border-radius:8px;padding:1px 4px 1px 8px;margin:0 4px 4px 0}#trial .tchip button{padding:0 5px;margin-left:4px}
#trial .tomens button{padding:2px 7px;margin:0 3px 3px 0;font-size:12px}#trial .tomens .curse{color:#ff9a8a}#trial .tomens .boon{color:#8ae0a0}#trial .tomens .mixed{color:#e0c070}#trial .tomens button.on{border-color:var(--gold2);background:#f2c04833}
#trial .tsheet{margin:6px 0;line-height:1.5}#trial .tsheet small{color:#a89c88}
#trial .tstats{margin-top:4px;color:var(--gold2)}
#trial .tsum{font-size:15px;margin:6px 0}
#trial .o-cleared,#trial .o-won,#trial .o-slain{color:#7fe08a}#trial .o-died{color:#ff6a6a}#trial .o-givenup{color:#c8b070}
#trialBadge{position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:12;display:none;background:#140c06d0;border:1px solid #f2c04888;border-radius:10px;padding:3px 10px;font-size:12px;color:var(--ink);pointer-events:none;white-space:nowrap}
#trialBadge.show{display:block}#trialBadge b{color:var(--gold2)}
`;
  document.head.appendChild(css);
  const el = document.createElement('div');
  el.id = 'trial'; el.innerHTML = '<div id="trialBody"></div>';
  document.body.appendChild(el);
  const b = document.createElement('div'); b.id = 'trialBadge'; document.body.appendChild(b);
  el.addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-act]'); if (!t) return;
    if (t.tagName === 'TR' && ui.view !== 'setup') return;
    act(t.dataset.act, t);
  });
  el.addEventListener('change', (ev) => {
    const t = ev.target;
    if (t.classList.contains('tbossSet')) { (load().setup.bossSet ||= {})[t.dataset.d] = t.value; persist(); render(); }
    else if (t.id === 'trialSet') { load().setup.set = t.value; persist(); render(); }
    else if (t.id === 'trialUq') { load().setup.uq = t.value; persist(); }
    else if (t.id === 'trialRunSet') { ui.runSet = t.value === T?.setId ? null : t.value; render(); }
    else if (t.classList.contains('tmul')) {
      const tt = ui.view === 'setup' ? load().setup : T; if (!tt) return;
      const m = multsFor(tt.tier, tt.depth); m[t.dataset.k] = +t.value || 1; setMults(tt.tier, tt.depth, m); render();
    } else if (t.id === 'trialSetName') ui.saveName = t.value;
  });
}
