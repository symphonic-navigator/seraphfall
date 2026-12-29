#!/usr/bin/env node
// What Chris has played since a moment, as Markdown: one section per finished depth or boss, measured against the plan.
// For watching a balancing session while it runs (docs/adr/0143).
//   node tools/runlog/watch.mjs <saved db answers ...> --after 2026-12-27T21:33:00Z [--since ...] [--now ...] [--open]
// The files are what db_query / db_list save with as_file: true, in any order and with overlaps: collection `fightlogs`
// (fights, legs, crash reports) and collection `trials`.
//   --after  only sections that were finished after this moment: the finish of the last one already written up
//   --open   also write up what is still being played (Chris stopped in the middle, or the last depth sent no result)
//   --since  ignore everything from before this moment: the start of the session (default: --after)
import { readFileSync } from 'node:fs';
import { shipFor } from '../../js/trialmul.js';

// Lab bot, planned hero: [trash s/kill, named elites s, Uber Elites s, shade Uber Elites s]. ADR 0131, 0139, 0140 and
// the lessons note for Nightmare 3 and 5; a depth that is not here is compared with nothing.
const PLAN = {
  1: { 1: [0.96, 11.8, 22.6, 35], 2: [0.86, 12.4, 19.8], 3: [0.97, 14.5, 25], 4: [0.88, 11.3, 23.6, 27], 5: [0.94, 12.3, 23.5, 30], 6: [0.90, 11.9, 22.6], 7: [0.81, 13.0, 21.8], 8: [0.76, 15.7, 25.6, 28] },
  2: { 1: [0.89, 13.8, 24.7, 36], 2: [0.81, 14.2, 22.9, 34], 3: [0.78, 15.7, 27.5, 31], 4: [0.75, 13.7, 25.8, 31], 5: [0.74, 11.9, 24.8, 30], 6: [0.75, 13.5, 24.8, 31], 7: [0.67, 15.0, 24.5, 33], 8: [0.61, 17.0, 26.5, 31] },
};
// the bosses of depths 2 to 8 (ADR 0141): bot seconds and hardest blow in % of life, Nightmare then Judgement.
// Eight of them left the game (ADR 0151); older logs still name them
const BOSS_PLAN = {
  sexton: [[44, 40], [44, 47]], rootwife: [[56, 36], [52, 36]], moth: [[50, 41], [52, 42]],
  bell: [[70, 29], [70, 29]], abbot: [[61, 35], [58, 35]], tithe: [[61, 24], [56, 17]],
  concord: [[63, 41], [65, 41]], warden: [[51, 28], [53, 28]], pilgrim: [[101, 39], [90, 39]],
  recorder: [[54, 31], [54, 39]], nurse: [[49, 46], [50, 46]], herald: [[55, 34], [55, 29]],
};
// the "Planned hero" on arrival: [level, item level] (PLANNED in js/trial.js)
const HERO = { 1: [[4, 8], [4, 9], [4, 10], [5, 11], [5, 12], [5, 13], [6, 14], [6, 15]], 2: [[7, 16], [7, 17], [7, 18], [8, 19], [8, 20], [8, 21], [8, 22], [8, 23]] };
// what an omen does to the numbers of this table (js/modifiers.js); by id in results, by name in fight logs
const OMEN = {
  ironhide: (T) => `Ironhide: foes +${T === 1 ? 15 : 30} % life`, glass: () => 'Glass Cannon: hero deals +50 %, takes up to +50 %', haste: () => 'Quicksilver: hero 20 % faster, dodges more often',
  frenzy: () => 'Frenzy: foes 30 % faster', horde: () => 'The Horde: extra swarmers in every hall', brood: () => 'Brood: warriors and brutes split into spawn', nasty: () => 'Nasty Surprise: many mimics',
  volatile: () => 'Volatile Dead: corpses burst', debris: () => 'Debris: things fall from above', bloodless: () => 'Bloodless: no life orbs', bloodthirst: () => 'Bloodthirst: 4 % life per kill',
};
const omenText = (x, T) => { const k = Object.keys(OMEN).find((id) => id === x || OMEN[id](T).startsWith(`${x}:`)); return k ? OMEN[k](T) : x; };
const BOSS_NAMES = { sexton: 'mattock', rootwife: 'rootwife', moth: 'moth-bride', bell: 'bell', abbot: 'abbot', tithe: 'tithe', concord: 'concord', warden: 'warden', pilgrim: 'pilgrim', recorder: 'recording-angel', nurse: 'nurse', herald: 'herald' };
const TIERS = ['Normal', 'Nightmare', 'Judgement'], GAP = 5, HEAVY = 0.5;

const args = process.argv.slice(2), files = [], o = {};
for (let i = 0; i < args.length; i++) if (args[i] === '--open') o.open = true; else if (args[i].startsWith('--')) o[args[i].slice(2)] = args[++i]; else files.push(args[i]);
if (!files.length || !o.after) { console.error('usage: watch.mjs <files ...> --after <ISO time> [--since <ISO time>] [--now <ISO time>] [--open]'); process.exit(1); }
const ms = (s) => Date.parse(s), after = ms(o.after), since = ms(o.since || o.after), now = o.now ? ms(o.now) : Date.now();
if ([after, since, now].some(Number.isNaN)) { console.error('not a time: --after, --since or --now'); process.exit(1); }

// ---------------------------------------------------------------- read
const docs = new Map();
let broken = 0;
const take = (x) => {
  if (Array.isArray(x)) return x.forEach(take);
  if (!x || typeof x !== 'object') return;
  if (x.data && typeof x.data === 'object' && x.id) docs.set(x.id, x.data);
  else for (const k of ['data', 'docs', 'documents']) if (x[k]) take(x[k]);
};
for (const f of files) for (const l of readFileSync(f, 'utf8').split('\n')) if (/^\s*[[{]/.test(l)) try { take(JSON.parse(l)); } catch { broken++; }
const parts = new Map(), legs = [], trials = [], crashes = [];
for (const [id, d] of docs) {
  if (d.kind === 'leg') legs.push(d);
  else if (d.kind === 'crash') crashes.push(d);
  else if (d.format === 'seraphfall-fightlog') { const k = d.fight || id; (parts.get(k) || parts.set(k, []).get(k)).push(d); }
  else if (id.startsWith('trial-')) trials.push(d);
}
const fights = [];
for (const [k, list] of parts) {
  list.sort((a, b) => (a.part || 1) - (b.part || 1));
  const head = list[0];
  if (!head.result) { broken++; continue; }
  const f = { ...head, key: k, events: list.flatMap((d) => d.events || []) };
  f.start = ms(f.at); f.end = ms(f.ended || f.at); f.missing = (f.parts || 1) - list.length;
  if (f.end >= since) fights.push(f);
}
fights.sort((a, b) => a.start - b.start);

// ---------------------------------------------------------------- one fight, one foe
const isUber = (e) => !!e.keybearer, isBoss = (f, e) => e.boss || (f.bossTest || bossFight(f)) && e.maxHp === Math.max(...f.foes.map((x) => x.maxHp));
// boss fights are named after the boss instead of a number: old-mattock-2026-12-27-19-37-00
const bossFight = (f) => /^\D/.test(f.key);
const typeOf = (f, e) => (isBoss(f, e) ? 'boss' : isUber(e) ? (e.type === 'shade' ? 'uberShade' : 'uber') : /mimic/i.test(`${e.type} ${e.name}`) ? 'mimic' : e.elite ? 'elite' : / Spawn$/.test(e.name) ? 'spawn' : 'trash');
function kills(f) {
  const foe = new Map((f.foes || []).map((e) => [e.id, e])), hits = new Map(), out = [];
  for (const v of f.events) {
    if (v.k === 'hit' && v.by === 'hero') (hits.get(v.to) || hits.set(v.to, []).get(v.to)).push(v.t);
    if (v.k === 'kill' && foe.has(v.id)) {
      const e = foe.get(v.id), ts = [...(hits.get(v.id) || [v.t]), v.t];
      let ttk = 0; for (let i = 1; i < ts.length; i++) ttk += Math.min(GAP, ts[i] - ts[i - 1]);
      out.push({ kind: typeOf(f, e), name: e.name, type: e.type, elite: e.elite, ttk, from: ts[0], to: v.t, fight: f.key });
    }
  }
  return out;
}
const sum = (a) => a.reduce((x, y) => x + y, 0), mean = (a) => (a.length ? sum(a) / a.length : null);
const r = (v, n = 1) => (v === null || v === undefined || Number.isNaN(v) ? '-' : String(+(+v).toFixed(n))), pct = (v) => (v === null || v === undefined || !Number.isFinite(v) ? '-' : `${Math.round(v * 100)} %`);
const clock = (t) => new Date(t).toLocaleTimeString('en-GB', { timeZone: 'Europe/Vienna', hour: '2-digit', minute: '2-digit' });
const label = (f) => (bossFight(f) ? f.key.replace(/-\d{4}-.*/, '') : `#${f.no}`);

function measure(list) {
  const all = list.flatMap(kills), hurts = list.flatMap((f) => f.events.filter((v) => v.k === 'hurt').map((v) => ({ ...v, f, share: v.dmg / (f.result.maxHp || 1) })));
  // trash per second: the time of the numbered fights without the stretches spent on a named foe
  let quiet = 0, trash = 0;
  for (const f of list.filter((x) => !bossFight(x))) {
    const ks = kills(f), busy = ks.filter((k) => k.kind !== 'trash' && k.kind !== 'spawn').map((k) => [k.from, k.to]).sort((a, b) => a[0] - b[0]);
    let taken = 0, end = -Infinity;
    for (const [a, b] of busy) { taken += Math.max(0, b - Math.max(a, end)); end = Math.max(end, b); }
    quiet += Math.max(0, f.result.time - taken); trash += ks.filter((k) => k.kind === 'trash' && !busy.some(([a, b]) => k.to > a && k.to <= b)).length;
  }
  const hall = list.filter((x) => !bossFight(x)), by = (k) => all.filter((x) => x.kind === k);
  const src = {}; for (const h of hurts) { const k = `${h.who}: ${h.what}`, s = (src[k] ||= { n: 0, dmg: 0, max: 0 }); s.n++; s.dmg += h.dmg; s.max = Math.max(s.max, h.share); }
  return {
    all, hurts, by, src, trashRate: trash >= 10 ? quiet / trash : null, trash,
    perKill: sum(hall.map((f) => f.result.kills)) ? sum(hall.map((f) => f.result.time)) / sum(hall.map((f) => f.result.kills)) : null,
    low: hurts.length ? Math.min(...hurts.map((h) => h.hp / (h.f.result.maxHp || 1))) : null,
    worst: [...hurts].sort((a, b) => b.share - a.share).slice(0, 3),
  };
}

// ---------------------------------------------------------------- finished sections
const done = [], used = new Set();
trials.sort((a, b) => ms(a.at) - ms(b.at));
let before = -Infinity;
for (const t of trials) {
  const at = ms(t.at), from = before; before = at;
  if (at < since || !t.outcome) continue;
  // back from the finish until the kills add up: tries that were broken off before stay out
  let list = fights.filter((f) => f.end <= at + 15e3 && f.start > from && f.depth === t.depth && f.tier === t.tier), n = 0, cut = list.length;
  if (!t.boss) { while (cut > 0 && n < (t.kills || 0)) n += list[--cut].result.kills; } else cut = Math.max(0, cut - 1);
  const dropped = list.slice(0, cut); list = list.slice(cut);
  list.forEach((f) => used.add(f.key)); dropped.forEach((f) => used.add(f.key));
  done.push({ kind: t.boss ? 'boss' : 'depth', at, tierI: t.tierI ?? TIERS.indexOf(t.tier), depth: t.depth, outcome: t.outcome, list, dropped, t, omens: t.omens, set: t.set, mults: t.mults });
}
for (const l of legs) {
  const at = ms(l.ended); if (!(at >= since)) continue;
  const list = fights.filter((f) => f.start >= ms(l.at) - 1e3 && f.end <= at + 15e3 && f.depth === l.depth && !used.has(f.key));
  list.forEach((f) => used.add(f.key));
  done.push({ kind: 'depth', at, tierI: l.tier, depth: l.depth, outcome: l.outcome, list, dropped: [], leg: l, omens: (l.omens || []).map((x) => x.id), set: `run ${l.run}, leg ${l.leg}, level ${l.start?.lvl}-${l.end?.lvl ?? '?'}`, mults: l.values });
}
done.sort((a, b) => a.at - b.at);
const fresh = done.filter((d) => d.at > after), lastDone = done.length ? done.at(-1).at : null;
const open = fights.filter((f) => !used.has(f.key) && f.end > (lastDone ?? -Infinity));
const newest = Math.max(...fights.map((f) => f.end), ...done.map((d) => d.at), -Infinity);

// ---------------------------------------------------------------- print
const line = (...a) => console.log(a.join('')), table = (head, rows) => line(`| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|\n${rows.map((x) => `| ${x.join(' | ')} |`).join('\n')}\n`);
line('# Watch\n');
line(`- Newest activity: ${Number.isFinite(newest) ? `${new Date(newest).toISOString()} (${clock(newest)} Vienna), ${Math.round((now - newest) / 60e3)} min ago` : 'none'}`);
line(`- Newly finished: ${fresh.length}${fresh.length ? `, pass this as the next --after: ${new Date(fresh.at(-1).at).toISOString()}` : ''}`);
line(`- Still being played: ${open.length ? `${open.length} fights on ${[...new Set(open.map((f) => `${f.tier} ${f.depth}`))].join(', ')} (${label(open[0])} to ${label(open.at(-1))})` : 'nothing new'}`);
const hard = crashes.filter((c) => ms(c.at) > after && c.what !== 'stall'), stalls = crashes.filter((c) => ms(c.at) > after && c.what === 'stall');
if (hard.length || stalls.length) line(`- Crash recorder: ${hard.map((c) => c.what).join(', ') || 'no crash'}, ${stalls.length} picture stalls${stalls.length ? `, the longest ${r(Math.max(...stalls.map((c) => c.ms || 0)) / 1e3, 0)} s` : ''}`);
if (broken) line(`- Unreadable or incomplete documents: ${broken}`);
line('');

const off = (is, plan) => (is && plan ? `${is > plan ? '+' : ''}${Math.round((is / plan - 1) * 100)} %` : '-');
function odd(d) {
  const w = [], ship = shipFor(d.tierI, d.depth), diff = Object.entries(d.mults || {}).filter(([k, v]) => k in ship && typeof v === 'number' && Math.abs(v - ship[k]) > 0.011).map(([k, v]) => `${k} ${v} (repo ${ship[k]})`);
  if (!d.t?.boss && diff.length) w.push(`played with other values than this checkout: ${diff.join(', ')}`);
  if (d.list.some((f) => f.god) || d.leg?.god) w.push('god mode was on');
  if (d.leg?.cheat) w.push('cheats used');
  if (d.list.some((f) => f.experiment || f.tuned)) w.push('an experiment was on');
  if (d.leg?.tunes?.length) w.push(`F7 changes: ${d.leg.tunes.map((x) => x.values || 'back to as shipped').map((x) => (typeof x === 'string' ? x : JSON.stringify(x))).join('; ')}`);
  if (d.leg?.notes?.length) w.push(`notes: ${d.leg.notes.map((x) => x.what).join('; ')}`);
  if (d.dropped.length) w.push(`${d.dropped.length} earlier fights on this depth belong to tries that were broken off, left out`);
  if (d.list.some((f) => f.missing > 0)) w.push('parts of a fight log are missing');
  if (!d.list.length) w.push('no recorded fights found: recorder off?');
  return w;
}
// what the hero wore, against the plan
function worn(d) {
  const a = d.list[0], b = d.list.at(-1), il = (f) => { const g = Object.values(f?.heroSheet?.gear || {}).map((x) => x?.il).filter(Boolean); return g.length ? r(mean(g)) : '?'; }, P = HERO[d.tierI]?.[d.depth - 1];
  return a ? `Worn: level ${a.lvl} to ${b.lvl}, mean item level ${il(a)} to ${il(b)}${P ? ` (plan on arrival: level ${P[0]}, item level ${P[1]})` : ''}. ` : '';
}
// bosses met inside a depth, fight by fight: the Archon's first form has no kill, so not by kills
function bossRows(d) {
  const rows = d.list.filter(bossFight).map((f) => {
    const m = measure([f]), id = Object.keys(BOSS_NAMES).find((k) => label(f).includes(BOSS_NAMES[k])), plan = BOSS_PLAN[id]?.[d.tierI - 1], k = m.by('boss')[0];
    return [label(f), clock(f.start), r(f.result.time, 0), k ? r(k.ttk, 0) : 'not killed in this fight', f.foes.length > 1 ? f.foes.length - 1 : 0, pct(m.low), pct(m.worst[0]?.share), plan ? `${plan[0]} s, ${plan[1]} %` : '-'];
  });
  if (rows.length) table(['boss fight', 'from', 's', 'boss killed after', 'other foes', 'lowest life', 'hardest blow', 'bot: s, hardest blow'], rows);
}
const lost = (d) => /died|death/.test(d.outcome);
function deaths(d, m) {
  if (!lost(d)) return;
  const f = d.list.at(-1); if (!f) return;
  const last = m.hurts.filter((h) => h.f === f).slice(-6);
  line(`Death in ${label(f)}, last blows: ${last.map((h) => `${h.who} ${h.what} ${r(h.dmg, 0)} (${pct(h.share)}) at ${r(h.t)} s`).join('; ')}\n`);
  const tick = [...f.events].reverse().find((v) => v.k === 'tick'), hp = f.foes.find((e) => isBoss(f, e) || isUber(e));
  if (tick && hp && tick.foes?.[hp.id]) line(`${hp.name} still had ${pct(tick.foes[hp.id] / hp.maxHp)} life.\n`);
}
function blows(m) {
  if (m.worst.length) line(`Hardest blows: ${m.worst.map((h) => `${h.who} ${h.what} ${pct(h.share)} (${label(h.f)})`).join('; ')}\n`);
  const top = Object.entries(m.src).sort((a, b) => b[1].dmg - a[1].dmg).slice(0, 6), total = sum(Object.values(m.src).map((s) => s.dmg));
  if (top.length) table(['damage from', 'hits', 'share of all damage', 'hardest, share of life'], top.map(([k, s]) => [k, s.n, pct(s.dmg / total), pct(s.max)]));
}

if (o.open) for (const k of new Set(open.map((f) => `${f.tier}:${f.depth}`))) {
  const list = open.filter((f) => `${f.tier}:${f.depth}` === k), f = list.at(-1);
  fresh.push({ kind: 'depth', at: f.end, tierI: TIERS.indexOf(f.tier), depth: f.depth, outcome: 'no result yet', list, dropped: [], omens: [...new Set(list.flatMap((x) => (x.omens ? String(x.omens).split(' · ') : [])))], set: f.trial?.set || 'normal run', mults: f.trial?.mults });
}
// several tries at the same boss belong together
const groups = new Map();
for (const d of fresh) { const k = d.kind === 'boss' ? `${d.tierI}:${d.depth}:${d.t.boss}` : `${d.at}:${d.depth}`; (groups.get(k) || groups.set(k, []).get(k)).push(d); }
for (const g of groups.values()) {
  const d = g[0], where = `${TIERS[d.tierI]} depth ${d.depth}`, warn = [...new Set(g.flatMap(odd))];
  if (d.kind === 'boss') {
    const m = measure(g.flatMap((x) => x.list)), won = g.filter((x) => !lost(x)).length, plan = BOSS_PLAN[d.t.boss]?.[d.tierI - 1];
    line(`## Boss ${d.t.boss}, ${where}: ${won} of ${g.length} won\n`);
    line(`Hero: ${[...new Set(g.map((x) => x.set))].join('; ')}, level ${d.t.level}. Bot: ${plan ? `${plan[0]} s, hardest blow ${plan[1]} % (Chris took about twice the bot's time on Nightmare 2)` : 'no numbers'}. Goal: about every second fight won.\n`);
    table(['ended (Vienna)', 'outcome', 's', 'lowest life', 'damage taken, x life', 'heals', 'boss life left'], g.map((x) => {
      const f = x.list.at(-1), boss = f?.foes.find((e) => isBoss(f, e)), tick = f && [...f.events].reverse().find((v) => v.k === 'tick');
      return [clock(x.at), x.outcome, r(x.t.time, 0), pct(x.t.low), r(x.t.taken / x.t.maxHp), x.t.heals, lost(x) && boss ? pct((tick?.foes?.[boss.id] ?? NaN) / boss.maxHp) : '-'];
    }));
    blows(m); g.forEach((x) => deaths(x, measure(x.list)));
  } else {
    const m = measure(d.list), plan = PLAN[d.tierI]?.[d.depth] || [], t = d.t || {}, l = d.leg;
    line(`## ${where}: ${d.outcome}\n`);
    line(`Finished ${clock(d.at)} Vienna. Hero: ${d.set}${t.level ? `, level ${t.level}` : ''}. ${worn(d)}Omens: ${d.omens?.length ? d.omens.map((x) => omenText(x, d.tierI)).join('; ') : 'none'}. Lowest life ${pct(t.low ?? l?.low?.min ?? m.low)}. ${m.all.length} kills recorded${t.kills ? ` of ${t.kills}` : l ? ` of ${l.kills.length}` : ''}.\n`);
    const row = (name, key, i, list = m.by(key)) => (list.length ? [[name, list.length, r(mean(list.map((k) => k.ttk))), list.map((k) => r(k.ttk, 0)).join(', '), r(plan[i]), off(mean(list.map((k) => k.ttk)), plan[i])]] : []);
    table(['foe', 'kills', 'mean s', 'each', 'bot', 'off by'], [
      ['trash, s per kill', m.trash, r(m.trashRate, 2), '', r(plan[0], 2), off(m.trashRate, plan[0])],
      ['all foes, s per kill', m.all.length, r(m.perKill, 2), '', '', ''],
      ...row('named elites', 'elite', 1), ...row('Uber Elites', 'uber', 2), ...row('Uber Elites, shades', 'uberShade', 3), ...row('mimics', 'mimic', 9), ...row('spawn (Brood)', 'spawn', 9).map((x) => [x[0], x[1], x[2], '', '-', '-'])]);
    if (m.by('spawn').length) line('Spawn take time too and count neither as trash nor as kills of it: the trash number is no good with Brood.\n');
    bossRows(d);
    blows(m); deaths(d, m);
  }
  if (warn.length) line(`Careful: ${warn.join('. ')}.\n`);
  const spikes = measure(g.flatMap((x) => x.list)).hurts.filter((h) => h.share >= HEAVY).length;
  if (spikes) line(`Blows of half the life or more: ${spikes} (mark: about 50 % without an omen, 60 % with Glass Cannon).\n`);
}
