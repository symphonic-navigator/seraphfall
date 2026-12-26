// The hardest blows of brutes on Normal (DEPTH_TUNE br / bm / bu / bc, ADR 0093): about half the life of a hero in the
// depth's normal gear at most, about 60 % with the fading Glass Cannon omen. Numbers only, no browser.
// Usage: node tools/regress/brute-blow.mjs
import { TM, runShip, trialDmgMul, trialHpMul } from '../../js/trialmul.js';

const CHARGE = 1.3, FOLLOW = 0.8, AVG = 13; // ELITES.opener.chargeDmg, ELITES.uber.combo.dmg, GLASS.avg
// life of a Hunter arriving at the depth, armor counted (1-5: Chris' run of 2026-12-24; 6-8: tier III gems, mostly IV on 8)
const EHP = { 1: 145, 2: 154, 3: 208, 4: 286, 5: 303, 6: 314, 7: 328, 8: 346 };
const mul = (L) => (L === 1 ? 1.375 : 1 + 0.3 * (L + 1)); // enemyDmgMul
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
const foe = (type, L, named, mighty, uber) => ({ type, named, uber, affixes: mighty ? ['mighty'] : [],
  dmg: (type === 'brute' ? 30 : 14) * (type === 'brute' && L === 1 ? 0.8 : 1) * mul(L) * (named ? 1.2 : 1) * (mighty ? 1.4 : 1) * (uber ? 1.1 : 1) });
const hit = (e, k = 1, what = 'Ground slam') => e.dmg * k * trialDmgMul(e, what);
const glass = (raw, L) => { const a = AVG * mul(L) * TM.ship.nd; return raw * (1 + 0.5 * (raw > a ? a / raw : 1)); }; // modifiers.js glassTaken
const plain = (e, k = 1) => { const s = TM.ship; TM.ship = { ...s, br: 1, bm: 1, bu: 1, bc: 1 }; const x = hit(e, k); TM.ship = s; return x; };

for (const L of [1, 2, 3, 4, 5, 6, 7, 8]) {
  TM.ship = runShip(0, L);
  const pc = (x) => `${Math.round(100 * x / EHP[L])} %`, worst = foe('brute', L, true, true, true);
  const rows = [['normal slam', foe('brute', L), 1], ['elite slam', foe('brute', L, true), 1], ['mighty elite slam', foe('brute', L, true, true), 1],
    ['mighty Uber slam', worst, 1], ['its follow-up', worst, FOLLOW, 'Follow-up'], ['its charge', worst, CHARGE, 'Opening charge']];
  console.log(`depth ${L}: ${rows.map(([n, e, k, w]) => `${n} ${pc(plain(e, k))} -> ${pc(hit(e, k, w))} (Glass Cannon ${pc(glass(hit(e, k, w), L))})`).join(', ')}`);
  ok(`depth ${L}: about half the life at most`, rows.every(([, e, k, w]) => hit(e, k, w) <= EHP[L] * 0.55));
  ok(`depth ${L}: far from a kill under Glass Cannon`, rows.every(([, e, k, w]) => glass(hit(e, k, w), L) <= EHP[L] * 0.68));
  ok(`depth ${L}: warriors are untouched`, [foe('warrior', L), foe('warrior', L, true, true, true)].every((e) => hit(e, CHARGE, 'Opening charge') === plain(e, CHARGE)));
  ok(`depth ${L}: under Glass Cannon a harder blow stays the harder one`, Array.from({ length: 400 }, (_, i) => glass(i + 1, L)).every((x, i, a) => !i || x > a[i - 1]));
  if (L <= 4) ok(`depth ${L}: hand-tuned, normal and plain elite brutes untouched`, hit(rows[0][1]) === plain(rows[0][1]) && hit(rows[1][1]) === plain(rows[1][1]));
}
const w = foe('warrior', 5, true, true, true), combo = (e, L) => { TM.ship = runShip(0, L); const on = ['Strike', 'Follow-up'].map((x) => trialDmgMul(e, x)); TM.ship = { ...TM.ship, wc: 1 }; return on.map((x, i) => x / trialDmgMul(e, ['Strike', 'Follow-up'][i])); };
const near = (a, k) => a.every((x) => Math.abs(x - k) < 1e-9);
ok('depth 5: a warrior Uber Elite\'s Strike and Follow-up lose 7 %', near(combo(w, 5), 0.93));
ok('depth 5: named and normal warriors and brutes keep theirs', [foe('warrior', 5), foe('warrior', 5, true, true), foe('brute', 5, true, true, true)].every((e) => near(combo(e, 5), 1)));
ok('the other depths keep the combo', [1, 2, 3, 4, 6, 7, 8].every((L) => near(combo(w, L), 1)));
const b = foe('brute', 5, true, true, true);
TM.ship = runShip(0, 5); const was = trialDmgMul(b); TM.ship = runShip(0, 5, { '0:5': { ed: 1.68 * 1.2 } });
ok('raising ed by hand still counts in full', Math.abs(trialDmgMul(b) / was - 1.2) < 1e-9);
TM.ship = runShip(2, 5); ok('Judgement is untouched', trialDmgMul(b, 'Opening charge') === 1);
for (const L of [6, 7, 8]) {
  const s = TM.ship = runShip(0, L), life = (type, named, uber) => trialHpMul(foe(type, L, named, false, uber)), k = L > 6 ? [0.85, 0.85 * 0.65, 0.75] : [1, 1, 1];
  const is = (a, b) => Math.abs(a - b) < 1e-9;
  ok(`depth ${L}: life of brutes x${k[0]}, named ones x${+k[1].toFixed(2)}, shades x${k[2]}, Uber Elites in full`, is(life('brute'), s.nh * k[0]) && is(life('brute', true), s.eh * k[1])
    && is(life('shade'), s.nh * k[2]) && is(life('shade', true), s.eh * k[2]) && is(life('brute', true, true), s.eh * s.uh) && is(life('warrior', true), s.eh));
}
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
