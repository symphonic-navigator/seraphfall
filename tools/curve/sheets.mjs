import { readFile, writeFile } from 'node:fs/promises';
import { openGame } from './page.mjs';
const gs = JSON.parse(await readFile(new URL('./gemset-0.8.json', import.meta.url))).depths;
const gemsFor = (d) => Object.fromEntries(Object.entries(gs[d]).map(([g, s]) => [g, s.map((x) => x.median)]));
const g = await openGame();
await g.page.addScriptTag({ content: await readFile(new URL('./harness.js', import.meta.url), 'utf8') });
const out = {};
for (let d = 1; d <= 8; d++) out[d] = await g.page.evaluate(([d, gm]) => window.__curve.sheet(d, gm), [d, null]);
const thr = (L) => (L === 1 ? 2.25 : L + 2);
for (let d = 1; d <= 8; d++) { out[d].dmgMul = +(1 + 0.3 * (thr(d) - 1)).toFixed(3); out[d].hpMul = +(1 + 0.38 * (thr(d) - 1)).toFixed(3); }
console.table(out);
await writeFile(new URL('./sheets.json', import.meta.url), JSON.stringify(out, null, 1));
await g.close();
