// The Archon's own numbers (ADR 0093): on Normal ARCHON_NORMAL on top of BOSS, the harder tiers unchanged.
// Usage: node tools/regress/archon-normal.mjs
import { openGame } from '../curve/page.mjs';

const game = await openGame();
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
const r = await game.page.evaluate(async () => {
  const { G } = await import('./js/state.js'), { spawnBoss } = await import('./js/entities.js'), { DIFFICULTIES } = await import('./js/data.js');
  const life = DIFFICULTIES.map((d, tier) => {
    window.__lab.run({ character: window.__lab.defaultCharacter('bow'), situation: { ...window.__lab.defaultSituation(), tier }, seed: 1, maxTime: 5 });
    return spawnBoss(G.map.rooms[0]).maxHp;
  });
  return { life };
});
ok(`Normal: 80 % more life (${r.life[0]})`, r.life[0] === 7020);
ok(`Nightmare and Judgement as before (${r.life.slice(1)})`, r.life[1] === 9360 && r.life[2] === 17550);
ok('every tier is tougher than the one before', r.life.every((x, i) => !i || x > r.life[i - 1]));
ok(`no page errors (${game.errors.length})`, !game.errors.length);
await game.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
