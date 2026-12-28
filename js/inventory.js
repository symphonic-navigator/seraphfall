// Gamepad-first inventory: a paper doll with sockets, a bag grid whose filter greys out (rather than hides)
// items outside the chosen category, spatial d-pad navigation
// and context-sensitive button hints.
import { gainSnapshot, popGains } from './gains.js';
import { G } from './state.js';
import { GEMS, PATHS, PLAYER, GEM_NUMERALS, GEM_TIERS, WEAPONS, isWeapon, canEquip, levelNeeded, gemPower, gemScore, gemEffect, gemSwapDelta, LEGENDARY, RUN, XP_TABLE, MAX_CHAR_LEVEL, slotOf, isPassive, isRanged, gemValue, gemUseful, gemParts, deadStat, gemStats, statShort, stackCount, takeOneGem, TOWN, refineCost, gearCount, gemKind, gemStackKey, canFuse, DIFFICULTIES, JEWEL, JEWEL_SLOTS, jewelSockKind } from './data.js';
import { syncGemLocks, LEGENDARY_KINDS, kindColours, pouchRows, pouchTiers, stackAt, cellKeyOf, cellLocked, rowLocked, toggleCellLock, toggleRowLock, trashOn, cellTrashed, socketsDone, allTrashSet, toggleAllTrash, kindName, cellName, ghostGem, isLegendaryKind, POUCH_PAGES, pageOf, pageTopTier, cellUnavailable } from './pouch.js';
import { computeStats, spellDamage, weaponDamage, weaponSpeed, dropItem } from './entities.js';
import { In } from './input.js';
import { gemSvg } from './gemart.js';
import { sfx } from './audio.js';
import { toast, glyph } from './ui.js';
import { petErrand, giveToPet, offeringValue } from './companion.js';
import { uiScale } from './view.js';
import { newUpgrades, markUpgrades, newGems, markGems, gemTotals, noteEverSeen, everTiers } from './seen.js';
import { resLine, nextRes } from './resonance.js';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- model
const KIND_NAME = { sword: 'Sword', axe: 'Axe', wand: 'Wand', bow: 'Bow', tome: 'Spellbook', quiver: 'Quiver', shield: 'Shield', crossbow: 'Crossbow', armor: 'Armor', ring: 'Ring', amulet: 'Amulet', gem: 'Gem' };
const SLOTS = [
  { key: 'amulet', label: () => 'Amulet', x: 50, y: 8 },
  { key: 'off', label: () => ({ magic: 'Spellbook', bow: 'Quiver' }[G.player.path] ?? 'Shield'), x: 15, y: 34 },
  { key: 'armor', label: () => 'Armor', x: 50, y: 42, big: true },
  { key: 'main', label: () => ({ magic: 'Wand', bow: 'Bow' }[G.player.path] ?? 'Weapon'), x: 85, y: 34 },
  { key: 'ring1', label: () => 'Ring', x: 20, y: 86 },
  { key: 'ring2', label: () => 'Ring', x: 80, y: 86 },
];
const GEM_NODES = { off: { x: 15, y: 62 }, main: { x: 85, y: 62 } };
// what fits a paper-doll slot: pressing a slot jumps to the first such piece in the bag
const jewel = (it) => it.kind === 'ring' || it.kind === 'amulet';
const SLOT_FITS = { main: isWeapon, off: isWeapon, armor: (it) => it.kind === 'armor', ring1: jewel, ring2: jewel, amulet: jewel };
const FILTERS = [
  { label: 'All', test: () => true },
  { label: 'Upgrades', test: (it) => isBagUpgrade(it) },
  // the gem pouch (ADR 0031): its own tab, a sorted grid instead of the bag
  { label: 'Gems', pouch: true, test: (it) => it.kind === 'gem' },
];
const POUCH = FILTERS.findIndex((f) => f.pouch);
const inPouch = () => S.filter === POUCH;
// the bag's gear (gems live in the pouch and never take a bag place)
const gearBag = () => G.player.bag.filter((it) => it.kind !== 'gem');
// every socket the player currently has, in paper-doll order
const ROMAN = ['I', 'II', 'III'];
function sockets() {
  const e = G.player.eq, out = [];
  for (const k of ['main', 'off', 'armor']) {
    const n = e[k].gems.length, name = k === 'armor' ? 'Armor' : KIND_NAME[e[k].kind];
    for (let i = 0; i < n; i++) out.push({ k, i, label: n > 1 ? `${name} ${ROMAN[i]}` : name });
  }
  // jewellery sockets (ADR 0077): one per ring and amulet, open only while the hero is resonant
  if (jewelOpen()) for (const k of JEWEL_SLOTS) if (e[k]?.gems?.length) out.push({ k, i: 0, label: JEWEL_LABEL[k] });
  return out;
}
const JEWEL_LABEL = { amulet: 'Amulet', ring1: 'Left ring', ring2: 'Right ring' };
const jewelOpen = () => !!G.player?.stats?.resonant;
const pct = (x) => `${Math.round(x * 100)}%`;
// the one rule of jewellery gems, in words (never withhold what the player can do)
const JEWEL_RULE = () => `full effect against normal foes, ${pct(JEWEL.eliteShare)} against elites and bosses`;
// what a gem does in a given slot: weapon, armor or spellbook
// quiver gems work like bow gems; shield gems like armor gems, except amethyst (crit damage there, ADR 0060)
// `eq` may be a planned copy (planUpgrades)
const sockKindIn = (eq, slot) => (JEWEL_SLOTS.includes(slot) ? jewelSockKind(slot) : slot === 'armor' ? 'a' : eq[slot]?.kind === 'shield' ? 's' : eq[slot]?.kind === 'tome' ? 'b' : 'w');
const sockKind = (slot) => sockKindIn(G.player.eq, slot);
const gemText = (g, slot) => gemEffect(g, sockKind(slot));
// does any colour of this gem do something for the hero's path in this socket kind?
const gemUsefulIn = (g, k) => gemParts(g).some(([c]) => gemUseful(G.player.path, c, k));
// Diablo-style comparison: what changes, stat by stat, when gem `g` goes into socket `s` ({ k, i }).
// Gains first (green), losses after (red); a legendary gem lists both of its colours.
// stats the hero's path never uses there (data.js deadStat) are greyed out: `dead: true`
const swapLines = (g, s) => { const k = sockKind(s.k); return gemSwapDelta(G.player.eq[s.k].gems[s.i], g, k).map((x) => ({ ...x, dead: deadStat(G.player.path, k, x.id) })); };
const deltaCls = (x) => (x.dead ? 'muted' : x.sign > 0 ? 'up' : 'down');
const deltaChips = (ds) => (ds.length ? ds.map((x) => `<span class="${deltaCls(x)}">${esc(x.text)}${x.dead ? ' (no use)' : ''}</span>`).join('<span class="muted"> · </span>') : '<span class="muted">no change</span>');
// net gem power (tier, awakening and the legendary split in one number) before -> after
function powerLine(cur, g) {
  const a = Math.round(gemScore(cur) * 100) / 100, b = Math.round(gemScore(g) * 100) / 100, d = Math.round((b - a) * 100) / 100;
  return `<span class="muted">Gem power ${a} → ${b}</span> <span class="${d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}">(${d > 0 ? '+' : ''}${d})</span>`;
}
// Per-socket comparison lines for gem `it` (not socketed): one row per socket; sockets of the same item with the
// same outcome (e.g. two empty ones) share a row. The socket with the biggest gain in usable gem power
// (gemValue: stats the path never uses don't count) is starred.
// Also used by the altar (js/town.js) to show what a fused or refined gem would do.
export function socketCompareLines(it, head = 'If socketed, per socket:') {
  const e = G.player.eq, rows = [], L = [];
  let bestGain = 0, best = null;
  for (const s of sockets()) {
    const cur = e[s.k].gems[s.i], chips = deltaChips(swapLines(it, s)), k = sockKind(s.k), gain = gemValue(it, G.player.path, k) - gemValue(cur, G.player.path, k);
    const row = rows.find((r) => r.k === s.k && r.chips === chips);
    if (row) row.labels.push(s.label); else rows.push({ k: s.k, chips, cur, gain, labels: [s.label] });
  }
  for (const r of rows) if (r.gain > bestGain + 1e-9) { bestGain = r.gain; best = r; }
  L.push(`<span class="muted gcmphead">${head}</span>`);
  for (const r of rows) {
    const label = r.labels.length > 1 ? `${r.labels[0]}, ${r.labels.slice(1).map((l) => l.split(' ').pop()).join(', ')}` : r.labels[0];
    L.push(`<span class="gcmp${r === best ? ' best' : ''}"><span class="sock mini ${r.cur ? `full t${r.cur.t}${r.cur.gem2 ? ' leg' : ''}` : ''}" ${r.cur ? `style="${gemStyle(r.cur)}"` : ''}></span><b>${esc(label)}${r === best ? ' ★' : ''}</b> ${r.chips}</span>`);
  }
  return L;
}
// where a gem sits on the hero: { k, i, label } or null when it is not socketed
export function socketOf(gm) {
  return sockets().find((s) => G.player.eq[s.k].gems[s.i] === gm) || null;
}
// what changes in one socket when gem `cur` there becomes `next`: one line per stat, plus gem power
export function socketSwapLines(s, cur, next) {
  const k = sockKind(s.k), ds = gemSwapDelta(cur, next, k).map((x) => ({ ...x, dead: deadStat(G.player.path, k, x.id) }));
  return [
    ...(ds.length ? ds.map((x) => `<span class="${deltaCls(x)}">${x.sign > 0 ? '▲' : '▼'} ${esc(x.text)}${x.dead ? ' (no use)' : ''}</span>`) : ['<span class="muted">No change</span>']),
    powerLine(cur, next),
  ];
}
// css colours of a gem: legendary gems carry a second colour
const gemStyle = (g) => `--c:${GEMS[g.gem].css};--c2:${GEMS[g.gem2 ?? g.gem].css}`;
const dps = (it) => it.dmg * (WEAPONS[it.kind]?.spd ?? 1);
const XP_NEXT = (p) => XP_TABLE[p.lvl];
const S = { filter: 0, focus: 'slot:armor', mode: 'browse', pending: null, page: 'normal', fresh: new Set() };
const PAGE_NAME = { normal: 'Gems', legendary: 'Legendary' };
// the legendary pairing whose tiers the strip under the pyramid shows (ADR 0050)
S.pair = null;
const pairTiers = (gk) => pouchTiers('legendary').filter((t) => stackAt(gk, t)); // the tiers of a pair the hero owns
// where the cursor enters a pair's strip: the strongest gem there, else the first tier
const stripKey = (gk) => `gem:${gk}:${pairTiers(gk).at(-1) ?? pouchTiers('legendary')[0]}`;
const pairNow = () => S.pair || LEGENDARY_KINDS.find((k) => pouchTiers('legendary').some((t) => stackAt(k, t))) || LEGENDARY_KINDS[0];

const eq = () => G.player.eq;
// an item of a harder difficulty the hero is not far enough for yet (ADR 0131)
const tooHigh = (it) => levelNeeded(it) > (G.player?.lvl ?? 1);
const offPath = (it) => ((it.kind === 'ring' || it.kind === 'amulet') && it.school !== G.player.path) || !canEquip(it, G.player.path);

export const isUpgrade = (it) => upgradeGain(it) > 0;

// How much better an item is than what it would replace, relative (0.1 = 10% better; Infinity = fills an empty
// slot or socket; 0 = no upgrade). Also returns what it is compared against, for deltas in labels and toasts.
// later: as if the hero already had the level the item asks for
export function compareItem(it, later = false) {
  const p = G.player, e = p?.eq;
  const none = { gain: 0, ref: null };
  if (!p || !it || (!later && tooHigh(it))) return none;
  const rel = (v, ref) => (ref > 0 ? v / ref - 1 : v > 0 ? Infinity : 0);
  switch (it.kind) {
    case 'sword': case 'axe': case 'wand': case 'bow': case 'crossbow': {
      if (!canEquip(it, p.path)) return none;
      const cur = e[slotOf(it.kind, p.path)];
      return { gain: Math.max(0, rel(dps(it), dps(cur))), ref: cur };
    }
    case 'shield': return canEquip(it, p.path) ? { gain: Math.max(0, rel(it.armor, e.off.armor ?? 0)), ref: e.off.kind === 'shield' ? e.off : null } : none;
    case 'tome': case 'quiver': return canEquip(it, p.path) ? { gain: Math.max(0, rel(it.power, e.off.power ?? 0)), ref: e.off.kind === it.kind ? e.off : null } : none;
    case 'armor': return { gain: Math.max(0, rel(it.armor, e.armor.armor)), ref: e.armor };
    case 'ring': case 'amulet': {
      if (it.school !== p.path) return none;
      const slots = it.kind === 'ring' ? [e.ring1, e.ring2] : [e.amulet];
      // compare with the weakest piece: an empty slot or off-path jewel counts as nothing
      const worth = (j) => (j && j.school === p.path ? j.power : 0);
      const ref = slots.reduce((a, b) => (worth(b) < worth(a) ? b : a));
      return { gain: Math.max(0, rel(it.power, worth(ref))), ref: ref && ref.school === p.path ? ref : null };
    }
    case 'gem': {
      // the best socket for it, counting only what the path can use there (gemValue): a weapon-damage
      // gem never upgrades the Mystic's wand, and a dead gem in a socket counts as empty
      let best = none;
      for (const s of sockets()) {
        const k = sockKind(s.k), g = e[s.k].gems[s.i];
        const gain = Math.max(0, rel(gemValue(it, p.path, k), gemValue(g, p.path, k)));
        if (gain > best.gain) best = { gain, ref: g && gemValue(g, p.path, k) > 0 ? g : null };
      }
      return best;
    }
  }
  return none;
}
export const upgradeGain = (it) => compareItem(it).gain;

// In the bag only the single best gear upgrade per slot type counts (two armour upgrades 16 and 17: only 17 is
// marked). Ties go to the item that came first. Gems are the exception: every gem stays marked as long as some
// socket is empty or holds a weaker gem, only sockets full of stronger (or equal) gems end it. Only what the
// path can use counts (gemValue): a ruby is never an upgrade for the Mystic's wand, and a wand holding one is as
// good as an empty socket.
// Ground labels and pickups still use isUpgrade.
const upgradeGroup = (it) => (WEAPONS[it.kind] ? WEAPONS[it.kind].slot : it.kind);
// Several pieces for an empty slot all gain Infinity: then the stronger one is the better one (else Upgrade all put
// on the first, and a second press the next, regress refset-upgrade)
const pieceValue = (it) => (isWeapon(it) && !isPassive(it.kind) ? dps(it) : it.power ?? it.armor ?? 0);
const beats = (it, g, cur) => !cur || g > cur.g || (g === cur.g && pieceValue(it) > pieceValue(cur.it));
export function bagUpgrades() {
  const best = new Map(), gems = [];
  for (const it of G.player?.bag ?? []) {
    if (it.trash) continue; // throwaway gems (ADR 0070) are never upgrades
    const g = upgradeGain(it); if (!(g > 0)) continue;
    if (it.kind === 'gem') { gems.push(it); continue; }
    const k = upgradeGroup(it), cur = best.get(k);
    if (beats(it, g, cur)) best.set(k, { it, g });
  }
  return new Set([...best.values()].map((b) => b.it).concat(gems));
}
export const isBagUpgrade = (it) => bagUpgrades().has(it);

// Finds the hero is not far enough for yet, but which would be an upgrade then, are kept for later (Chris, 2026-12-26,
// ADR 0131): the best one per slot (two rings) carries the ordinary item lock, so no way of losing it takes it by
// accident. `lvLock` marks a lock the game set: it goes once the hero has the level or something better came. Unlocking
// by hand sets `lvFree`, and the game leaves that item alone.
export function syncLevelLocks() {
  const p = G.player; if (!p?.eq) return;
  const groups = new Map();
  for (const it of p.bag) {
    if (it.kind === 'gem' || it.lvFree || !tooHigh(it) || (it.locked && !it.lvLock)) continue;
    const g = compareItem(it, true).gain; if (!(g > 0)) continue;
    const k = upgradeGroup(it); if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push({ it, v: pieceValue(it) });
  }
  const keep = new Set();
  for (const [k, l] of groups) for (const x of l.sort((a, b) => b.v - a.v).slice(0, k === 'ring' ? 2 : 1)) keep.add(x.it);
  for (const it of p.bag) {
    if (keep.has(it)) { it.locked = true; it.lvLock = true; } else if (it.lvLock) { delete it.locked; delete it.lvLock; }
  }
}

// A fixed gear set of the playtest tools (js/refset.js, dev mode) stays whole while it is on: nothing is put on over it,
// nothing socketed into it. It used to take a find for a moment and then put its own piece back, with the gems left
// in the find: "Upgrade all" had something to do for ever (Chris, 2026-12-22). Finds keep their ▲, the "+N" is 0.
const setOn = () => Object.values(G.player?.eq ?? {}).some((it) => it?.ref);
function setHolds() {
  if (!setOn()) return false;
  toast('Your gear set stays as it is. Take it off in F7 to equip or socket', 'warn'); sfx('nomana');
  return true;
}

// One short line comparing an item with what you wear, for ground labels and pickup toasts.
// cls: 'up' (better), 'down' (worse), 'muted' (no comparison)
const r1 = (v) => Math.round(v * 10) / 10;
const sgn = (d, unit = '') => `${d > 0 ? '+' : ''}${d}${unit}`;
export function deltaLine(it, later = false) {
  const p = G.player; if (!p || !it) return { text: '', cls: 'muted' };
  const e = p.eq;
  if (!canEquip(it, p.path)) return { text: `${PATHS[p.path].name}s can't use this`, cls: 'down' };
  if (!later && tooHigh(it)) {
    const x = compareItem(it, true).gain > 0 ? deltaLine(it, true).text : '';
    return x ? { text: `at level ${levelNeeded(it)}: ${x}`, cls: 'muted', later: true } : { text: `needs level ${levelNeeded(it)}`, cls: 'down' };
  }
  const pack = (d, unit, what) => ({ text: `${sgn(d, unit)} ${what}`, cls: d > 0 ? 'up' : d < 0 ? 'down' : 'muted' });
  if (it.kind === 'tome') return e.off.kind === 'tome' ? pack(it.power - e.off.power, '%', 'spell damage') : { text: '', cls: 'muted' };
  if (it.kind === 'quiver') return e.off.kind === 'quiver' ? pack(it.power - e.off.power, '%', 'bow damage') : { text: '', cls: 'muted' };
  if (it.kind === 'shield') return e.off.kind === 'shield' ? pack(it.armor - e.off.armor, '', 'armor') : { text: '', cls: 'muted' };
  if (isWeapon(it)) {
    const d = r1(dps(it) - dps(e[slotOf(it.kind, p.path)]));
    return pack(d, '', 'damage per second');
  }
  if (it.kind === 'armor') return pack(it.armor - e.armor.armor, '', 'armor');
  if (it.kind === 'ring' || it.kind === 'amulet') {
    if (it.school !== p.path) return { text: `${PATHS[it.school].name} path: half effect`, cls: 'down' };
    const { gain, ref } = compareItem(it, later);
    if (gain === Infinity) {
      const empty = it.kind === 'ring' ? !e.ring1 || !e.ring2 : !e.amulet;
      return { text: `+${it.power}% · ${empty ? `empty ${it.kind} slot` : `replaces an off-path ${it.kind}`}`, cls: 'up' };
    }
    if (!ref) return { text: '', cls: 'muted' };
    return pack(it.power - ref.power, '%', it.school === 'magic' ? 'spell damage' : 'damage');
  }
  if (it.kind === 'gem') {
    const { gain, ref } = compareItem(it);
    if (!sockets().some((s) => gemUsefulIn(it, sockKind(s.k)))) return { text: `no use to a ${PATHS[p.path].name}`, cls: 'down' };
    if (gain === Infinity) return { text: sockets().some((x) => !e[x.k].gems[x.i]) ? 'fills an empty socket' : 'replaces a gem you have no use for', cls: 'up' };
    if (gain > 0) return { text: `stronger than your ${ref.name}`, cls: 'up' };
    return { text: 'no stronger than your socketed gems', cls: 'muted' };
  }
  return { text: '', cls: 'muted' };
}

// ---------------------------------------------------------------- open / close
export function onInventoryChanged() { syncGemLocks(); if (G.mode === 'inv') renderInventory(); updateBagBadge(); }
export function updateBagBadge() {
  syncLevelLocks();
  const p = G.player, n = p ? upgradeCount() : 0, ng = p ? newGems(p, 'gems') : { n: 0, leg: 0 };
  // the hero ring's "+N" (item upgrades), violet "◆+N" (new gems) and gold "★+N" (new legendaries) (ui.js updateRing).
  // Chris, 2026-12-21: the gem counts are what arrived since the Gems tab was last looked at, and reset there (ADR 0068)
  G.upgradesN = n; G.newGemsN = ng.n; G.newLegN = ng.leg;
  if (p) noteEverSeen(p);
  $('bagCount').innerHTML = p ? `${gearCount(p.bag)}/${PLAYER.bagSize}${n ? `<span class="upn" title="Item upgrades: Upgrade all puts them on">+${n}</span>` : ''}${ng.n ? `<span class="upn gem" title="New gems since you last looked at the Gems tab">◆+${ng.n}</span>` : ''}${ng.leg ? `<span class="upn leg" title="New legendary gems since you last looked at the Gems tab">★+${ng.leg}</span>` : ''}` : '';
}

export function openInventory() {
  G.mode = 'inv'; S.mode = 'browse'; S.pending = null; S.fresh = new Set();
  S.gainsFrom = gainSnapshot(); // what the hero had on when it opened: the gain floaters on close (js/gains.js)
  syncGemLocks(); syncLevelLocks();
  if (inPouch()) S.focus = firstPouchKey();
  else { const first = matchingBag()[0]; S.focus = first ? `bag:${first.id}` : 'slot:armor'; }
  $('inv').classList.add('show'); pausedTag(true); renderInventory(); sfx('menu');
}
export function closeInventory() {
  G.mode = 'play'; $('inv').classList.remove('show'); pausedTag(false); sfx('menu');
  // everything that changed while it was open rises over the hero and bursts (ADR 0062)
  const from = S.gainsFrom; S.gainsFrom = null; popGains(from);
}
// "Paused" under the inventory window (Chris, 2026-12-20): the world stands still while it is open, e.g. the
// companion's countdown. Built here, so index.html needs no markup.
function pausedTag(on) {
  let el = document.getElementById('invPaused');
  if (!el && on) {
    el = document.createElement('div'); el.id = 'invPaused'; el.textContent = '⏸ Paused';
    el.style.cssText = 'position:fixed;left:50%;bottom:10px;transform:translateX(-50%);z-index:23;pointer-events:none;font-weight:800;font-size:14px;letter-spacing:.2em;text-transform:uppercase;color:#cfc6e6;text-shadow:0 1px 3px #000';
    document.body.appendChild(el);
  }
  if (el) el.style.display = on ? '' : 'none'; // a low window has no room for it below the panel (index.html)
}

// The whole bag is always shown; the filter only greys out (and locks) items outside its category.
const matchingBag = () => gearBag().filter(FILTERS[S.filter].test);
// the pouch cell to start on: the first stack the hero owns, else the first cell
function firstPouchKey(page = S.page) {
  if (page === 'legendary') return `gempair:${pairNow()}`;
  const st = pouchRows(page).flatMap((k) => pouchTiers(page).map((t) => stackAt(k, t))).find(Boolean);
  return st ? cellKeyOf(st) : `gem:${pouchRows(page)[0]}:${pouchTiers(page)[0]}`;
}
// flip the pouch page (D-pad / arrow keys left-right, or a click on a page tab); the focus keeps its tier column
// and, on the same row number where the new page has one, its row
function flipPage(dir, to) {
  const page = to ?? POUCH_PAGES[(POUCH_PAGES.indexOf(S.page) + dir + POUCH_PAGES.length) % POUCH_PAGES.length];
  if (page === S.page) return;
  const m = /^gem:([^:]+):(\d+)$/.exec(S.focus);
  S.page = page;
  if (page === 'legendary') S.focus = `gempair:${pairNow()}`;
  else {
    // back on the Gems page: the pair's first colour, same tier column if there is one
    const kind = /^gem(?:pair)?:([^:]+)/.exec(S.focus)?.[1], c = kind ? kindColours(kind)[0] : GEM_COLOURS_FIRST();
    S.focus = `gem:${c}:${m ? +m[2] : 1}`;
  }
  sfx('menu'); renderInventory();
}
const GEM_COLOURS_FIRST = () => pouchRows('normal')[0];
// after a filter change: keep the focused item if it still matches, else jump to the first match
function refocusBag() {
  if (inPouch()) { if (!S.focus.startsWith('gem')) S.focus = firstPouchKey(); return; }
  if (S.focus.startsWith('gem')) S.focus = 'empty:0';
  if (!S.focus.startsWith('bag:') && !S.focus.startsWith('empty:')) return;
  const cur = S.focus.startsWith('bag:') ? G.player.bag.find((x) => x.id === +S.focus.slice(4)) : null;
  if (cur && FILTERS[S.filter].test(cur)) return;
  const first = matchingBag()[0];
  const n = gearCount(G.player.bag);
  S.focus = first ? `bag:${first.id}` : `empty:${n < PLAYER.bagSize ? n : 0}`;
}

// ---------------------------------------------------------------- rendering
export function icon(it, big) {
  if (!it) return '';
  // gems: faceted SVG per colour cut and tier (js/gemart.js, ADR 0081)
  if (it.kind === 'gem') return `<span class="ic gem svg t${it.t}${it.gem2 ? ' leg' : ''}${big ? ' big' : ''}" style="${gemStyle(it)}">${gemSvg(it)}</span>`;
  const src = ICON_ART[it.kind]?.(it);
  if (src) return `<span class="ic pic ${it.kind}${big ? ' big' : ''}" style="background-image:url(assets/icons/${src}.webp)"></span>`;
  return `<span class="ic ${it.kind}${big ? ' big' : ''}"></span>`;
}
// Painted item icons (assets/icons, made by tools/icons/make_icons.py, ADR 0029).
// Jewelry has one picture per school so a ring of the Blade reads differently from one of the Mystic.
const one = (name) => () => name;
const ICON_ART = {
  sword: one('sword'), axe: one('axe'), wand: one('wand'), bow: one('bow'), crossbow: one('crossbow'),
  tome: one('tome'), quiver: one('quiver'), shield: one('shield'), armor: one('armor'),
  ring: (it) => `ring_${it.school in PATHS ? it.school : 'sword'}`,
  amulet: (it) => `amulet_${it.school in PATHS ? it.school : 'sword'}`,
};
function mainStat(it) {
  if (!it) return '';
  if (it.kind === 'shield') return `${it.armor}`;
  if (isPassive(it.kind)) return `+${it.power}%`;
  if (isWeapon(it)) return `${it.dmg}`;
  if (it.kind === 'armor') return `${it.armor}`;
  if (it.kind === 'ring' || it.kind === 'amulet') return `+${it.power}%`;
  if (it.kind === 'gem') return GEM_NUMERALS[it.t - 1];
  return '';
}
// socketed gems show their tier (I-IV) right on the diamond
// a gem the Tithe-Taker holds (uniques.js): still in its socket, but it gives nothing until it is won back
const isHeld = (g) => !!g && !!G.darkGems?.has(g);
const HELD_LINE = '<div class="heldline">Held by the Tithe-Taker: gives nothing until you win it back. Free a chained debtor, or end the fight.</div>';
function gemDiamond(g, key, cls = '') {
  return `<span class="sock ${g ? `full t${g.t}${g.gem2 ? ' leg' : ''}${isHeld(g) ? ' held' : ''}` : ''} ${cls}" data-key="${key}" ${g ? `style="${gemStyle(g)}" title="${esc(g.name)}${isHeld(g) ? ' (held by the Tithe-Taker)' : ''}"` : ''}>${g ? `<i>${GEM_NUMERALS[g.t - 1]}</i>` : ''}</span>`;
}
const isTarget = (key) => S.mode === 'socket' && key.startsWith('sock:');
// a jewellery socket below Resonance 3/3: not selectable, greyed, a lock on it (its gem, if any, shows silent)
function lockedDiamond(g) {
  return `<span class="sock jlock ${g ? `full t${g.t}${g.gem2 ? ' leg' : ''}` : ''}" ${g ? `style="${gemStyle(g)}"` : ''} title="Opens at Resonance 3/3">${g ? `<i>${GEM_NUMERALS[g.t - 1]}</i>` : '<i>🔒</i>'}</span>`;
}

// "+N since you last looked" (Chris, 2026-12-21, ADR 0068, js/seen.js). The tab (and pouch page) on screen counts
// as looked at: its snapshot moves to now, and what was new stays marked (.fresh) until the inventory closes.
// All never gets a badge. Returns the counts still unseen elsewhere, for the badges.
function noteSeen() {
  const p = G.player, upIds = gearBag().filter(isBagUpgradeIn(bagUpgrades())).map((it) => it.id);
  if (S.filter === FILTERS.findIndex((f) => f.label === 'Upgrades')) {
    for (const id of newUpgrades(p, upIds)) S.fresh.add(`bag:${id}`);
    markUpgrades(p, upIds);
  }
  if (inPouch()) {
    markGems(p, 'gems');
    for (const k of newGems(p, S.page).keys) S.fresh.add(k);
    markGems(p, S.page);
  }
  return {
    up: newUpgrades(p, upIds).length, gems: newGems(p, 'gems'),
    pages: Object.fromEntries(POUCH_PAGES.map((pg) => [pg, newGems(p, pg)])),
  };
}
const isBagUpgradeIn = (ups) => (it) => ups.has(it);
// the glowing "+N" over a tab: violet for gems / items, gold for legendaries
function newBadge(n, leg, cls = 'gem') {
  if (!n && !leg) return '';
  const tip = [n && `${n} new`, leg && `${leg} new legendary`].filter(Boolean).join(', ') + ' since you last looked';
  return `<span class="newb ${cls}" title="${tip}">${n ? `<b>+${n}</b>` : ''}${leg ? `<b class="lg">+${leg}</b>` : ''}</span>`;
}
const pageCount = (pg) => { const t = gemTotals(G.player.bag); return pg === 'legendary' ? t.leg : t.n; };

export function renderInventory() {
  const p = G.player, e = p.eq, s = p.stats;
  syncGemLocks(); // a changed socket may end or resume "throw away all gems" (ADR 0150)
  if (inPouch()) { const fk = /^gem(?:row|pair)?:([^:]+)/.exec(S.focus)?.[1]; if (fk) S.page = pageOf(fk); }
  const nw = noteSeen();
  // filter tabs
  $('filters').innerHTML = glyph('tabL') + FILTERS.map((f, i) => {
    const gt = f.pouch ? gemTotals(p.bag) : null;
    // Gems: "10/3" = normal / legendary gems (Chris, 2026-12-21)
    const n = f.pouch ? `${gt.n}<span class="legn" title="normal / legendary gems">/${gt.leg}</span>` : gearBag().filter(f.test).length;
    // the Upgrades pill glows gold while there is anything to upgrade (ADR 0061): never hide what the player can do
    // (it follows what LT would do, like the HUD's "+N": a locked upgrade keeps its ▲ but doesn't light the pill)
    // Chris, 2026-12-20: Upgrades glows for item upgrades only, Gems for gem upgrades; locked ones never count
    const glow = f.pouch ? gemUpgradeCount() > 0 : f.label === 'Upgrades' && upgradeCount() > 0;
    const badge = f.pouch ? newBadge(nw.gems.n, nw.gems.leg) : f.label === 'Upgrades' ? newBadge(nw.up, 0, 'item') : '';
    return `<span class="flt ${i === S.filter ? 'on' : ''} ${glow ? 'glow' : ''}" data-f="${i}">${f.label}<small>${n}</small>${badge}</span>`;
  }).join('') + glyph('tabR');

  // paper doll
  const lines = Object.entries(GEM_NODES).map(([k, n]) => {
    const sl = SLOTS.find((x) => x.key === k);
    return `<line x1="${sl.x}" y1="${sl.y * 1.2 + 6}" x2="${n.x}" y2="${n.y * 1.2}" />`;
  }).join('');
  $('dollLines').innerHTML = lines;
  $('dollSlots').innerHTML = SLOTS.map((sl) => {
    const it = e[sl.key];
    const armorSocks = sl.key === 'armor'
      ? `<div class="asock">${e.armor.gems.map((g, i) => gemDiamond(g, `sock:armor:${i}`, isTarget('sock:') ? 'target' : '')).join('')}</div>`
      // jewellery (ADR 0077): one socket, greyed with a lock until Resonance 3/3; its gem stays but goes silent
      : JEWEL_SLOTS.includes(sl.key) && it?.gems?.length
        ? `<div class="asock jsock">${jewelOpen() ? gemDiamond(it.gems[0], `sock:${sl.key}:0`, isTarget('sock:') ? 'target' : '') : lockedDiamond(it.gems[0])}</div>` : '';
    return `<div class="slot ${sl.big ? 'big' : ''} ${it ? '' : 'emptyslot'} ${it && offPath(it) ? 'off' : ''}" data-key="slot:${sl.key}" style="left:${sl.x}%;top:${sl.y}%">
      <div class="tile">${it ? icon(it, true) : ''}<b class="stat">${mainStat(it)}</b>${armorSocks}</div>
      <div class="cap">${sl.label()}</div></div>`;
  }).join('') + Object.entries(GEM_NODES).map(([k, n]) =>
    `<div class="gnode" style="left:${n.x}%;top:${n.y}%">${e[k].gems.map((g, i) => gemDiamond(g, `sock:${k}:${i}`, isTarget('sock:') ? 'target' : '')).join('')}</div>`).join('');

  // bag grid (always 16 cells, every piece of gear in bag order; the filter greys out what doesn't fit)
  // or, on the Gems tab, the sorted gem pouch
  const test = FILTERS[S.filter].test, ups = bagUpgrades(), gear = gearBag();
  $('bagGrid').hidden = inPouch(); $('gemGrid').hidden = !inPouch();
  // the pouch keeps a fixed layout (ADR 0050): grid and detail panel have fixed heights, nothing jumps between gems
  $('inv').classList.toggle('pouch', inPouch());
  if (inPouch()) {
    const fk = /^gem(?:row|pair)?:([^:]+)/.exec(S.focus)?.[1];
    if (fk) {
      S.page = pageOf(fk);
      // walking across an empty pair leaves the strip on the pair whose gems it shows, so they can be reached on foot (ADR 0090)
      if (isLegendaryKind(fk) && (!S.focus.startsWith('gempair:') || pairTiers(fk).length || !pairTiers(pairNow()).length)) S.pair = fk;
    }
    if (S.page === 'legendary') renderPyramid(ups); else renderPouch(ups);
  }
  let cells = '';
  for (let i = 0; i < Math.max(PLAYER.bagSize, gear.length) && !inPouch(); i++) { // more than the bag holds only after the Archon's relic (ADR 0150)
    const it = gear[i];
    if (!it) { cells += `<div class="cell empty" data-key="empty:${i}"></div>`; continue; }
    const up = ups.has(it);
    // greyed items get a key navigable() ignores: no focus, no click, no actions
    const lk = it.locked ? '<i class="lockb" title="Locked: never sacrificed or dropped">🔒</i>' : '';
    if (!test(it)) { cells += `<div class="cell dim" data-key="dim:${it.id}">${icon(it, true)}<b class="stat">${mainStat(it)}</b>${lk}</div>`; continue; }
    const cnt = stackCount(it) > 1 ? `<i class="cnt">×${stackCount(it)}</i>` : '';
    cells += `<div class="cell ${up ? 'up' : ''} ${offPath(it) ? 'off' : ''} ${it.locked ? 'locked' : ''} ${S.fresh.has(`bag:${it.id}`) ? 'fresh' : ''}" data-key="bag:${it.id}">${icon(it, true)}<b class="stat">${mainStat(it)}</b>${cnt}${up ? '<i class="upb">▲</i>' : ''}${lk}</div>`;
  }
  if (!inPouch()) $('bagGrid').innerHTML = cells;
  $('bagTitle').textContent = inPouch() ? 'Gem pouch' : 'Bag';
  if (inPouch()) $('bagCount2').innerHTML = `<span class="ppages">${glyph('pageL')}${POUCH_PAGES.map((pg) => { const b = nw.pages[pg]; return `<span class="ppage ${pg === S.page ? 'on' : ''}" data-page="${pg}">${PAGE_NAME[pg]}<small>${pageCount(pg)}</small>${newBadge(b.n, b.leg)}</span>`; }).join('')}${glyph('pageR')}</span>`;
  else $('bagCount2').textContent = `${gear.length}/${PLAYER.bagSize}`;

  // stats
  const dr = Math.round(s.armor / (s.armor + 60) * 100);
  // the jewellery gems (ADR 0077) are kept apart in s.j because they work in full only against normal foes: the numbers
  // here are those, the crit row adds what is left against elites and bosses (JEWEL.eliteShare)
  const j = s.j, jd = 1 + j.dmg, critAt = (sh) => `${+(Math.min(1, s.critChance + j.critChance * sh) * 100).toFixed(1)}% <small>× ${+(s.critMul + j.critMul * sh).toFixed(2)}${sh === 1 ? ' damage' : ''}</small>`;
  const mainName = KIND_NAME[e.main.kind], hit = weaponDamage('main') * jd;
  const offCell = e.off.kind === 'tome' ? `<div><span>Nova</span><b>${Math.round(spellDamage() * PLAYER.novaMul * jd)}</b></div>`
    : e.off.kind === 'quiver' ? `<div><span>Multishot</span><b>${PLAYER.multishot.arrows} × ${Math.round(hit * PLAYER.multishot.dmg)}</b></div>`
    : `<div><span>Cleave</span><b>${Math.round(hit * PLAYER.cleave.dmg)}</b></div>`;
  $('stats').innerHTML = `${G.darkGems?.size ? `
    <div class="wide heldrow"><span>Held by the Tithe-Taker</span><b>${[...G.darkGems].map((g) => esc(g.name)).join(', ')}</b></div>` : ''}
    <div class="wide lvlrow"><span>Level ${p.lvl}${p.lvl >= MAX_CHAR_LEVEL ? ' (max)' : ''}</span><b>${p.lvl >= MAX_CHAR_LEVEL ? `${p.xp} XP` : `${p.xp} / ${XP_NEXT(p)} XP`}</b></div>
    <div><span>Life</span><b>${s.maxHp}</b></div><div><span>Mana</span><b>${s.maxMana}</b></div><div><span>Armor</span><b>${s.armor} <small>${dr}%</small></b></div>
    <div><span>${mainName}</span><b>${Math.round(hit)} <small>${Math.round(hit * weaponSpeed('main') / (e.main.kind === 'wand' ? PLAYER.boltCd : isRanged(e.main.kind) ? PLAYER.bowCd : PLAYER.swordTime))}/s</small></b></div>${offCell}${p.path === 'magic' ? `<div><span>Burst</span><b>${Math.round(spellDamage() * jd)}</b></div>` : p.path === 'sword' ? `<div><span>Charge</span><b>${Math.round(hit * PLAYER.charge.dmg)}</b></div>` : ''}
    <div class="wide crit"><span>Critical hit</span><b title="Gems in rings and the amulet work at ${Math.round(JEWEL.eliteShare * 100)}% against elites and bosses">${critAt(1)}${j.critChance || j.critMul || j.dmg ? ` <small>· elites, bosses:</small> ${j.dmg ? `<small>${mainName}</small> ${Math.round(weaponDamage('main') * (1 + j.dmg * JEWEL.eliteShare))}<small>,</small> ` : ''}${critAt(JEWEL.eliteShare)}` : ''}</b></div>
    <div class="wide res ${s.resonant ? 'on' : ''}"><span>Resonance of ${esc(PATHS[p.path].name)}</span><b>${s.resonance}/3${s.resonant ? ' — active' : ''}</b></div>${resRow(p, s)}`;

  ensureFocus();
  document.querySelectorAll('#inv [data-key]').forEach((el) => el.classList.toggle('focus', el.dataset.key === S.focus));
  const f = document.querySelector('#inv .focus'); if (f && f.closest('#bagGrid, #gemGrid')) f.scrollIntoView({ block: 'nearest' });
  renderDetail();
  renderHints();
  updateBagBadge();
  liftPouch();
  fitDetail();
}
// The gem description never scrolls (ADR 0089): from 120 % interface size the pouch cells are a little smaller, and
// a text that is still too tall for its box gets closer lines. The letters keep their size.
function fitDetail() {
  const d = $('detail');
  d.classList.remove('tight');
  $('inv').classList.toggle('big', inPouch() && uiScale() >= 1.2);
  if (inPouch() && d.scrollHeight > d.clientHeight) d.classList.add('tight');
}
// The pouch moves up beside the filter tabs when the header has room on the right (Chris, 2026-12-21: the gem
// comparison below the pouch was cut off). Measured, so a narrow window where the tabs reach over keeps the old layout.
function liftPouch() {
  const inv = $('inv'), col = document.querySelector('#inv .bagcol'), tabs = $('filters');
  if (!inv || !col || !tabs) return;
  inv.classList.remove('lift'); inv.style.removeProperty('--lift');
  if (!inPouch()) return;
  const c = col.getBoundingClientRect(), t = tabs.getBoundingClientRect(), title = col.querySelector('h3').getBoundingClientRect();
  if (!c.width || t.right + 12 > c.left) return; // tabs reach into the pouch column (narrow window, one column)
  // the boxes come in screen pixels, the margin is zoomed with the interface size (ADR 0080): convert, or the pouch
  // overshoots the panel's top edge and the "+N" on its pages is cut off. Title and tabs end up on one line.
  const zoom = c.width / col.offsetWidth || 1;
  inv.style.setProperty('--lift', `${Math.round((t.top + t.bottom - title.top - title.bottom) / 2 / zoom)}px`);
  inv.classList.add('lift');
}

// The gem pouch (ADR 0031, fixed pages ADR 0050): one row per gem kind, one column per tier (always I-VI; tiers
// the difficulty can't produce yet are greyed). Page 'normal' = the five colours, 'legendary' = all ten pairings. A cell holds that kind's one stack; 3+ that Mother Wenna can fuse right now
// get a golden frame. Row heads lock a whole colour; empty cells can be locked before the first such gem drops.
function renderPouch(ups) {
  const tiers = pouchTiers(S.page), top = pageTopTier(S.page), lockI = '<i class="lockb" title="Locked: never sacrificed or dropped">🔒</i>';
  const trashI = '<i class="lockb trashb" title="Throwaway: offered with every sacrifice">🗑</i>';
  let h = `<div class="ph"></div>${tiers.map((t) => `<div class="ph ${t > top ? 'na' : ''}">${GEM_NUMERALS[t - 1]}</div>`).join('')}`;
  for (const gk of pouchRows(S.page)) {
    const g0 = ghostGem(gk, 1);
    const rowTrash = tiers.every((t) => cellTrashed(gk, t));
    h += `<div class="prow ${rowLocked(gk) ? 'locked' : ''} ${rowTrash ? 'trash' : ''} ${isLegendaryKind(gk) ? 'leg' : ''}" data-key="gemrow:${gk}"><span class="sock mini full ${g0.gem2 ? 'leg' : ''}" style="${gemStyle(g0)}"></span><span>${esc(kindName(gk))}</span>${rowLocked(gk) ? '<i>🔒</i>' : rowTrash ? '<i>🗑</i>' : ''}</div>`;
    for (const t of tiers) {
      const st = stackAt(gk, t), tr = cellTrashed(gk, t), lk = cellLocked(gk, t) ? lockI : tr ? trashI : '';
      if (!st) { h += `<div class="cell pc none ${cellUnavailable(gk, t) ? 'na' : ''} ${cellLocked(gk, t) ? 'locked' : ''} ${tr ? 'trash' : ''}" data-key="gem:${gk}:${t}">${icon(ghostGem(gk, t))}${lk}</div>`; continue; }
      const up = ups.has(st), n = stackCount(st), fuse = canFuse(st, G.deepest);
      h += `<div class="cell pc ${up ? 'up' : ''} ${fuse ? 'fuse' : ''} ${st.locked ? 'locked' : ''} ${tr ? 'trash' : ''} ${S.fresh.has(`${gk}:${t}`) ? 'fresh' : ''}" data-key="gem:${gk}:${t}" title="${esc(st.name)}">${icon(st)}${n > 1 ? `<i class="cnt">×${n}</i>` : ''}${up ? '<i class="upb">▲</i>' : ''}${lk}</div>`;
    }
  }
  const can = socketsDone(), set = allTrashSet();
  h += `<div class="gall ${can ? '' : 'na'} ${set && can ? 'on' : ''}" data-key="gemall"><i>🗑</i><span>Throw away all gems</span>${set ? `<span>${can ? 'ON' : 'waiting'}</span>` : ''}</div>`;
  const el = $('gemGrid');
  el.classList.remove('legp');
  el.style.setProperty('--tiers', tiers.length);
  el.innerHTML = h;
}

// The Legendary page (ADR 0050, Chris' pick "pyramid"): a triangle of colour x colour, one field per pairing
// (4 + 3 + 2 + 1 = 10) with its count and top tier; beside it (ADR 0089) a strip with the tiers III-VI of the selected pair.
// Moving onto a field with gems selects that pair (an empty one only by A or a click), A sockets its gem at once when
// there is only one tier, else enters the strip (ADR 0090); Y on a field locks the whole pair, on a tier cell just that cell.
function renderPyramid(ups) {
  const cols = pouchRows('normal'), tiers = pouchTiers('legendary'), top = pageTopTier('legendary'), sel = pairNow();
  const lockI = '<i class="lockb" title="Locked: never sacrificed or dropped">🔒</i>';
  let h = `<div class="pyrow"><div class="pyr" style="--n:${cols.length - 1}"><div></div>${cols.slice(1).map((c) => `<div class="pyh">${esc(GEMS[c].name)}</div>`).join('')}`;
  for (let a = 0; a < cols.length - 1; a++) {
    h += `<div class="pyh row">${esc(GEMS[cols[a]].name)}</div>`;
    for (let b = 1; b < cols.length; b++) {
      if (b <= a) { h += '<div></div>'; continue; }
      const kind = [cols[a], cols[b]].sort().join('+'), sts = tiers.map((t) => stackAt(kind, t)).filter(Boolean);
      const n = sts.reduce((x, st) => x + stackCount(st), 0), hi = sts.length ? Math.max(...sts.map((st) => st.t)) : 0;
      const up = sts.some((st) => ups.has(st)), lk = rowLocked(kind);
      const fresh = tiers.some((t) => S.fresh.has(`${kind}:${t}`));
      h += `<div class="cell pf ${n ? '' : 'none'} ${kind === sel ? 'sel' : ''} ${up ? 'up' : ''} ${lk ? 'locked' : ''} ${fresh ? 'fresh' : ''}" data-key="gempair:${kind}" title="Legendary ${esc(kindName(kind))}">${icon(ghostGem(kind, hi || tiers[0]))}<small>${n ? `×${n} · ${GEM_NUMERALS[hi - 1]}` : '–'}</small>${up ? '<i class="upb">▲</i>' : ''}${lk ? lockI : ''}</div>`;
    }
  }
  h += `</div><div class="pstrip"><div class="pyname">${icon(ghostGem(sel, tiers[0]))} ${esc(kindName(sel))}</div><div class="pst" style="--tiers:${tiers.length}">`;
  h += tiers.map((t) => `<div class="ph ${t > top ? 'na' : ''}">${GEM_NUMERALS[t - 1]}</div>`).join('');
  for (const t of tiers) {
    const st = stackAt(sel, t), lk = cellLocked(sel, t) ? lockI : '';
    if (!st) { h += `<div class="cell pc none ${cellUnavailable(sel, t) ? 'na' : ''} ${lk ? 'locked' : ''}" data-key="gem:${sel}:${t}">${icon(ghostGem(sel, t))}${lk}</div>`; continue; }
    const up = ups.has(st), n = stackCount(st), fuse = canFuse(st, G.deepest);
    h += `<div class="cell pc ${up ? 'up' : ''} ${fuse ? 'fuse' : ''} ${st.locked ? 'locked' : ''} ${S.fresh.has(`${sel}:${t}`) ? 'fresh' : ''}" data-key="gem:${sel}:${t}" title="${esc(st.name)}">${icon(st)}${n > 1 ? `<i class="cnt">×${n}</i>` : ''}${up ? '<i class="upb">▲</i>' : ''}${lk}</div>`;
  }
  const el = $('gemGrid');
  el.classList.add('legp');
  el.innerHTML = h + '</div></div></div>';
}

function ensureFocus() {
  const els = navigable();
  if (els.some((el) => el.dataset.key === S.focus)) return;
  if (inPouch() && S.mode === 'browse') { S.focus = firstPouchKey(); return; }
  // keep position in the bag if the focused item went away (greyed cells are skipped)
  const all = [...document.querySelectorAll('#bagGrid .cell')], idx = S._lastBagIndex ?? 0;
  const live = (el) => el.dataset.key.startsWith('bag:');
  const pickEl = all.find((el, i) => i >= idx && live(el)) || all.find(live) || els[0];
  if (pickEl) S.focus = pickEl.dataset.key;
}

function focusedThing() {
  const k = S.focus, p = G.player;
  if (k.startsWith('bag:')) { const id = +k.slice(4); return { kind: 'bag', item: p.bag.find((x) => x.id === id) }; }
  if (k.startsWith('slot:')) { const sk = k.slice(5); return { kind: 'slot', slot: sk, item: p.eq[sk] }; }
  if (k.startsWith('sock:')) { const [, sk, i] = k.split(':'); return { kind: 'sock', slot: sk, i: +i, gem: p.eq[sk].gems[+i] }; }
  if (k.startsWith('gem:')) {
    const [, gk, t] = k.split(':'), item = stackAt(gk, +t);
    return item ? { kind: 'bag', item, cell: { gk, t: +t } } : { kind: 'gemcell', cell: { gk, t: +t } };
  }
  if (k === 'gemall') return { kind: 'gemall' };
  if (k.startsWith('gemrow:')) return { kind: 'gemrow', gk: k.slice(7) };
  if (k.startsWith('gempair:')) return { kind: 'gemrow', gk: k.slice(8), pair: true };
  return { kind: 'empty' };
}

function delta(v, ref, unit = '') {
  const d = Math.round((v - ref) * 10) / 10;
  return `<span class="${d > 0 ? 'up' : d < 0 ? 'down' : 'muted'}">${d > 0 ? '+' : ''}${d}${unit}</span>`;
}
function describe(it, equipped) {
  const p = G.player, e = p.eq, L = [];
  const tag = KIND_NAME[it.kind];
  const usable = canEquip(it, p.path);
  if (!equipped && tooHigh(it)) L.push(`<span class="down">Needs level ${levelNeeded(it)}</span>`);
  if (it.kind === 'tome') {
    const cur = e.off;
    L.push(`<b>+${it.power}%</b> spell damage ${equipped || cur.kind !== 'tome' ? '' : delta(it.power, cur.power, '%') + ' <span class="muted">vs equipped</span>'}`);
    L.push('<span class="muted">Off hand · X / K casts Arcane Nova · 2 sockets, gems here empower your spells</span>');
  } else if (it.kind === 'shield') {
    const cur = e.off;
    L.push(`Armor <b>${it.armor}</b> ${equipped || cur.kind !== 'shield' ? '' : delta(it.armor, cur.armor) + ' <span class="muted">vs equipped</span>'}`);
    L.push(`<span class="muted">Off hand · hold Y / L to block, tap to charge shield-first, X / K cleaves · stops ${Math.round(PLAYER.block.ranged * 100)}% of ranged damage from the front · 2 sockets, gems here work like gems in your armor</span>`);
  } else if (it.kind === 'quiver') {
    const cur = e.off;
    L.push(`<b>+${it.power}%</b> bow damage ${equipped || cur.kind !== 'quiver' ? '' : delta(it.power, cur.power, '%') + ' <span class="muted">vs equipped</span>'}`);
    L.push('<span class="muted">Off hand · passive · 2 sockets, gems here work like gems in your bow</span>');
  } else if (isWeapon(it)) {
    const cur = e[slotOf(it.kind, p.path)], cmp = !equipped && usable && !isPassive(cur.kind);
    const per = (x) => Math.round(dps(x) * 10) / 10;
    L.push(`Damage per hit <b>${it.dmg}</b> ${cmp ? delta(it.dmg, cur.dmg) : ''}`);
    L.push(`Damage per second (relative) <b>${per(it)}</b> ${cmp ? delta(per(it), per(cur)) : ''}`);
    if (it.kind === 'axe') L.push('<span class="muted">Axe: slower, heavier blows. Higher alpha strike, slightly less damage per second than a sword.</span>');
    if (it.kind === 'sword') L.push('<span class="muted">Sword: quick strikes. Slightly more damage per second than an axe.</span>');
    if (it.kind === 'crossbow') L.push('<span class="muted">Crossbow: slower, heavier bolts. Higher alpha strike, slightly less damage per second than a bow.</span>');
    if (it.kind === 'bow' && p.path === 'bow') L.push('<span class="muted">Bow: quick shots. Slightly more damage per second than a crossbow.</span>');
    if (it.kind === 'wand') L.push(`<span class="muted">Fires arcane bolts and powers your Mythic Burst (${Math.round(it.dmg * PLAYER.wandSpell)} base)</span>`);
    L.push(`<span class="muted">${it.gems.length} socket${it.gems.length > 1 ? 's' : ''}${equipped || !usable ? '' : ' · your socketed gems move over when you equip'}</span>`);
  } else if (it.kind === 'armor') {
    L.push(`Armor <b>${it.armor}</b> ${equipped ? '' : delta(it.armor, e.armor.armor) + ' <span class="muted">vs equipped</span>'}`);
    L.push(`<span class="muted">3 sockets${equipped ? '' : ' · your socketed gems move over when you equip'}</span>`);
  } else if (it.kind === 'ring' || it.kind === 'amulet') {
    L.push(`<b>+${it.power}%</b> ${it.school === 'magic' ? 'spell' : it.school} damage`);
    L.push(it.school === p.path ? '<span class="up">Your path — full effect, counts toward Resonance</span>' : `<span class="down">${esc(PATHS[it.school].name)} path — only half effect for you</span>`);
    if (it.gems?.length) {
      const open = equipped && jewelOpen(), k = it.kind === 'amulet' ? 'am' : 'rg';
      L.push(open ? `<span class="up">1 socket, open: you are resonant</span> <span class="muted">· ${it.kind === 'amulet' ? 'the amulet says how much' : 'rings say how often'}, ${JEWEL_RULE()}</span>`
        : `<span class="muted">1 socket · opens at Resonance 3/3 (you: ${p.stats.resonance}/3) · ${it.kind === 'amulet' ? 'the amulet says how much' : 'rings say how often'}, ${JEWEL_RULE()}</span>`);
      const g = it.gems[0];
      if (g) L.push(`<span class="sockline ${open && !isHeld(g) ? '' : 'silent'}" style="${gemStyle(g)}"><i>${GEM_NUMERALS[g.t - 1]}</i> ${esc(g.name)}: <b>${gemEffect(g, k)}</b>${open ? '' : ' <span class="muted">(silent until Resonance 3/3)</span>'}</span>${isHeld(g) ? HELD_LINE : ''}`);
    }
  }
  if (equipped && it.gems && it.gems.some(Boolean) && it.kind !== 'ring' && it.kind !== 'amulet') {
    const slot = isWeapon(it) ? slotOf(it.kind, p.path) : 'armor';
    for (const g of it.gems) if (g) L.push(`<span class="sockline ${isHeld(g) ? 'silent' : ''}" style="${gemStyle(g)}"><i>${GEM_NUMERALS[g.t - 1]}</i> ${esc(g.name)}: <b>${gemText(g, slot)}</b></span>${isHeld(g) ? HELD_LINE : ''}`);
  }
  if (!usable) L.push(`<span class="down">${esc(PATHS[p.path].name)}s can't use this. Sacrifice it at the altar for magic dust.</span>`);
  return `<h4>${esc(it.name)} <small>${tag}${it.il ? ` · level ${it.il}` : ''}</small></h4>` + L.map((l) => `<div>${l}</div>`).join('');
}

// Throwaway (ADR 0070): once anything on the Gems page is locked, every unlocked normal gem goes with the next offering
const TRASH_LINE = '<div class="trashline">🗑 Throwaway: you locked the gems you keep, so the Altar of Sacrifice offers every unlocked one with whatever you sacrifice. Legendaries never.</div>';
function renderDetail() {
  const f = focusedThing(), p = G.player;
  let html = '';
  if (S.mode === 'socket') {
    const g = S.pending;
    if (f.kind === 'sock') {
      const where = sockets().find((s) => s.k === f.slot && s.i === f.i).label;
      const ds = swapLines(g, { k: f.slot, i: f.i });
      html = `<h4>Socket ${esc(g.name)} (${GEM_NUMERALS[g.t - 1]}) into ${where}</h4>` +
        (f.gem ? `<div class="${gemScore(f.gem) >= gemScore(g) ? 'down' : 'muted'}">Replaces and destroys ${esc(f.gem.name)} (tier ${GEM_NUMERALS[f.gem.t - 1]}: ${gemText(f.gem, f.slot)})${gemScore(f.gem) > gemScore(g) ? ' — a stronger gem!' : gemScore(f.gem) === gemScore(g) ? ' — just as strong' : ''}</div>` : '<div class="muted">Empty socket</div>') +
        `<div class="gdelta">${ds.length ? ds.map((x) => `<div class="${deltaCls(x)}">${x.sign > 0 ? '▲' : '▼'} ${esc(x.text)}${x.dead ? ' (no use to you)' : ''}</div>`).join('') : '<div class="muted">No change</div>'}</div>` +
        `<div>${powerLine(f.gem, g)}</div>`;
    }
  } else if (f.kind === 'bag' && f.item) html = f.item.kind === 'gem' ? gemSheet(f.item) : describe(f.item, false) + (f.item.locked ? '<div class="lockline">🔒 ' + (f.item.lvLock ? `Kept for level ${levelNeeded(f.item)}` : 'Locked') + ': it can\'t be sacrificed or dropped.</div>' : '');
  else if (f.kind === 'gemcell') {
    const { gk, t } = f.cell, lk = cellLocked(gk, t);
    const how = cellUnavailable(gk, t) ? `Not on ${RUN.diff.name}: tier ${GEM_NUMERALS[t - 1]} comes from ${DIFFICULTIES.find((d) => pageTopTier(pageOf(gk), d) >= t)?.name ?? 'a harder difficulty'} on.`
      : isLegendaryKind(gk) ? (t > LEGENDARY.min ? `Mother Wenna refines a legendary of tier ${GEM_NUMERALS[t - 2]} up to this one, for dust.` : 'Legendary gems come from the Altar of Chance.')
      : t > 1 ? `Find one, or have Mother Wenna fuse three of tier ${GEM_NUMERALS[t - 2]}.` : 'Gems drop from enemies and chests, Corvin sells them for dust.';
    html = `<h4>${esc(cellName(gk, t))} <small>none yet</small></h4><div class="muted">${how}</div>` +
      (lk ? `<div class="lockline">🔒 Locked in advance: every ${esc(cellName(gk, t))} you find arrives locked.</div>` : `<div class="muted">Lock it now and every one you find arrives locked.</div>${cellTrashed(gk, t) ? TRASH_LINE : ''}`);
  } else if (f.kind === 'gemrow') {
    const n = G.player.bag.reduce((a, it) => a + (it.kind === 'gem' && gemKind(it) === f.gk ? stackCount(it) : 0), 0);
    html = `<h4>${esc(isLegendaryKind(f.gk) ? `Legendary ${kindName(f.gk)}` : kindName(f.gk))} <small>${n} in the pouch</small></h4>` +
      tierTable(f.gk) +
      (rowLocked(f.gk) ? `<div class="lockline">🔒 The whole ${isLegendaryKind(f.gk) ? 'pair' : 'colour'} is locked: every tier, also gems you don't have yet.</div>` : `<div class="muted">Lock the whole ${isLegendaryKind(f.gk) ? 'pair' : 'colour'}: every tier, also gems you don't have yet, stays safe from sacrifice.</div>${pouchTiers('normal').some((t) => cellTrashed(f.gk, t)) ? TRASH_LINE : ''}`);
  }
  else if (f.kind === 'gemall') {
    const can = socketsDone(), set = allTrashSet(), top = GEM_NUMERALS[GEM_NUMERALS.length - 1];
    html = '<h4>Throw away all gems</h4>' + (set && can ? '<div class="trashline">🗑 On: the Altar of Sacrifice offers every normal gem, also the ones you find later.</div>'
      : set ? `<div class="trashline">Waiting: a socket is empty or holds a gem below tier ${top}. It goes on by itself once that socket is done.</div>`
      : can ? '<div>Switch this on and the Altar of Sacrifice offers every normal gem, also the ones you find later.</div>'
      : `<div class="muted">Opens once every socket holds a gem of tier ${top} or a legendary.</div>`)
      + '<div class="muted">Legendaries and locked gems always stay.</div>';
  }
  else if (f.kind === 'slot') html = f.item ? describe(f.item, true) : `<h4>${f.slot.startsWith('ring') ? 'Ring' : 'Amulet'} slot</h4><div class="muted">Empty — press the button below to see what fits.</div>`;
  else if (f.kind === 'sock') {
    const where = sockets().find((s) => s.k === f.slot && s.i === f.i)?.label ?? '';
    html = f.gem ? `<h4>${esc(f.gem.name)} <small>tier ${GEM_NUMERALS[f.gem.t - 1]} · ${where}</small></h4><div><b>${gemText(f.gem, f.slot)}</b></div>${isHeld(f.gem) ? HELD_LINE : ''}` : `<h4>Empty socket <small>${where}</small></h4>`;
  }
  else if (f.kind === 'empty') html = '<div class="muted">Empty bag slot. Loot drops from enemies and chests.</div>';
  $('detail').innerHTML = html;
}

// What gems do, by socket kind (ADR 0089): [{ k, sockets, gear }], `gear` = the pieces drawn as icons (one per kind of
// piece). `closed`: also the amulet and rings while the hero isn't resonant (then without sockets).
function socketGroups(closed = false) {
  const m = new Map(), p = G.player;
  for (const s of sockets()) {
    const k = sockKind(s.k), g = m.get(k) || m.set(k, { k, sockets: [], gear: [] }).get(k), it = p.eq[s.k];
    g.sockets.push(s);
    if (!g.gear.some((x) => x.kind === it.kind)) g.gear.push(it);
  }
  if (closed) for (const kind of ['amulet', 'ring']) {
    const k = jewelSockKind(kind);
    if (!m.has(k)) m.set(k, { k, sockets: [], gear: [{ kind, school: p.path }] });
  }
  return [...m.values()];
}
const gearIcon = (it) => `<span class="gi" title="${esc(KIND_NAME[it.kind])}">${icon(it)}</span>`;

// One gem of the pouch (ADR 0089): per piece of gear what the gem gives (left) and what changes against the gem that
// sits in each socket there now (right). Only stats the old gem has are named on the right: everything else the new
// one gives is pure gain and stands on the left already. Sockets with the same outcome share a line, the socket
// with the biggest gain in usable gem power (gemValue) is starred.
function gemSheet(it) {
  const p = G.player, groups = socketGroups(true);
  let best = null, bestGain = 1e-9;
  for (const g of groups) {
    const give = gemStats(it, g.k), lines = g.lines = [];
    for (const s of g.sockets) {
      const piece = p.eq[s.k], cur = piece.gems[s.i], had = gemStats(cur, g.k);
      const ch = swapLines(it, s).filter((x) => x.id in had);
      const html = !cur ? '<span class="up">empty socket: all gain</span>'
        : ch.map((x) => { const t = statShort(x.id, (give[x.id] || 0) - had[x.id], true); return `<span class="${deltaCls(x)}">${esc(`${t.num} ${t.label}`)}${x.dead ? ' (no use)' : ''}</span>`; }).join(' ') || '<span class="muted">no change</span>';
      const key = `${piece.kind}|${cur ? gemStackKey(cur) : ''}`, same = lines.find((l) => l.key === key);
      if (same) { same.n++; continue; }
      const line = { key, n: 1, cur, piece, html };
      lines.push(line);
      const gain = gemValue(it, p.path, g.k) - gemValue(cur, p.path, g.k);
      if (gain > bestGain) { bestGain = gain; best = line; }
    }
  }
  const rows = groups.map((g) => `<div class="gsr"><div class="gsi">${g.gear.map(gearIcon).join('')}</div><div class="gsg">${Object.entries(gemStats(it, g.k)).map(([id, v]) => {
    const t = statShort(id, v), dead = deadStat(p.path, g.k, id);
    return `<div class="${dead ? 'dead' : ''}"><b>${esc(t.num)}</b> ${esc(t.label)}${dead ? ' (no use)' : ''}</div>`;
  }).join('')}</div><div class="gsn">${g.lines.map((l) => `<div class="${l === best ? 'best' : ''}"><i class="gsd">${`<span class="sock mini ${l.cur ? `full${l.cur.gem2 ? ' leg' : ''}` : ''}" ${l.cur ? `style="${gemStyle(l.cur)}" title="${esc(l.cur.name)}"` : ''}></span>`.repeat(l.n)}</i><div>${g.gear.length > 1 ? gearIcon(l.piece) : ''}${l.html}${l === best ? '<b class="star" title="Best socket for it">★</b>' : ''}</div></div>`).join('')
    || '<div class="muted">opens at Resonance 3/3</div>'}</div></div>`).join('');
  const foot = [];
  if (it.locked) foot.push('<span class="lockc">🔒 Locked: never sacrificed or dropped</span>');
  else if (it.trash) foot.push('<span class="trashc">🗑 Throwaway: goes with the next sacrifice</span>');
  foot.push(`Amulet, rings: ${pct(JEWEL.eliteShare)} against elites and bosses`);
  if (it.t >= 4) foot.push(RUN.diff.awaken ? `<span class="up">Awakened: ${RUN.diff.awaken === 1 ? 'one tier' : `${RUN.diff.awaken} tiers`} stronger</span>` : 'Dormant: awakens on Nightmare');
  if (it.gem2 && refineCost(it, G.deepest)) foot.push(`Mother Wenna refines it: ✦ ${LEGENDARY.refine[it.t]}`);
  const n = stackCount(it);
  return `<h4>${esc(it.name)} <small>tier ${GEM_NUMERALS[it.t - 1]}${n > 1 ? ` · ×${n}` : ''}</small></h4>`
    + `<div class="gsr gsh"><div></div><div>Gives</div><div>Compared with now</div></div>${rows}<div class="muted gsf">${foot.map((x) => `<span>${x}</span>`).join(' · ')}</div>`;
}

// What each tier of a colour (or legendary pair) gives, for every tier the hero has ever held (Chris, 2026-12-21):
// rows = piece of gear and stat, columns = tiers seen. Stats the hero's path never uses there are greyed out.
function tierTable(gk) {
  const ts = everTiers(G.player, gk);
  if (!ts.length) return `<div class="muted">You haven't found one yet: once you have, this shows what each tier gives.</div>`;
  let rows = '';
  for (const { k, gear } of socketGroups()) {
    const per = ts.map((t) => gemStats(ghostGem(gk, t), k)), ids = [...new Set(per.flatMap((o) => Object.keys(o)))];
    ids.forEach((id, i) => {
      const dead = deadStat(G.player.path, k, id);
      rows += `<tr class="${dead ? 'dead' : ''} ${i ? '' : 'first'}">${i ? '' : `<th rowspan="${ids.length}">${gear.map(gearIcon).join('')}</th>`}<td class="st">${esc(statShort(id, 0).label)}${dead ? ' <i>(no use)</i>' : ''}</td>${per.map((o) => `<td>${id in o ? esc(statShort(id, o[id]).num) : '–'}</td>`).join('')}</tr>`;
    });
  }
  return `<table class="tiertab"><tr><th></th><th></th>${ts.map((t) => `<th class="t">${GEM_NUMERALS[t - 1]}</th>`).join('')}</tr>${rows}</table>`;
}

function renderHints() {
  const f = focusedThing();
  const H = [];
  if (S.mode === 'socket') { H.push(['nav', 'Choose socket'], ['confirm', 'Socket here'], ['back', 'Cancel']); }
  else {
    if (f.kind === 'bag' && f.item) {
      const it = f.item;
      H.push(['confirm', it.kind === 'gem' ? 'Socket…' : 'Equip']);
      if (!it.locked) H.push(['discard', 'Drop on floor']);
      H.push(['lockItem', it.locked ? 'Unlock' : 'Lock']);
    } else if (f.kind === 'gemcell') H.push(['lockItem', cellLocked(f.cell.gk, f.cell.t) ? 'Unlock' : 'Lock in advance']);
    else if (f.kind === 'gemrow') {
      const what = isLegendaryKind(f.gk) ? 'pair' : 'colour';
      if (f.pair) H.push(['confirm', pairTiers(f.gk).length === 1 ? 'Socket…' : 'Tiers']);
      H.push(['lockItem', rowLocked(f.gk) ? `Unlock ${what}` : `Lock ${what}`]);
    }
    else if (f.kind === 'gemall') { if (socketsDone() || allTrashSet()) H.push(['confirm', allTrashSet() ? 'Switch off' : 'Switch on']); }
    else if (f.kind === 'slot') {
      H.push(['confirm', 'Show items for this slot']);
      if (f.item && (f.slot.startsWith('ring') || f.slot === 'amulet')) H.push(['discard', 'Take off']);
    }
    const un = upgradeCount();
    if (un) H.push(['upgradeAll', `Upgrade all (${un})`]);
    const gn = gemUpgradeCount();
    if (gn) H.push(['note', `◆ ${gn} gem upgrade${gn > 1 ? 's' : ''}: select a gem, then Socket…`]);
    const pe = petErrand();
    if (pe.ok) { const junk = errandItems(); if (junk.length) H.push(['givePet', `${pe.name}: sacrifice ${junk.length} for ✦ ${offeringValue(junk)}`]); }
    else if (pe.why) H.push(['note', pe.why]);
    if (inPouch() && f.kind !== 'gemall') H.push(['pages', S.page === 'normal' ? 'Legendary' : 'Gems']);
    if (inPouch() && S.page === 'normal' && trashOn()) H.push(['note', '🗑 Unlocked gems: throwaway']);
    H.push(['tabs', 'Filter'], ['back', 'Close']);
  }
  $('invHints').innerHTML = H.map(([g, t]) => g === 'note' ? `<span class="muted">${t}</span>` : `<span>${g === 'nav' ? glyph('nav') : g === 'tabs' ? glyph('tabL') + glyph('tabR') : g === 'pages' ? glyph('pageL') + glyph('pageR') : glyph(g)} ${t}</span>`).join('');
}

// ---------------------------------------------------------------- navigation
function navigable() {
  if (S.mode === 'socket') return [...document.querySelectorAll('#inv [data-key^="sock:"]')];
  return [...document.querySelectorAll('#inv [data-key^="slot:"], #inv [data-key^="bag:"], #inv [data-key^="empty:"], #inv [data-key^="gem:"], #inv [data-key^="gemrow:"], #inv [data-key^="gempair:"], #inv [data-key="gemall"]')];
}
// Choosing a socket walks a fixed plan instead of the nearest-neighbour search below: the diamonds sit too close and
// too crooked for it (it skipped sockets and didn't lead back). Rows: amulet / armor / off hand + weapon / rings.
// Left-right is one line, off hand - armor - weapon, and the two rings; every open socket can be reached.
function socketStep(key, dx, dy) {
  const keys = (k) => sockets().filter((s) => s.k === k).map((s) => `sock:${s.k}:${s.i}`);
  const am = keys('amulet'), ar = keys('armor'), off = keys('off'), main = keys('main'), r1 = keys('ring1'), r2 = keys('ring2');
  const row = [am, ar, [...off, ...main], [...r1, ...r2]].findIndex((r) => r.includes(key));
  if (row < 0) return null;
  if (dx) {
    const line = row === 3 ? [...r1, ...r2] : [...off, ...ar, ...main];
    if (row === 0) return (dx < 0 ? off.at(-1) : main[0]) ?? null;
    return line[line.indexOf(key) + dx] ?? null;
  }
  const mid = (ar.length - 1) / 2, i = ar.indexOf(key), right = row === 1 ? i > mid : [...main, ...r2].includes(key);
  const down = [ar[Math.floor(mid)], right ? main[0] ?? off.at(-1) : off.at(-1) ?? main[0], right ? r2[0] ?? r1[0] : r1[0] ?? r2[0]];
  const up = [am[0], right ? ar.at(-1) : ar[0], right ? main[0] : off.at(-1)];
  // the next row that has a socket
  if (dy > 0) return down.slice(row).find(Boolean) ?? null;
  return up.slice(0, row).reverse().find(Boolean) ?? null;
}
function moveSocket(dx, dy) {
  // straight back leads to where the cursor came from
  const b = S.sockBack, to = b && b.at === S.focus && b.dx === -dx && b.dy === -dy ? b.from : socketStep(S.focus, dx, dy);
  if (!to) return;
  S.sockBack = { at: to, from: S.focus, dx, dy };
  S.focus = to; sfx('menu'); renderInventory();
}
const center = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
function moveFocus(dx, dy) {
  if (S.mode === 'socket') { moveSocket(dx, dy); return; }
  const els = navigable();
  // the field beside the colours (ADR 0150) is also below them, for a D-pad that flips the page left and right
  if (dy > 0 && S.focus.split(':')[1] === pouchRows('normal').at(-1) && els.some((el) => el.dataset.key === 'gemall')) { S.focus = 'gemall'; sfx('menu'); renderInventory(); return; }
  const cur = els.find((el) => el.dataset.key === S.focus) || els[0];
  if (!cur) return;
  const c0 = center(cur);
  let best = null, bs = 1e9;
  for (const el of els) {
    if (el === cur) continue;
    const c = center(el), vx = c.x - c0.x, vy = c.y - c0.y;
    const along = vx * dx + vy * dy;
    if (along <= 6) continue;
    const perp = Math.abs(vx * dy - vy * dx);
    const sc = along + perp * 2.2;
    if (sc < bs) { bs = sc; best = el; }
  }
  if (best) {
    const from = S.focus, to = best.dataset.key, leg = (k) => k.startsWith('gem:') && isLegendaryKind(k.split(':')[1]);
    S.focus = to;
    // between pyramid and strip (ADR 0090): in onto the pair's strongest gem, out onto the pair the gems belong to
    if (from.startsWith('gempair:') && leg(to)) S.focus = stripKey(to.split(':')[1]);
    else if (leg(from) && to.startsWith('gempair:')) S.focus = `gempair:${from.split(':')[1]}`;
    const bagCells = [...document.querySelectorAll('#bagGrid .cell')];
    const bi = bagCells.indexOf(best); if (bi >= 0) S._lastBagIndex = bi;
    sfx('menu'); renderInventory();
  }
}

// ---------------------------------------------------------------- actions
// Lock / unlock a bag item (ADR 0029): a locked item (a whole gem stack) is never sacrificed at the altar,
// not even by "mark everything", and can't be dropped. Socketing, fusing and refining still work.
// Gems lock by pouch cell (ADR 0031): the lock stays on the cell when the stack is used up.
export function toggleLock(it) {
  if (!it) return;
  if (it.kind === 'gem') { lockCell(gemKind(it), it.t); return; }
  if (it.locked) { delete it.locked; if (it.lvLock) { delete it.lvLock; it.lvFree = true; } } else { it.locked = true; delete it.lvFree; }
  toast(it.locked ? `🔒 ${it.name} locked: safe from sacrifice` : `${it.name} unlocked`);
  sfx('menu');
}
function lockCell(gk, t) {
  const on = toggleCellLock(gk, t), name = cellName(gk, t);
  toast(on ? `🔒 ${name} locked: safe from sacrifice${stackAt(gk, t) ? '' : ', also the ones you find later'}` : `${name} unlocked`);
  sfx('menu');
}
function lockRow(gk) {
  const on = toggleRowLock(gk);
  toast(on ? `🔒 Every ${kindName(gk)} locked, whatever the tier` : `${kindName(gk)} unlocked`);
  sfx('menu');
}
function switchAllTrash() {
  const on = toggleAllTrash();
  if (on === null) { toast(`First every socket needs a gem of tier ${GEM_NUMERALS[GEM_NUMERALS.length - 1]} or a legendary`); sfx('nomana'); return; }
  toast(on ? '🗑 All normal gems go with your next sacrifice' : 'Your gems stay with you'); sfx('menu'); renderInventory();
}
// the lock button on whatever has focus: a bag item, a pouch cell or a pouch row
function lockFocused() {
  const f = focusedThing();
  if (f.kind === 'bag' && f.item) toggleLock(f.item);
  else if (f.kind === 'gemcell') lockCell(f.cell.gk, f.cell.t);
  else if (f.kind === 'gemrow') lockRow(f.gk);
  else return;
  renderInventory();
}
function finish(msg, kind, snd = 'confirm') { computeStats(); if (msg) toast(msg, kind); sfx(snd); renderInventory(); }
// what putting on a piece sounds like: plate for armor and shields, steel for weapons, a chime for jewelry
const equipSfx = (it) => (it.kind === 'ring' || it.kind === 'amulet' ? 'equipJewel' : it.kind === 'armor' || it.kind === 'shield' ? 'equipArmor' : 'equipWeapon');
// After equipping, the cursor moves on so an impulsive second press can't swap the old piece straight back:
// to the next bag upgrade the hero can wear (never the piece that just came off), else onto the slot itself,
// where a press only browses.
function equipped(it, slot, old, note = '') {
  const ups = bagUpgrades();
  const next = matchingBag().find((x) => x !== old && ups.has(x) && canEquip(x, G.player.path));
  S.focus = next ? `bag:${next.id}` : `slot:${slot}`;
  finish(`Equipped ${it.name}${note}`, undefined, equipSfx(it));
}

// Which ring slot a new ring goes into: a free one first (left before right). Two rings worn: the weaker one goes,
// no question asked (Chris, 2026-12-20). A ring of the hero's own path always beats an off-path one (full effect,
// Resonance); otherwise the lower power is weaker, and on a tie the left ring goes. `eq` may be a planned copy.
function ringSlot(eq, path) {
  if (!eq.ring1) return 'ring1';
  if (!eq.ring2) return 'ring2';
  const r1 = eq.ring1, r2 = eq.ring2, own1 = r1.school === path, own2 = r2.school === path;
  return own1 !== own2 ? (own1 ? 'ring2' : 'ring1') : r1.power <= r2.power ? 'ring1' : 'ring2';
}
// Put a bag piece of gear on (no sound, no toast): the old piece takes its bag place, socketed gems move over into
// the new piece's empty sockets. Returns { slot, old }.
function equipItem(it, slot) {
  const p = G.player, e = p.eq, idx = p.bag.indexOf(it);
  slot ??= isWeapon(it) ? slotOf(it.kind, p.path) : it.kind === 'ring' ? ringSlot(e, p.path) : it.kind;
  const old = e[slot];
  if (it.gems && old?.gems) for (let i = 0; i < it.gems.length; i++) if (!it.gems[i] && old.gems[i]) { it.gems[i] = old.gems[i]; old.gems[i] = null; }
  e[slot] = it;
  if (old) p.bag[idx] = old; else p.bag.splice(idx, 1);
  return { slot, old };
}

// `back`: where the cursor returns after socketing or cancelling (default: the gem's own cell)
function useBagItem(it, back) {
  const p = G.player, e = p.eq;
  if (!canEquip(it, p.path)) { toast(`${PATHS[p.path].name}s can't use a ${KIND_NAME[it.kind].toLowerCase()}`); sfx('nomana'); return; }
  if (tooHigh(it)) { toast(`${it.name} needs level ${levelNeeded(it)}`); sfx('nomana'); return; }
  if (setHolds()) return;
  if (it.kind !== 'gem') {
    const { slot, old } = equipItem(it);
    equipped(it, slot, old, it.kind === 'ring' && old ? `, replacing the weaker ${old.name} (+${old.power}%)` : '');
  } else {
    S.mode = 'socket'; S.pending = it; S.sockBack = null; S.back = back ?? null;
    // suggest the socket where it adds the most of what the path can use (an empty socket beats a dead gem);
    // if it helps nowhere, the weakest socket
    let best = null, bs = -1e9;
    for (const s of sockets()) {
      const k = sockKind(s.k), g = e[s.k].gems[s.i];
      const sc = gemValue(it, p.path, k) - gemValue(g, p.path, k) + (g ? 0 : 0.01);
      if (sc > bs) { bs = sc; best = s; }
    }
    S.focus = `sock:${best.k}:${best.i}`;
    sfx('menu'); renderInventory();
  }
}

function confirmAction() {
  const p = G.player, e = p.eq, f = focusedThing();
  if (S.mode === 'socket') {
    if (f.kind !== 'sock') return;
    const st = S.pending, g = takeOneGem(p.bag, st);
    delete g.locked; delete g.trash; // lock and throwaway guard the bag stack, not the socketed gem
    e[f.slot].gems[f.i] = g;
    S.mode = 'browse'; S.pending = null;
    S.focus = S.back ?? cellKeyOf(st);
    finish(`Socketed ${g.name}`, 'gem');
    return;
  }
  if (f.kind === 'bag' && f.item) useBagItem(f.item);
  else if (f.kind === 'gemrow' && f.pair) {
    // A on a pyramid field: one tier owned = socket it right away, else into the tier strip (ADR 0090)
    const ts = pairTiers(f.gk);
    if (ts.length === 1) useBagItem(stackAt(f.gk, ts[0]), S.focus);
    else { S.focus = stripKey(f.gk); sfx('menu'); renderInventory(); }
  }
  else if (f.kind === 'gemrow') lockFocused();
  else if (f.kind === 'gemall') switchAllTrash();
  else if (f.kind === 'slot') {
    if (inPouch()) S.filter = 0;
    // only an upgrade is worth jumping to: a press on the slot right after equipping must never land on the
    // piece that just came off (two impulsive presses would swap it straight back)
    const fits = matchingBag().filter(SLOT_FITS[f.slot]), ups = bagUpgrades();
    const first = fits.find((x) => ups.has(x));
    if (first) S.focus = `bag:${first.id}`; else toast(fits.length ? 'No upgrade in your bag for this slot' : 'Nothing in your bag for this slot yet');
    sfx('menu'); renderInventory();
  }
}

// The companion's errand (js/companion.js, Chris 2026-12-20): one button sends everything in the bag that is not
// an upgrade, not locked and not a gem to town, where it is sacrificed at once (ADR 0099). Gear that still holds a
// gem stays in the bag: that gem would be gone without a word.
// Nor anything "Upgrade all" would put on (a second ring, or the best unlocked armor when a locked one is better).
export function errandItems() {
  syncLevelLocks();
  const ups = bagUpgrades();
  for (const { it } of planUpgrades().gear) ups.add(it);
  return G.player.bag.filter((it) => it.kind !== 'gem' && !it.locked && !ups.has(it) && !it.gems?.some(Boolean));
}
// Room for n more pieces of gear without asking (the Archon's spoils, ADR 0150): a bag too full sends the companion off with
// exactly what the errand button would send. Returns whether there is room now.
export function makeRoom(n = 1) {
  const p = G.player, room = () => gearCount(p.bag) + n <= PLAYER.bagSize;
  if (room()) return true;
  const items = errandItems();
  if (!items.length || giveToPet(items, true) === false) return false;
  for (const it of items) p.bag.splice(p.bag.indexOf(it), 1);
  onInventoryChanged();
  return room();
}
// can the companion take something to town right now?
// is there still junk in the bag (gear that is no upgrade, not locked)? Then the inventory stays open after LT,
// also while the pet is away (Chris, 2026-12-20 playtest: it closed on him with the wolf in town)
const junkLeft = () => errandItems().length > 0;
function givePetAction() {
  const p = G.player;
  if (S.mode !== 'browse') return;
  const pe = petErrand();
  if (!pe.ok) { if (pe.why) { toast(pe.why); sfx('nomana'); } return; }
  const items = errandItems();
  if (!items.length) {
    // nothing left to do here at all: RT just closes (ADR 0061)
    if (!upgradeCount()) { closeInventory(); return; }
    toast('Nothing to send: only upgrades, locked items, gems and gear holding gems in the bag'); sfx('nomana'); return;
  }
  const dust = giveToPet(items);
  if (dust === false) return;
  for (const it of items) p.bag.splice(p.bag.indexOf(it), 1);
  computeStats(); onInventoryChanged();
  // Close rule (Chris, 2026-12-20, ADR 0061): RT and LT close the inventory once there is nothing left to do.
  // Upgrades still waiting: stay open for LT; otherwise close, the pet sets off at once.
  if (upgradeCount()) { toast(`${items.length} item${items.length > 1 ? 's' : ''} for the altar: +${dust} magic dust`, 'gold'); sfx('confirm'); refocusBag(); renderInventory(); }
  else closeInventory();
}

// ---------------------------------------------------------------- upgrade all (ADR 0061)
// Chris, 2026-12-20: LT / U puts on every upgrade at once, the best set for every slot and socket. Locked bag items
// and locked gem stacks are left alone (a lock means "keep this as it is": a gem stack saved for Mother Wenna's
// fusion must not be socketed away). The plan is pure, so the HUD's "+N" and the pill glow use the same numbers.
//   gear:  per hand / armor / amulet the best unlocked upgrade (bagUpgrades' pick); rings: the best own-path rings,
//          strongest first, each replacing the slot ringSlot() would give up, until none beats it
//   gems:  greedy on the planned sockets: again and again the (stack, socket) pair that adds the most usable gem
//          value (gemValue); a socket filled by the plan is not overwritten again (that would destroy a gem for
//          nothing)
// Returns { gear: [{ it, slot }], gems: [{ st, k, i }] }; upgradeCount() = how many moves that is.
export function planUpgrades(withGear = true) {
  const p = G.player, out = { gear: [], gems: [] };
  if (!p?.eq) return out;
  const e = p.eq, path = p.path, v = { ...e };
  const socks = {}; for (const k of ['main', 'off', 'armor']) socks[k] = [...(e[k]?.gems ?? [])];
  // jewellery sockets count only while resonant (ADR 0077); a ring swap in the plan keeps the current sockets
  if (jewelOpen()) for (const k of JEWEL_SLOTS) if (e[k]?.gems) socks[k] = [...e[k].gems];
  const best = new Map();
  for (const it of withGear ? p.bag : []) {
    if (it.kind === 'gem' || it.kind === 'ring' || it.locked) continue;
    const g = upgradeGain(it); if (!(g > 0)) continue;
    const k = upgradeGroup(it), cur = best.get(k);
    if (beats(it, g, cur)) best.set(k, { it, g });
  }
  for (const { it } of best.values()) {
    const slot = isWeapon(it) ? slotOf(it.kind, path) : it.kind;
    if (it.gems && socks[slot]) { const old = socks[slot]; socks[slot] = it.gems.map((g, i) => g || old[i] || null); }
    v[slot] = it; out.gear.push({ it, slot });
  }
  const rings = (withGear ? p.bag : []).filter((it) => it.kind === 'ring' && !it.locked && it.school === path && canEquip(it, path) && !tooHigh(it)).sort((a, b) => b.power - a.power);
  for (const it of rings) {
    const slot = ringSlot(v, path), cur = v[slot], worth = cur && cur.school === path ? cur.power : 0;
    if (cur && !(it.power > worth)) break;
    v[slot] = it; out.gear.push({ it, slot });
  }
  const kindOf = (slot) => sockKindIn(v, slot);
  const holes = [];
  for (const k of Object.keys(socks)) socks[k].forEach((g, i) => { const sk = kindOf(k); holes.push({ k, i, sk, val: gemValue(g, path, sk), done: false }); });
  const stacks = p.bag.filter((it) => it.kind === 'gem' && !it.locked && !it.trash).map((st) => ({ st, n: stackCount(st) }));
  for (;;) {
    let pick = null, gain = 1e-9;
    for (const s of stacks) {
      if (s.n <= 0) continue;
      for (const h of holes) {
        if (h.done) continue;
        const d = gemValue(s.st, path, h.sk) - h.val;
        if (d > gain) { gain = d; pick = { s, h }; }
      }
    }
    if (!pick) break;
    pick.s.n--; pick.h.done = true; pick.h.val += gain;
    out.gems.push({ st: pick.s.st, k: pick.h.k, i: pick.h.i });
  }
  return out;
}
// Upgrade all puts on gear only (Chris, 2026-12-20: gems are socketed by hand, at least in this iteration).
// The gem part of the plan only counts: the HUD's gem "+N" and the glowing Gems tab.
export const upgradeCount = () => (setOn() ? 0 : planUpgrades().gear.length);
// (on the sockets as they are now, not after Upgrade all)
export const gemUpgradeCount = () => (setOn() ? 0 : planUpgrades(false).gems.length);

function upgradeAllAction(soft = false) {
  syncLevelLocks();
  const p = G.player, e = p.eq;
  if (S.mode !== 'browse' || setHolds()) return;
  const plan = planUpgrades();
  if (!plan.gear.length) {
    // nothing to upgrade and nothing for the pet either: LT / U just close. D-pad up doesn't (it used to move the
    // focus up, so a habit press must not shut the bag); it only says there is nothing
    if (!junkLeft() && !soft) { closeInventory(); return; }
    toast('No upgrades to put on'); sfx('nomana'); return;
  }
  // what the pet could carry before: the pieces that come off now don't keep the inventory open (Chris' example:
  // only upgrades in the bag -> LT closes, although the replaced pieces are in the bag afterwards)
  const before = new Set(errandItems());
  const names = [];
  for (const { it, slot } of plan.gear) { equipItem(it, slot); names.push(it.name); }
  computeStats();
  toast(`Upgraded ${names.length}: ${names.join(', ')}`);
  sfx(equipSfx(plan.gear[0].it));
  onInventoryChanged();
  // Close rule (ADR 0061): there were non-upgrades (whether or not the pet is here) -> stay open; else we're done
  if (errandItems().some((it) => before.has(it))) { refocusBag(); renderInventory(); } else closeInventory();
}

// Quick upgrade (Chris, 2026-12-20): D-pad up / U in play puts on the same item upgrades as Upgrade all, without
// opening the inventory, and the gains pop at once (ADR 0062). Gems stay hand-socketed, as in Upgrade all.
export function quickUpgrade() {
  syncLevelLocks();
  const p = G.player;
  if (!p || p.dead || setHolds()) return false;
  const plan = planUpgrades();
  if (!plan.gear.length) { toast(gemUpgradeCount() ? 'No item upgrades. Gem upgrades: socket them in the inventory' : 'No upgrades in your bag'); sfx('nomana'); return false; }
  const from = gainSnapshot();
  for (const { it, slot } of plan.gear) equipItem(it, slot);
  computeStats();
  sfx(equipSfx(plan.gear[0].it));
  onInventoryChanged();
  if (!popGains(from)) toast(`Upgraded ${plan.gear.length}: ${plan.gear.map((g) => g.it.name).join(', ')}`);
  return true;
}

function discardAction() {
  const p = G.player, f = focusedThing();
  if (S.mode !== 'browse') return;
  if (f.kind === 'bag' && f.item) {
    if (f.item.locked) { toast(`${f.item.name} is locked. Unlock it first`); sfx('nomana'); return; }
    p.bag.splice(p.bag.indexOf(f.item), 1);
    dropItem(f.item);
    finish(`Dropped ${f.item.name} on the floor`);
  } else if (f.kind === 'slot' && f.item && (f.slot.startsWith('ring') || f.slot === 'amulet')) {
    if (setHolds()) return;
    if (gearCount(p.bag) >= PLAYER.bagSize) { toast('Bag is full'); return; }
    p.bag.push(f.item); p.eq[f.slot] = null;
    finish(`Took off ${f.item.name}`);
  }
}

export function handleInventoryInput() {
  // D-pad up = Upgrade all here, as in play (quick upgrade); the stick and arrow keys still move up
  // (while choosing a socket there is nothing to upgrade, so there it moves up like the other directions)
  if (In.nav.up && (!In.navPadUp || S.mode === 'socket')) moveFocus(0, -1);
  if (In.nav.down) moveFocus(0, 1);
  // in the gem pouch, the D-pad / arrow keys left-right flip the page instead; the stick and A/D still move
  const flips = inPouch() && S.mode === 'browse' && S.focus.startsWith('gem') && S.focus !== 'gemall';
  if (flips && (In.pressed.pageL || In.pressed.pageR)) flipPage(In.pressed.pageR ? 1 : -1);
  else if (!(flips && In.navHard)) {
    if (In.nav.left) moveFocus(-1, 0);
    if (In.nav.right) moveFocus(1, 0);
  }
  if (S.mode !== 'browse') {
    if (In.pressed.confirm) confirmAction();
    else if (In.pressed.back || In.pressed.inv) { S.mode = 'browse'; S.focus = S.pending.kind === 'gem' ? S.back ?? cellKeyOf(S.pending) : `bag:${S.pending.id}`; S.pending = null; sfx('menu'); renderInventory(); }
    return;
  }
  if (In.pressed.inv || In.pressed.back || In.pressed.pause) { closeInventory(); return; }
  if (In.pressed.tabL || In.pressed.tabR) {
    S.filter = (S.filter + (In.pressed.tabR ? 1 : FILTERS.length - 1)) % FILTERS.length;
    refocusBag(); sfx('menu'); renderInventory();
  }
  if (In.pressed.confirm) confirmAction();
  else if (In.pressed.discard) discardAction();
  else if (In.pressed.lockItem) lockFocused();
  else if (In.pressed.givePet) givePetAction();
  else if (In.pressed.upgradeAll) upgradeAllAction(In.pressed.padUp && !In.pressed.upgradeAllHard);
}

// mouse: click focuses, clicking the focused element acts
addEventListener('click', (ev) => {
  if (G.mode !== 'inv') return;
  const hint = ev.target.closest('#invHints span');
  if (hint && /Lock|Unlock/.test(hint.textContent)) { lockFocused(); return; }
  if (hint && /Switch (on|off)/.test(hint.textContent)) { switchAllTrash(); return; }
  if (hint && /sacrifice \d+ for/.test(hint.textContent)) { givePetAction(); return; }
  if (hint && /Upgrade all/.test(hint.textContent)) { upgradeAllAction(); return; }
  if (hint && /Drop on floor|Take off/.test(hint.textContent)) { discardAction(); return; }
  const pg = ev.target.closest('.ppage');
  if (pg) { flipPage(0, pg.dataset.page); return; }
  const flt = ev.target.closest('.flt');
  if (flt) { S.filter = +flt.dataset.f; refocusBag(); sfx('menu'); renderInventory(); return; }
  const el = ev.target.closest('#inv [data-key]');
  if (!el || !navigable().includes(el)) return;
  if (el.dataset.key === S.focus) confirmAction();
  else {
    S.focus = el.dataset.key;
    if (S.focus.startsWith('gempair:')) S.pair = S.focus.slice(8); // a click is a choice, also on an empty pair
    sfx('menu'); renderInventory();
  }
});
// right click does the main action, like Diablo: equip, socket, show the slot's items (ADR 0072).
// It used to drop the item on the floor; dropping is X / Delete or a click on the "Drop on floor" hint now.
addEventListener('contextmenu', (ev) => {
  if (G.mode !== 'inv') return;
  ev.preventDefault();
  const el = ev.target.closest('#inv [data-key]'); if (!el || !navigable().includes(el)) return;
  if (S.focus !== el.dataset.key) { S.focus = el.dataset.key; renderInventory(); }
  confirmAction();
});

// Resonance procs (ADR 0076): the Hunter's chances right under the Resonance row, and what the next difficulty
// unlocks, so nothing about them is hidden. Before the full set: what 3/3 would start.
function resRow(p, s) {
  if (p.path !== 'bow') return '';
  const nx = nextRes();
  const tail = nx ? ` <small>· ${esc(nx.tier)}: ${esc(nx.name)}</small>` : '';
  if (!s.resonant) return `<div class="wide res"><span>Resonance procs</span><b><small>at 3/3: Pierce${tail}</small></b></div>`;
  return `<div class="wide res on"><span>Strength ${s.resStrength}</span><b>${esc(resLine(s, p.path))}${tail}</b></div>`;
}
