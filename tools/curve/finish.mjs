#!/usr/bin/env node
// Turns fit.json into curve.json (raw fit + the shipped values, HARDER on life and damage), then measures every depth
// 1-8 with what ships (D1-3 approved, D4-8 the shipped curve) and writes check.json + a table.
// node tools/curve/finish.mjs [--seeds 40] [--harder 1.05] [--no-check]
// With check-first.json (an earlier check run) present, named elite life is calibrated on both seed sets.
import { readFile, writeFile } from 'node:fs/promises';
import { makePool, summarize } from './pool.mjs';
import { DEPTH_TUNE } from '../../js/trialmul.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? +process.argv[i + 1] : d; };
const SEEDS = arg('seeds', 40), HARDER = arg('harder', 1.05);
const first = await readFile(new URL('./check-first.json', import.meta.url)).then((b) => JSON.parse(b), () => null);
const here = (f) => new URL(`./${f}`, import.meta.url);
const fit = JSON.parse(await readFile(here('fit.json')));
const BIOME = { 4: 'cellar', 5: 'hell', 6: 'hell', 7: 'heaven', 8: 'heaven' };
const r2 = (v) => Math.round(v * 100) / 100;
const curve = { harder: HARDER, eliteCalibrated: !!first, anchors: fit.anchors, depths: {} };
for (const [d, f] of Object.entries(fit.depths)) {
  const m = Object.fromEntries(Object.entries(f.m).map(([k, v]) => [k, r2(v)]));
  // elite life: calibrated on 80 fights (the fit's 40 seeds and a first check run's 40 fresh ones, check-first.json):
  // named elites vary a lot with their affix rolls, so one seed set alone was off by up to 20 %
  let ek = HARDER;
  if (first) { const tf = f.elite.time * HARDER, tc = first[d].elite.time; ek = HARDER * (HARDER * fit.anchors.T_ELITE) / ((tf + tc) / 2); }
  const ship = { ...m, nd: r2(m.nd * HARDER), nh: r2(m.nh * HARDER), ed: r2(m.ed * HARDER), eh: r2(m.eh * ek), uh: r2((m.eh * m.uh * HARDER) / r2(m.eh * ek)) }; // Uber Elites keep the plain 5 % margin
  curve.depths[d] = { m, ship, note: `${BIOME[d]}: trash ${f.target.perKill.toFixed(2)} s/kill, elite ~${f.target.elite.toFixed(0)} s, Uber ~${f.target.uber.toFixed(0)} s (bot)` };
}
await writeFile(here('curve.json'), JSON.stringify(curve, null, 1));
console.log(JSON.stringify(curve.depths, null, 1));
if (process.argv.includes('--no-check')) process.exit(0);

const pool = await makePool(4);
const seeds = Array.from({ length: SEEDS }, (_, i) => (first ? 9000 : 5000) + i); // fresh seeds again after calibrating
const out = {};
for (let d = 1; d <= 8; d++) {
  const m = DEPTH_TUNE[0][d] && d <= 3 ? DEPTH_TUNE[0][d] : curve.depths[d].ship;
  out[d] = { m };
  for (const kind of ['trash', 'elite', 'uber']) out[d][kind] = summarize(await pool.measure({ d, m, kind, gems: null }, seeds));
  const o = out[d];
  console.log(`d${d} trash ${o.trash.perKill}s/kill ${o.trash.time}s hall (${o.trash.foes} foes) hit ${(o.trash.takenPct * 100).toFixed(0)}% | elite ${o.elite.time}s hit ${(o.elite.takenPct * 100).toFixed(0)}% | uber ${o.uber.time}s won ${o.uber.won}/${o.uber.n}`);
}
await writeFile(here('check.json'), JSON.stringify(out, null, 1));
await pool.close();
