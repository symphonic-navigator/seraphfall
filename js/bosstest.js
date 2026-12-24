// Dev mode: the boss test of the Depth Trials (trial.js, ADR 0088). Fight one Unique boss with one hero, as often as it
// takes, without touching the run in the save slot. The depth is a real one with the boss's own chamber, but nobody else
// lives there and no omen lies on it, so every try is the same fight. The hero starts in front of the chamber.
// Heroes on offer: the ones the run log kept at the end of the depth before (runlog.js, ADR 0101), the newest of them
// preselected, then the reference set the bosses are tuned against (bossSet), then everything else in the library.
import { G } from './state.js';
import { T as TILE } from './dungeon.js';
import { UNIQUES, UNIQUE_DEPTHS, uniquesFor, uniqueLabel, lairOf, livingUnique } from './uniques.js';

export const BOSS_REF = 'bossref'; // id of the reference set in the trial's list of gear sets
const FIRST = [6, 8, 4, 2]; // the depths still to be tuned on top
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const isBossTest = (id) => !!UNIQUES[id];
// the depth's gear sets in the order of a boss test: kept heroes of the depth before, the reference set, the rest
export function bossSets(choices) {
  const rank = (x) => (x.label.startsWith('Your hero:') ? 0 : x.id === BOSS_REF ? 1 : 2);
  return choices.map((x, i) => [rank(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
// what is picked for a depth: Chris' own choice while it still exists, else the first of the list
export const bossPick = (sets, picked) => sets.find((x) => x.id === picked) || sets[0];

// the block of the setup screen. choicesOf(depth) = setChoices of trial.js, picked = { depth: set id }, results = all trials
export function bossTestHtml(choicesOf, picked, results) {
  const rows = FIRST.filter((d) => UNIQUE_DEPTHS.includes(d)).map((d) => {
    const sets = bossSets(choicesOf(d)), cur = bossPick(sets, picked?.[d]);
    const buttons = uniquesFor(d).map((id) => {
      const rs = results.filter((r) => r.boss === id), won = rs.filter((r) => r.outcome === 'slain').length;
      return `<button class="go" data-act="boss" data-v="${id}">${esc(uniqueLabel(id))}${rs.length ? ` <small>(won ${won} of ${rs.length})</small>` : ''}</button>`;
    }).join('');
    const none = cur?.label.startsWith('Your hero:') ? '' : `<small class="muted">No hero kept from the end of depth ${d - 1} yet: finish that depth in a dev run.</small>`;
    return `<div class="tbar"><b>Depth ${d}</b> <select class="tbossSet" data-d="${d}">${sets.map((x) => `<option value="${esc(x.id)}"${x === cur ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>${buttons}${none}</div>`;
  });
  return `<div class="tcol" style="margin-bottom:12px"><h4 style="margin-top:0">Boss test</h4>${rows.join('')}
    <small class="muted">Normal, Hunter. The boss alone in its chamber, no other foes, no omens; your run stays saved in its slot. Ends when one of you falls.</small></div>`;
}
// after a fight: the other bosses of the depth with the same hero
export const bossNextHtml = (id) => uniquesFor(UNIQUES[id].depth).filter((x) => x !== id).map((x) => `<button class="go" data-act="bossnext" data-v="${x}">${esc(uniqueLabel(x))}, same hero</button>`).join('');

// The depth is built (trialDepthStart): the hero stands in the hall in front of the chamber, facing its door.
export function placeBossTest() {
  const map = G.map, p = G.player, room = lairOf(map), W = map.W; if (!room || !livingUnique()) return false;
  const tiles = (id, fn) => { for (let i = 0; i < map.grid.length; i++) if (map.grid[i] === TILE.FLOOR && map.roomId[i] === id) fn(i % W, Math.floor(i / W)); };
  const off = (x, y) => Math.max(room.x - x, x - (room.x + room.w - 1), room.y - y, y - (room.y + room.h - 1));
  let door = null; tiles(room.id, (x, y) => { const d = off(x, y); if (d > 0 && (!door || d > door.d)) door = { x, y, d }; }); // the far end of its corridor
  if (!door) return false;
  let at = null; tiles(room.parent, (x, y) => { if (map.blockSet?.has(y * W + x)) return; const k = Math.abs(Math.hypot(x - door.x, y - door.y) - 2.5); if (!at || k < at.k) at = { x, y, k }; });
  at ||= door;
  p.pos.set(at.x, 0, at.y); p.face = Math.atan2(door.x - at.x, door.y - at.y); p.model.group.position.copy(p.pos);
  G.hunt = { t: Infinity }; // no hunting packs
  return true;
}
// the boss has fallen (nothing of it is left to fight)
export const bossTestWon = () => (G.run?.uniquesSlain || 0) > 0 && !livingUnique();
