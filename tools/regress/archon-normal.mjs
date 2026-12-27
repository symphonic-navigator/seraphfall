// The Archon's own numbers (ADR 0093): ARCHON_TUNE per difficulty on top of BOSS; Nightmare ADR 0131, Judgement ADR 0140.
// Usage: node tools/regress/archon-normal.mjs
import { openGame } from '../curve/page.mjs';

const game = await openGame();
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
const r = await game.page.evaluate(async () => {
  const { G } = await import('./js/state.js'), { spawnBoss } = await import('./js/entities.js'), { DIFFICULTIES, archonTune } = await import('./js/data.js');
  const life = DIFFICULTIES.map((d, tier) => {
    window.__lab.run({ character: window.__lab.defaultCharacter('bow'), situation: { ...window.__lab.defaultSituation(), tier }, seed: 1, maxTime: 5 });
    return spawnBoss(G.map.rooms[0]).maxHp;
  });
  return { life, dmg: DIFFICULTIES.map((d, t) => d.dmg * archonTune(t, 'dmg')) };
});
ok(`Normal: 80 % more life (${r.life[0]})`, r.life[0] === 7020);
ok(`Nightmare: 2.3 times the difficulty's own (${r.life[1]})`, r.life[1] === 21528);
ok(`Judgement: 2.92 times the difficulty's own (${r.life[2]})`, r.life[2] === 51246);
ok(`Nightmare hits harder than Normal (${r.dmg.slice(0, 2).map((x) => x.toFixed(2))})`, r.dmg[1] > r.dmg[0] * 1.5);
ok(`no page errors (${game.errors.length})`, !game.errors.length);
await game.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
