#!/usr/bin/env node
// Life graph check (ADR 0063): drives js/hpgraph.js with a scripted life curve in plain Node (no browser)
// and checks the statistics the chart shows: min, max, biggest drop, biggest hit, taken, gained, gaps.
//   node tools/regress/hpgraph.mjs
import { G } from '../../js/state.js';
import { stepHpGraph, hpStats, resetHpGraph } from '../../js/hpgraph.js';

let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
const near = (a, b, e = 1e-6) => Math.abs(a - b) <= e;
const p = { hp: 100, dead: false, stats: { maxHp: 100 } };
G.player = p; G.mode = 'play';
const run = (sec) => { for (let i = 0; i < Math.round(sec / 0.05); i++) stepHpGraph(0.05); };

run(1);                        // full life
p.hp = 70; run(0.5);           // hit -30
p.hp = 40; run(0.5);           // hit -30: low 40
p.hp = 90; run(1);             // heal +50
p.hp = 60; run(0.5);           // hit -30
let s = hpStats(30);
check(s.now === 60 && s.max === 100, `now 60/100 (got ${s.now}/${s.max})`);
check(s.min === 40 && near(s.minPct, 0.4), `min 40 = 40 % (got ${s.min})`);
check(s.hi === 100, `max 100 (got ${s.hi})`);
check(s.drop === 60 && near(s.dropPct, 0.6), `biggest drop 100 -> 40 = 60 (got ${s.drop})`);
check(s.rise === 50, `biggest rise 40 -> 90 = 50 (got ${s.rise})`);
check(s.session.taken === 90 && s.session.gained === 50, `taken 90, gained 50 (got ${s.session.taken}, ${s.session.gained})`);
check(s.session.bigHit === 30, `biggest hit 30 (got ${s.session.bigHit})`);
check(near(s.minAgo, 2.0, 0.11), `min was ~2 s ago (reached at 1.5 s, now 3.5 s) (got ${s.minAgo.toFixed(2)})`);

// a dip healed back inside one 0.1 s step still counts as the low
p.hp = 20; stepHpGraph(0.02); p.hp = 60; stepHpGraph(0.02); run(0.5);
s = hpStats(30);
check(s.min === 20, `short dip to 20 is the new min (got ${s.min})`);

// menus and pauses are not play time: life changes there are not counted as hits
G.mode = 'pause'; p.hp = 10; run(5); p.hp = 60; run(0.1); G.mode = 'play'; run(0.2);
s = hpStats(30);
check(s.min === 20 && near(s.session.seconds, 4.24, 0.06), `pause leaves no trace (min ${s.min}, play time ${s.session.seconds.toFixed(2)} s)`);

// the window only looks back so far; the session numbers keep everything
run(20);
s = hpStats(15);
check(s.min === 60 && s.drop === 0, `15 s window after a calm stretch: min 60, no drop (got ${s.min}, ${s.drop})`);
check(s.session.min === 20, `since reset still remembers 20 (got ${s.session.min})`);

// a death, then a debug revive, is one death and no healing
p.hp = 0; p.dead = true; run(0.2); p.dead = false; p.hp = 100; run(0.2);
s = hpStats(15);
check(s.session.deaths === 1 && s.session.gained === 90, `one death, revive not counted as healing (gained stays 50 + 40) (deaths ${s.session.deaths}, gained ${s.session.gained})`);

// max life changes (level up): percentages follow the max of the moment
p.stats.maxHp = 200; p.hp = 100; run(0.5);
s = hpStats(15);
check(near(s.nowPct, 0.5), `now 100/200 = 50 % (got ${s.nowPct})`);

// a new hero starts a fresh graph
G.player = { hp: 50, dead: false, stats: { maxHp: 50 } }; run(0.3);
s = hpStats(15);
check(s.session.taken === 0 && s.session.deaths === 0 && s.min === 50, 'new hero: fresh statistics');
resetHpGraph();
check(hpStats(15) === null, 'reset empties the graph');

console.log(fail ? `\n${fail} check(s) failed` : '\nall checks passed');
process.exit(fail ? 1 : 0);
