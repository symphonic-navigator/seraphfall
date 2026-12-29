// Achievements (ADR 0066, Chris 2026-12-20): milestones the player keeps across every run, saved in this browser.
//
// They are a map of the whole game: the title menu shows every one, earned or missing, so the player can pick
// their next run from it (never withhold information from the player). Five groups:
//   - Depths:     one per depth reached, counted across the tiers like Chris counts them: Normal 1-8,
//                 Nightmare 9-16, Judgement 17-24
//   - Legendary:  one per legendary gem pair found (5 colours = 10 pairs), wherever it sits (bag, socket)
//   - Refining:   the first legendary gem at Seraphic (IV), Halcyonic (V) and Empyrean (VI), the three tiers past
//                 the altar's grant
//   - Victories:  slaying the Archon with each path on each tier (depth 8, 16 and 24)
//   - Apotheosis: the secret ending on the last tier (ADR 0106)
//   - Old ones (ADR 0130): one per Unique boss slain, and one per tier for felling all four of a run
//   - Hardcore (ADR 0086): the depths, the four old ones, victories and Apotheosis again, earned only by a Hardcore run (one life).
//                 A Hardcore run earns the plain ones as well.
//   - The inferno within (ADR 0152): the hardest of all. One Hardcore hero clears Normal, Nightmare and Judgement to the
//                 full: every named elite and all four old ones of each, then the Archon.
//
// What counts: real runs only. The Balancing Lab, Depth Trials and runs where a debug cheat was used (go to depth,
// god mode, free loot, ...; see `cheated`) earn nothing; such a run says so once.
// Storage: localStorage `seraphfall.achievements` = { v: 1, got: { id: { t, hero, path } } }.
// main.js calls achTick every frame (cheap: it scans once a second) and achWin when the Archon falls.
import * as data from './data.js';
import { DIFFICULTIES, MAX_LEVEL, GEM_COLOURS, GEMS, GEM_TIERS, PATHS, RUN, biomeFor, heroName, unlockedTier } from './data.js';
import { UNIQUES, UNIQUE_DEPTHS } from './uniques.js';
// the released paths (ADR 0057); every path where that table does not exist yet
const RELEASED_PATHS = data.RELEASED_PATHS || Object.keys(PATHS);
import { listSlots } from './save.js';
import { G } from './state.js';
import { In } from './input.js';
import { sfx } from './audio.js';
import { toast, show, glyph } from './ui.js';
import { DEV } from './dev.js';

const KEY = 'seraphfall.achievements';
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

// ---------------------------------------------------------------- the list
const PATH_ORDER = ['bow', 'sword', 'magic']; // the Hunter first: the released path (ADR 0057)
const REFINE_TIERS = [4, 5, 6];
const depthTitle = (L) => (L === MAX_LEVEL ? "The Archon's Sanctum" : biomeFor(L).title);

export const GROUPS = [
  { id: 'depth', name: 'Depths', blurb: 'Every depth you reach, counted across the tiers: Normal 1-8, Nightmare 9-16, Judgement 17-24.' },
  { id: 'leg', name: 'Legendary gems', blurb: 'Find every pair of colours. The Altar of Chance grants them, elites drop them.' },
  { id: 'refine', name: 'Refining', blurb: 'Refine a legendary gem at the Altar of Sacrifice. Higher tiers open on the harder difficulties.' },
  { id: 'boss', name: 'The old ones', blurb: 'An optional boss waits on each of the depths 2, 4, 6 and 8, on every difficulty.' },
  { id: 'four', name: 'All four', blurb: 'Slay the old ones of depths 2, 4, 6 and 8 on the same difficulty.' },
  { id: 'win', name: 'Victories', blurb: 'Slay the Fallen Archon with every path, on every tier.' },
  { id: 'apo', name: 'Apotheosis', blurb: 'The end of every road.' },
  { id: 'hcdepth', name: 'Hardcore depths', blurb: 'Every depth you reach in a Hardcore run, where the hero has one life.' },
  { id: 'hcfour', name: 'Hardcore: all four', blurb: 'Slay all four old ones of a difficulty in a Hardcore run.' },
  { id: 'hcwin', name: 'Hardcore victories', blurb: 'Slay the Fallen Archon in a Hardcore run, with every path, on every tier.' },
  { id: 'hcapo', name: 'Hardcore Apotheosis', blurb: 'The end of every road, without a single fall.' },
  { id: 'crown', name: 'The inferno within', blurb: 'The hardest road there is. One hero, one life, three difficulties, and nothing left standing on any of them.' },
];

export const ACHIEVEMENTS = [];
DIFFICULTIES.forEach((d, ti) => {
  for (let L = 1; L <= MAX_LEVEL; L++) {
    const n = ti * MAX_LEVEL + L;
    ACHIEVEMENTS.push({ id: `depth.${n}`, group: 'depth', n, tier: ti, name: `Depth ${n}`,
      desc: `${d.name} ${L} · ${depthTitle(L)}`, css: d.css });
  }
});
GEM_COLOURS.forEach((a, i) => GEM_COLOURS.slice(i + 1).forEach((b) => {
  ACHIEVEMENTS.push({ id: `leg.${a}-${b}`, group: 'leg', gems: [a, b], name: `${GEMS[a].name}-${GEMS[b].name}`,
    desc: `Find a legendary ${GEMS[a].name}-${GEMS[b].name} gem.` });
}));
REFINE_TIERS.forEach((t) => {
  const where = DIFFICULTIES.find((d) => (d.refineTo || []).some(([, cap]) => cap >= t)) || DIFFICULTIES[0];
  ACHIEVEMENTS.push({ id: `refine.${t}`, group: 'refine', t, name: GEM_TIERS[t - 1],
    desc: `Refine a legendary gem to ${GEM_TIERS[t - 1]} (tier ${['I', 'II', 'III', 'IV', 'V', 'VI'][t - 1]}). Possible from ${where.name} on.`, css: where.css });
});
for (const [id, u] of Object.entries(UNIQUES)) {
  ACHIEVEMENTS.push({ id: `boss.${id}`, group: 'boss', L: u.depth, name: u.name, desc: `${u.epithet}. The old one of depth ${u.depth}.` });
}
DIFFICULTIES.forEach((d, ti) => {
  ACHIEVEMENTS.push({ id: `four.${d.id}`, group: 'four', tier: ti, name: `All four · ${d.name}`,
    desc: `Slay all four old ones of ${d.name} in one run.`, css: d.css });
});
DIFFICULTIES.forEach((d, ti) => PATH_ORDER.forEach((p) => {
  ACHIEVEMENTS.push({ id: `win.${p}.${d.id}`, group: 'win', path: p, tier: ti, name: `${PATHS[p].name} · ${d.name}`,
    desc: `Slay the Archon on ${d.name} (depth ${(ti + 1) * MAX_LEVEL}) as a ${PATHS[p].name}.`, css: PATHS[p].css, tcss: d.css });
}));
ACHIEVEMENTS.push({ id: 'apotheosis', group: 'apo', name: 'Apotheosis',
  desc: `Win ${DIFFICULTIES[DIFFICULTIES.length - 1].name} thoroughly: slay every named elite and every old one of the run, then the Archon.` });
// the Hardcore twins (ADR 0086): same targets, earned only in a Hardcore run
for (const a of ACHIEVEMENTS.filter((x) => ['depth', 'four', 'win', 'apo'].includes(x.group))) {
  ACHIEVEMENTS.push({ ...a, id: `hc.${a.id}`, group: `hc${a.group}`, hc: true,
    desc: ['apo', 'four'].includes(a.group) ? `${a.desc.replace(/\.$/, '')}, in a Hardcore run.` : `${a.desc} In a Hardcore run.` });
}
// the crown of the list (Chris 2026-12-29, ADR 0152)
export const CROWN = 'infernum';
ACHIEVEMENTS.push({ id: CROWN, group: 'crown', hc: true, name: 'Infernum in te devicisti',
  desc: `"You have vanquished the inferno within you." Take one Hardcore hero through ${DIFFICULTIES.map((d) => d.name).join(', ').replace(/, ([^,]*)$/, ' and $1')} in a single life, and on each of them slay every named elite, all four old ones and the Archon.` });
const BY_ID = Object.fromEntries(ACHIEVEMENTS.map((a) => [a.id, a]));

// ---------------------------------------------------------------- storage
let store = null;
function load() {
  if (store) return store;
  try { store = JSON.parse(localStorage.getItem(KEY) || 'null'); } catch (e) { store = null; }
  if (!store || typeof store !== 'object' || !store.got) store = { v: 1, got: {} };
  return store;
}
function persist() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { /* storage unavailable */ } }
export const hasAch = (id) => !!load().got[id];
export const achCount = () => ACHIEVEMENTS.filter((a) => hasAch(a.id)).length;

// grant one achievement; quiet = no toast (seeding from old saves)
function grant(id, who = null, quiet = false) {
  if (!BY_ID[id] || hasAch(id)) return false;
  load().got[id] = { t: Date.now(), ...(who || {}) };
  persist();
  if (!quiet) {
    toast(`Achievement: ${BY_ID[id].name}`, 'ach');
    sfx('upgrade');
  }
  return true;
}
const whoNow = () => (G.player ? { hero: heroName(G.player), path: G.player.path } : null);

// ---------------------------------------------------------------- what counts
// a real run: not the Lab, not a Depth Trial, no debug cheats
export function achLive() {
  return !!(G.player && G.run && !G.lab && !G.trial && !G.run.cheat);
}
// a debug cheat was used: this run earns no achievements from now on (kept in the save with G.run)
export function cheated() {
  if (!G.run || G.lab || G.trial || G.run.cheat) return;
  G.run.cheat = true;
  toast('Debug cheat used: this run earns no achievements', 'gold');
}

// every gem a hero holds: bag, gear sockets (and the gems' own stacks)
function* gemsOf(p) {
  const items = [...Object.values(p.eq || {}), ...(p.bag || [])];
  for (const it of items) {
    if (!it) continue;
    if (it.kind === 'gem') yield it;
    for (const g of it.gems || []) if (g) yield g;
  }
}
function scanGems(p, who, quiet) {
  for (const g of gemsOf(p)) {
    if (!g.gem2) continue;
    grant(`leg.${g.gem}-${g.gem2}`, who, quiet) || grant(`leg.${g.gem2}-${g.gem}`, who, quiet);
    for (const t of REFINE_TIERS) if (g.t >= t) grant(`refine.${t}`, who, quiet);
  }
}

// The old ones this run has slain (uniques.js keeps them per difficulty and depth in the save). Reading the run instead
// of hooking the kill also credits the ones slain before these achievements existed.
function scanBosses(run, who, quiet) {
  const dead = run?.uniques?.dead || {};
  for (const id of Object.values(dead)) grant(`boss.${id}`, who, quiet);
  DIFFICULTIES.forEach((d, ti) => {
    if (!UNIQUE_DEPTHS.every((L) => dead[`${ti}:${L}`])) return;
    grant(`four.${d.id}`, who, quiet);
    if (run.hardcore) grant(`hc.four.${d.id}`, who, quiet);
  });
}

// ---------------------------------------------------------------- the inferno within (ADR 0152)
// G.run.full: ids of the difficulties this hero has cleared to the full. It lies in the save with the run and goes along
// when the hero ascends (main.js ascendedRun). A cheated or incomplete win is simply not in it, and can't be made up for.
const clearedToTheFull = () => !!G.boss?.thorough && UNIQUE_DEPTHS.every((L) => G.run.uniques?.dead?.[`${RUN.tier}:${L}`]);
// can a hero who stands on (or has just won) this tier still earn it?
const roadOpen = (run, tier) => !!run?.hardcore && !run.cheat && DIFFICULTIES.slice(0, tier).every((d) => run.full?.includes(d.id));
function winRoad(who) {
  if (!G.run.hardcore || !clearedToTheFull()) return;
  const full = (G.run.full ||= []);
  if (!full.includes(RUN.diff.id)) full.push(RUN.diff.id);
  if (DIFFICULTIES.every((d) => full.includes(d.id))) grant(CROWN, who);
}
// the win screen's line about it, for Hardcore heroes only
export function crownLine() {
  if (!G.run?.hardcore || !achLive()) return '';
  const name = `<b>${BY_ID[CROWN].name}</b>`, last = RUN.tier === DIFFICULTIES.length - 1;
  if (roadOpen(G.run, RUN.tier + 1)) {
    return last ? `${name}You have vanquished the inferno within you.`
      : `${RUN.diff.name} is cleared to the full: ${RUN.tier + 1} of ${DIFFICULTIES.length} on the road to ${name}.`;
  }
  if (!roadOpen(G.run, RUN.tier)) return ''; // told when it closed
  return `The road to ${name} is closed for this hero: something on ${RUN.diff.name} was left standing.`;
}
// the living Hardcore hero who has come furthest on that road, for the title's page
function crownProgress() {
  const on = listSlots().filter(({ s }) => s?.player && roadOpen(s.run, s.tier || 0)).sort((a, b) => (b.s.tier || 0) - (a.s.tier || 0))[0];
  if (!on) return '';
  const { s } = on;
  return `Still on the road: ${esc(heroName(s.player))}, slot ${on.slot}, ${s.run.full?.length || 0} of ${DIFFICULTIES.length} difficulties cleared to the full.`;
}

let scanT = 0;
// called every frame from main.js; checks once a second
export function achTick(dt) {
  scanT -= dt; if (scanT > 0) return;
  scanT = 1;
  if (G.mode !== 'play' || !achLive()) return;
  const who = whoNow();
  if (G.map && !G.map.isTown && G.level >= 1) {
    grant(`depth.${RUN.tier * MAX_LEVEL + G.level}`, who);
    if (G.run.hardcore) grant(`hc.depth.${RUN.tier * MAX_LEVEL + G.level}`, who);
  }
  scanGems(G.player, who, false);
  scanBosses(G.run, who, false);
}
// the Archon fell (main.js showWin): the path's victory on this tier, and the Apotheosis
export function achWin() {
  if (!achLive()) return;
  const who = whoNow();
  scanGems(G.player, who, false);
  scanBosses(G.run, who, false);
  grant(`win.${G.player.path}.${RUN.diff.id}`, who);
  if (G.boss?.apotheosis) grant('apotheosis', who);
  if (G.run.hardcore) {
    grant(`hc.win.${G.player.path}.${RUN.diff.id}`, who);
    if (G.boss?.apotheosis) grant('hc.apotheosis', who);
  }
  winRoad(who);
}

// Players who were already deep in the game when achievements arrived keep what their saves prove: the depths
// and gems of every saved run, and the depths of every tier they unlocked (winning a tier means walking all of it).
export function seedFromSaves() {
  const st = load();
  if (st.seeded) return;
  st.seeded = Date.now();
  const u = unlockedTier();
  for (let n = 1; n <= u * MAX_LEVEL; n++) grant(`depth.${n}`, null, true);
  for (const { s } of listSlots()) {
    if (!s || !s.player || s.run?.cheat) continue;
    const who = { hero: heroName(s.player), path: s.player.path };
    const deep = Math.max(s.deepest || 0, s.level || 0);
    for (let L = 1; L <= Math.min(deep, MAX_LEVEL); L++) grant(`depth.${(s.tier || 0) * MAX_LEVEL + L}`, who, true);
    scanGems(s.player, who, true);
  }
  persist();
}

// ---------------------------------------------------------------- the screen (title menu)
let back = () => {};
const view = { i: 0 };
export function initAchievements(onBack) {
  back = onBack;
  $('achBack').addEventListener('click', () => { if (G.mode === 'ach') closeAch(); });
  $('achList').addEventListener('click', (ev) => {
    const el = ev.target.closest('.ach'); if (!el || G.mode !== 'ach') return;
    view.i = +el.dataset.i; renderAch(); sfx('menu');
  });
}
export function achSummary() {
  return `${achCount()} of ${ACHIEVEMENTS.length}`;
}
export function openAch() {
  show('title', false);
  const first = ACHIEVEMENTS.findIndex((a) => !hasAch(a.id));
  view.i = Math.max(0, first);
  G.mode = 'ach'; show('ach'); renderAch(true);
}
function closeAch() { show('ach', false); sfx('menu'); back(); }

// the next few missing achievements worth aiming for: the next depth, all four old ones, the next victory, the next refine tier
function nextUp() {
  const out = [];
  for (const g of ['depth', 'four', 'win', 'refine']) {
    const a = ACHIEVEMENTS.find((x) => x.group === g && !hasAch(x.id) && (g !== 'win' || DEV || RELEASED_PATHS.includes(x.path)));
    if (a) out.push(a);
  }
  return out;
}
function icon(a) {
  if (a.group === 'depth' || a.group === 'hcdepth') return `<span class="ai rank" style="--c:${a.css}">${a.n}</span>`;
  if (a.group === 'leg') return `<span class="ai gem" style="--a:${GEMS[a.gems[0]].css};--b:${GEMS[a.gems[1]].css}"></span>`;
  if (a.group === 'refine') return `<span class="ai rank" style="--c:${a.css}">${['I', 'II', 'III', 'IV', 'V', 'VI'][a.t - 1]}</span>`;
  if (a.group === 'boss') return `<span class="ai rank" style="--c:#ff9a5a">${a.L}</span>`;
  if (a.group === 'four' || a.group === 'hcfour') return `<span class="ai crest" style="--t:${a.css}">4</span>`;
  if (a.group === 'win' || a.group === 'hcwin') return `<span class="ai crest" style="--c:${a.css};--t:${a.tcss}">${PATHS[a.path].name[0]}</span>`;
  if (a.group === 'crown') return '<span class="ai sun inferno"></span>';
  return '<span class="ai sun"></span>';
}
const fmtDate = (t) => new Date(t).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
function renderAch(scroll = false) {
  const got = achCount(), all = ACHIEVEMENTS.length;
  $('achHead').innerHTML = `<b>${got}</b> of ${all} earned<div class="achBar"><i style="width:${(100 * got / all).toFixed(1)}%"></i></div>`;
  const nx = nextUp();
  $('achNext').innerHTML = nx.length ? `Next up: ${nx.map((a) => `<b>${esc(a.name)}</b>`).join(' · ')}` : 'Every road walked. Heaven has run out of names for you.';
  let idx = 0;
  $('achList').innerHTML = GROUPS.map((g) => {
    const list = ACHIEVEMENTS.filter((a) => a.group === g.id);
    const n = list.filter((a) => hasAch(a.id)).length;
    return `<div class="achGroup"><h3>${g.name} <span class="muted">${n} / ${list.length}</span></h3><div class="muted small">${g.blurb}</div>
      <div class="achGrid ${g.id}">${list.map((a) => {
        const i = ACHIEVEMENTS.indexOf(a), rec = load().got[a.id];
        const wip = (a.group === 'win' || a.group === 'hcwin') && !RELEASED_PATHS.includes(a.path);
        idx++;
        const road = a.id === CROWN && !rec ? crownProgress() : '';
        return `<div class="ach ${rec ? 'got' : 'miss'} ${a.hc ? 'hc' : ''} ${i === view.i ? 'sel' : ''}" data-i="${i}">${icon(a)}<div><b>${esc(a.name)}</b>
          <small>${esc(a.desc)}${wip ? ' <span class="wipNote">Work in progress: this path is not released yet.</span>' : ''}</small>${road ? `<small class="road">${road}</small>` : ''}
          <small class="when">${rec ? `Earned ${fmtDate(rec.t)}${rec.hero ? ` · ${esc(rec.hero)}` : ''}` : 'Not yet'}</small></div></div>`;
      }).join('')}</div></div>`;
  }).join('');
  const sel = $('achList').querySelector('.ach.sel');
  if (sel && scroll) sel.scrollIntoView({ block: 'center' });
  else sel?.scrollIntoView({ block: 'nearest' });
}
// grid navigation: left/right step, up/down jump a row (the column count is read from the layout)
function cols() {
  const tiles = [...$('achList').querySelectorAll('.ach')];
  const sel = tiles[view.i]; if (!sel) return 1;
  const row = tiles.filter((t) => t.parentElement === sel.parentElement && t.offsetTop === tiles.find((x) => x.parentElement === sel.parentElement).offsetTop);
  return Math.max(1, row.length);
}
export function handleAchInput() {
  const n = ACHIEVEMENTS.length;
  let i = view.i;
  if (In.nav.left) i = Math.max(0, i - 1);
  if (In.nav.right) i = Math.min(n - 1, i + 1);
  if (In.nav.up) i = Math.max(0, i - cols());
  if (In.nav.down) i = Math.min(n - 1, i + cols());
  if (i !== view.i) { view.i = i; renderAch(); sfx('menu'); }
  if (In.pressed.back || In.pressed.pause) closeAch();
}

// test and debug hook
if (typeof window !== 'undefined') {
  window.__ach = {
    list: () => ACHIEVEMENTS.map((a) => ({ id: a.id, got: hasAch(a.id) })),
    got: () => Object.keys(load().got),
    grant: (id) => grant(id, whoNow()),
    reset: () => { store = { v: 1, got: {} }; persist(); },
    live: achLive,
  };
}
