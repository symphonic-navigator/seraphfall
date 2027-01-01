// Seraphfall — the story films (docs/adr/0154-story-films.md).
// A narrated film stands before a difficulty: Mother Wenna before Normal. It plays while the first depth loads behind it.
// main.js calls preloadStory() when a hero is being chosen and playStory() when the run starts.
import { AudioState, VOL, setGain, setTrack, unlockAudio } from './audio.js';

// one film per difficulty tier (DIFFICULTIES); a tier without one starts straight away
const FILMS = { 0: 'assets/story/normal.mp4' };
const PLAY = { loud: 0.9, wait: 8000, fade: 0.5, hint: 5000, again: 3000, guard: 400 }; // loudness against the louder slider; ms without a new picture before the game goes on without the film

const ask = new URLSearchParams(location.search).get('story');
const wanted = ask ? ask !== 'off' : !navigator.webdriver; // the test browser only sees it when it asks (?story=on)
const padDown = () => { try { return [...navigator.getGamepads()].some((p) => p?.connected && p.buttons.some((b) => b.pressed)); } catch (e) { return false; } };
let kept = null; // { tier, v }: the film that is already loading

export function preloadStory(tier) {
  if (!wanted || !FILMS[tier] || kept?.tier === tier) return;
  const v = document.createElement('video');
  v.playsInline = true; v.preload = 'auto'; v.disablePictureInPicture = true; v.src = FILMS[tier];
  kept = { tier, v };
}

/** Plays the film of a tier over everything. Returns a promise for its end (or skip, or failure), or null where there is none. */
export function playStory(tier) {
  if (!wanted || !FILMS[tier]) return null;
  preloadStory(tier);
  const { v } = kept; kept = null;
  const box = document.createElement('div'); box.id = 'story';
  box.append(v, document.createElement('p')); document.body.appendChild(box);
  const line = box.lastChild, began = performance.now();
  let held = true, ended = false, armed = 0, silenced = false, moved = began, pos = 0, done;
  const over = new Promise((r) => { done = r; });
  const say = (text, ms) => { line.textContent = text; line.classList.add('on'); clearTimeout(say.t); say.t = setTimeout(() => line.classList.remove('on'), ms); };

  function end() {
    if (ended) return; ended = true;
    clearInterval(tick); clearTimeout(say.t); line.classList.remove('on'); v.pause();
    // the button that skipped must not reach the game: let it go first, but not for ever
    const from = performance.now();
    const leave = () => {
      if (padDown() && performance.now() - from < 900) { setTimeout(leave, 30); return; }
      for (const ev of EVENTS) removeEventListener(ev, press, true);
      done(); // the depth is built now, behind the black
      requestAnimationFrame(() => requestAnimationFrame(() => {
        box.style.transition = `opacity ${PLAY.fade}s`; box.style.opacity = 0; box.style.pointerEvents = 'none';
        setTimeout(() => { box.remove(); v.removeAttribute('src'); v.load(); }, PLAY.fade * 1000 + 50);
      }));
    };
    leave();
  }
  // one press may be a slip: the first one asks, the second skips, Escape skips at once
  function skip(now = false) {
    if (ended || performance.now() - began < PLAY.guard) return;
    if (now || performance.now() < armed) { end(); return; }
    armed = performance.now() + PLAY.again; say('Press again to skip', PLAY.again);
  }
  const EVENTS = ['keydown', 'pointerdown', 'pointerup', 'mousedown', 'click'];
  function press(e) {
    if (AudioState.away) return; // another window has the game: its own screen listens (onegame.js)
    if (e.type === 'keydown' && (e.ctrlKey || e.metaKey || e.altKey || /^(F\d+|Shift|Control|Alt|Meta|Tab)$/.test(e.key))) return;
    e.stopImmediatePropagation();
    if (silenced && /^(keydown|click)$/.test(e.type)) { silenced = false; unlockAudio(); v.muted = AudioState.muted; if (e.type === 'keydown') e.preventDefault(); return; } // the press that allows sound
    if (e.type === 'keydown') { e.preventDefault(); if (!e.repeat) skip(e.key === 'Escape'); } else if (e.type === 'pointerdown' && !silenced) skip();
  }
  for (const ev of EVENTS) addEventListener(ev, press, true);

  const start = () => v.play().catch((e) => {
    if (ended || e.name !== 'NotAllowedError' || v.muted) return; // no sound allowed yet (a run started by controller alone): the pictures still play
    v.muted = silenced = true; v.play().catch(() => {});
  });
  // a timer, not frames: building the depth or a hidden tab may stop those
  const tick = setInterval(() => {
    const t = performance.now(), down = padDown();
    if (down && !held) skip(); held = down;
    const away = document.hidden || AudioState.away;
    if (away) { if (!v.paused) v.pause(); moved = t; return; }
    if (v.paused && !v.ended && v.currentTime > 0) start();
    if (v.currentTime !== pos) { pos = v.currentTime; moved = t; }
    if (t - moved > PLAY.wait) { console.warn('story: the film does not go on, starting without it'); end(); }
  }, 50);
  v.addEventListener('ended', end); v.addEventListener('error', end);
  if (v.error) { end(); return over; }
  setTrack(null); // the title song fades under the first picture
  setGain(v, Math.min(1, Math.max(VOL.music, VOL.sfx) * PLAY.loud)); v.muted = AudioState.muted;
  say('Press twice to skip', PLAY.hint);
  start();
  return over;
}
