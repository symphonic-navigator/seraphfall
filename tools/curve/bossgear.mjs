// What a Hunter wears half way down a depth, where its Unique stands (ADR 0088): the balance simulator plays Normal
// runs and the gear is read when half the rooms are cleared. Gems are left to gemset.py --half.
//   cd tools/balance && node --import ./register.mjs ../curve/bossgear.mjs [--runs 300] [--depths 2,4,6,8]
import { seedMathRandom } from '../balance/rng.mjs';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? process.argv[i + 1] : d; };
const runs = +arg('runs', 300), depths = arg('depths', '2,4,6,8').split(',').map(Number);
seedMathRandom(7);
const { simulateRun, SKILLS } = await import('../balance/engine.mjs');
const seen = {};
for (let i = 0; i < runs; i++) simulateRun({ path: 'bow', skill: SKILLS.average, skillName: 'average', route: 'thorough', loot: 'all', levels: 'balanced', tier: 0,
  onRoom: ({ L, done, rooms, player }) => {
    if (!depths.includes(L) || done !== Math.ceil(rooms / 2)) return;
    const s = seen[L] ||= { n: 0, lvl: [], slots: {} }; s.n++; s.lvl.push(player.lvl);
    for (const k of ['main', 'off', 'armor', 'ring1', 'ring2', 'amulet']) { const it = player.eq[k], a = s.slots[k] ||= []; a.push(it ? { il: it.il, v: it.dmg ?? it.power ?? it.armor, own: !it.school || it.school === 'bow', kind: it.kind } : null); }
  } });
const med = (xs) => xs.slice().sort((a, b) => a - b)[xs.length >> 1];
for (const [L, s] of Object.entries(seen)) {
  console.log(`depth ${L}, half way: ${s.n} runs, level ${med(s.lvl)}`);
  for (const [k, xs] of Object.entries(s.slots)) {
    const on = xs.filter(Boolean), kinds = {}; for (const x of on) kinds[x.kind] = (kinds[x.kind] || 0) + 1;
    console.log(`  ${k.padEnd(7)} worn ${Math.round(on.length / xs.length * 100)} %, item level ${on.length ? med(on.map((x) => x.il)) : '-'}, value ${on.length ? med(on.map((x) => x.v)) : '-'}, own school ${Math.round(on.filter((x) => x.own).length / Math.max(1, on.length) * 100)} %  ${JSON.stringify(kinds)}`);
  }
}
