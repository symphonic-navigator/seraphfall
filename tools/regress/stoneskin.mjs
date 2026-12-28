// Stoneskin's physical resistance per foe (ADR 0149): shades stop at 65 %, brutes get +20, the rest +40.   node tools/regress/stoneskin.mjs
import { openGame } from '../curve/page.mjs';

const game = await openGame();
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
const got = await game.page.evaluate(async () => {
  const { AFFIXES } = await import(new URL('js/elites.js', location.href).href), { ENEMIES } = await import(new URL('js/data.js', location.href).href);
  const out = {};
  for (const type of ['swarmer', 'warrior', 'brute', 'shade', 'caster']) { const e = { type, def: { ...ENEMIES[type] } }; AFFIXES.stoneskin.apply(e); out[type] = [Math.round((ENEMIES[type].resPhys || 0) * 100), Math.round(e.def.resPhys * 100)]; }
  return { out, desc: AFFIXES.stoneskin.desc };
});
for (const [type, [base, is]] of Object.entries(got.out)) {
  const want = type === 'shade' ? 65 : Math.min(75, base + (type === 'brute' ? 20 : 40));
  ok(`${type}: ${base} % becomes ${is} %, wanted ${want} %`, is === want);
}
ok(`the description names the ghosts' cap (${got.desc})`, /65%/.test(got.desc));
ok(`no page errors (${game.errors.length})`, !game.errors.length);
await game.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
