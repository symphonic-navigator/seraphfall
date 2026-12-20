#!/usr/bin/env node
// Balancing Lab runner (ADR 0035): plays saved lab fights headless in Chromium (Playwright) through
// window.__lab, writes their combat logs and compares them with earlier runs.
//
//   node tools/lab/run.mjs                              every scenario in tools/lab/scenarios/
//   node tools/lab/run.mjs path/to/scenarios.json ...   those files (or directories)
//   --out DIR          where the logs go (default tools/lab/out)
//   --baseline DIR     compare each log with DIR/<name>.json: result and first diverging event
//   --save-baseline    write the logs to tools/lab/baselines/ (or --baseline DIR) as the new reference
//   --seeds N          run every scenario for N seeds (its seed, seed+1 ...) and report win rate and averages
//   --skill S          override the bot's skill (novice | average | expert)
//   --check            run every scenario twice and fail unless both logs are identical (determinism)
//   --url URL          use a running server instead of starting one (e.g. http://localhost:8000/)
//   --headed           show the browser
//   --experiment X     fight with experiment X (a name from the lab library or a JSON file { name, knobs })
//                      instead of each scenario's own; "none" fights as the game ships
//   --compare          with --experiment: run every scenario for --seeds seeds (default 10) with and without
//                      it and print both rows side by side
//
// A scenario file holds one scenario or a list: { name, character, situation, seed, bot: { skill }, maxTime }.
// character / situation are a name from the lab library or a full spec. A file may carry a `library`
// (as exported by the lab) that is imported first, so a file can be self-contained.
import { createServer } from 'node:http';
import { readFile, readdir, writeFile, mkdir, stat } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '../..');
const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) {
  console.error('Playwright is missing: run `pnpm install` in tools/lab (or install playwright globally).'); process.exit(2);
}

// ---------------------------------------------------------------- arguments
const args = process.argv.slice(2), files = [], opt = { out: path.join(here, 'out'), baseline: null, save: false, seeds: 1, skill: null, check: false, url: null, headed: false, experiment: undefined, compare: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--out') opt.out = path.resolve(args[++i]);
  else if (a === '--baseline') opt.baseline = path.resolve(args[++i]);
  else if (a === '--save-baseline') opt.save = true;
  else if (a === '--seeds') opt.seeds = Math.max(1, +args[++i] | 0);
  else if (a === '--skill') opt.skill = args[++i];
  else if (a === '--check') opt.check = true;
  else if (a === '--url') opt.url = args[++i];
  else if (a === '--headed') opt.headed = true;
  else if (a === '--experiment') { const x = args[++i]; opt.experiment = x === 'none' ? null : x.endsWith('.json') ? JSON.parse(await readFile(path.resolve(x), 'utf8')) : x; }
  else if (a === '--compare') opt.compare = true;
  else if (a === '-h' || a === '--help') { console.log(await readFile(fileURLToPath(import.meta.url), 'utf8').then((s) => s.split('\n').filter((l) => l.startsWith('//')).map((l) => l.slice(3)).join('\n'))); process.exit(0); }
  else files.push(path.resolve(a));
}
if (!files.length) files.push(path.join(here, 'scenarios'));
if (opt.save && !opt.baseline) opt.baseline = path.join(here, 'baselines');

async function scenarioFiles(list) {
  const out = [];
  for (const f of list) {
    const s = await stat(f);
    if (s.isDirectory()) out.push(...(await readdir(f)).filter((n) => n.endsWith('.json')).sort().map((n) => path.join(f, n)));
    else out.push(f);
  }
  return out;
}

// ---------------------------------------------------------------- a static server for the game
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.glb': 'model/gltf-binary', '.wav': 'audio/wav' };
function serve() {
  return new Promise((ok) => {
    const srv = createServer(async (req, res) => {
      try {
        const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
        const file = path.join(root, p.endsWith('/') ? `${p}index.html` : p);
        if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
        const body = await readFile(file);
        res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(body);
      } catch (e) { res.writeHead(404).end(); }
    });
    srv.listen(0, '127.0.0.1', () => ok(srv));
  });
}

// ---------------------------------------------------------------- comparing logs
const RESULT_KEYS = ['outcome', 'time', 'hp', 'mana', 'kills', 'dealt', 'taken', 'avoided', 'blocked', 'parried'];
function compare(a, b) {
  const diffs = [];
  for (const k of RESULT_KEYS) if (JSON.stringify(a.result?.[k]) !== JSON.stringify(b.result?.[k])) diffs.push(`${k} ${JSON.stringify(b.result?.[k])} -> ${JSON.stringify(a.result?.[k])}`);
  const n = Math.min(a.events.length, b.events.length);
  let first = -1;
  for (let i = 0; i < n; i++) if (JSON.stringify(a.events[i]) !== JSON.stringify(b.events[i])) { first = i; break; }
  if (first < 0 && a.events.length !== b.events.length) first = n;
  return { same: !diffs.length && first < 0, diffs, first, was: first >= 0 ? b.events[first] : null, now: first >= 0 ? a.events[first] : null };
}
const fileName = (name) => name.replace(/[^\w.-]+/g, '_');

// ---------------------------------------------------------------- run
const sha = (() => { try { return execSync('git rev-parse --short HEAD', { cwd: root }).toString().trim(); } catch (e) { return null; } })();
const scenarios = [];
for (const f of await scenarioFiles(files)) {
  const data = JSON.parse(await readFile(f, 'utf8'));
  const list = Array.isArray(data) ? data : data.scenarios || [data];
  for (const s of list) scenarios.push({ ...s, name: s.name || path.basename(f, '.json'), library: data.library || null });
}
if (!scenarios.length) { console.error('No scenarios found.'); process.exit(2); }

const srv = opt.url ? null : await serve();
const url = opt.url || `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ headless: !opt.headed, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(`${url}${url.includes('?') ? '&' : '?'}lab&nosave&mods=off`);
await page.waitForFunction(() => !!window.__lab, null, { timeout: 60000 });
await page.evaluate(() => window.__lab.ready());
const imported = new Set();
await mkdir(opt.out, { recursive: true });
if (opt.baseline && opt.save) await mkdir(opt.baseline, { recursive: true });

let failed = 0;
const rows = [];
for (const sc of scenarios) {
  if (sc.library && !imported.has(sc.library)) { await page.evaluate((lib) => window.__lab.importLibrary(lib), sc.library); imported.add(sc.library); }
  const spec = { character: sc.character, situation: sc.situation, seed: sc.seed ?? 1, bot: { ...(sc.bot || {}), ...(opt.skill ? { skill: opt.skill } : {}) }, maxTime: sc.maxTime, name: sc.name, ...(sc.inputs ? { driver: 'replay', inputs: sc.inputs } : {}) };
  if (opt.experiment !== undefined) spec.experiment = opt.experiment; else if (sc.experiment !== undefined) spec.experiment = sc.experiment;
  if (opt.compare) {
    const rowsC = await page.evaluate(([s, x, n]) => window.__lab.compareExperiment(s, x, n), [spec, spec.experiment, opt.seeds > 1 ? opt.seeds : 10]);
    for (const r of rowsC) rows.push({ scenario: sc.name, variant: r.label, won: `${r.won}/${r.runs}`, winTime: r.winTime, hpLeft: r.hpLeft, dps: r.dps, dtps: r.dtps, kpm: r.kpm, apm: r.apm });
    await writeFile(path.join(opt.out, `${fileName(sc.name)}.compare.json`), JSON.stringify({ scenario: sc.name, build: sha, spec, rows: rowsC }, null, 1));
    continue;
  }
  const t0 = Date.now();
  if (opt.seeds > 1) {
    const seeds = Array.from({ length: opt.seeds }, (_, i) => spec.seed + i);
    const res = await page.evaluate(([s, ss]) => window.__lab.runSeeds(s, ss), [spec, seeds]);
    const wins = res.filter((r) => r.outcome === 'victory');
    const avg = (xs, k) => (xs.length ? xs.reduce((a, r) => a + r[k], 0) / xs.length : 0);
    rows.push({ scenario: sc.name, runs: res.length, won: `${wins.length}/${res.length}`, time: avg(res, 'time').toFixed(1), hpLeftWins: avg(wins, 'hp').toFixed(0), dealt: avg(res, 'dealt').toFixed(0), taken: avg(res, 'taken').toFixed(0), leeched: avg(res, 'leeched').toFixed(0), kpm: avg(res, 'kpm').toFixed(1), apm: avg(res, 'apm').toFixed(0), ms: Date.now() - t0 });
    await writeFile(path.join(opt.out, `${fileName(sc.name)}.seeds.json`), JSON.stringify({ scenario: sc.name, build: sha, spec, results: res }, null, 1));
    continue;
  }
  const log = await page.evaluate((s) => window.__lab.run(s), spec);
  log.build = sha;
  const ms = Date.now() - t0;
  await writeFile(path.join(opt.out, `${fileName(sc.name)}.json`), JSON.stringify(log, null, 1));
  const r = log.result;
  const row = { scenario: sc.name, outcome: r.outcome, time: r.time, hp: `${r.hp}/${r.maxHp}`, dealt: r.dealt, taken: r.taken, events: log.events.length, ms };
  if (opt.check) {
    const again = await page.evaluate((s) => window.__lab.run(s), spec);
    const c = compare(again, log);
    row.check = c.same ? 'identical' : `DIFFERS at event ${c.first}`;
    if (!c.same) { failed++; console.log(`  ${sc.name}: second run differs`, c.diffs.join('; '), '\n    was', JSON.stringify(c.was), '\n    now', JSON.stringify(c.now)); }
  }
  if (opt.baseline && !opt.save) {
    try {
      const base = JSON.parse(await readFile(path.join(opt.baseline, `${fileName(sc.name)}.json`), 'utf8'));
      const c = compare(log, base);
      row.vsBaseline = c.same ? 'same' : `changed${c.first >= 0 ? ` from event ${c.first} (t=${c.now?.t ?? c.was?.t})` : ''}`;
      if (!c.same) console.log(`  ${sc.name}: ${c.diffs.join('; ') || 'same result, different events'}\n    was ${JSON.stringify(c.was)}\n    now ${JSON.stringify(c.now)}`);
    } catch (e) { row.vsBaseline = 'no baseline'; }
  }
  if (opt.save) await writeFile(path.join(opt.baseline, `${fileName(sc.name)}.json`), JSON.stringify(log, null, 1));
  rows.push(row);
}
console.table(rows);
if (errors.length) { console.log('Page errors:'); for (const e of errors) console.log('  ', e); }
await browser.close();
srv?.close();
process.exit(failed || errors.length ? 1 : 0);
