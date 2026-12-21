// "New since you last looked" (Chris, 2026-12-21, ADR 0068): the Upgrades and Gems tabs and the two pouch pages
// carry a glowing "+N" for what arrived since the player last had that tab (or page) open. All never gets one.
// The memory is a snapshot per view, kept on the hero (p.seen) and in the save:
//   up        ids of the bag upgrades the Upgrades tab last showed
//   gems      gem counts per stack key ('ruby:2', 'ruby+topaz:3') the Gems tab last showed
//   normal    the same for the pouch's Gems page, legendary for its Legendary page
// A stack that shrank (fused, sacrificed, socketed) lowers its snapshot, so a gem that comes back later counts again.
import { gemStackKey, stackCount } from './data.js';

const isLeg = (key) => key.includes('+');
// gem counts per stack key in the bag; `page` narrows to the pouch page ('normal' | 'legendary')
function gemCounts(bag, page) {
  const out = {};
  for (const it of bag) {
    if (it.kind !== 'gem') continue;
    const k = gemStackKey(it);
    if (page === 'normal' && isLeg(k)) continue;
    if (page === 'legendary' && !isLeg(k)) continue;
    out[k] = (out[k] || 0) + stackCount(it);
  }
  return out;
}
// normal and legendary gems in the bag: the Gems tab shows "10/3"
export function gemTotals(bag) {
  let n = 0, leg = 0;
  for (const it of bag) if (it.kind === 'gem') { if (it.gem2) leg += stackCount(it); else n += stackCount(it); }
  return { n, leg };
}

// The hero's snapshots. A new hero has seen nothing yet (its bag holds no upgrades or gems at the start);
// a save from before ADR 0068 comes in as { legacy: true } (js/save.js) and counts as "seen everything".
function seen(p, upIds) {
  if (!p.seen || typeof p.seen !== 'object') p.seen = {};
  const s = p.seen, all = !!s.legacy;
  for (const v of ['gems', 'normal', 'legendary']) if (!s[v] || typeof s[v] !== 'object') s[v] = all ? gemCounts(p.bag, v === 'gems' ? null : v) : {};
  // the upgrade ids need the caller's list (inventory.js knows what an upgrade is)
  if (!Array.isArray(s.up) && (upIds || !all)) s.up = all ? [...upIds] : [];
  if (Array.isArray(s.up)) delete s.legacy;
  return s;
}

// Upgrades tab: bag upgrades whose id the tab hasn't shown yet
export function newUpgrades(p, upIds) {
  const s = seen(p, upIds), was = new Set(s.up);
  return upIds.filter((id) => !was.has(id));
}
export function markUpgrades(p, upIds) { seen(p, upIds).up = [...upIds]; }

// Gems tab ('gems') or a pouch page ('normal' | 'legendary'): how many gems arrived since, and which stack keys
// grew. { n: normal gems, leg: legendary gems, keys: Set of stack keys }
export function newGems(p, view) {
  const s = seen(p, null), cur = gemCounts(p.bag, view === 'gems' ? null : view), snap = s[view];
  const out = { n: 0, leg: 0, keys: new Set() };
  for (const k of Object.keys(snap)) if ((cur[k] || 0) < snap[k]) snap[k] = cur[k] || 0; // shrank: lower the mark
  for (const [k, c] of Object.entries(cur)) {
    const d = c - (snap[k] || 0);
    if (d <= 0) continue;
    if (isLeg(k)) out.leg += d; else out.n += d;
    out.keys.add(k);
  }
  return out;
}
export function markGems(p, view) { seen(p, null)[view] = gemCounts(p.bag, view === 'gems' ? null : view); }

// for the save (js/save.js): plain data only
export const seenForSave = (p) => (p.seen ? JSON.parse(JSON.stringify(p.seen)) : undefined);
export const seenFromSave = (v) => (v && typeof v === 'object' ? v : { legacy: true });

// Every gem kind and tier the hero has ever held (bag or socket), as 'ruby:2' / 'emerald+ruby:3' (Chris, 2026-12-21):
// a colour's row head and a legendary pair's field show a table of what each of those tiers gives, even when the
// pouch holds none of them now.
export function noteEverSeen(p) {
  const s = seen(p, null), ever = new Set(Array.isArray(s.ever) ? s.ever : []), n0 = ever.size;
  const add = (g) => { if (g && g.kind === 'gem') ever.add(gemStackKey(g)); };
  for (const it of p.bag) add(it);
  for (const it of Object.values(p.eq || {})) for (const g of it?.gems || []) add(g);
  if (!Array.isArray(s.ever) || ever.size !== n0) s.ever = [...ever];
}
// the tiers of one gem kind ('ruby' or 'emerald+ruby') the hero has seen, lowest first
export const everTiers = (p, kind) => (p.seen?.ever || []).filter((k) => k.slice(0, k.lastIndexOf(':')) === kind).map((k) => +k.slice(k.lastIndexOf(':') + 1)).sort((a, b) => a - b);
