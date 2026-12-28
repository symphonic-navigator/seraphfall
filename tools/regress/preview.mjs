#!/usr/bin/env node
// The small things of the public preview (ADR 0148): settings on the title, the version line, the hero's voice switch, first
// steps on the gamepad, the first gem's hint, the elite counter, the help for the path in play, our own fonts.
//   node tools/regress/preview.mjs [root] [shot dir]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../..'));
const { chromium } = createRequire(import.meta.url)('playwright');
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.mp3': 'audio/mpeg' };
const server = createServer(async (req, res) => {
  const p = path.join(root, decodeURIComponent(new URL(req.url, 'http://x').pathname).replace(/\/$/, '/index.html'));
  let body;
  try { body = await readFile(p); } catch { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'content-type': types[path.extname(p)] || 'application/octet-stream' }); res.end(body);
}).listen(0);
const browser = await chromium.launch({ args: ['--use-gl=swiftshader'] });
let fail = 0;
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fail++; };
try {
  const page = await browser.newPage({ viewport: { width: 1200, height: 675 } });
  page.on('pageerror', (e) => { fail++; console.log('pageerror', e.message); });
  const foreign = []; page.on('request', (r) => { if (!/^(http:\/\/localhost|data:|blob:)/.test(r.url())) foreign.push(r.url()); });
  await page.addInitScript(() => { window.__pad = null; navigator.getGamepads = () => (window.__pad ? [window.__pad] : []); });
  await page.goto(`http://localhost:${server.address().port}/?nosave&wisp=off&mods=off&intro=off`);
  const ev = (f, a) => page.evaluate(f, a);
  const mode = (m) => page.waitForFunction((m) => window.__G?.mode === m, m, { timeout: 60000 });
  const shot = async (n) => { if (process.argv[3]) await page.screenshot({ path: path.join(process.argv[3], `${n}.png`) }); };
  const wait = (sec) => ev((sec) => new Promise((res) => { const t0 = __G.time; const f = () => (__G.time - t0 >= sec ? res() : requestAnimationFrame(f)); f(); }), sec);
  const press = async (k) => { await page.keyboard.press(k, { delay: 120 }); await page.waitForTimeout(150); };
  const sel = () => ev(() => document.querySelector('.screen.show .opt.sel')?.textContent || '');
  const to = async (re) => { for (let i = 0; i < 16 && !re.test(await sel()); i++) await press('ArrowDown'); return re.test(await sel()); };
  const rows = () => ev(() => [...document.querySelectorAll('#pause .opt')].filter((e) => e.offsetHeight).map((e) => e.textContent));
  await mode('title');

  // the title: version, language, own fonts
  const line = await ev(() => document.querySelector('#title .credits').textContent);
  check(/Preview \d+\.\d+\.\d+ · \d{4}-\d\d-\d\d/.test(line) && /Strong language/.test(line) && !/prototype/.test(line), `the title names version and language (${line.slice(0, 90)})`);
  check(await ev(async () => { await document.fonts.ready; return ['800 20px Cinzel', '600 20px Cinzel', '400 14px "Alegreya Sans"', '700 14px "Alegreya Sans"', '800 14px "Alegreya Sans"', '20px "IM Fell English"'].every((f) => document.fonts.check(f)) && [...document.fonts].length === 5; }), 'five fonts are loaded');
  check(!foreign.length, `nothing comes from another server (${foreign.join(' ')})`);
  check(!(await ev(() => /Feedback/.test(document.getElementById('titleMenu').textContent))), 'no Feedback entry without an address');
  await shot('title');

  // settings on the title
  check(await to(/Settings/), 'the title menu has Settings'); await press('Enter'); await mode('settings');
  const r = await rows(); await shot('settings');
  check(/Back to title/.test(r[0]) && r.length === 10 && !r.some((x) => /Abandon|Save and quit|Debug|Resume/.test(x)), `only rows that make sense without a run (${r.join(' | ')})`);
  await press('ArrowDown'); const v0 = await ev(() => JSON.parse(localStorage.getItem('seraphfall.vol') || '{"music":0.35}').music);
  await press('ArrowRight'); check(await ev(() => JSON.parse(localStorage.getItem('seraphfall.vol')).music) > v0, 'the music gets louder');
  check(await to(/Hero's voice/) && /On/.test(await sel()), "the hero's voice is on"); await press('ArrowLeft');
  check(/Off/.test(await sel()) && await ev(() => localStorage.getItem('seraphfall.heroVoice') === '0'), 'and can be switched off, remembered');
  await press('ArrowDown'); await press('Enter'); await mode('codex'); await press('Escape'); await mode('settings');
  check(await ev(() => document.getElementById('pause').classList.contains('show')), 'the Compendium leads back to the settings');
  await press('Escape'); await mode('title'); check(!(await ev(() => document.getElementById('pause').classList.contains('show'))), 'Esc leads back to the title');

  // a new hero with the gamepad
  await ev(() => { window.__btn = (i, on) => { window.__pad.buttons[i] = { pressed: on, value: on ? 1 : 0 }; }; window.__pad = { id: 'Xbox Wireless Controller', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) }; });
  const pad = async (i) => { await ev((i) => __btn(i, true), i); await page.waitForTimeout(250); await ev((i) => __btn(i, false), i); await page.waitForTimeout(250); };
  await to(/New hero/); await press('Enter'); await mode('class'); await shot('class');
  check(!/Resonance —/.test(await ev(() => document.querySelector('#classSel .hint').textContent)), 'the hero choice opens without Resonance');
  await pad(0); await mode('play');
  await ev(() => { __dbg.god(); for (const e of __G.enemies) { e.active = false; e.pos.x += 300; } }); await wait(0.5);
  const list = () => ev(() => { const e = document.getElementById('kbIntro'); return e.classList.contains('show') ? e.textContent : ''; });
  const l = await list(); await shot('steps');
  check(/First steps/.test(l) && /L stick: walk/.test(l) && /R stick: aim/.test(l) && !/F9|WASD/.test(l), `first steps on the gamepad (${l})`);
  const count = await ev(() => document.getElementById('eliteCount').textContent);
  check(/^☠ Elites 0\/\d+ here$/.test(count), `one count on the first depth (${count})`);

  // the voice is off in the run too
  check(await ev(async () => { const b = await import('./js/barks.js'); return !b.barkTown() && (b.setHeroVoice(true), true); }), 'no line is queued while the voice is off');

  // pause: help for the hunter only, and it is still the pause menu
  await pad(9); await mode('pause'); await shot('pause');
  const help = await ev(() => document.querySelector('#pause .controls').innerText);
  check(/Multishot/.test(help) && /7 s cooldown/.test(help) && !/Cleave|Mystic|Blade|Nova/.test(help), 'the help names only the Hunter\'s skills');
  check((await rows()).some((x) => /Abandon run/.test(x)) && /Resume/.test((await rows())[0]), 'the pause menu keeps its own rows');
  await pad(1); await mode('play');

  // the first gem
  await ev(async () => { const k = await import('./js/kbintro.js'); k.endKbIntro(); __dbg.gem?.(); });
  await ev(async () => { const it = await import('./js/data.js'); const p = __G.player; if (!p.bag.some((x) => x.kind === 'gem')) p.bag.push(it.makeGem('ruby', 2)); const i = await import('./js/inventory.js'); i.onInventoryChanged?.(); });
  await wait(1.6); const g = await list(); await shot('gem');
  check(/Your first gem/.test(g) && /Socket/.test(g), `the first gem says how it is socketed (${g})`);
  await pad(8); await mode('inv'); await page.waitForTimeout(300); await shot('inv');
  check(await ev(() => localStorage.getItem('seraphfall.gemHint') === '1'), 'opening the bag ends the hint');
} catch (e) { fail++; console.log('FAIL', e.message); } finally {
  await browser.close(); server.close();
}
console.log(fail ? `${fail} check(s) failed` : 'all checks passed');
process.exit(fail ? 1 : 0);
