// Dev mode: the reference set for the Unique bosses (ADR 0088). Bosses are tuned against one fixed set per depth, not
// against whatever a play test happened to drop: what a good, not perfect Hunter wears half way down the depth, where
// the boss stands (bossSet in trial.js). One row of the F7 panel puts it on and takes it off again. While it is on it
// comes back after a death or a restart of the depth; the hero's own gear waits in the run's tune entry of the depth
// (saved with the run, with the name of the set) and returns on "back to your own gear", on another depth and on "back to as shipped".
// Depth 2 has a second one, the good set: the same pieces with the gems of a player who has worked them out (Chris' pick).
// The bosses are not tuned against it; it is there to compare.
import { G } from './state.js';
import { RUN, XP_TABLE } from './data.js';
import { computeStats, setHeroWeapons } from './entities.js';
import { characterKit } from './lab.js';
import { bossSet } from './trial.js';
import { toast } from './ui.js';
import { editTune, tuneOf } from './runtools.js';

const SLOTS = ['main', 'off', 'armor', 'ring1', 'ring2', 'amulet'];
const clone = (o) => JSON.parse(JSON.stringify(o));
let own = null; // the gear put aside, also when the depth's tune entry has just been cleared
const SETS = { ref: { name: 'reference set', tag: 'Reference' }, good: { name: 'good set', tag: 'Good' } };
export const refSetFor = (L = G.level, kind = 'ref') => (RUN.tier === 0 && G.player?.path === 'bow' ? bossSet('bow', L, kind) : null);
const kindOn = () => tuneOf()?.ref?.set || 'ref'; // older saves have no name: the reference set
export const wearsRef = (p = G.player) => !!p && (SLOTS.some((k) => p.eq[k]?.ref) || p.bag.some((it) => it?.ref));
const refit = (p) => { computeStats(); setHeroWeapons(); p.hp = p.stats.maxHp; p.mana = p.stats.maxMana; };

const mark = (it, k, kind) => { if (it) { it.ref = k; it.name = `${SETS[kind].tag} ${it.name.replace(/ \(lab.*\)$/, '')}`; } return it || null; };
const gemsOf = (ch) => JSON.stringify(SLOTS.map((k) => ch.gear[k]?.gems || []));
export function wearRef(kind = 'ref', again = false) {
  const p = G.player, ch = refSetFor(G.level, kind), worn = wearsRef(p), aside = own || tuneOf()?.ref;
  if (!ch || (worn && ((kindOn() === kind && !again) || !aside))) return false;
  // from one set straight to the other: the hero's own gear is already put aside, only the set's pieces go
  if (worn) { hold(p); p.bag = p.bag.filter((it) => !it?.ref); own = { ...aside, set: kind, gems: gemsOf(ch) }; }
  else own = clone({ set: kind, gems: gemsOf(ch), L: G.level, lvl: p.lvl, xp: p.xp, picks: p.picks, eq: Object.fromEntries(SLOTS.map((k) => [k, p.eq[k] || null])) });
  editTune((t) => { t.ref = own; });
  const kit = characterKit(ch, p.path, p.eq);
  for (const k of SLOTS) p.eq[k] = mark(kit.eq[k], k, kind);
  p.lvl = kit.lvl; p.picks = kit.picks; p.xp = XP_TABLE[p.lvl - 1] ?? 0; p.levelUps = 0;
  refit(p); toast(`The ${SETS[kind].name} of depth ${G.level} is on`, 'gold');
  return true;
}
// a better find put on (by hand or by "upgrade all") would move the yardstick: it goes to the bag, the set stays whole
function hold(p) {
  const loose = SLOTS.filter((k) => !p.eq[k]?.ref); if (!loose.length) return;
  const kind = kindOn(), fresh = characterKit(refSetFor(G.level, kind), p.path, p.eq).eq;
  for (const k of loose) {
    if (p.eq[k]) p.bag.push(p.eq[k]);
    const i = p.bag.findIndex((it) => it?.ref === k);
    p.eq[k] = i >= 0 ? p.bag.splice(i, 1)[0] : mark(fresh[k], k, kind);
  }
  computeStats(); setHeroWeapons(); toast(`The ${SETS[kind].name} stays on; your find is in the bag`, 'warn');
}
export function dropRef() {
  const p = G.player; if (!p || !wearsRef(p)) return false;
  const back = own || Object.values(G.run.tune || {}).find((t) => t?.ref)?.ref;
  if (!back) return false;
  for (const k of SLOTS) { const it = p.eq[k]; if (it && !it.ref) p.bag.push(it); p.eq[k] = back.eq[k] ? clone(back.eq[k]) : null; } // what was found and put on meanwhile stays, in the bag
  p.bag = p.bag.filter((it) => !it?.ref);
  p.lvl = back.lvl; p.xp = back.xp; p.picks = { ...back.picks }; p.levelUps = 0;
  if (G.run.tune) for (const [k, t] of Object.entries(G.run.tune)) if (t?.ref) { const { ref, ...rest } = t; if (Object.keys(rest).length) G.run.tune[k] = rest; else delete G.run.tune[k]; }
  own = null; editTune(() => {}); // saves
  refit(p); toast('Your own gear is back', 'gold');
  return true;
}
// after a death or a restart the hero stands there in the gear of the depth's start: put the set on again
export function refTick() {
  const p = G.player; if (!p || p.dead || G.mode !== 'play' || G.lab || G.trial || !G.run) return;
  const on = !!tuneOf()?.ref, worn = wearsRef(p);
  if (on && !worn) wearRef(kindOn()); else if (!on && worn) dropRef(); else if (on) {
    // a good set put on before its gems were changed gets the new ones
    const kind = kindOn(), ch = kind === 'ref' ? null : refSetFor(G.level, kind);
    if (ch && tuneOf().ref.gems !== gemsOf(ch)) wearRef(kind, true); else hold(p);
  }
}
const val = (it) => it.dmg ?? it.power ?? it.armor;
const ABOUT = {
  ref: { note: 'what the bosses here are tuned against', title: 'A good, not perfect Hunter half way down this depth' },
  good: { note: 'the same pieces with speed, life steal and crit gems; the bosses are not tuned against it', title: 'The gems of a Hunter who has worked them out' },
};
// one row per set of this depth
export function refRows() {
  return Object.keys(SETS).map((kind) => {
    const ch = refSetFor(G.level, kind), { name } = SETS[kind]; if (!ch) return null;
    if (wearsRef() && kindOn() === kind) return { label: () => `${name[0].toUpperCase()}${name.slice(1)} of depth ${G.level}: <b>ON</b> <small>confirm: back to your own gear</small>`, title: 'Stays on after a death or a restart of this depth', cls: 'changed', run: dropRef };
    const eq = characterKit(ch).eq, gems = (k) => eq[k].gems.filter(Boolean).map((g) => g.name).join(', ') || 'no gems', jewel = (k) => `${val(eq[k])}${eq[k].gems.some(Boolean) ? ` (${gems(k)})` : ''}`;
    return { label: () => `Wear the ${name} of depth ${G.level} <small>${ABOUT[kind].note}: bow ${val(eq.main)} (${gems('main')}), quiver ${val(eq.off)} (${gems('off')}), armor ${val(eq.armor)} (${gems('armor')}), rings ${jewel('ring1')} + ${jewel('ring2')}, amulet ${jewel('amulet')}. Your own gear is kept</small>`, title: ABOUT[kind].title, run: () => wearRef(kind) };
  }).filter(Boolean);
}
