// Dev mode: the reference set for the Unique bosses (ADR 0088). Bosses are tuned against one fixed set per depth, not
// against whatever a play test happened to drop: what a good, not perfect Hunter wears half way down the depth, where
// the boss stands (bossSet in trial.js). One row of the F7 panel puts it on and takes it off again. While it is on it
// comes back after a death or a restart of the depth; the hero's own gear waits in the run's tune entry of the depth
// (saved with the run) and returns on "back to your own gear", on another depth and on "back to as shipped".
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
export const refSetFor = (L = G.level) => (RUN.tier === 0 && G.player?.path === 'bow' ? bossSet('bow', L) : null);
export const wearsRef = (p = G.player) => !!p && (SLOTS.some((k) => p.eq[k]?.ref) || p.bag.some((it) => it?.ref));
const refit = (p) => { computeStats(); setHeroWeapons(); p.hp = p.stats.maxHp; p.mana = p.stats.maxMana; };

const mark = (it, k) => { if (it) { it.ref = k; it.name = `Reference ${it.name.replace(/ \(lab.*\)$/, '')}`; } return it || null; };
export function wearRef() {
  const p = G.player, ch = refSetFor(); if (!ch || wearsRef(p)) return false;
  own = clone({ L: G.level, lvl: p.lvl, xp: p.xp, picks: p.picks, eq: Object.fromEntries(SLOTS.map((k) => [k, p.eq[k] || null])) });
  editTune((t) => { t.ref = own; });
  const kit = characterKit(ch, p.path, p.eq);
  for (const k of SLOTS) p.eq[k] = mark(kit.eq[k], k);
  p.lvl = kit.lvl; p.picks = kit.picks; p.xp = XP_TABLE[p.lvl - 1] ?? 0; p.levelUps = 0;
  refit(p); toast(`Reference set of depth ${G.level} on`, 'gold');
  return true;
}
// a better find put on (by hand or by "upgrade all") would move the yardstick: it goes to the bag, the set stays whole
function hold(p) {
  const loose = SLOTS.filter((k) => !p.eq[k]?.ref); if (!loose.length) return;
  const fresh = characterKit(refSetFor(), p.path, p.eq).eq;
  for (const k of loose) {
    if (p.eq[k]) p.bag.push(p.eq[k]);
    const i = p.bag.findIndex((it) => it?.ref === k);
    p.eq[k] = i >= 0 ? p.bag.splice(i, 1)[0] : mark(fresh[k], k);
  }
  computeStats(); setHeroWeapons(); toast('The reference set stays on; your find is in the bag', 'warn');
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
  if (on && !worn) wearRef(); else if (!on && worn) dropRef(); else if (on) hold(p);
}
const val = (it) => it.dmg ?? it.power ?? it.armor;
export function refRow() {
  const ch = refSetFor(); if (!ch) return null;
  if (wearsRef()) return { label: () => `Reference set of depth ${G.level}: <b>ON</b> <small>confirm: back to your own gear</small>`, title: 'Stays on after a death or a restart of this depth', cls: 'changed', run: dropRef };
  const eq = characterKit(ch).eq, gems = (k) => eq[k].gems.filter(Boolean).map((g) => g.name).join(', ') || 'no gems';
  return { label: () => `Wear the reference set of depth ${G.level} <small>what the bosses here are tuned against: bow ${val(eq.main)} (${gems('main')}), quiver ${val(eq.off)} (${gems('off')}), armor ${val(eq.armor)} (${gems('armor')}), rings ${val(eq.ring1)} + ${val(eq.ring2)}, amulet ${val(eq.amulet)}. Your own gear is kept</small>`, title: 'A good, not perfect Hunter half way down this depth', run: wearRef };
}
