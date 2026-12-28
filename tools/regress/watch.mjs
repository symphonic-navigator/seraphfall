// The balancing watch (tools/runlog/watch.mjs, ADR 0143) with a small made-up session, no browser: node tools/regress/watch.mjs
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';

let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const at = (min, s = 0) => new Date(Date.UTC(2026, 11, 28, 13, min, s)).toISOString();
const foe = (id, o = {}) => ({ id, name: 'Imp', type: 'swarmer', maxHp: 100, elite: null, keybearer: false, boss: false, ...o });
// ten imps, one per second, then the foes in `big` one after the other, 10 s each
function fight(no, min, { big = [], depth = 4, key = null, died = false } = {}) {
  const id = key || `${no}-x${min}`, imps = Array.from({ length: 10 }, (_, i) => foe(`i${i}`)), events = [];
  imps.forEach((e, i) => events.push({ k: 'hit', by: 'hero', to: e.id, t: i + 0.5 }, { k: 'kill', id: e.id, t: i + 1 }));
  big.forEach((e, i) => { const t = 10 + i * 10; for (let s = 0; s < 10; s += 2) events.push({ k: 'hit', by: 'hero', to: e.id, t: t + s }); if (!died) events.push({ k: 'kill', id: e.id, t: t + 10 }); });
  events.push({ k: 'hurt', who: 'Imp', what: 'Bolt', dmg: 60, hp: died ? 0 : 40, t: 5 }, { k: 'tick', t: 6, foes: Object.fromEntries(big.map((e) => [e.id, 50])) });
  return { id, data: { format: 'seraphfall-fightlog', fight: id, no: key ? undefined : no, part: 1, parts: 1, at: at(min), ended: at(min, 40), tier: 'Nightmare', depth, foes: [...imps, ...big], events, result: { time: 10 + big.length * 10, kills: 10 + (died ? 0 : big.length), maxHp: 100, taken: 60 } } };
}
const trial = (min, o) => ({ id: `trial-${min}`, data: { at: at(min), tier: 'Nightmare', tierI: 1, depth: 4, set: 'Planned hero', level: 5, omens: [], time: 60, low: 0.4, taken: 60, heals: 1, maxHp: 100, mults: {}, ...o } });
const uber = foe('u', { name: 'Osric', type: 'warrior', maxHp: 900, elite: ['mighty'], keybearer: true });
const docs = [
  fight(1, 1), // a try that was broken off
  fight(2, 5, { big: [uber] }), fight(3, 7),
  trial(8, { outcome: 'cleared', kills: 21 }),
  fight(0, 10, { key: 'the-moth-bride-2026-12-28-14-10-00', depth: 2, big: [foe('b', { name: 'The Moth Bride', maxHp: 9000 })], died: true }),
  trial(11, { outcome: 'died', boss: 'moth', depth: 2, kills: 0 }),
  fight(4, 12, { depth: 5 }), // still playing
];
const dir = mkdtempSync(join(tmpdir(), 'watch-')), file = join(dir, 'a.txt');
writeFileSync(file, docs.map((d) => JSON.stringify(d)).join('\n'));
const run = (...a) => execFileSync('node', [fileURLToPath(new URL('../runlog/watch.mjs', import.meta.url)), file, file, '--now', at(20), ...a], { encoding: 'utf8' });

const all = run('--after', at(0));
check(/Newly finished: 2,/.test(all) && all.includes(at(11)), 'one depth and one boss are finished, the last finish is named');
check(/1 fights on Nightmare 5/.test(all), 'the depth in play is announced');
check(/21 kills recorded of 21/.test(all) && /1 earlier fights on this depth belong to tries/.test(all), 'the broken-off try is left out');
check(/\| trash, s per kill \| 20 \| 1 \|/.test(all), 'trash is counted without the Uber Elite');
check(/\| Uber Elites \| 1 \| 10 \| 10 \| 23.6 \| -58 % \|/.test(all), 'the Uber Elite is compared with the bot');
check(/Boss moth, Nightmare depth 2: 0 of 1 won/.test(all) && /The Moth Bride still had 1 % life/.test(all), 'the lost boss fight says how much life the boss had left');
check(/Blows of half the life or more: 1/.test(all), 'heavy blows are counted');
const later = run('--after', at(8), '--since', at(0));
check(!/Nightmare depth 4/.test(later) && /Boss moth/.test(later), 'what was written up already stays out');
check(/Nightmare depth 5: no result yet/.test(run('--after', at(11), '--since', at(0), '--open')), '--open writes up the depth in play');
process.exit(fail ? 1 : 0);
