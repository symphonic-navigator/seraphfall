// Dev mode: the Unique bosses (ADR 0088) in a normal run, as a section of the playtest tools (F7, runtools.js).
//   wear the reference set the bosses are tuned against (refset.js)
//   put one here now, a few steps in front of the hero, or take it away again
//   give this depth one: it gets its own chamber half way down when the depth is restarted (kept in the run)
//   play with the draw of the finished game: one of three per depth 2, 4, 6, 8, never one met in an earlier difficulty
// Using any of it marks the run as a dev run (no achievements), like every other tool of the panel.
import { G } from './state.js';
import { RUN } from './data.js';
import { freeAt, lineClear, roomAt } from './dungeon.js';
import { toast } from './ui.js';
import { cheated } from './achievements.js';
import { addToolSection, arrows, editTune, tuneOf } from './runtools.js';
import { refRows, refTick } from './refset.js';
import { UNIQUE, UNIQUES, UNIQUE_IDS, UNIQUE_DEPTHS, uniquesFor, uniqueLabel, uniqueDrawOn, uniqueDrawMode, uniqueDepths, setUniqueDraw, makeUnique, removeUnique, livingUnique, lairOf, lastPays, legendariesFound } from './uniques.js';

let shown = false; // the hidden legendary draw is on show
let here = null; // the boss the "put here" row shows
// this depth's three first, then the others by how far their depth is
export const uniqueOrder = (L) => [...UNIQUE_IDS].sort((a, b) => Math.abs(UNIQUES[a].depth - L) - Math.abs(UNIQUES[b].depth - L) || UNIQUE_IDS.indexOf(a) - UNIQUE_IDS.indexOf(b));
const tag = (id) => (UNIQUES[id].depth === G.level ? '' : ` <small>depth ${UNIQUES[id].depth}</small>`);

export function putHere(id) {
  const p = G.player; if (!UNIQUES[id] || !p || G.map.isTown) return null;
  removeUnique();
  const room = G.map.rooms[roomAt(p.pos.x, p.pos.z)] || null;
  let at = null;
  for (let r = 6; r >= 2 && !at; r -= 0.5) for (let k = 0; k < 12; k++) {
    const a = p.face + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * 0.5, x = p.pos.x + Math.sin(a) * r, z = p.pos.z + Math.cos(a) * r;
    if (freeAt(x, z, 0.42) && lineClear(p.pos.x, p.pos.z, x, z)) { at = { x, z }; break; }
  }
  at ||= { x: p.pos.x, z: p.pos.z };
  return makeUnique(id, at.x, at.z, room);
}
export function uniqueDebug(id) { cheated(); return id ? putHere(id) : removeUnique(); }

function rows() {
  const L = G.level, order = uniqueOrder(L), fixed = tuneOf()?.uq, out = refRows();
  if (!here || !UNIQUES[here]) here = order[0];
  if (!G.map.isTown) {
    out.push({
      label: () => `Put here now: ${arrows(`<b>${uniqueLabel(here)}</b>`)}${tag(here)}`, title: 'Left / right picks, confirm puts it in front of you',
      step: (d) => { here = order[(order.indexOf(here) + d + order.length) % order.length]; },
      run: () => { cheated(); putHere(here); toast(`${uniqueLabel(here)} stands before you`, 'boss'); },
    });
    const now = livingUnique();
    if (now) out.push({ label: () => `Take ${now.name} away`, run: () => { removeUnique(); } });
    const opts = [null, 'none', ...order], i = Math.max(0, opts.indexOf(fixed ?? null)), had = G.levelBuild?.uq;
    const name = (v) => (v === null ? (uniqueDrawOn(L) ? 'as drawn' : 'none, as shipped') : v === 'none' ? 'none' : uniqueLabel(v));
    out.push({
      label: () => `Boss of depth ${L}: ${arrows(`<b>${name(opts[i])}</b>`)}${UNIQUES[fixed] ? tag(fixed) : ''} <small>${(fixed ?? null) !== null && fixed !== had ? 'on restart' : lairOf(G.map) && UNIQUES[had] ? 'in its chamber half way down' : ''}</small>`,
      title: 'It gets a chamber of its own; restart the depth to build it', cls: fixed ? 'changed' : '',
      step: (d) => { const v = opts[(i + d + opts.length) % opts.length]; editTune((t) => { if (v) t.uq = v; else delete t.uq; }); }, run: () => editTune((t) => { delete t.uq; }),
    });
  }
  const MODES = ['off', 'ready', 'all'], mode = uniqueDrawMode(), flip = (d = 1) => { cheated(); const v = MODES[(MODES.indexOf(mode) + d + 3) % 3]; setUniqueDraw(v === 'all' || (v === 'ready' && 'ready')); };
  const list = (ds) => (ds.length ? `depth${ds.length > 1 ? 's' : ''} ${ds.join(', ')}` : 'none');
  const say = { off: `as shipped (${list(UNIQUE.released)})`, ready: `as after the next release (${list(uniqueDepths())})`, all: 'all four depths, the finished game' };
  out.push({ label: () => `One drawn boss: ${arrows(`<b>${say[mode]}</b>`)} <small>from the next depth on; never the same one twice over the three difficulties</small>`, run: () => flip(1), step: flip });
  const seen = G.run.uniques?.seen;
  if (uniqueDepths().length && seen && Object.keys(seen).length) out.push({ label: () => `<small>Drawn so far: ${UNIQUE_DEPTHS.filter((d) => seen[d]?.[RUN.tier]).map((d) => `D${d} ${uniqueLabel(seen[d][RUN.tier])}`).join(', ') || 'none yet'}; still to come here: ${uniquesFor(L).filter((id) => !(seen[L] || []).includes(id)).map(uniqueLabel).join(', ') || 'none'}</small>` });
  const loot = G.run.uniques?.loot?.[RUN.tier];
  if (loot) out.push({ label: () => `Legendary gems of ${RUN.diff.name}: <b>${shown ? `with the boss of depth ${loot.on.join(' and ')}${lastPays(loot, legendariesFound()) ? ', one more from the last of the four' : ', no extra one'} as things stand (${legendariesFound()} found)` : 'hidden'}</b>`, title: 'Which bosses carry one; confirm shows or hides it', run: () => { shown = !shown; } });
  return out;
}
export function initUniqueTools() { addToolSection({ id: 'uniques', title: 'Unique boss', rows, tick: refTick }); }
