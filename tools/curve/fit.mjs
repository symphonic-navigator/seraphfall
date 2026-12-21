#!/usr/bin/env node
// Fit the depth 4-8 trial defaults to the curve (ADR 0067).
//
//   damage  (nd, ed): analytic. Hits-to-die stays where Chris approved depth 3: the hero's effective life
//           (gear sheet, 80 % gem set) over the foes' damage (enemyDmgMul x nd). Elites the same with ed.
//   life    (nh, eh, uh): measured. The Lab bot (average) fights each depth's hall pack, a named elite and an
//           Uber Elite over N seeds; the life multiplier is scaled until the fight time hits the target:
//             trash  seconds per kill fall by `decay` per depth from depth 3 (the Rambo curve)
//             elite  the depth 1-3 mean time for a named elite, the same for an Uber Elite
//   pack    (pk): set by hand in PACK below.
//
// node tools/curve/fit.mjs [--seeds 40] [--iters 4] [--decay 0.87] [--from 4] [--to 8]
import { readFile, writeFile } from 'node:fs/promises';
import { makePool, summarize } from './pool.mjs';
import { DEPTH_TUNE } from '../../js/trialmul.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? +process.argv[i + 1] : d; };
const SEEDS = arg('seeds', 40), ITERS = arg('iters', 4), DECAY = arg('decay', 0.87), FROM = arg('from', 4), TO = arg('to', 8);
const here = (f) => new URL(`./${f}`, import.meta.url);
const gs = JSON.parse(await readFile(here('gemset-0.8.json'))).depths;
const gemsFor = (d) => Object.fromEntries(Object.entries(gs[d]).map(([g, s]) => [g, s.map((x) => x.median)]));
const sheets = JSON.parse(await readFile(here('sheets.json')));
const base = JSON.parse(await readFile(here('baseline.json')));
const seeds = Array.from({ length: SEEDS }, (_, i) => 1000 + i);

// the anchors from the approved depths 1-3
const hits = (d, mul) => sheets[d].ehp / (sheets[d].dmgMul * mul);
const H_TRASH = hits(3, DEPTH_TUNE[0][3].nd);
const H_ELITE = [1, 2, 3].reduce((s, d) => s + hits(d, DEPTH_TUNE[0][d].ed), 0) / 3;
const mean3 = (k) => [1, 2, 3].reduce((s, d) => s + base[d][k].time, 0) / 3;
const T_ELITE = mean3('elite'), T_UBER = mean3('uber');
const P3 = base[3].trash.perKill;
const PACK = { 4: 1.3, 5: 1.35, 6: 1.4, 7: 1.45, 8: 1.5 };
const r2 = (v) => Math.round(v * 100) / 100;
console.log({ H_TRASH: r2(H_TRASH), H_ELITE: r2(H_ELITE), T_ELITE: r2(T_ELITE), T_UBER: r2(T_UBER), P3, DECAY });

const pool = await makePool(4);
const out = { anchors: { H_TRASH, H_ELITE, T_ELITE, T_UBER, P3, DECAY, SEEDS }, depths: {} };
// scale one life knob until metric(summary) == target; time is close to proportional to life
async function fit(d, m, kind, knob, metric, target) {
  let best = null;
  for (let i = 0; i < ITERS; i++) {
    const s = summarize(await pool.measure({ d, m, kind, gems: null }, seeds));
    const v = metric(s);
    best = { [knob]: m[knob], ...s, metric: v };
    console.log(`  d${d} ${kind} ${knob}=${m[knob].toFixed(3)} -> ${v.toFixed(3)} (target ${target.toFixed(3)}) won ${s.won}/${s.n}`);
    if (Math.abs(v / target - 1) < 0.03) break;
    const k = Math.min(2.5, Math.max(0.4, target / Math.max(0.01, v)));
    m[knob] = r2(m[knob] * k ** 1.2);
  }
  return best;
}
for (let d = FROM; d <= TO; d++) {
  const m = {
    nd: r2(sheets[d].ehp / (sheets[d].dmgMul * H_TRASH)), ed: r2(sheets[d].ehp / (sheets[d].dmgMul * H_ELITE)), ud: 1,
    nh: 1, eh: 1, uh: 1, pk: PACK[d],
  };
  // starting guesses: the measured raw speed-up at multiplier 1
  const pTarget = P3 * DECAY ** (d - 3);
  m.nh = r2(Math.max(1, pTarget / base[d].trash.perKill));
  m.eh = r2(Math.max(1, T_ELITE / base[d].elite.time));
  const tr = await fit(d, m, 'trash', 'nh', (s) => s.perKill, pTarget);
  const el = await fit(d, m, 'elite', 'eh', (s) => s.time, T_ELITE);
  m.uh = r2(Math.max(0.5, (T_UBER / base[d].uber.time) / m.eh));
  const ub = await fit(d, m, 'uber', 'uh', (s) => s.time, T_UBER);
  out.depths[d] = { m: { ...m }, trash: tr, elite: el, uber: ub, target: { perKill: pTarget, elite: T_ELITE, uber: T_UBER } };
  console.log(d, JSON.stringify(m));
  await writeFile(here('fit.json'), JSON.stringify(out, null, 1));
}
console.log(pool.errors());
await pool.close();
