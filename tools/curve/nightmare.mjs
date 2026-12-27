// Nightmare depths (tier 1): the reference hero per depth, the multipliers that keep the fights of Normal depth 8, and
// Balancing Lab bot fights to check them. ADR 0131.
//   node tools/curve/nightmare.mjs sheets
//   node tools/curve/nightmare.mjs fit
//   node tools/curve/nightmare.mjs check [seeds] [depths, e.g. 1,4,8] [kinds: trash,elite,uber, or uber-shade for one type]
import { makePool, summarize } from './pool.mjs';
import { DEPTH_TUNE } from '../../js/trialmul.js';

// Average gear on arrival (no legendary gem, average rolls), from gemset_nm.py and the drops of the balance simulator
const COL = { main: ['sapphire'], off: ['emerald', 'emerald'], armor: ['ruby', 'topaz', 'ruby'], ring1: ['amethyst'], ring2: ['amethyst'], amulet: ['amethyst'] };
const ORDER = [['main', 0], ['armor', 0], ['off', 0], ['ring1', 0], ['off', 1], ['amulet', 0], ['armor', 2], ['ring2', 0], ['armor', 1]];
export const HEROES = [null, ...[[4, 8, 0], [4, 9, 0], [4, 10, 1], [5, 11, 4], [5, 12, 6], [5, 13, 8], [6, 14, 9], [6, 15, 9]].map(([lvl, il, v]) => ({ lvl, il, v }))];
export function heroSet(base, { lvl, il, v, low = 4 }) {
  const ch = JSON.parse(JSON.stringify(base)); ch.lvl = lvl; ch.picks = { might: lvl - 1 };
  for (const [k, cs] of Object.entries(COL)) Object.assign(ch.gear[k], { il, roll: 1, gems: cs.map((c, i) => ({ c, t: ORDER.findIndex((o) => o[0] === k && o[1] === i) < v ? 5 : low })) });
  return ch;
}
// Rambo: seconds (hits) per trash kill against Normal depth 8, falling a little with every depth; elites stay level
export const RAMBO = [null, 1.00, 0.99, 0.96, 0.90, 0.94, 0.88, 0.92, 0.92];
// Named elites carry one affix on depths 1-2 and two on 3-6 (three on 7-8, like the anchor): more life makes up for it
const ELITE = [null, 1.45, 1.35, 1.2, 1.2, 1.2, 1.2, 1, 1], UBER = [null, 1.35, 1.25, 1.08, 1.04, 0.98, 0.98, 0.95, 0.92];
export const PACK = [null, 1.60, 1.50, 1.45, 1.45, 1.45, 1.45, 1.45, 1.50];
const DIFF = { hp: 2.3, dmg: 1.6 }, threat = (L) => (L === 1 ? 2.25 : L + 2);
const hpMul = (L) => 1 + 0.38 * (threat(L) - 1), dmgMul = (L) => 1 + 0.30 * (threat(L) - 1);
const r2 = (v) => Math.round(v * 100) / 100;

const pool = await makePool(4), cmd = process.argv[2];
const base = await pool.eval(() => window.__trial.defaultSet('bow', 8, 1)), plan8 = await pool.eval(() => window.__trial.plannedSet(8));
const sheet = (ch, tier) => pool.eval(([c, t]) => window.__curve.sheetOn(c, t), [ch, tier]);
const heroes = HEROES.map((h) => h && heroSet(base, h));
// the Depth Trials offer the same heroes as "Planned hero" (js/trial.js)
if (cmd === 'sheets') for (let d = 1; d <= 8; d++) { const g = await pool.eval((x) => window.__trial.plannedSet(x, 1), d); console.log(`planned set ${d} is the reference hero:`, JSON.stringify([g.lvl, g.gear]) === JSON.stringify([heroes[d].lvl, heroes[d].gear])); }
const A = await sheet(plan8, 0), S = [null];
for (let d = 1; d <= 8; d++) S.push(await sheet(heroes[d], 1));
const a8 = DEPTH_TUNE[0][8];
export const fit = (d) => {
  const life = (S[d].dps / A.dps) * hpMul(8) / (hpMul(d) * DIFF.hp), dmg = (S[d].ehp / A.ehp) * dmgMul(8) / (dmgMul(d) * DIFF.dmg);
  return { ...a8, nd: r2(a8.nd * dmg), nh: r2(a8.nh * life * RAMBO[d]), ed: r2(a8.ed * dmg), eh: r2(a8.eh * life * ELITE[d]), uh: r2(a8.uh * UBER[d] / ELITE[d]), pk: PACK[d], us: 0.5 };
};
if (cmd === 'archon') {
  const t = (c, tier) => pool.eval(([a, b]) => window.__curve.sheetOn(a, b, 'tough'), [c, tier]), n = await t(plan8, 0), m = await t(heroes[8], 1);
  console.log('against a boss: dps', n.dps.toFixed(0), '->', m.dps.toFixed(0), 'x', r2(m.dps / n.dps), ' ehp x', r2(S[8].ehp / A.ehp));
}
if (cmd === 'sheets' || cmd === 'fit') {
  const row = (n, s) => console.log(n.padEnd(12), `dps ${s.dps.toFixed(0)}`.padEnd(10), `ehp ${s.ehp.toFixed(0)}`.padEnd(10), `life ${s.life}`, `dr ${s.dr.toFixed(2)}`);
  row('Normal 8', A);
  for (let d = 1; d <= 8; d++) { row(`Nightmare ${d}`, S[d]); if (cmd === 'fit') console.log('   ', JSON.stringify(fit(d))); }
}
// A hero who starts on Nightmare by accident: fresh, with the first bow that drops there, with its first gems
if (cmd === 'fresh') {
  const fresh = await pool.eval(() => ({ ...window.__lab.defaultCharacter('bow'), lvl: 1 }));
  const bow = JSON.parse(JSON.stringify(fresh)); bow.gear.main = { kind: 'bow', il: 9, roll: 1, gems: [] };
  const gems = JSON.parse(JSON.stringify(fresh)); gems.gear.main.gems = [{ c: 'sapphire', t: 3 }];
  const all = JSON.parse(JSON.stringify(gems)); all.gear.off.gems = [{ c: 'topaz', t: 3 }, { c: 'topaz', t: 3 }]; if (all.gear.armor) all.gear.armor.gems = ['ruby', 'ruby', 'ruby'].map((c) => ({ c, t: 3 }));
  const full = JSON.parse(JSON.stringify(base)); full.lvl = 1; full.picks = {}; for (const k of Object.keys(full.gear)) if (full.gear[k]) Object.assign(full.gear[k], { il: 9, roll: 1, gems: [] });
  const n = +(process.argv[3] || 12);
  for (const [name, ch] of [['fresh', fresh], ['+ III in bow', gems], ['+ III everywhere', all], ['+ il 9 bow', bow], ['il 9 everywhere', full]]) {
    const x = await sheet(ch, 1), s = summarize(await pool.measure({ d: 1, m: { ...fit(1), pk: PACK[1] * 1.2 }, character: ch, sitTier: 1, kind: 'trash', maxTime: 90 }, Array.from({ length: n }, (_, i) => 9000 + i), 3));
    console.log(name.padEnd(18), `dps ${x.dps.toFixed(0)} ehp ${x.ehp.toFixed(0)}`, `halls won ${s.won}/${s.n}, died ${s.died}, s/kill ${s.perKill}`);
  }
}
// Chris' hero as it left Normal (a character file) on some depths: chris <file> <depths>
if (cmd === 'hero') {
  const { readFile } = await import('node:fs/promises'), ch = JSON.parse(await readFile(process.argv[3])), n = 12;
  for (const [t, d] of [[0, 8], ...process.argv[4].split(',').map((x) => [1, +x])]) {
    const x = await sheet(ch, t), out = [];
    for (const kind of ['trash', 'elite', 'uber']) { const s = summarize(await pool.measure({ d, m: t ? { ...fit(d), pk: PACK[d] * 1.2 } : a8, character: ch, sitTier: t, kind }, Array.from({ length: n }, (_, i) => 9000 + i), 3)); out.push(`${kind} ${kind === 'trash' ? s.perKill : s.time} won ${s.won}/${s.n} taken ${s.takenPct}`); }
    console.log(t ? `Nightmare ${d}` : 'Normal 8', `dps ${x.dps.toFixed(0)} ehp ${x.ehp.toFixed(0)}`, out.join(' | '));
  }
}
// The Unique bosses of Nightmare with the reference hero: uniques <seeds>
if (cmd === 'uniques') {
  const ids = await pool.eval(async () => { const { UNIQUES } = await import('/js/uniques.js'); return Object.entries(UNIQUES).map(([id, u]) => [id, u.depth]); });
  const n = +(process.argv[3] || 6), skill = process.argv[4] || 'average';
  await Promise.all(ids.map(async ([id, d]) => { const s = summarize(await pool.measure({ d, id, kind: 'unique', character: heroes[d], tier: 1, skill }, Array.from({ length: n }, (_, i) => 9000 + i), 2)); console.log(`${d} ${id}`.padEnd(14), `${s.time} s won ${s.won}/${s.n} taken ${s.takenPct}`); }));
}
if (cmd === 'check') {
  const n = +(process.argv[3] || 12), ds = (process.argv[4] || '1,2,3,4,5,6,7,8').split(',').map(Number), kinds = (process.argv[5] || 'trash,elite,uber').split(',');
  const show = async (name, job) => {
    const out = [];
    for (const kind of kinds) { const s = summarize(await pool.measure({ ...job, kind }, Array.from({ length: n }, (_, i) => 9000 + i), 3)); out.push(`${kind} ${kind === 'trash' ? s.perKill : s.time} won ${s.won}/${s.n} taken ${s.takenPct}${kind === 'trash' ? ` foes ${s.foes}` : ''}`); }
    console.log(name.padEnd(12), out.join(' | '));
  };
  const jobs = [() => show('Normal 8', { d: 8, m: a8, character: plan8 }), ...ds.map((d) => () => show(`Nightmare ${d}`, { d, m: { ...fit(d), pk: PACK[d] * 1.2 }, character: heroes[d], sitTier: 1 }))];
  await Promise.all(jobs.map((f) => f()));
}
console.log('page errors', pool.errors().length);
await pool.close();
