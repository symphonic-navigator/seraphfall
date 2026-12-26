// The end credits (docs/adr/0124-archon-finale.md): the Archon is gold dust, the picture goes dark, and Seraphfall's song plays
// once more, this time to its very last note. In the silence before the drop nothing is on the screen; on the drop the
// title stands there out of a white flash, as in the fight; the credits roll beside a parade of the cast (parade.js); the studio's name waits for its final blow.
// Everything follows the song's own clock (songAt), so a slow frame never pulls picture and music apart. One press ends
// it. The roll is one element moved as a whole on its own layer; no letter is turned or scaled (fd leak, ADR 0119).
import { G } from './state.js';
import { heroName } from './data.js';
import { In } from './input.js';
import { songAt, songPart, setTrack } from './audio.js';
import { SONG } from './seraphfall.js';
import { setNum as set } from './quote.js';
import { glyph } from './ui.js';
import { openParade, warmParade, runParade, closeParade, paradeState } from './parade.js';

const LEAD = 2.4;                               // the picture goes dark before the song begins
const at = (songSecond) => LEAD + songSecond - SONG.breath; // a second of the song on the scene's clock
export const CREDITS = {
  dark: 2.2,
  drop: at(SONG.drop), titleOut: at(56.68),     // four bars for the title
  roll: [at(57.5), at(81.5)],                   // from the first name to the last line's place in the middle
  studio: at(83.25), studioOut: at(88.2),       // the song's last blow, and its echo
  bars: 4 * 60 / SONG.bpm * 2,                  // each group of the parade stands for two bars, from the title's end to the last blow
  end: at(90.1), skipAfter: 1.5,
};
const OFF = typeof location !== 'undefined' && new URLSearchParams(location.search || '').get('opening') === 'off'; // tests
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };
const $ = (id) => (typeof document === 'undefined' ? null : document.getElementById(id));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

const PET = { bow: 'The Wolf', sword: 'The Puma', magic: 'The Owl' };
function lines() {
  const p = G.player, kills = G.run?.kills || 0, cast = [
    ['The Fallen Archon', 'as himself'], ['Seraphfall', 'as what hell made of him'], [`The ${esc(heroName(p))}`, 'who came all the way down for him'],
    ...(PET[p.path] ? [[PET[p.path], 'who carried the gems']] : []),
    ['Father Aldric', 'who prayed'], ['Mother Wenna', 'who knew'], ['Corvin Saltgrave', 'who took a cut'], ["Ha'penny", 'who had the last word'],
  ];
  const row = ([a, b]) => `<div class="cr"><b>${a}</b><i>${b}</i></div>`, head = (t) => `<h4>${t}</h4>`;
  return [
    head('Design and direction'), '<p>Chris Tidesson</p>',
    head('Code and staging'), '<p>Claude</p>',
    head('The cast'), ...cast.map(row),
    ...(kills > 0 ? [`<div class="cr"><b>${kills} denizen${kills === 1 ? '' : 's'} of the deep</b><i>who did not make it to the premiere</i></div>`] : []),
    head('Music, sounds and voices'), '<p>made with ElevenLabs</p>',
    head('Sculptures and textures'), '<p>made with Higgsfield and Tripo</p>',
    head('Engine'), '<p>three.js</p>',
    head('Lettering'), '<p>IM Fell English by Igino Marini</p>',
    '<p class="fine">The pyrotechnics were performed by trained seraphim.<br>Do not try this in your own heaven.</p>',
    '<p class="fine">No angels were harmed in the making of this game.<br>One was saved.</p>',
    '<p class="last">Thank you for playing.</p>',
  ].join('');
}

let S = null;
export const creditsRun = () => !!S;
/** Plays the credits, then calls done(). Returns false when there is nothing to stage (tests, the Lab). */
export function startCredits(done) {
  const el = $('credits');
  if (OFF || G.lab || S || !el) return false;
  G.mode = 'credits'; G.bigmap = false; G.shake = 0;
  document.body.classList.add('opening', 'credits');
  el.querySelector('.croll').innerHTML = lines(); el.querySelector('.csk').innerHTML = `${glyph('confirm')} Skip`;
  const q = (c) => el.querySelector(c);
  S = { done, el, t: 0, t0: performance.now(), run: G.run, dark: q('.cd'), glow: q('.cg'), cv: q('.ce'), title: q('.ct'), roll: q('.croll'), studio: q('.cs'), cast: q('.cp'), names: '', flash: q('.cf'), skip: q('.csk'), embers: [] };
  openParade();
  el.classList.add('show'); draw();
  return true;
}
/** Leaves nothing behind; also called when the run is torn down in the middle of it. */
export function dropCredits() {
  if (!S) return;
  const s = S; S = null;
  for (const e of [s.dark, s.glow, s.cv, s.title, s.roll, s.studio, s.flash, s.skip, s.cast]) set(e, 'opacity', 0);
  closeParade();
  s.el.classList.remove('show'); s.roll.innerHTML = '';
  document.body.classList.remove('opening', 'credits');
  setTrack(null); // skipped, the song fades out; the win screen brings its own
  if (s.run === G.run && G.run?.startTime) G.run.startTime += performance.now() - s.t0; // the run ended with the fight, not with its credits
  return s.done;
}
export function updateCredits(rawDt) {
  if (!S) { G.mode = 'play'; return; }
  const C = CREDITS;
  if (S.hold !== undefined) S.t = S.hold; else S.t += Math.min(0.25, rawDt);
  if (S.t >= LEAD && !S.song) { S.song = true; setTrack(SONG.track, true); songPart(SONG.track, { from: SONG.breath, to: Infinity, once: true, at: SONG.breath, cut: 0.05 }); }
  const heard = S.song && S.hold === undefined ? songAt(SONG.track) : null;
  if (heard !== null && heard >= SONG.breath - 0.5) { const d = at(heard) - S.t; S.t += Math.abs(d) > 0.4 ? d : d * 0.2; }
  if ((S.t > C.skipAfter && (In.pressed.confirm || In.pressed.back || In.pressed.pause)) || S.t >= C.end) { const done = dropCredits(); G.mode = 'play'; done(); return; }
  draw(rawDt);
}

function draw(dt = 0) {
  const C = CREDITS, t = S.t, l = t - C.drop, beat = l * SONG.bpm / 60, on = l >= 0 && t < C.studio;
  const pulse = on ? Math.exp(-3 * (beat % 1)) * (Math.floor(beat) % 4 ? 0.55 : 1) : 0, burn = on ? sm(l / 0.1) * (1 - 0.75 * sm((t - at(76.75)) / 5)) : Math.exp(-Math.max(0, t - C.studio) * 1.1) * (t >= C.studio ? 1 : 0);
  // the parade: built and drawn unseen while it is black, then a new group every two bars
  const p0 = C.drop + 2 * C.bars; let cast = { show: 0 };
  if (t >= C.dark && t < p0 - 0.1) warmParade(); else cast = runParade(t < C.dark ? -1 : t - p0, C.bars, dt, pulse);
  if (cast.label && S.names !== cast.label.join()) { S.names = cast.label.join(); S.cast.innerHTML = cast.label.map((n) => `<span>${esc(n)}</span>`).join(''); }
  set(S.cast, 'opacity', cast.show);
  set(S.dark, 'opacity', sm(t / C.dark) * (1 - cast.show)); // the group stands behind it, on the game's own canvas
  set(S.flash, 'opacity', l < 0 ? 0 : 0.97 * (1 - sm((l - 0.3) / 1.1)));
  set(S.glow, 'opacity', burn * (0.4 + 0.6 * pulse));
  set(S.title, 'opacity', l < 0 ? 0 : 1 - sm((t - C.titleOut) / 0.9));
  if (S.h === undefined || S.w !== S.el.clientWidth) { S.w = S.el.clientWidth; S.view = S.el.clientHeight; S.h = S.roll.offsetHeight; }
  // linear, as credits are; the last line stops in the middle of the picture and goes out before the final blow
  const k = cl((t - C.roll[0]) / (C.roll[1] - C.roll[0])), y = S.view * (1 - k) + (S.view * 0.54 - S.h) * k;
  S.roll.style.transform = `translate3d(0,${y.toFixed(1)}px,0)`;
  set(S.roll, 'opacity', t < C.roll[0] ? 0 : 1 - sm((t - C.studio + 1) / 0.9));
  set(S.studio, 'opacity', sm((t - C.studio) / 0.08) * (1 - sm((t - C.studioOut) / 1.6)));
  set(S.skip, 'opacity', 0.5 * sm((t - C.skipAfter) / 0.5) * (1 - sm((t - 7) / 1.5)));
  embers(dt, burn, pulse);
}

// ---------------------------------------------------------------- embers rising out of the fire below the picture
let dot = null;
function embers(dt, burn, pulse) {
  const cv = S.cv, W = Math.round(cv.clientWidth), H = Math.round(cv.clientHeight), g = cv.getContext('2d');
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  if (!dot) {
    dot = document.createElement('canvas'); dot.width = dot.height = 32; const d = dot.getContext('2d'), q = d.createRadialGradient(16, 16, 0, 16, 16, 16);
    q.addColorStop(0, 'rgba(255,246,214,1)'); q.addColorStop(0.25, 'rgba(255,190,90,.85)'); q.addColorStop(1, 'rgba(255,80,10,0)'); d.fillStyle = q; d.fillRect(0, 0, 32, 32);
  }
  g.clearRect(0, 0, W, H); set(cv, 'opacity', 1); g.globalCompositeOperation = 'lighter';
  for (let n = dt * burn * (24 + 190 * pulse); n > 0 && S.embers.length < 220; n--) if (n >= 1 || Math.random() < n) S.embers.push({ x: Math.random(), y: 1.02, v: 0.1 + Math.random() * 0.3, s: 1.5 + Math.random() * 4, p: Math.random() * 6.28, a: 1, f: 0.18 + Math.random() * 0.3 });
  for (const e of S.embers) {
    e.y -= e.v * dt; e.p += dt * 2; e.a -= e.f * dt; const s = e.s * H / 500, a = Math.max(0, e.a) * (0.75 + 0.25 * Math.sin(e.p * 5));
    g.globalAlpha = a; g.drawImage(dot, (e.x + Math.sin(e.p) * 0.012) * W - s, e.y * H - s, s * 2, s * 2);
  }
  S.embers = S.embers.filter((e) => e.a > 0 && e.y > -0.05); g.globalAlpha = 1;
}
if (typeof window !== 'undefined') window.__credits = { state: () => S && { t: S.t, song: songAt(SONG.track), parade: paradeState(), names: S.names }, at: (t) => { if (S) S.t = t; }, hold: (t) => { if (S) S.hold = t; }, CREDITS }; // tests: jump, or stand still at a second
