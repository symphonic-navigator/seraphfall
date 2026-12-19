// The gem pouch (ADR 0031): gems have their own inventory tab with no capacity limit, always sorted as a
// grid: one row per gem kind, one column per tier. The five colours always have a row; every legendary
// pairing the hero owns (or has locked) gets a row of its own. Locks belong to the grid, not to a stack:
// a cell (kind + tier) or a whole row (kind, every tier) can be locked before the hero owns such a gem,
// and every gem that lands in a locked cell is locked (it.locked, ADR 0028) on arrival.
import { G } from './state.js';
import { GEMS, GEM_COLOURS, GEM_TIERS, RUN, gemKind, gemStackKey } from './data.js';

const ALL = '*';
const locks = () => (G.player.gemLocks ||= []);
export const cellLockKey = (kind, t) => `${kind}:${t}`;
export const rowLockKey = (kind) => `${kind}:${ALL}`;
export const rowLocked = (kind) => locks().includes(rowLockKey(kind));
export const cellLocked = (kind, t) => rowLocked(kind) || locks().includes(cellLockKey(kind, t));
export const gemLocked = (gm) => cellLocked(gemKind(gm), gm.t);

// display name of a gem kind: 'Ruby' or 'Ruby-Topaz'
export const kindName = (kind) => kind.split('+').map((c) => GEMS[c].name).join('-');
export const isLegendaryKind = (kind) => kind.includes('+');
// the name a gem of this kind and tier carries (also for cells the hero doesn't own yet)
export const cellName = (kind, t) => `${isLegendaryKind(kind) ? 'Legendary ' : ''}${GEM_TIERS[t - 1]} ${kindName(kind)}`;
// a stand-in gem for icons and texts of an empty cell
export function ghostGem(kind, t) {
  const [gem, gem2] = kind.split('+');
  return { kind: 'gem', gem, ...(gem2 ? { gem2, legendary: true } : {}), t, name: cellName(kind, t), ghost: true };
}

// Make every bag gem's lock match the grid. A gem that arrives locked (a fused or refined gem of a locked
// stack, or a save from before the pouch) locks its cell first, so a lock follows the stack as it did before.
export function syncGemLocks() {
  const p = G.player; if (!p) return;
  const L = locks();
  for (const it of p.bag) {
    if (it.kind !== 'gem') continue;
    if (it.locked && !gemLocked(it)) L.push(cellLockKey(gemKind(it), it.t));
    if (gemLocked(it)) it.locked = true; else delete it.locked;
  }
}
// tiers the pouch shows: I-IV always, V and VI from the difficulty tier on where they exist, or when owned
export function pouchTiers() {
  let top = 4;
  for (const [t] of RUN.diff.high || []) top = Math.max(top, t);
  for (const [, t] of RUN.diff.refineTo || []) top = Math.max(top, t);
  for (const it of G.player.bag) if (it.kind === 'gem') top = Math.max(top, it.t);
  return Array.from({ length: top }, (_, i) => i + 1);
}
// rows of the pouch: the five colours, then each legendary pairing owned or locked, in colour order
export function pouchRows() {
  const legs = new Set();
  for (const it of G.player.bag) if (it.kind === 'gem' && it.gem2) legs.add(gemKind(it));
  for (const k of locks()) { const kind = k.split(':')[0]; if (isLegendaryKind(kind)) legs.add(kind); }
  const ord = (kind) => kind.split('+').map((c) => GEM_COLOURS.indexOf(c));
  const sorted = [...legs].sort((a, b) => { const x = ord(a), y = ord(b); return x[0] - y[0] || x[1] - y[1]; });
  return [...GEM_COLOURS, ...sorted];
}
// the bag stack in a cell, or null
export const stackAt = (kind, t) => G.player.bag.find((it) => it.kind === 'gem' && gemStackKey(it) === cellLockKey(kind, t)) || null;
// the pouch cell of a bag gem, as a focus key
export const cellKeyOf = (gm) => `gem:${gemKind(gm)}:${gm.t}`;

// Lock or unlock one cell. Unlocking a cell of a locked row keeps the rest of the row locked, cell by cell.
export function toggleCellLock(kind, t) {
  const L = locks(), key = cellLockKey(kind, t);
  let now;
  if (rowLocked(kind)) {
    L.splice(L.indexOf(rowLockKey(kind)), 1);
    for (const x of pouchTiers()) if (x !== t && !L.includes(cellLockKey(kind, x))) L.push(cellLockKey(kind, x));
    const i = L.indexOf(key); if (i >= 0) L.splice(i, 1);
    now = false;
  } else if (L.includes(key)) { L.splice(L.indexOf(key), 1); now = false; }
  else { L.push(key); now = true; }
  const st = stackAt(kind, t); if (st) { if (now) st.locked = true; else delete st.locked; }
  syncGemLocks();
  return now;
}
// Lock or unlock a whole row (every tier, also those not owned yet). Unlocking clears the row's cell locks too.
export function toggleRowLock(kind) {
  const L = locks(), was = rowLocked(kind);
  for (let i = L.length - 1; i >= 0; i--) if (L[i].split(':')[0] === kind) L.splice(i, 1);
  if (!was) L.push(rowLockKey(kind));
  for (const it of G.player.bag) if (it.kind === 'gem' && gemKind(it) === kind) { if (was) delete it.locked; else it.locked = true; }
  syncGemLocks();
  return !was;
}
