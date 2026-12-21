// The gem pouch (ADR 0031): gems have their own inventory tab with no capacity limit, always sorted as a
// grid: one row per gem kind, one column per tier, on two fixed pages (normal colours, legendary pairings). Locks belong to the grid, not to a stack:
// a cell (kind + tier) or a whole row (kind, every tier) can be locked before the hero owns such a gem,
// and every gem that lands in a locked cell is locked (it.locked, ADR 0028) on arrival.
// Throwaway (ADR 0070, Chris 2026-12-21): as soon as any normal (non-legendary) gem cell or colour is locked, every
// unlocked normal gem is throwaway (it.trash): it never counts as an upgrade and the Altar of Sacrifice marks it
// for every offering. No lock on the Gems page = no throwaway. Legendaries are never throwaway.
import { G } from './state.js';
import { GEMS, GEM_COLOURS, GEM_TIERS, RUN, LEGENDARY, gemKind, gemStackKey, pairOrder } from './data.js';

const ALL = '*';
const locks = () => (G.player.gemLocks ||= []);
export const cellLockKey = (kind, t) => `${kind}:${t}`;
export const rowLockKey = (kind) => `${kind}:${ALL}`;
export const rowLocked = (kind) => locks().includes(rowLockKey(kind));
export const cellLocked = (kind, t) => rowLocked(kind) || locks().includes(cellLockKey(kind, t));
export const gemLocked = (gm) => cellLocked(gemKind(gm), gm.t);
// is throwaway on? Only a lock on the Gems page (a normal colour) switches it on; legendary locks don't
export const trashOn = () => locks().some((k) => !k.split(':')[0].includes('+'));
export const cellTrashed = (kind, t) => !kind.includes('+') && trashOn() && !cellLocked(kind, t);
export const gemTrashed = (gm) => cellTrashed(gemKind(gm), gm.t);

// the colours of a gem kind in pair order (a kind key sorts them by name; names and icons use GEM_COLOURS order)
export const kindColours = (kind) => { const c = kind.split('+'); return c.length > 1 ? pairOrder(c[0], c[1]) : c; };
// display name of a gem kind: 'Ruby' or 'Ruby-Sapphire'
export const kindName = (kind) => kindColours(kind).map((c) => GEMS[c].name).join('-');
export const isLegendaryKind = (kind) => kind.includes('+');
// the name a gem of this kind and tier carries (also for cells the hero doesn't own yet)
export const cellName = (kind, t) => `${isLegendaryKind(kind) ? 'Legendary ' : ''}${GEM_TIERS[t - 1]} ${kindName(kind)}`;
// a stand-in gem for icons and texts of an empty cell
export function ghostGem(kind, t) {
  const [gem, gem2] = kindColours(kind);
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
  // after the locks: a legacy lock above may have just switched throwaway on
  for (const it of p.bag) if (it.kind === 'gem') { if (gemTrashed(it)) it.trash = true; else delete it.trash; }
}
// The pouch has a fixed layout (ADR 0050, Chris 2026-12-20): nothing appears, moves or vanishes as gems come
// and go. Two pages: 'normal' (the five colours) and 'legendary' (all ten two-colour pairings). Both always show
// all their tiers (normal I-VI, legendary III-VI: no legendary is below LEGENDARY.min); a tier the current
// difficulty can't produce yet is greyed (but can still be locked in advance).
export const POUCH_PAGES = ['normal', 'legendary'];
export const POUCH_TIERS = [1, 2, 3, 4, 5, 6];
export const pouchTiers = (page = 'normal') => (page === 'legendary' ? POUCH_TIERS.filter((t) => t >= LEGENDARY.min) : POUCH_TIERS);
// every legendary pairing, grouped by its first colour (4 + 3 + 2 + 1): C(5,2) = 10, a pair is two different
// colours and their order doesn't matter (the key sorts them by name, as gemKind does)
export const LEGENDARY_KINDS = GEM_COLOURS.flatMap((a, i) => GEM_COLOURS.slice(i + 1).map((b) => [a, b].sort().join('+')));
export const pageOf = (kind) => (isLegendaryKind(kind) ? 'legendary' : 'normal');
// rows of a pouch page: fixed, owned or not
export const pouchRows = (page = 'normal') => (page === 'legendary' ? LEGENDARY_KINDS : GEM_COLOURS);
// highest tier the current difficulty can bring a gem of this page to: drops and fusion for normal gems,
// refining for legendaries (Normal: IV, Nightmare: V, Judgement: VI)
export function pageTopTier(page, d = RUN.diff) {
  let top = 4;
  if (page === 'legendary') for (const [, t] of d.refineTo || []) top = Math.max(top, t);
  else { for (const [t] of d.high || []) top = Math.max(top, t); top = Math.max(top, d.fuseTo || 0); }
  return top;
}
// a cell is greyed while its tier is out of reach on this difficulty and the hero owns no such gem
export const cellUnavailable = (kind, t) => t > pageTopTier(pageOf(kind)) && !stackAt(kind, t);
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
    for (const x of pouchTiers(pageOf(kind))) if (x !== t && !L.includes(cellLockKey(kind, x))) L.push(cellLockKey(kind, x));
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
