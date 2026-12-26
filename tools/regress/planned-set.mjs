// The planned hero of Normal depths 7 and 8 (ADR 0093) and of Nightmare (ADR 0131) as a Depth Trials gear set, worn
// with every gem when the trial starts, no legendaries.   node tools/regress/planned-set.mjs
import { openGame } from '../curve/page.mjs';

const game = await openGame();
// openGame starts in the Lab, a trial wants the title screen
await game.page.goto(game.page.url().replace(/\?.*/, '?nosave&dev=1'));
await game.page.waitForFunction(() => window.__trial && window.__G?.mode === 'title', null, { timeout: 90000 });
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
const where = await game.page.evaluate(() => ['bow', 'sword'].flatMap((p) => [0, 1].flatMap((t) => [1, 6, 7, 8].map((d) => [`${p}:${t}:${d}`, window.__trial.setChoices(p, t, d).some((x) => x.id === 'planned')]))).filter((x) => x[1]).map((x) => x[0]));
ok(`offered for the Hunter on Normal 7 and 8 and all of Nightmare (${where})`, where.join() === 'bow:0:7,bow:0:8,bow:1:1,bow:1:6,bow:1:7,bow:1:8');
for (const [tier, depth, lvl, life, tiers] of [[0, 7, 3, 210, '333333333'], [0, 8, 4, 240, '444434434'], [1, 1, 4, 270, '444444444'], [1, 6, 5, 300, '555545555']]) {
  await game.page.evaluate(([d, t]) => window.__trial.start({ path: 'bow', hero: 'archer', tier: t, depth: d, set: 'planned' }), [depth, tier]);
  await game.page.waitForFunction((d) => window.__G.mode === 'play' && window.__G.level === d && window.__G.trial, depth, { timeout: 60000 });
  const h = await game.page.evaluate(() => { const p = window.__G.player, g = ['main', 'off', 'armor', 'ring1', 'ring2', 'amulet'].flatMap((k) => p.eq[k].gems); return { lvl: p.lvl, life: p.stats.maxHp, il: p.eq.main.il, tiers: g.map((x) => x?.t ?? 0).join(''), leg: g.some((x) => x?.gem2) }; });
  ok(`tier ${tier} depth ${depth}: ${JSON.stringify(h)}`, h.lvl === lvl && h.life === life && h.il === depth - 1 + tier * 8 && h.tiers === tiers && !h.leg);
}
ok(`no page errors (${game.errors.length})`, !game.errors.length);
await game.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
