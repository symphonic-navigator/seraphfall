#!/usr/bin/env node
// Simulates the Unique bosses (ADR 0088): the Lab bot as the Hunter with the gear carried into that depth, alone with
// each boss in a room of the size of its lair. Target: 45-75 s, dangerous (life drops well below half) but winnable.
//
//   node tools/curve/uniques.mjs [--seeds 12] [--only sexton,tithe] [--tier 0] [--skill average] [--path bow] [--gear boss|good|start|planned] [--by] [--json out.json]
import { writeFile } from 'node:fs/promises';
import { makePool, summarize } from './pool.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const N = +arg('seeds', 12), tier = +arg('tier', 0), skill = arg('skill', 'average'), path = arg('path', 'bow');
const only = arg('only', '').split(',').filter(Boolean), by = process.argv.includes('--by'), gear = arg('gear', 'boss');
if (gear === 'good' && (tier || path !== 'bow')) throw new Error('--gear good: Normal, bow only');
const pool = await makePool(4);
const seeds = Array.from({ length: N }, (_, i) => 100 + i);
const list = Object.entries(await pool.eval(() => window.__lab.catalogue().uniques)).filter(([id]) => !only.length || only.includes(id));
const pct = (v) => `${Math.round(v * 100)}%`, out = {};
await Promise.all(list.map(async ([id, u]) => {
  // Normal: the reference set of the depth (bossSet), or its good set (--gear good, depth 2 only); --gear start: what the hero brought into the depth
  const character = gear === 'planned' ? await pool.eval(([d, t]) => window.__trial.plannedSet(d, t), [u.depth, tier]) : path === 'bow' && tier === 0 && ['boss', 'good'].includes(gear) ? await pool.eval(([d, k]) => window.__trial.bossSet('bow', d, k), [u.depth, gear === 'good' ? 'good' : 'ref']) : path === 'bow' ? null : await pool.eval(([p, d, t]) => window.__trial.defaultSet(p, d, t), [path, u.depth, tier]);
  if (gear === 'good' && !character) throw new Error(`no good set for depth ${u.depth}: narrow it with --only`);
  out[id] = await pool.measure({ d: u.depth, id, kind: 'unique', tier, skill, character, maxTime: 180 }, seeds, 3);
}));
const rows = {};
for (const [id, u] of list) {
  const rs = out[id], s = summarize(rs), low = rs.map((r) => r.low).sort((a, b) => a - b);
  rows[id] = { depth: u.depth, ...s, lowMed: +low[low.length >> 1].toFixed(2) };
  console.log(`D${u.depth} ${id.padEnd(9)} won ${s.won}/${s.n} died ${s.died} timeout ${s.timeouts} | ${s.time}s (median ${s.timeMed}) | taken ${pct(rs.reduce((a, r) => a + r.taken / r.maxHp, 0) / rs.length)} of life, hardest hit ${pct(Math.max(...rs.map((r) => r.top || 0)))}, lowest ${pct(rows[id].lowMed)}`);
  if (by) {
    const sum = {}; for (const r of rs) for (const [k, v] of Object.entries(r.by)) sum[k] = (sum[k] || 0) + v / r.maxHp / rs.length;
    console.log(`      ${Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${pct(v)}`).join(', ')}`);
  }
}
if (arg('json')) await writeFile(arg('json'), JSON.stringify(rows, null, 1));
const errs = pool.errors(); if (errs.length) console.log('page errors', errs.slice(0, 5));
await pool.close();
