// One simulation batch. Usage (from tools/balance):
//   node --import ./register.mjs sim.mjs --path sword --skill average --runs 300 --seed 1 [--route thorough|rush]
//        [--levels balanced|offense|defense] [--ascend] [--no-mods] --out out/sword-average.json
// --ascend plays Normal, then Nightmare, then Judgement with the same hero (gear and levels carried over),
// like "ascend with this hero" on the win screen.
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { seedMathRandom } from './rng.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const flag = (k) => args.includes(`--${k}`);
const cfg = {
  path: opt('path', 'sword'), skill: opt('skill', 'average'), runs: +opt('runs', 100), seed: +opt('seed', 1),
  route: opt('route', 'thorough'), loot: opt('loot', 'all'), levels: opt('levels', 'balanced'), ascend: flag('ascend'), mods: !flag('no-mods'), start: +opt('start', 1),
  out: opt('out', null),
};
seedMathRandom(cfg.seed);
// game modules read Math.random at call time, so they are imported after seeding
const { simulateRun, SKILLS } = await import('./engine.mjs');
const { G } = await import('../../js/state.js');
// --drops: foes barely hurt, so that every run reaches the last depth: what drops where, not who wins
if (flag('drops')) for (const d of (await import('../../js/data.js')).DIFFICULTIES) d.dmg *= 0.02;

const round = (v) => Math.round(v * 100) / 100;
function compact(r) {
  for (const d of Object.values(r.depth)) for (const k of Object.keys(d.ttk)) d.ttk[k] = d.ttk[k].map(round);
  return r;
}

const results = [];
const t0 = Date.now();
for (let i = 0; i < cfg.runs; i++) {
  const base = { path: cfg.path, skill: SKILLS[cfg.skill], skillName: cfg.skill, route: cfg.route, loot: cfg.loot, levels: cfg.levels, mods: cfg.mods, start: cfg.start };
  if (!cfg.ascend) { results.push(compact(simulateRun({ ...base, tier: 0 }))); continue; }
  G.player = null;
  const chain = [];
  for (let tier = 0; tier < (+opt("tiers", 3)); tier++) {
    const r = compact(simulateRun({ ...base, tier, keepPlayer: tier > 0 }));
    chain.push(r);
    if (!r.win) break;
  }
  results.push({ chain });
}
const out = { cfg, ms: Date.now() - t0, results };
if (cfg.out) { mkdirSync(dirname(cfg.out), { recursive: true }); writeFileSync(cfg.out, JSON.stringify(out)); }
console.log(`${cfg.path}/${cfg.skill}/${cfg.route}/${cfg.loot}${cfg.ascend ? '/ascend' : ''}: ${cfg.runs} runs in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
