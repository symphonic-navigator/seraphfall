#!/usr/bin/env node
// Simulates Seraphfall, the Archon's second form (ADR 0122), with the Lab bot in the planned hero of depth 8, in a hall of
// the size of the sanctum.   node tools/curve/seraphfall.mjs [--seeds 12] [--skill average] [--tier 0]
import { openGame } from './page.mjs';
const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const game = await openGame(), n = +arg('seeds', 12), skill = arg('skill', 'average'), tier = +arg('tier', 0);
const rows = await game.page.evaluate(async ([n, skill, tier]) => {
  const L = await import('./js/lab.js'), E = await import('./js/entities.js'), { G } = await import('./js/state.js'), { CL } = await import('./js/combatlog.js'), out = [];
  const set = window.__trial.plannedSet(8, tier);
  window.__lab.open();
  for (let seed = 1; seed <= n; seed++) {
    L.startFight({ character: set, situation: { ...window.__lab.defaultSituation(), arena: { w: 24, h: 22, biome: 'heaven', pillars: [[7, 6], [16, 6], [7, 15], [16, 15]] }, depth: 8, tier, hero: { x: 12, z: 18 }, foes: [] }, seed, bot: { skill }, maxTime: 240 });
    const room = G.map.rooms[0], b = E.spawnBoss(room); b.skipForm = true; b.opened = true;
    const acts = []; let last = 0, hp0 = G.player.stats.maxHp, taken = {}, seen = 0; const byAct = {};
    const F = L.currentFight();
    while (!F.ended) {
      L.stepFight(); if (F.ended) break; E.updateBoss(1 / 60);
      const a = b.dead ? 9 : b.form === 2 ? (b.act || 1) : 0; if (a !== last) { acts.push([a, +F.t.toFixed(1)]); last = a; }
      for (; seen < CL.events.length; seen++) { const e = CL.events[seen]; if (e.k === 'hurt') byAct[last] = (byAct[last] || 0) + e.dmg; }
      if (b.dead && b.deathT > 0.5) break;
    }
    for (const e of (CL.events.length ? CL.events : F.events || [])) if (e.k === 'hurt') taken[e.what] = (taken[e.what] || 0) + e.dmg;
    out.push({ seed, won: b.dead, t: +F.t.toFixed(1), acts, life: b.maxHp, hp0, taken, byAct });
    if (!F.ended) L.abortFight();
  }
  return out;
}, [n, skill, tier]);
const sum = {}; let time = 0, tot = 0;
for (const r of rows) { const t = r.t - (r.acts.find((a) => a[0] === 1)?.[1] ?? 0), all = Object.values(r.taken).reduce((a, c) => a + c, 0); time += t; tot += all / r.hp0; for (const [k, v] of Object.entries(r.taken)) sum[k] = (sum[k] || 0) + v; console.log(`${r.seed} ${r.won ? 'won ' : 'died'} ${t.toFixed(1)} s, ${(100 * all / r.hp0 / t).toFixed(1)} % life/s, acts ${r.acts.map((a) => `${a[0] === 9 ? 'end' : a[0]}@${a[1]}`).join(' ')}`); }
console.log(`won ${rows.filter((r) => r.won).length}/${n}, life ${rows[0].life}, hero ${rows[0].hp0}, ${(time / n).toFixed(1)} s, ${(100 * tot / time).toFixed(1)} % life/s`, Object.entries(sum).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${Math.round(v / n)}`).join(', '));
console.log('% of life per second by act:', [1, 2, 3].map((a) => { let d = 0, t = 0; for (const r of rows) { const i = r.acts.findIndex((x) => x[0] === a); if (i < 0) continue; d += (r.byAct[a] || 0) / r.hp0; t += (r.acts[i + 1]?.[1] ?? r.t) - r.acts[i][1]; } return `${a}: ${(100 * d / (t || 1)).toFixed(1)} (${(t / n).toFixed(0)} s)`; }).join(', '));
console.log('errors', game.errors.slice(0, 3)); await game.close();
