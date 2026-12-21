#!/usr/bin/env node
// Regression: smart loot (ADR 0078). Own-class weapon kinds and ring/amulet schools are SMART_LOOT times as
// likely as other classes'; gems and armor stay class-neutral (Chris: gems are not part of smart loot).
//   node --import ./tools/balance/register.mjs tools/regress/smart-loot.mjs   (from the repo root, no browser)
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const d = await import(pathToFileURL(path.join(root, 'js/data.js')).href);
const N = 200000, tol = 0.01;
let fail = 0;
const check = (label, got, want) => {
  const ok = Math.abs(got - want) <= tol;
  if (!ok) fail++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}: ${(got * 100).toFixed(1)} % (want ${(want * 100).toFixed(1)} %)`);
};
for (const p of ['sword', 'bow', 'magic']) {
  const mine = [...d.SLOT_KINDS.main[p], ...d.SLOT_KINDS.off[p]];
  let w = 0, wo = 0, j = 0, jo = 0, gems = 0, armor = 0;
  for (let i = 0; i < N; i++) {
    const it = d.rollLoot(10, p);
    if (d.WEAPONS[it.kind]) { w++; if (mine.includes(it.kind)) wo++; }
    else if (it.school) { j++; if (it.school === p) jo++; }
    else if (it.kind === 'gem') gems++;
    else if (it.kind === 'armor') armor++;
  }
  const odds = d.smartLootOdds(p);
  check(`${p} own weapons`, wo / w, odds.weapon);
  check(`${p} own-school jewelry`, jo / j, odds.jewel);
  check(`${p} gem share (unweighted)`, gems / N, 0.40);
  check(`${p} armor share (unweighted)`, armor / N, 0.13);
}
// the Hunter keeps the odds it had before smart loot became a knob
check('Hunter weapons as before', d.smartLootOdds('bow').weapon, 0.7 + 0.3 * 3 / 8);
check('Hunter jewelry as before', d.smartLootOdds('bow').jewel, 0.55 + 0.45 / 3);
if (fail) { console.error(`${fail} check(s) failed`); process.exit(1); }
console.log('smart loot ok');
