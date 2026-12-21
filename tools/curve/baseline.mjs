// Baseline: every depth with its shipped tuning (DEPTH_TUNE; 1 where none), 80 % gem set, bot average.
import { readFile, writeFile } from 'node:fs/promises';
import { makePool, summarize } from './pool.mjs';
import { DEPTH_TUNE } from '../../js/trialmul.js';
const gs = JSON.parse(await readFile(new URL('./gemset-0.8.json', import.meta.url))).depths;
export const gemsFor = (d) => Object.fromEntries(Object.entries(gs[d]).map(([g, s]) => [g, s.map((x) => x.median)]));
const N = +(process.argv[2] || 30), seeds = Array.from({ length: N }, (_, i) => i + 1);
const pool = await makePool(4);
const out = {};
const t0 = Date.now();
for (let d = 1; d <= 8; d++) {
  const m = DEPTH_TUNE[0][d] || {};
  out[d] = { m, gems: null };
  for (const kind of ['trash', 'elite', 'uber']) out[d][kind] = summarize(await pool.measure({ d, m, kind, gems: null }, seeds));
  console.log(d, JSON.stringify(out[d]), ((Date.now() - t0) / 1000).toFixed(0) + 's');
}
await writeFile(new URL('./baseline.json', import.meta.url), JSON.stringify(out, null, 1));
console.log(pool.errors());
await pool.close();
