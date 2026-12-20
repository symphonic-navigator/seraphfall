// Runs the standard batch matrix in parallel, then writes the report.
//   node run-all.mjs [--runs 300] [--jobs 4] [--out out]
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { cpus } from 'node:os';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const RUNS = +opt('runs', 300), JOBS = +opt('jobs', cpus().length), OUT = opt('out', 'out');
rmSync(OUT, { recursive: true, force: true });

const jobs = [];
let seed = 1;
const add = (path, skill, extra = [], runs = RUNS, tag = '') => jobs.push(['--path', path, '--skill', skill, '--runs', String(runs), '--seed', String(seed++), ...extra, '--out', `${OUT}/${path}-${skill}${tag}.json`]);
for (const path of ['sword', 'bow', 'magic']) {
  for (const skill of ['novice', 'average', 'expert', 'afk']) add(path, skill);
  add(path, 'average', ['--route', 'rush'], Math.round(RUNS / 2), '-rush');
  add(path, 'average', ['--loot', 'upgrades'], Math.round(RUNS / 2), '-uploot');
  add(path, 'average', ['--ascend'], Math.round(RUNS / 3), '-ascend');
  add(path, 'expert', ['--ascend'], Math.round(RUNS / 3), '-ascend');
}

let next = 0, running = 0;
await new Promise((done) => {
  const pump = () => {
    if (next >= jobs.length && !running) return done();
    while (running < JOBS && next < jobs.length) {
      const a = jobs[next++]; running++;
      const ch = spawn(process.execPath, ['--no-warnings', '--import', './register.mjs', 'sim.mjs', ...a], { stdio: ['ignore', 'pipe', 'inherit'] });
      ch.stdout.on('data', (d) => process.stdout.write(String(d).split('\n').filter((l) => l && !l.includes('Multiple instances')).map((l) => l + '\n').join('')));
      ch.on('exit', (code) => { if (code) console.error('job failed:', a.join(' ')); running--; pump(); });
    }
  };
  pump();
});
await new Promise((ok) => spawn(process.execPath, ['report.mjs', OUT], { stdio: 'inherit' }).on('exit', ok));
