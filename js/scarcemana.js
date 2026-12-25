// "Scarce mana" (ADR 0120): a dev-mode switch to try out a Hunter whose mana matters again. Off by default, kept in this
// browser. While it is on, for the Hunter only:
//   mana on hit pays once per normal bow shot, however many foes the arrow (and its Triple Shot side arrows) goes through
//   Multishot, chained, detonated and carried hits pay no mana
//   Multishot costs PLAYER.scarceMana.multishot instead of PLAYER.multishot.cost
// Gem values, trap, heal, orbs and regeneration stay as they are. The Balancing Lab always plays without it, so that its
// seeded fights stay comparable. Fight logs, trial results and the run log say when it was on (`scarceMana: true`).
import { G } from './state.js';
import { DEV } from './dev.js';
import { PLAYER } from './data.js';

export const SCARCE_TEXT = `mana on hit once per normal shot, none from Multishot, Multishot costs ${PLAYER.scarceMana.multishot} instead of ${PLAYER.multishot.cost}`;

const KEY = 'seraphfall.scarcemana';
let on = false;
try { on = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage unavailable */ }

export const scarceSwitch = () => DEV && on; // the switch itself, for the panels
export function setScarce(v) {
  on = !!v;
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  return on;
}
// do its rules hold for this hero right now?
export const scarceMana = (path = G.player?.path) => scarceSwitch() && !G.lab && path === 'bow';

export const multishotMana = () => (scarceMana('bow') ? PLAYER.scarceMana.multishot : PLAYER.multishot.cost ?? 0); // before cost gems
export const multishotCost = (s) => Math.round(multishotMana() * (s.costMul ?? 1));

// does this weapon hit pay its mana on hit? `shot` is shared by all arrows of one normal bow shot
export function paysMana(path, shot) {
  if (!scarceMana(path)) return true;
  if (!shot || shot.paid) return false;
  return (shot.paid = true);
}
if (typeof window !== 'undefined') window.__scarce = { on: scarceSwitch, set: setScarce, active: scarceMana };
