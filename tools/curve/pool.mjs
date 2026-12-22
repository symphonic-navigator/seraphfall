// A pool of headless game pages with the curve harness loaded; spreads Lab batches over them.
import { readFile } from 'node:fs/promises';
import os from 'node:os';
import { openGame } from './page.mjs';

export async function makePool(n = Math.max(1, os.cpus().length)) {
  const harness = await readFile(new URL('./harness.js', import.meta.url), 'utf8');
  const games = await Promise.all(Array.from({ length: n }, () => openGame()));
  for (const g of games) await g.page.addScriptTag({ content: harness });
  const idle = [...games], waiting = [];
  const take = () => (idle.length ? Promise.resolve(idle.pop()) : new Promise((ok) => waiting.push(ok)));
  const give = (g) => (waiting.length ? waiting.shift()(g) : idle.push(g));
  async function batch(job) {
    const g = await take();
    try { return await g.page.evaluate((j) => window.__curve.batch(j), job); } finally { give(g); }
  }
  // one config over many seeds, split into chunks across the pages
  async function measure(job, seeds, chunk = 5) {
    const parts = [];
    for (let i = 0; i < seeds.length; i += chunk) parts.push(batch({ ...job, seeds: seeds.slice(i, i + chunk) }));
    return (await Promise.all(parts)).flat();
  }
  const evaluate = async (f, a) => { const g = await take(); try { return await g.page.evaluate(f, a); } finally { give(g); } };
  const errors = () => games.flatMap((g) => g.errors);
  return { batch, measure, eval: evaluate, errors, close: () => Promise.all(games.map((g) => g.close())) };
}

// summary of a list of fight results
export function summarize(rs) {
  const n = rs.length, won = rs.filter((r) => r.outcome === 'victory');
  const mean = (xs, f) => (xs.length ? xs.reduce((s, r) => s + f(r), 0) / xs.length : 0);
  const med = (xs, f) => { const v = xs.map(f).sort((a, b) => a - b); return v.length ? v[Math.floor(v.length / 2)] : 0; };
  return {
    n, won: won.length, died: rs.filter((r) => r.outcome === 'death').length, timeouts: rs.filter((r) => r.outcome === 'timeout').length,
    time: +mean(won, (r) => r.time).toFixed(2), timeMed: +med(won, (r) => r.time).toFixed(2),
    perKill: +mean(won, (r) => r.time / Math.max(1, r.kills)).toFixed(3),
    foes: +mean(rs, (r) => r.foes).toFixed(1),
    takenPct: +mean(rs, (r) => r.taken / r.maxHp).toFixed(3),
    hpLeftPct: +mean(won, (r) => r.hp / r.maxHp).toFixed(3),
  };
}
