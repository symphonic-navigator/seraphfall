// What to load when (ADR 0146). Before the title only the place the player goes next: where the newest hero stands, or
// depth 1 with the heroes to pick from. From then on always one step ahead: the town, then the next depth. Whoever is
// faster than the line sees a loading bar (whenReady), never a depth of plain stand-in shapes.
//   ready(list)               is all of it built?
//   whenReady(list, fn, why)  runs fn right away when it is, else after the bar
//   boot(list, fn)            the same before the title, with the bar in #loading and window.__load for the intro
//   ahead(...lists)           fetches in this order in the background; builds the models only while nobody fights
// ?load=need | all: `all` waits for every prop before the title, as before. Test runs do so by themselves, because the
// console hooks jump to any depth without asking; ?load=need shows them what a player gets.
import { G } from './state.js';
import { biomeFor, MAX_LEVEL, HEROES, HERO_ORDER, RELEASED_PATHS } from './data.js';
import { MODEL_NAMES, GEAR_NAMES, loadModel, loadAssets } from './assets.js';
import { RIGS, RIGGED_SKINS, loadRig } from './rigged.js';
import { HERO_RIGS, loadHero } from './heroes.js';
import { PETS, loadCompanion } from './companion.js';
import { loadArchonPart } from './archon.js';
import { modelBytes, shareOf, NEWS } from './modelfile.js';

export const PACKS = {
  atOnce: 4,    // files on the line at the same time in the background, so that music and pictures get through
  stall: 20,    // s without a single byte before the game goes on with stand-ins
  showAfter: 250, // ms before the bar shows up: a short wait stays unseen
};
const ask = new URLSearchParams(typeof location === 'undefined' ? '' : location.search).get('load');
export const LOAD_ALL = ask ? ask === 'all' : !!globalThis.navigator?.webdriver;

// ---------------------------------------------------------------- the lists
const COMMON = [...GEAR_NAMES, 'armor', 'ring', 'amulet', 'gem', 'key', 'potion_hp', 'potion_mana', 'prop_gate', 'prop_crown', 'prop_trap', 'prop_hand'];
const LOOK = {
  forest: ['chest_cellar', 'prop_mushrooms', 'torch_cellar'],
  cellar: ['chest_cellar', 'torch_cellar', 'pillar_cellar', 'prop_amphora', 'prop_urn', 'prop_candelabra', 'prop_sacks', 'prop_statue'],
  hell: ['chest_hell', 'brazier_hell', 'pillar_hell', 'prop_amphora', 'prop_urn', 'prop_candelabra', 'prop_sacks', 'prop_statue'],
  heaven: ['chest_heaven', 'brazier_heaven', 'pillar_fluted', 'pillar_mended', 'pillar_twisted', 'pillar_weeping'],
};
const TOWN = [...MODEL_NAMES.filter((n) => n.startsWith('town_')), 'npc_priest', 'npc_wisewoman', 'npc_gambler'];
const ARCHON = ['archon', 'seraphfall', 'archon_wings', 'archon_mask'];
export const townPack = () => TOWN;
/** Everything depth L shows on a difficulty: its biome's props and foes, and on a transition depth the next biome's foes. */
export function depthPack(L, tier = 0) {
  const b = biomeFor(L), foes = [b.id, ...(b.bleed ? [b.bleed] : [])].flatMap((id) => Object.values(RIGGED_SKINS[id]));
  return [...new Set([...COMMON, ...LOOK[b.id], ...['boost', 'heal'].map((k) => `shrine_${b.id}_${k}`), `waypoint_${b.id}`, ...foes,
    ...(tier === 1 ? ['prop_statue'] : tier === 2 ? ['prop_penitent'] : []), ...(L >= MAX_LEVEL ? ARCHON : [])])];
}
const heroFor = (path, hero) => (HEROES[hero]?.path === path ? hero : null);
/** The hero himself, and his pet. */
export const heroPack = (path, hero) => [...(heroFor(path, hero) ? [HERO_RIGS[hero].file] : []), ...(PETS[path] ? [PETS[path].file] : [])];
/** What a saved run needs to go on (save.js loadSave). */
export const savePack = (s) => (s ? [...heroPack(s.player?.path, s.player?.hero), ...depthPack(s.level || 1, s.tier || 0), ...(s.inTown ? TOWN : [])] : []);
/** The heroes a player can pick. */
export const castPack = () => HERO_ORDER.filter((h) => RELEASED_PATHS.includes(HEROES[h].path)).flatMap((h) => heroPack(HEROES[h].path, h));
/** Every model but what a single Unique boss brings (uniques.js fetches those with the depth). */
export const everything = () => [...new Set([...MODEL_NAMES, ...Object.keys(RIGS).filter((n) => !RIGS[n].lazy), ...ARCHON, ...HERO_ORDER.flatMap((h) => heroPack(HEROES[h].path, h))])];

// ---------------------------------------------------------------- loading
const built = new Set(), making = new Map();
const HERO_OF = new Map(Object.entries(HERO_RIGS).map(([id, c]) => [c.file, id])), PET_OF = new Map(Object.entries(PETS).map(([p, c]) => [c.file, p]));
const make = (n) => (RIGS[n] ? loadRig(n) : HERO_OF.has(n) ? loadHero(HERO_OF.get(n)) : PET_OF.has(n) ? loadCompanion(PET_OF.get(n))
  : n.startsWith('archon_') ? loadArchonPart(n.slice(7)) : loadModel(n));
// a model that could not be loaded counts as built: its stand-in takes over, nobody waits for ever
function build(n) {
  if (!making.has(n)) making.set(n, make(n).then(() => { built.add(n); NEWS.t = performance.now(); }));
  return making.get(n);
}
const isBuilt = (n) => built.has(n), breathe = () => new Promise((r) => setTimeout(r, 0));
export const ready = (list) => LOAD_ALL || list.every(isBuilt);
export const share = (list) => shareOf(list, isBuilt);

/** Builds a list now; the pauses let the bar move. */
async function buildAll(list) {
  const jobs = [];
  for (const n of list) if (!built.has(n)) { jobs.push(build(n)); await breathe(); }
  await Promise.all(jobs);
}

// Turning a file into a model takes the browser up to a tenth of a second: never while the hero walks or fights
const CALM = { title: 1, slots: 1, ach: 1, class: 1, pause: 1, settings: 1, dead: 1, win: 1, codex: 1, trial: 1 };
const calm = async () => { while (waiting || !CALM[G.mode]) await new Promise((r) => setTimeout(r, 500)); };
let turn = 0, waiting = null; // waiting: somebody looks at the bar
/** Fetches these lists one after the other in the background. A newer call takes over from an older one. */
export async function ahead(...lists) {
  if (LOAD_ALL) return;
  const mine = ++turn, names = [...new Set(lists.flat())].filter((n) => !built.has(n) && !making.has(n));
  let i = 0;
  const line = async () => {
    while (i < names.length && mine === turn) { if (waiting) await new Promise((r) => setTimeout(r, 200)); else await modelBytes(names[i++]).catch(() => {}); } // the bar has the line to itself
  };
  const lines = Array.from({ length: PACKS.atOnce }, line);
  for (const n of names) {
    while (waiting) await new Promise((r) => setTimeout(r, 200));
    if (mine !== turn) break;
    await modelBytes(n).catch(() => {});
    await calm(); if (mine !== turn) break;
    await build(n); await breathe();
  }
  await Promise.all(lines);
}

/** Runs fn when the list is built: at once if it is, else behind the loading bar. The caller has set a mode in which nothing happens. */
export function whenReady(list, fn, why = 'Loading', el = screen()) {
  if (ready(list)) return fn();
  const mine = waiting = {}, t0 = performance.now(), bar = el.querySelector('i'), pct = el.querySelector('span'); let shown = 0;
  el.querySelector('b').textContent = why; NEWS.t = Math.max(NEWS.t, t0);
  const end = () => { if (waiting !== mine) return; waiting = null; clearInterval(tick); el.classList.remove('on'); fn(); };
  const draw = () => {
    shown = Math.max(shown, share(list)); // sizes are guesses until the server tells: the bar never runs backwards
    bar.style.transform = `scaleX(${shown.toFixed(3)})`; pct.textContent = `${Math.floor(shown * 100)} %`; if (el.id === 'loading') tell(shown, false);
    if (performance.now() - t0 > PACKS.showAfter) el.classList.add('on');
    if (performance.now() - NEWS.t > PACKS.stall * 1000) { console.warn('loading stalled, going on without:', list.filter((n) => !built.has(n))); end(); }
  };
  const tick = setInterval(draw, 60); draw();
  buildAll(list).then(end);
  return true;
}
function tell(share, ready) { const L = window.__load; if (!L) return; L.share = share; L.ready = ready; L.onchange?.(L); }
export function boot(list, fn) { whenReady(list, () => { tell(1, true); fn(); }, 'Now Loading', document.getElementById('loading')); }
function screen() {
  let el = document.getElementById('wait');
  if (!el) {
    el = document.createElement('div'); el.id = 'wait'; el.setAttribute('role', 'status');
    el.innerHTML = '<b></b><div class="bar"><i></i></div><span></span>'; document.body.appendChild(el);
  }
  return el;
}

/** Test runs: every prop and the forest's foes before the title, the rest behind (12 s at most). */
export function loadAll() {
  const forest = Object.values(RIGGED_SKINS.forest), first = Promise.all([loadAssets(), ...forest.map(build)]);
  const rest = Promise.all(everything().map(build));
  return { first: Promise.race([first, new Promise((r) => setTimeout(r, 12000))]), rest: Promise.race([rest, new Promise((r) => setTimeout(r, 20000))]) };
}
if (typeof window !== 'undefined') window.__packs = { ready, share, built, depthPack, townPack, castPack, heroPack, everything, waiting: () => !!waiting };
