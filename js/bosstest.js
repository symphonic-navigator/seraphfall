// Dev mode: the boss test of the Depth Trials (trial.js, ADR 0088). Fight one Unique boss with one hero, as often as it
// takes, without touching the run in the save slot. The depth is a real one with the boss's own chamber, but nobody else
// lives there and no omen lies on it, so every try is the same fight. The hero starts in front of the chamber.
// Heroes on offer: the ones the run log kept at the end of the depth before (runlog.js, ADR 0101), the newest of them
// preselected, then the reference set the bosses are tuned against (bossSet), then everything else in the library.
import { G } from './state.js';
import { T as TILE } from './dungeon.js';
import { MAX_LEVEL } from './data.js';
import { UNIQUES, UNIQUE_DEPTHS, uniquesFor, uniqueLabel, lairOf, livingUnique } from './uniques.js';

export const BOSS_REF = 'bossref'; // id of the reference set in the trial's list of gear sets
const FIRST = [6, 8, 4, 2]; // the depths still to be tuned on top
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// The end boss joins the test (Chris 2026-12-25): the whole fight, or straight at its second form. It is the real boss in
// its real sanctum (entities.js spawnBoss), so whatever its fight becomes, the test follows.
const ARCHON = { archon: { name: 'The Fallen Archon', depth: MAX_LEVEL }, seraphfall: { name: 'Seraphfall', depth: MAX_LEVEL } };
export const isArchonTest = (id) => !!ARCHON[id];
export const testDepth = (id) => (UNIQUES[id] || ARCHON[id])?.depth;
export const testLabel = (id) => ARCHON[id]?.name || uniqueLabel(id);
const testsOf = (d) => [...uniquesFor(d), ...Object.keys(ARCHON).filter((id) => ARCHON[id].depth === d)];
export const isBossTest = (id) => !!UNIQUES[id] || isArchonTest(id);
// the depth's gear sets in the order of a boss test: kept heroes of the depth before, the reference set, the rest
export function bossSets(choices) {
  const rank = (x) => (x.label.startsWith('Your hero:') ? 0 : x.id === BOSS_REF ? 1 : x.id === 'planned' ? 2 : 3); // the reference set exists on Normal only
  return choices.map((x, i) => [rank(x), i, x]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).map((x) => x[2]);
}
// what is picked for a depth: Chris' own choice while it still exists, else the first of the list
export const bossPick = (sets, picked) => sets.find((x) => x.id === picked) || sets[0];

// the block of the setup screen. choicesOf(depth) = setChoices of trial.js, picked = { depth: set id }, results = all trials,
// tier = the difficulty picked in the setup, with its name and colour
export function bossTestHtml(choicesOf, picked, results, tier, D) {
  const rows = FIRST.filter((d) => UNIQUE_DEPTHS.includes(d)).map((d) => {
    const sets = bossSets(choicesOf(d)), cur = bossPick(sets, picked?.[d]);
    const buttons = testsOf(d).map((id) => {
      const rs = results.filter((r) => r.boss === id && (r.tierI || 0) === tier), won = rs.filter((r) => r.outcome === 'slain').length;
      return `<button class="go" data-act="boss" data-v="${id}">${esc(testLabel(id))}${rs.length ? ` <small>(won ${won} of ${rs.length})</small>` : ''}</button>`;
    }).join('');
    const none = cur?.label.startsWith('Your hero:') ? '' : `<small class="muted">No hero kept from the end of depth ${d - 1} yet: finish that depth in a dev run.</small>`;
    return `<div class="tbar"><b>Depth ${d}</b> <select class="tbossSet" data-d="${d}">${sets.map((x) => `<option value="${esc(x.id)}"${x === cur ? ' selected' : ''}>${esc(x.label)}</option>`).join('')}</select>${buttons}${none}</div>`;
  });
  return `<div class="tcol" style="margin-bottom:12px"><h4 style="margin-top:0">Boss test · <span style="color:${D.css}">${esc(D.name)}</span></h4>${rows.join('')}
    <small class="muted">Hunter, on the difficulty picked below. The boss alone in its chamber, no other foes, no omens (the Archon still calls its own helpers); your run stays saved in its slot. Ends when one of you falls.</small></div>`;
}
// after a fight: the other bosses of the depth with the same hero
export const bossNextHtml = (id) => testsOf(testDepth(id)).filter((x) => x !== id).map((x) => `<button class="go" data-act="bossnext" data-v="${x}">${esc(testLabel(x))}, same hero</button>`).join('');

// The depth is built (trialDepthStart): the hero stands in the hall in front of the chamber, facing its door.
export function placeBossTest() {
  if (isArchonTest(G.trial?.boss)) return placeArchonTest();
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
// the sanctum: the hero stands outside its gate with the key, so the fight begins the way it does in a run
function placeArchonTest() {
  const map = G.map, p = G.player, b = G.boss, W = map.W; if (!b || !map.doorTiles.length) return false;
  const [dx, dy] = map.doorTiles[Math.floor(map.doorTiles.length / 2)];
  const off = (x, y) => Math.hypot(x - b.pos.x, y - b.pos.z), gate = off(dx, dy); let at = null;
  for (let i = 0; i < map.grid.length; i++) {
    if (map.grid[i] !== TILE.FLOOR || map.roomId[i] === b.room || map.blockSet?.has(i)) continue;
    const x = i % W, y = Math.floor(i / W), k = Math.abs(Math.hypot(x - dx, y - dy) - 3); if (off(x, y) < gate + 1) continue;
    if (!at || k < at.k) at = { x, y, k };
  }
  if (!at) return false;
  p.pos.set(at.x, 0, at.y); p.face = Math.atan2(dx - at.x, dy - at.y); p.model.group.position.copy(p.pos);
  G.keyHeld = true; G.hunt = { t: Infinity }; b.skipForm = G.trial.boss === 'seraphfall';
  return true;
}
// the boss has fallen (nothing of it is left to fight)
export const bossTestWon = () => (isArchonTest(G.trial?.boss) ? !!G.boss?.dead : (G.run?.uniquesSlain || 0) > 0 && !livingUnique());
