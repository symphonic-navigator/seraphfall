#!/usr/bin/env node
// Tables from the run log (js/runlog.js, ADR 0101), as Markdown.
//   node tools/runlog/report.mjs legs.json [--run 20261224T091500] [--by name]
// legs.json: the `kind: 'leg'` documents of the artifact database (db_query on `fightlogs`, as_file: true), as a JSON
// array, as JSON lines, or as the tool saved them ({ id, data } per line). Without --run it takes the newest run.
import { readFileSync } from 'node:fs';
import './../balance/register.mjs';

const args = process.argv.slice(2), opt = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const { killTable, dropTable } = await import('../../js/runlog.js');
const docs = [];
const take = (x) => { if (Array.isArray(x)) x.forEach(take); else if (x?.kind === 'leg') docs.push(x); else if (x && typeof x === 'object') for (const k of ['data', 'documents', 'docs']) if (x[k]) take(x[k]); };
const text = readFileSync(args[0], 'utf8');
try { take(JSON.parse(text)); } catch { for (const l of text.split('\n')) if (l.trim().startsWith('{')) try { take(JSON.parse(l)); } catch { /* not a document */ } }
const run = opt('--run') || docs.map((d) => d.run).sort().at(-1);
const legs = docs.filter((d) => d.run === run).sort((a, b) => a.leg - b.leg);
if (!legs.length) { console.error('no legs found'); process.exit(1); }

const f = (v, n = 1) => (v === null || v === undefined ? '' : typeof v === 'number' ? String(+v.toFixed(n)) : v);
const table = (head, rows) => console.log(`| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((r) => `| ${r.map((x) => f(x)).join(' | ')} |`).join('\n')}\n`);
const sum = (o) => Object.values(o || {}).reduce((a, b) => a + b, 0);
const total = (k) => { const o = {}; for (const d of legs) for (const [a, n] of Object.entries(d[k] || {})) o[a] = (o[a] || 0) + n; return o; };
const min = (d) => (d.time.explore + d.time.combat) / 60;

console.log(`# Run ${run}: ${legs[0].path} ${legs[0].hero || ''}, ${legs[0].difficulty}\n`);
const odd = legs.filter((d) => d.cheat || d.god || d.tunes?.length || d.notes?.length || d.dustUnexplained);
if (odd.length) console.log(`Not as shipped or not clean: ${odd.map((d) => `leg ${d.leg} (depth ${d.depth}: ${[...(d.notes || []).map((n) => n.what), ...(d.tunes || []).map((t) => `F7 ${t.values || 'back to as shipped'}`), d.dustUnexplained ? `dust off by ${d.dustUnexplained}` : ''].filter(Boolean).join(', ')})`).join('; ')}\n`);
console.log('## Legs\n');
table(['leg', 'depth', 'came by', 'ended', 'min', 'combat min', 'town min', 'stride saved s', 'level', 'kills', 'left', 'combat s/kill', 'taken', 'close calls', 'killed by', 'fights'],
  legs.map((d) => [d.leg, d.depth, d.how, d.outcome, min(d), d.time.combat / 60, d.time.town / 60, d.stride?.saved ?? '', `${d.start.lvl}-${d.end?.lvl ?? '?'}`, d.kills.length, sum(d.end?.foesLeft), d.summary?.combatSecondsPerKill, d.taken.total, d.low.dips, d.killedBy ? `${d.killedBy.named || ''} ${d.killedBy.by}`.trim() : '', d.end?.fight >= d.start.fight ? `#${d.start.fight}-${d.end.fight}` : '']));
console.log('## Omens\n');
table(['leg', 'depth', 'omen', 'by', 'from s', 'to s'], legs.flatMap((d) => d.omens.map((o) => [d.leg, d.depth, o.id, o.by, o.from, o.to])));
const by = opt('--by') || 'tier';
console.log('## Time to kill (seconds from the first hit)\n');
for (const depth of [...new Set(legs.map((d) => d.depth))].sort((a, b) => a - b)) {
  console.log(`Depth ${depth}\n`);
  table(['foe', 'kills', 'mean', 'median', 'longest', 'awake', 'life'], Object.entries(killTable(legs.filter((d) => d.depth === depth).flatMap((d) => d.kills), by)).map(([k, o]) => [k, o.n, f(o.ttk, 2), f(o.ttkMedian, 2), o.ttkMax, o.awake, o.life]));
}
console.log('## Damage taken by foe\n');
const hurt = {}; for (const d of legs) for (const [k, w] of Object.entries(d.taken.bySource)) { const o = (hurt[k] ||= { hits: 0, dmg: 0 }); o.hits += w.hits; o.dmg += w.dmg; }
table(['source', 'hits', 'damage', 'per hit'], Object.entries(hurt).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 20).map(([k, o]) => [k, o.hits, o.dmg, o.dmg / o.hits]));
const dead = legs.filter((d) => d.postMortem);
if (dead.length) console.log('## Post mortems (facts not on the death screen in brackets)\n');
for (const d of dead) console.log(`Leg ${d.leg}, depth ${d.depth}:\n\n${d.postMortem.facts.map((o) => { const l = `${o.val} ${o.text}${o.sub ? `. ${o.sub}` : ''}`; return `- ${o.shown ? l : `(${l})`}`; }).join('\n')}\n`);
console.log('## Drops\n');
const drops = dropTable(legs.flatMap((d) => d.drops)), kills = killTable(legs.flatMap((d) => d.kills), 'tier'), counts = total('counts');
const per = { chest: counts['chests opened'], secret: counts['secret rooms'] };
table(['from', 'how many', 'items', 'per one', 'gear', 'gems', 'legendary', 'upgrades', 'worth in dust'], Object.entries(drops.bySource).map(([k, o]) => { const n = kills[k]?.n ?? per[k]; return [k, n, o.items, n ? f(o.items / n, 2) : '', o.gear, o.gems, o.legendary, o.upgrades, o.dust]; }));
table(['item', 'dropped'], Object.entries(drops.byItem).sort((a, b) => b[1] - a[1]));
console.log('## Dust\n');
table(['leg', 'depth', 'at start', 'in', 'out', 'at end'], legs.map((d) => [d.leg, d.depth, d.start.dust, sum(d.dustIn), sum(d.dustOut), d.end?.dust]));
table(['source', 'dust'], Object.entries(total('dustIn')).sort((a, b) => b[1] - a[1]));
table(['spent on', 'dust'], Object.entries(total('dustOut')).sort((a, b) => b[1] - a[1]));
table(['counted', 'times'], Object.entries(counts));
console.log('A leg that ends in a death or a restart is lost to the hero: its loot, XP and dust go back to the start of the depth (or to the Archon\'s gate: the next leg says gate).');
