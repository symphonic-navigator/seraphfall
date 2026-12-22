#!/usr/bin/env node
// Fits life and damage of the Unique bosses (ADR 0088) with the average bot: life until the fight lasts `--time`
// seconds, damage until the hero's life drops to `--low` in the median fight, never past `--hit` of its life in one
// hit. Prints the multipliers for `hp` and `dmg` in js/uniques.js.
//   node tools/curve/uniques-fit.mjs [--seeds 12] [--iters 4] [--only a,b] [--tier 0] [--time 55] [--low 0.4] [--hit 0.38]
import { makePool, summarize } from './pool.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const N = +arg('seeds', 12), ITERS = +arg('iters', 4), tier = +arg('tier', 0), TIME = +arg('time', 55), LOW = +arg('low', 0.4), HIT = +arg('hit', 0.38);
const only = arg('only', '').split(',').filter(Boolean), clamp = (v, a, b) => Math.min(b, Math.max(a, v)), med = (v) => v.sort((a, b) => a - b)[v.length >> 1];
const pool = await makePool(4);
const list = Object.entries(await pool.eval(() => window.__lab.catalogue().uniques)).filter(([id]) => !only.length || only.includes(id));
await Promise.all(list.map(async ([id, u]) => {
  const m = { hp: +arg('hp', 1), dmg: +arg('dmg', 1) };
  for (let i = 0; i < ITERS; i++) {
    const rs = await pool.measure({ d: u.depth, id, kind: 'unique', m, tier, maxTime: 150 }, Array.from({ length: N }, (_, k) => 1000 * (i + 1) + k), 3), s = summarize(rs);
    const low = med(rs.map((r) => (r.outcome === 'death' ? 0 : r.low))), top = med(rs.map((r) => r.top)), t = s.timeMed || med(rs.map((r) => r.time)) * 1.5;
    console.log(`${id.padEnd(9)} #${i} hp x${m.hp.toFixed(2)} dmg x${m.dmg.toFixed(2)}: won ${s.won}/${s.n} timeout ${s.timeouts}, ${t.toFixed(0)}s, lowest ${(low * 100).toFixed(0)}%, hardest hit ${(top * 100).toFixed(0)}%`);
    m.hp *= clamp((TIME / t) ** 0.9, 0.4, 5);
    m.dmg *= Math.min(clamp((1 - LOW) / Math.max(0.05, 1 - low), 0.75, 2), top ? HIT / top : 2);
  }
  console.log(`=> ${id}: hp x${m.hp.toFixed(2)}, dmg x${m.dmg.toFixed(2)}`);
}));
await pool.close();
