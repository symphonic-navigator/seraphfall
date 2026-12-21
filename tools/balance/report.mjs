// Turns the batches in out/*.json into a Markdown report (out/report.md) and a summary (out/summary.json).
//   node report.mjs [outDir]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { MAX_CHAR_LEVEL, XP_TABLE } from '../../js/data.js';

const dir = process.argv[2] || 'out';
const batches = readdirSync(dir).filter((f) => f.endsWith('.json') && f !== 'summary.json')
  .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')));

// ---------------------------------------------------------------- stats helpers
const sum = (a) => a.reduce((s, v) => s + v, 0);
const mean = (a) => (a.length ? sum(a) / a.length : NaN);
const q = (a, p) => { if (!a.length) return NaN; const s = [...a].sort((x, y) => x - y); const i = (s.length - 1) * p; const lo = Math.floor(i), hi = Math.ceil(i); return s[lo] + (s[hi] - s[lo]) * (i - lo); };
const med = (a) => q(a, 0.5);
const f0 = (v) => (Number.isFinite(v) ? Math.round(v).toString() : '–');
const f1 = (v) => (Number.isFinite(v) ? v.toFixed(1) : '–');
const f2 = (v) => (Number.isFinite(v) ? v.toFixed(2) : '–');
const pc = (v) => (Number.isFinite(v) ? `${Math.round(v * 100)} %` : '–');
const mmss = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}` : '–');
const PATHS = ['sword', 'bow', 'magic'];
const PNAME = { sword: 'Blade', bow: 'Hunter', magic: 'Mystic' };
const SK = ['novice', 'average', 'expert'];
const DEPTHS = [1, 2, 3, 4, 5, 6, 7, 8];
const TYPES = ['swarmer', 'warrior', 'caster', 'shade', 'brute', 'uber', 'elite'];
const table = (head, rows) => [`| ${head.join(' | ')} |`, `|${head.map((h, i) => (i ? '---:' : '---')).join('|')}|`, ...rows.map((r) => `| ${r.join(' | ')} |`)].join('\n');

const find = (c) => batches.filter((b) => Object.entries(c).every(([k, v]) => b.cfg[k] === v));
const runsOf = (c) => find(c).flatMap((b) => b.results.flatMap((r) => (r.chain ? [] : [r])));
const base = { route: 'thorough', loot: 'all', ascend: false, levels: 'balanced', mods: true };

const out = [];
const summary = {};
const P = (s = '') => out.push(s);
const total = sum(batches.map((b) => b.results.length));
P('# Seraphfall balance report');
P();
P(`Generated ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC from ${total} simulated runs (${batches.length} batches) by \`tools/balance\`. The game code in \`js/\` ran unchanged; only who fights whom and the player's dodging and aim are modelled (assumptions in \`tools/balance/engine.mjs\`, \`SKILLS\`).`);
P();

// ---------------------------------------------------------------- 1. survival
P('## 1. Survival: who dies where');
P();
const surv = [];
for (const path of PATHS) for (const skill of [...SK, 'afk']) {
  const rs = runsOf({ ...base, path, skill });
  if (!rs.length) continue;
  const deaths = rs.filter((r) => r.death);
  const byDepth = DEPTHS.map((L) => deaths.filter((r) => r.death.depth === L).length / rs.length);
  const causes = {};
  for (const r of deaths) causes[r.death.cause] = (causes[r.death.cause] || 0) + 1;
  const top = Object.entries(causes).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k, v]) => `${k} ${Math.round(v / deaths.length * 100)} %`).join(', ');
  surv.push([PNAME[path], skill, rs.length, pc(1 - deaths.length / rs.length), ...byDepth.map((v) => (v ? pc(v) : '·')), mmss(med(rs.filter((r) => r.win).map((r) => r.t))), top || '–']);
  (summary.survival ||= {})[`${path}/${skill}`] = { runs: rs.length, reachArchon: 1 - deaths.length / rs.length, deathByDepth: byDepth };
}
P(table(['Path', 'Skill', 'Runs', 'Reach the Archon', ...DEPTHS.map((L) => `† D${L}`), 'Run time', 'Killed by'], surv));
P();
P('"Reach the Archon" = cleared depths 1–8 up to the boss door. *afk* = semi-AFK: holds attack, never dodges or kites, heals late (`SKILLS.afk`). † D*n* = share of runs that die on depth *n*. Run time = median for survivors, incl. walking and town trips (no boss fight).');
P();

// ---------------------------------------------------------------- 2. depth by depth
P('## 2. Depth by depth (average skill, thorough)');
P();
for (const path of PATHS) {
  const rs = runsOf({ ...base, path, skill: 'average' });
  if (!rs.length) continue;
  P(`### ${PNAME[path]}`);
  P();
  const rows = [];
  for (const L of DEPTHS) {
    const ds = rs.map((r) => r.depth[L]).filter(Boolean);
    if (!ds.length) continue;
    const pressure = ds.map((d) => d.taken / Math.max(1, d.fightTime));
    rows.push([L, f0(mean(ds.map((d) => d.enemies))), mmss(med(ds.map((d) => d.time))), pc(mean(ds.map((d) => d.fightTime / d.time))), f0(med(ds.map((d) => d.dps))),
      f1(mean(ds.map((d) => d.lvlOut))), f2(q(ds.map((d) => d.minHp), 0.1)), f1(med(pressure)), f0(mean(ds.map((d) => d.items))), f1(mean(ds.map((d) => d.classUps))), f2(mean(ds.map((d) => d.forged))), f0(q(ds.map((d) => d.maxDry), 0.9))]);
    ((summary.depth ||= {})[path] ||= {})[L] = { dps: med(ds.map((d) => d.dps)), lvlOut: mean(ds.map((d) => d.lvlOut)), minHpP10: q(ds.map((d) => d.minHp), 0.1), items: mean(ds.map((d) => d.items)), classUps: mean(ds.map((d) => d.classUps)) };
  }
  P(table(['Depth', 'Enemies', 'Time', 'Fighting', 'Sheet DPS', 'Level out', 'Low HP p10', 'Dmg taken/s', 'Items', 'Class ups', 'Forged', 'Dry p90 (s)'], rows));
  P();
}
P('Sheet DPS = sustained single-target damage per second on entering the depth (no misses, no movement). Low HP p10 = the lowest life share in a fight, worst 10 % of runs. Class ups = drops that are a real upgrade (≥ 5 %) at the moment they drop. Forged = items re-forged by bad-luck protection. Dry p90 = longest stretch without a class upgrade (90th percentile).');

// ---------------------------------------------------------------- 2b. where the damage comes from
P('## 2b. Where the damage comes from');
P();
const SRC = ['melee', 'slam', 'gap', 'ranged', 'shade', 'aura', 'burst'];
const srcRows = [];
for (const path of PATHS) for (const skill of [...SK, 'afk']) {
  const rs = runsOf({ ...base, path, skill });
  if (!rs.length) continue;
  const ds = rs.flatMap((r) => Object.values(r.depth));
  const by = Object.fromEntries(SRC.map((k) => [k, sum(ds.map((d) => d.takenBy?.[k] || 0))]));
  const all = sum(Object.values(by)) || 1;
  const fight = sum(ds.map((d) => d.fightTime)) || 1;
  const big = ds.map((d) => d.bigHit || 0);
  srcRows.push([PNAME[path], skill, f1(all / fight), ...SRC.map((k) => (by[k] ? pc(by[k] / all) : '·')), pc(med(big)), pc(q(big, 0.9))]);
  ((summary.sources ||= {})[`${path}/${skill}`] = { perSec: all / fight, share: Object.fromEntries(SRC.map((k) => [k, by[k] / all])), bigHitMed: med(big), bigHitP90: q(big, 0.9) });
}
P(table(['Path', 'Skill', 'Dmg taken/s', ...SRC.map((k) => k[0].toUpperCase() + k.slice(1)), 'Biggest hit (med)', 'Biggest hit p90'], srcRows));
P();
P('Share of all damage taken (all depths, fighting time) by attack kind: melee swings, brute slams, gap closers (leaps and dashes that land), ranged bolts and volleys, shades, burning (Searing) auras and bursts (Volatile). Biggest hit = the largest single hit in a depth as a share of max life.');
P();

// ---------------------------------------------------------------- 3. time to kill
P('## 3. Time to kill (average skill)');
P();
P('Hits to kill, median, per enemy kind and depth. A Blade combo is ~3.2 swings per second, a Hunter ~2.5 arrows, a Mystic ~2.6 bolts plus bursts. "Elite" = named elites, "uber" = the Uber Elites (keybearer and stairs guardian).');
P();
for (const path of PATHS) {
  const rs = runsOf({ ...base, path, skill: 'average' });
  if (!rs.length) continue;
  P(`### ${PNAME[path]}`);
  P();
  const rows = DEPTHS.map((L) => [L, ...TYPES.map((k) => {
    const h = rs.flatMap((r) => r.depth[L]?.htk?.[k] || []);
    const t = rs.flatMap((r) => r.depth[L]?.ttk?.[k] || []);
    if (!h.length) return '·';
    (((summary.htk ||= {})[path] ||= {})[L] ||= {})[k] = { hits: med(h), ttk: med(t) };
    return `${f1(med(h))} (${f1(med(t))} s)`;
  })]);
  P(table(['Depth', ...TYPES], rows));
  P();
}
P('Seconds are counted from the first hit to the kill, so one hit is 0 s.');
P();

// ---------------------------------------------------------------- 4. levels
P('## 4. Character levels against the XP curve');
P();
P(`Design intent (data.js, ADR 0024): levels 2-5 on Normal (2 in depth 3, 5 in depth 6), 6 in the first third of Nightmare, 7 in its second third, ${MAX_CHAR_LEVEL} around the middle of Judgement (only once every named elite so far has fallen). This table covers Normal; see the ascend section for the rest.`);
P();
const lv = [];
for (const path of PATHS) for (const route of ['thorough', 'rush']) {
  const rs = runsOf({ ...base, route, path, skill: 'average' });
  if (!rs.length) continue;
  const at = (n) => rs.map((r) => r.levelAt.find((x) => x.lvl === n)).filter(Boolean);
  const row = [PNAME[path], route];
  for (let n = 2; n <= MAX_CHAR_LEVEL; n++) {
    const a = at(n);
    row.push(a.length ? `D${f1(med(a.map((x) => x.depth)))} · ${mmss(med(a.map((x) => x.t)))} · ${pc(a.length / rs.length)}` : 'never');
  }
  row.push(f0(med(rs.map((r) => r.final.xp))));
  lv.push(row);
}
P(table(['Path', 'Route', 'Level 2 (depth · time · share)', ...Array.from({ length: MAX_CHAR_LEVEL - 2 }, (_, i) => `Level ${i + 3}`), 'XP at the end'], lv));
P();
P(`XP at the end of each depth (mean, thorough; XP stops counting at level ${MAX_CHAR_LEVEL}). The table asks for ${XP_TABLE.slice(1).join(' / ')}.`);
P();
const xpRows = [];
for (const path of PATHS) {
  const rs = runsOf({ ...base, path, skill: 'average' });
  if (!rs.length) continue;
  xpRows.push([PNAME[path], ...DEPTHS.map((L) => f0(mean(rs.map((r) => r.depth[L]?.xpOut).filter(Number.isFinite))))]);
}
P(table(['Path', ...DEPTHS.map((L) => `D${L}`)], xpRows));
P();
P('XP the kills of each depth are worth, ignoring the level cap (mean, thorough), and the running total. This is the yardstick for a new XP table.');
P();
const rawRows = [];
for (const path of PATHS) {
  const rs = runsOf({ ...base, path, skill: 'average' });
  if (!rs.length) continue;
  let run = 0;
  const per = DEPTHS.map((L) => mean(rs.map((r) => r.depth[L]?.xpRaw).filter(Number.isFinite)));
  rawRows.push([PNAME[path], ...per.map((v) => { run += v || 0; return `${f0(v)} (${f0(run)})`; })]);
  (summary.xpRaw ||= {})[path] = per;
}
P(table(['Path', ...DEPTHS.map((L) => `D${L}`)], rawRows));
P();

// ---------------------------------------------------------------- 5. loot economy
P('## 5. Loot, dust and the Altar of Chance (average skill)');
P();
const lootRows = [];
for (const path of PATHS) for (const loot of ['all', 'upgrades']) {
  const rs = runsOf({ ...base, loot, path, skill: 'average' }).filter((r) => r.win);
  if (!rs.length) continue;
  const gam = rs.map((r) => r.gambles.length);
  const leg = rs.map((r) => r.gambles.filter((g) => g.legendary).length + Object.values(r.depth).reduce((s, d) => s + d.legendary, 0));
  const ser = rs.map((r) => r.gambles.filter((g) => g.t >= 4).length);
  const firstSer = rs.map((r) => r.gambles.find((g) => g.t >= 4)?.depth).filter(Boolean);
  lootRows.push([PNAME[path], loot, f0(mean(rs.map((r) => sum(Object.values(r.depth).map((d) => d.items))))), f0(mean(rs.map((r) => r.chests))), f0(mean(rs.map((r) => r.dustIn))), f1(mean(gam)), f1(mean(leg)), f1(mean(ser)), firstSer.length ? `D${f1(med(firstSer))}` : '–', f1(mean(rs.map((r) => r.final.forged)))]);
  ((summary.loot ||= {})[`${path}/${loot}`] = { items: mean(rs.map((r) => sum(Object.values(r.depth).map((d) => d.items)))), dust: mean(rs.map((r) => r.dustIn)), gambles: mean(gam), legendary: mean(leg), seraphic: mean(ser) });
}
P(table(['Path', 'Picks up', 'Items/run', 'Chests/run', 'Dust/run', 'Grand offerings', 'Legendary gems', 'Seraphic gems', 'First Seraphic', 'Forged/run'], lootRows));
P();
P('"all" sells every item that is no upgrade at the Altar of Sacrifice; "upgrades" only picks up upgrades and gems (the old gear it replaces is still sold). The simulated player always stakes the Grand offering (260 dust).');
P();
const gemRows = [];
const rsA = PATHS.flatMap((path) => runsOf({ ...base, path, skill: 'average' }));
for (const L of DEPTHS) {
  const ds = rsA.map((r) => r.depth[L]).filter(Boolean);
  const g = (t) => mean(ds.map((d) => d.gems[t] || 0));
  gemRows.push([L, f1(g(1)), f1(g(2)), f1(g(3)), f1(g(4)), f2(mean(ds.map((d) => d.legendary)))]);
}
P('Gems that drop in the dungeon per depth (all paths):');
P();
P(table(['Depth', 'Chipped', 'Flawless', 'Perfect', 'Seraphic', 'Legendary'], gemRows));
P();

// ---------------------------------------------------------------- 6. the Archon
P('## 6. The Archon (damage race)');
P();
const bossRows = [];
for (const path of PATHS) for (const skill of SK) {
  const rs = runsOf({ ...base, path, skill }).filter((r) => r.boss);
  if (!rs.length) continue;
  bossRows.push([PNAME[path], skill, f0(med(rs.map((r) => r.boss.hp))), f0(med(rs.map((r) => r.boss.dps))), f1(med(rs.map((r) => r.boss.ttk))), pc(mean(rs.map((r) => (r.boss.thorough ? 1 : 0)))), f1(mean(rs.map((r) => r.boss.lvl))), f0(med(rs.map((r) => r.boss.maxHp)))]);
  ((summary.boss ||= {})[`${path}/${skill}`] = { ttk: med(rs.map((r) => r.boss.ttk)), dps: med(rs.map((r) => r.boss.dps)) });
}
P(table(['Path', 'Skill', 'Archon life (both forms)', 'Sheet DPS', 'Seconds of pure damage', 'Thorough', 'Level', 'Max life'], bossRows));
P();
P('Seconds of pure damage = life of both forms / sheet DPS: the floor of the fight\'s length before phases, the shield, the Gaze and dodging stretch it.');
P();

// ---------------------------------------------------------------- 7. tiers
const asc = find({ ...base, ascend: true });
if (asc.length) {
  P('## 7. Ascending: Normal → Nightmare → Judgement with the same hero');
  P();
  const rows = [];
  for (const b of asc) {
    const chains = b.results.map((r) => r.chain);
    const reach = [0, 1, 2].map((t) => chains.filter((c) => c[t]?.win).length / chains.length);
    const died = [1, 2].map((t) => {
      const ds = chains.map((c) => c[t]).filter((r) => r && r.death).map((r) => r.death.depth);
      return ds.length ? `D${f1(med(ds))}` : '–';
    });
    const ttk = [1, 2].map((t) => f1(med(chains.map((c) => c[t]?.boss?.ttk).filter(Number.isFinite))));
    rows.push([PNAME[b.cfg.path], b.cfg.skill, chains.length, ...reach.map(pc), ...died, ...ttk]);
  }
  P(table(['Path', 'Skill', 'Chains', 'Clear Normal', 'Clear Nightmare', 'Clear Judgement', 'Death on NM (median depth)', 'Death on Judgement', 'Archon s (NM)', 'Archon s (Judgement)'], rows));
  P();
}

writeFileSync(join(dir, 'report.md'), out.join('\n') + '\n');
writeFileSync(join(dir, 'summary.json'), JSON.stringify(summary, null, 1));
console.log(`report: ${join(dir, 'report.md')}`);
