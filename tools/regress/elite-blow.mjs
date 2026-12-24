// The hardest single blow of an elite on Normal depths 1-8 (DEPTH_TUNE `top` on 2-4, `blow` on 5-8, ADR 0093): numbers only, no browser.
// Usage: node tools/regress/elite-blow.mjs
import { TM, runShip, trialDmgMul, blowTop, DEPTH_TUNE } from '../../js/trialmul.js';

const CHARGE = 1.3, FOLLOW = 0.8, GLASS = 1.5;             // ELITES.opener.chargeDmg, ELITES.uber.combo.dmg, GLASS.taken
const EHP = { 5: 303, 6: 314, 7: 328, 8: 342 };           // effective life of a Hunter with tier III gems (5: Chris, #1166)
const sheet = (base, L, mighty, uber) => base * (1 + 0.3 * (L + 1)) * 1.2 * (mighty ? 1.4 : 1) * (uber ? 1.1 : 1);
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };

for (const L of [5, 6, 7, 8]) {
  TM.ship = runShip(0, L);
  const brute = { dmg: sheet(30, L, true, true), named: true, uber: true };
  const raw = brute.dmg * trialDmgMul(brute), full = brute.dmg * TM.ship.ed, pc = (x) => `${Math.round(100 * x / EHP[L])} %`;
  console.log(`depth ${L}, mighty brute Uber Elite, share of full life, before -> now: follow-up ${pc(full * FOLLOW)} -> ${pc(raw * FOLLOW)}, slam ${pc(full)} -> ${pc(raw)}, charge ${pc(full * CHARGE)} -> ${pc(raw * CHARGE)}; Glass Cannon: ${[FOLLOW, 1, CHARGE].map((k) => `${pc(full * k * GLASS)} -> ${pc(raw * k * GLASS)}`).join(', ')}`);
  ok(`depth ${L}: a charge under Glass Cannon is survived from full life`, raw * CHARGE * GLASS < EHP[L]);
  const trash = { dmg: 30 * (1 + 0.3 * (L + 1)) };
  ok(`depth ${L}: a normal brute is untouched and survivable too`, trialDmgMul(trash) === TM.ship.nd && trash.dmg * TM.ship.nd * GLASS < EHP[L]);
}
TM.ship = runShip(0, 5);
const mightyWarrior = { dmg: sheet(14, 5, true, true), named: true, uber: true };
ok('depth 5: a mighty warrior Uber Elite is untouched', trialDmgMul(mightyWarrior) === DEPTH_TUNE[0][5].ed);
const brute = { dmg: 155.23, named: true, uber: true }, was = trialDmgMul(brute);
TM.ship = runShip(0, 5, { '0:5': { ed: 1.68 * 1.2 } });
ok('raising ed by hand still counts', Math.abs(trialDmgMul(brute) / was - 1.2) < 1e-9);
TM.ship = runShip(0, 3); ok('depths without the limit are untouched', trialDmgMul(brute) === DEPTH_TUNE[0][3].ed);

// depths 1-4: the hand-tuned feel stays, only the spikes are cut
const MUL = { 1: 1.375, 2: 1.9, 3: 2.2, 4: 2.5 }, ARRIVE = { 1: 145, 2: 154, 3: 208, 4: 286 }; // life after armor, Chris' run of 2026-12-24
for (const L of [1, 2, 3, 4]) {
  TM.ship = runShip(0, L);
  const at = (base, mighty, uber) => ({ dmg: base * MUL[L] * 1.2 * (mighty ? 1.4 : 1) * (uber ? 1.1 : 1), named: true, uber });
  const hit = (e, k) => e.dmg * trialDmgMul(e) * k, pc = (x) => `${Math.round(100 * x / ARRIVE[L])} %`;
  const worst = at(L === 1 ? 24 : 30, true, true); // depth 1 is all forest, whose brutes hit x0.8
  console.log(`depth ${L}, mighty brute Uber Elite, share of full life, before -> now: ${[['follow-up', FOLLOW], ['slam', 1], ['charge', CHARGE]].map(([n, k]) => `${n} ${pc(hit(worst, k))} -> ${pc(blowTop(worst, hit(worst, k)))}`).join(', ')}; Glass Cannon: ${[FOLLOW, 1, CHARGE].map((k) => `${pc(hit(worst, k * GLASS))} -> ${pc(blowTop(worst, hit(worst, k * GLASS)))}`).join(', ')}`);
  ok(`depth ${L}: no blow kills from full life`, blowTop(worst, hit(worst, CHARGE * GLASS)) < ARRIVE[L]);
  const w = at(14, true, true);
  const glass = L === 2 ? 1 : GLASS; // on depth 2 its charge under Glass Cannon is trimmed from 93 % to 90 %
  ok(`depth ${L}: a mighty warrior Uber Elite keeps its blows`, blowTop(w, hit(w, CHARGE * glass)) === hit(w, CHARGE * glass));
  if (L !== 2) ok(`depth ${L}: without Glass Cannon nothing changes`, blowTop(worst, hit(worst, CHARGE)) === hit(worst, CHARGE));
  ok(`depth ${L}: normal foes have no ceiling`, blowTop({ dmg: 1 }, 999) === 999);
}
TM.ship = null; ok('the Lab is untouched', trialDmgMul(brute) === 1);
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
