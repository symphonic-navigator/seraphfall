// Music (ElevenLabs tracks, crossfaded per biome and at every loop seam) and synthesized SFX via WebAudio.

let ctx = null, master = null, sfxBus = null;
const tracks = {};
let current = null;
// user volumes (0..1), remembered in this browser
export const VOL = { music: 0.35, sfx: 0.7 };
try { Object.assign(VOL, JSON.parse(localStorage.getItem('seraphfall.vol') || '{}')); } catch (e) { /* storage unavailable */ }
export function setVol(k, v) {
  VOL[k] = Math.round(Math.max(0, Math.min(1, v)) * 10) / 10;
  try { localStorage.setItem('seraphfall.vol', JSON.stringify(VOL)); } catch (e) { /* ignore */ }
  if (sfxBus) sfxBus.gain.value = 0.8 * VOL.sfx;
  return VOL[k];
}
// one switch that silences music and effects alike, remembered in this browser
export const AudioState = { unlocked: false, muted: false, away: false }; // away: another window plays (onegame.js, ADR 0129)
try { AudioState.muted = localStorage.getItem('seraphfall.muted') === '1'; } catch (e) { /* storage unavailable */ }
const masterGain = () => (AudioState.muted || AudioState.away ? 0 : 0.7);

// every music track, in the order the debug menu's music player lists them. `files` makes a track a playlist: at each
// seam it moves on to the next song (ADR 0125); without it the track loops music/<id>.mp3. `top`: a fight's song starts
// with the fight, so a second try hears it from the top and not from where the last one ended (ADR 0133)
export const MUSIC_TRACKS = [
  { id: 'title', name: 'Title', use: 'the title screen and its menus' },
  { id: 'town', name: 'Town', use: 'the hub town by day' },
  { id: 'townnight', name: 'Town (night)', use: 'the hub town by night' },
  { id: 'forest', files: ['forest', 'forest2', 'forest3'], name: 'Forest', use: 'depths 1-2' },
  { id: 'cellar', files: ['cellar', 'cellar2'], name: 'Cellar', use: 'depths 3-4' },
  { id: 'hell', files: ['hell', 'hell2'], name: 'Hell', use: 'depths 5-6' },
  { id: 'heaven', files: ['heaven', 'heaven2'], name: 'Heaven', use: 'depths 7-8, victory' },
  { id: 'boss', top: true, name: 'Boss', use: 'the Fallen Archon' },
  { id: 'bossdark', name: 'Boss (dark)', use: "the Archon's true form" },
];
export const currentTrack = () => current;
// Seamless loops: each track has two <audio> voices. Shortly before the playing voice ends, the other
// one starts from the top and the two crossfade (equal power), so the seam never cuts or pops.
export const LOOP = {
  xfade: 4,     // seconds of overlap at the loop seam
  tail: 0.7,    // the files end in ~0.6 s of silence; start the fade before it
  switch: 2.5,  // seconds for a crossfade between two tracks (biome change, boss)
};
const eqPow = (k) => Math.sin(Math.max(0, Math.min(1, k)) * Math.PI / 2);
const voice = (t) => t.els[t.cur];
const songUrl = (file) => `music/${file}.mp3`;
// a playlist's resting voice holds the next song, so the seam crossfades into it
function cueNext(t) {
  if (t.files.length < 2) return;
  const el = t.els[1 - t.cur], i = (t.song + 1) % t.files.length;
  if (el._song !== i) { el._song = i; el.src = songUrl(t.files[i]); }
}
// The last song heard of each playlist, remembered in this browser: a page opened anew goes on with the song after it.
// Otherwise every reload would begin with the first song again (ADR 0125).
const HEARD = 'seraphfall.songs';
let heard = {};
try { heard = JSON.parse(localStorage.getItem(HEARD) || '{}') || {}; } catch (e) { /* storage unavailable */ }
const firstSong = (name, files) => (files.indexOf(heard[name]) + 1) % files.length;
function keepHeard(name) {
  const t = tracks[name]; if (!t || t.files.length < 2 || heard[name] === t.files[t.song]) return;
  heard[name] = t.files[t.song];
  try { localStorage.setItem(HEARD, JSON.stringify(heard)); } catch (e) { /* ignore */ }
}
// iPhones and iPads ignore an audio element's volume (it is the hardware's): fades, the sliders and even mute would do
// nothing there. So on such a device the songs run through a gain node each (ADR 0136).
const volumeWorks = (() => { try { const a = new Audio(); a.volume = 0.5; return a.volume === 0.5; } catch (e) { return true; } })();
export function setGain(el, v) {
  if (volumeWorks) { el.volume = v; return; }
  if (!ctx) return;
  if (!el._gain) { el._gain = ctx.createGain(); ctx.createMediaElementSource(el).connect(el._gain); el._gain.connect(ctx.destination); }
  el._gain.gain.value = v;
}
// which file of a track is playing (playlists move through theirs)
export const currentSong = () => { const t = tracks[current]; return t ? t.files[t.xf !== null ? (t.song + 1) % t.files.length : t.song] : null; };
// playback position of a track in seconds ({ t, dur }), for the music player
export function trackPos(name) {
  const t = tracks[name]; if (!t) return { t: 0, dur: 0 };
  const el = voice(t);
  return { t: el.currentTime || 0, dur: Number.isFinite(el.duration) ? el.duration : 0 };
}
// jump the playing track to `sec` seconds before its loop seam (debug: hear the crossfade)
export function nearSeam(sec = 6) {
  const t = tracks[current]; if (!t) return false;
  const el = voice(t); if (!Number.isFinite(el.duration)) return false;
  endLoop(t, true);
  el.currentTime = Math.max(0, el.duration - LOOP.tail - LOOP.xfade - sec);
  return true;
}

function startLoop(t, at = t.part?.from ?? 0, fade = t.part?.fade ?? LOOP.xfade) {
  cueNext(t);
  const next = t.els[1 - t.cur];
  next.currentTime = at; next.play().catch(() => {});
  t.xf = 0; t.xfAt = at; t.xfLen = fade;
}
// A fight can own a section of its song (Seraphfall, seraphfall.js): the track loops between `from` and `to` with a seam of
// `fade` seconds; `at` jumps there now, crossfading over `cut` seconds; `once` plays to the end of the file and stops (the
// credits). Changing the track ends it.
export function songPart(name, { from, to, fade = LOOP.xfade, at = null, cut = 0.2, once = false }) {
  const t = tracks[name]; if (!t) return;
  t.part = { from, to, fade, once };
  if (at === null || current !== name || voice(t).paused) return;
  endLoop(t); startLoop(t, at, cut);
}
// where a playing track is, in seconds; null while it can't be heard running
export function songAt(name) {
  const t = tracks[name]; if (!t || current !== name) return null;
  const el = t.xf !== null ? t.els[1 - t.cur] : voice(t);
  return el.paused || el.seeking || el.readyState < 3 ? null : el.currentTime;
}
// finish a running seam crossfade: the new voice takes over (or, with `abort`, the old one stays)
function endLoop(t, abort = false) {
  if (t.xf === null) return;
  const from = t.els[t.cur], to = t.els[1 - t.cur];
  const stop = abort ? to : from;
  stop.pause(); stop.currentTime = 0;
  if (!abort) { t.cur = 1 - t.cur; t.song = (t.song + 1) % t.files.length; cueNext(t); if (tracks[current] === t) keepHeard(current); }
  t.xf = null;
}

export function initAudio() {
  for (const { id: name, files = [name], top = false } of MUSIC_TRACKS) {
    const song = firstSong(name, files);
    const mk = () => { const a = new Audio(songUrl(files[song])); a._song = song; a.loop = false; a.preload = 'auto'; a.volume = 0; return a; };
    const t = { els: [mk(), mk()], files, top, song, cur: 0, xf: null, vol: 0, target: 0 };
    t.els[1].preload = 'none';
    // safety net: frames stop in a background tab, so a voice can run out before the crossfade starts
    t.els.forEach((a, i) => a.addEventListener('ended', () => {
      if (i !== t.cur || t.target === 0 || t.part?.once) return;
      if (t.xf === null) startLoop(t);
      endLoop(t);
      if (document.hidden) voice(t).volume = t.els[1 - t.cur].volume;
    }));
    tracks[name] = t;
  }
}

export function unlockAudio() {
  try {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = masterGain(); master.connect(ctx.destination);
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.8 * VOL.sfx; sfxBus.connect(master);
    }
    loadSamples();
    if (ctx.state === 'suspended') ctx.resume();
    AudioState.unlocked = ctx.state !== 'suspended';
    if (current && !tracks[current].hold) voice(tracks[current]).play().catch(() => {});
  } catch (e) { /* audio unavailable */ }
}

// name null fades every track out; fromStart rewinds the new track (music player)
export function setTrack(name, fromStart = false) {
  if (current !== name && tracks[name]?.top) fromStart = true;
  if (fromStart && tracks[name]) { endLoop(tracks[name], true); voice(tracks[name]).currentTime = 0; tracks[name].part = null; }
  if (current === name) return;
  current = name;
  for (const [k, t] of Object.entries(tracks)) {
    t.target = k === name ? 1 : 0; t.part = null; t.hold = null; t.rise = LOOP.switch;
    if (k === name) { voice(t).play().catch(() => {}); t.els[1 - t.cur].preload = 'auto'; cueNext(t); }
  }
  keepHeard(name);
}

// the playing track starts again from the top, `delay` seconds from now and rising over `rise` seconds: the title song
// waits until the intro's last blow has rung out (ADR 0145). Another track set meanwhile ends the wait.
export function songAfter(name, delay, rise) {
  const t = tracks[name]; if (!t || current !== name) return;
  endLoop(t, true); voice(t).pause(); voice(t).currentTime = 0; t.vol = 0;
  t.hold = { at: performance.now() + delay * 1000, rise };
}

export function setMuted(on) {
  AudioState.muted = !!on;
  try { localStorage.setItem('seraphfall.muted', on ? '1' : '0'); } catch (e) { /* ignore */ }
  if (master) master.gain.value = masterGain();
  return AudioState.muted;
}
export function setAway(on) {
  AudioState.away = on; if (master) master.gain.value = masterGain();
  if (on) for (const t of Object.values(tracks)) for (const el of t.els) { setGain(el, 0); el.pause(); }
}
export function toggleMute() { return setMuted(!AudioState.muted); }

// silence the music for a moment. Only for something that happens once in a fight: before every Hymn and Approach it cut the
// song to pieces (Chris, ADR 0128)
let duckT = 0, duckK = 1, duckTo = 0;
// `to`: how much of it stays (Nightmare's whispers only push it back a little, ADR 0135)
export function duckMusic(sec, to = 0) { duckTo = duckT > 0 ? Math.min(duckTo, to) : to; duckT = Math.max(duckT, sec); }
let lastAudioT = 0;
export function updateAudio(dt) {
  // music fades run on wall-clock time like the music itself (game dt is clamped on slow frames)
  const now = performance.now(), fadeDt = lastAudioT ? Math.min(0.25, (now - lastAudioT) / 1000) : dt;
  lastAudioT = now;
  duckT -= dt;
  duckK += ((duckT > 0 ? duckTo : 1) - duckK) * Math.min(1, dt * (duckT > 0 ? (duckTo ? 3 : 14) : 1.5));
  const out = VOL.music * duckK * (AudioState.muted ? 0 : 1);
  for (const t of Object.values(tracks)) {
    if (t.hold) {
      if (now < t.hold.at) continue;
      t.rise = t.hold.rise; t.hold = null; if (!AudioState.away) voice(t).play().catch(() => {});
    }
    t.vol += Math.sign(t.target - t.vol) * Math.min(Math.abs(t.target - t.vol), fadeDt / (t.rise || LOOP.switch));
    const a = voice(t), b = t.els[1 - t.cur];
    if (t.vol <= 0.001 && t.target === 0) {
      endLoop(t); // finish a seam that was still fading, then rest
      for (const el of t.els) { setGain(el, 0); if (!el.paused) el.pause(); }
      continue;
    }
    // loop seam: start the other voice before this one runs out, then crossfade
    const dur = a.duration;
    if (t.xf === null && !a.paused && Number.isFinite(dur) && dur > 3 * LOOP.xfade
      && a.currentTime >= (t.part?.to ?? dur - LOOP.tail - LOOP.xfade)) startLoop(t);
    let ga = 1, gb = 0;
    if (t.xf !== null) {
      // follow the new voice's own clock, so the fade stays in step even when frames are slow
      t.xf = Math.max(t.xf, (b.currentTime - t.xfAt) / t.xfLen);
      ga = eqPow(1 - t.xf); gb = eqPow(t.xf);
      if (t.xf >= 1 || a.ended) { endLoop(t); ga = 0; gb = 1; }
    }
    const g = eqPow(t.vol) * out;
    // endLoop may have swapped the voices: write gains by element, not by slot
    setGain(a, Math.max(0, Math.min(1, ga * g)));
    setGain(b, Math.max(0, Math.min(1, gb * g)));
  }
  if (ctx) AudioState.unlocked = ctx.state === 'running';
}

// ------------------------------------------------------------- synth helpers
let noiseBuf = null;
function noise() {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 0.6, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; return s;
}
function env(g, t, a, peak, d) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + a);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
}
function tone(type, f0, f1, dur, vol, delay = 0) {
  const t = ctx.currentTime + delay;
  const o = ctx.createOscillator(); o.type = type;
  o.frequency.setValueAtTime(f0, t);
  o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = ctx.createGain(); env(g, t, 0.005, vol, dur);
  o.connect(g); g.connect(sfxBus); o.start(t); o.stop(t + dur + 0.05);
}
function hiss(freq, q, dur, vol, type = 'bandpass', delay = 0, f1) {
  const t = ctx.currentTime + delay;
  const n = noise(); const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (f1) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain(); env(g, t, 0.004, vol, dur);
  n.connect(f); f.connect(g); g.connect(sfxBus); n.start(t); n.stop(t + dur + 0.05);
}

// ------------------------------------------------------------- sampled SFX (ElevenLabs), synth as fallback
const SAMPLE_KEYS = ['swing', 'swing3', 'hit', 'hitMyth', 'bow', 'arrowHit', 'spell', 'burst', 'heal', 'dodge', 'hurt',
  'enemyDie', 'enemyShoot', 'slam', 'pickup', 'loot', 'key', 'door', 'chest', 'cleanse', 'stairs', 'bossRoar', 'bossShot',
  // animal companions (companion.js): the wolf, the puma, the owl
  'petHowl', 'petYip', 'petPurr', 'petChirp', 'petHoot',
  // the Archon (horror edition)
  'porcelain', 'scream', 'choirInhale', 'crawl', 'wingTear', 'heartbeat', 'thanks', 'lastWords', 'lastWordsJudgement',
  // game feel pass: kills, heavy hits, drops by grade
  'killBurst', 'hitHeavy', 'itemLand', 'lootRare', 'lootEpic',
  // upgrade signals: a drop that beats what you wear
  'upgrade',
  // upgrade gain floater bursting (gains.js, ADR 0062): Chris' pick, take 1
  'gainPop',
  // ghost glide (wraiths, Blinking elites)
  'ghostFlicker', 'ghostGlide',
  // breakable crates / barrels and the magic dust they sometimes hold
  'woodHit', 'woodBreak', 'dustChime',
  // the Hunter's snare trap
  'trapSnap', 'trapSet',
  // sound rework (2026-12-19): formerly synth-only cues
  'nomana', 'wisp', 'confirm', 'clear', 'victory', 'die',
  // inventory: putting gear on (armor and shields, weapons, rings and amulets)
  'equipArmor', 'equipWeapon', 'equipJewel',
  // picking loot up: plain gear and gems vs notable/glorious drops (ADR 0044)
  'pickItem', 'pickValuable',
  // buffs kicking in: the Hunter's Fury and the Blade's Riposte (perfect block)
  'fury', 'riposte',
  // a critical hit (ADR 0060): anvil ring + glass and spark shatter, on top of the normal hit sound
  'crit',
  // the post mortem on the death screen: one toll per point (ADR 0092)
  'postMortem',
  // mimics (mimic.js): waking up, the bite, the tongue, the lid lifting a crack
  'mimicWake', 'mimicBite', 'mimicTongue', 'mimicPeek',
  // the Archon's opening (opening.js, ADR 0120): heartbeats + whisper in one piece, heaven falling apart
  'archonDark', 'archonCollapse',
  // ... its rubble, from the first hall to the last, and the crack of a single hall (ADR 0120)
  'heavenFall', 'heavenSlab1', 'heavenSlab2',
  // the flames that make him Seraphfall, and the mask that mends in his death (archonscenes.js, ADR 0123)
  'archonFlame1', 'archonFlame2', 'archonFlame3', 'archonMend',
  // the pyro of Seraphfall's song (pyro.js, ADR 0124)
  'pyroBig', 'pyroJet'];
// per-key gain so frequent sounds don't dominate
const SAMPLE_GAIN = {
  hit: 0.55, hitMyth: 0.5, pickup: 0.45, arrowHit: 0.5, swing: 0.7, swing3: 0.85, bow: 0.65, enemyShoot: 0.45,
  ghostFlicker: 0.45, ghostGlide: 0.55, woodHit: 0.6, woodBreak: 0.7, dustChime: 0.55,
  killBurst: 0.6, hitHeavy: 0.7, itemLand: 0.45, lootRare: 0.8, lootEpic: 1.0, upgrade: 0.85, gainPop: 0.5,
  equipArmor: 0.8, equipWeapon: 0.75, equipJewel: 0.8, pickItem: 0.5, pickValuable: 0.85, fury: 0.85, riposte: 0.9, crit: 0.75, postMortem: 0.7,
  trapSet: 0.6, nomana: 0.7, wisp: 0.6, confirm: 0.6, clear: 0.8, victory: 0.9, die: 1.0,
  petHowl: 0.45, petYip: 0.45, petPurr: 0.55, petChirp: 0.5, petHoot: 0.45,
  mimicWake: 0.95, mimicBite: 0.85, mimicTongue: 0.75, mimicPeek: 1.6,
  archonDark: 1, archonCollapse: 0.8, heavenFall: 1.25, heavenSlab1: 0.9, heavenSlab2: 0.9, archonFlame1: 0.85, archonFlame2: 0.95, archonFlame3: 1.1, archonMend: 1.2, pyroBig: 1.1, pyroJet: 0.4,
  bossShot: 0.35, thanks: 1.4, lastWords: 1.4, lastWordsJudgement: 1.4, scream: 0.9, crawl: 0.8, dodge: 0.6, enemyDie: 0.6, loot: 0.6, hurt: 0.8, slam: 0.9, burst: 0.8, spell: 0.7,
};
const buffers = {};
let samplesRequested = false;
function loadSamples() {
  if (samplesRequested || !ctx) return;
  samplesRequested = true;
  for (const k of SAMPLE_KEYS) {
    fetch(`sfx/${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => ctx.decodeAudioData(ab)).then((b) => { buffers[k] = b; })
      .catch(() => { /* keep synth fallback for this key */ });
  }
}
const VOICE_LINES = new Set(['thanks', 'lastWords', 'lastWordsJudgement', 'archonDark', 'archonCollapse', 'heavenFall', 'archonFlame1', 'archonFlame2', 'archonFlame3', 'archonMend', 'pyroBig']); // spoken lines and scenes keep their pitch
function playSample(name, k = 1) {
  const b = buffers[name]; if (!b) return false;
  const src = ctx.createBufferSource(); src.buffer = b;
  src.playbackRate.value = VOICE_LINES.has(name) ? 1 : 0.93 + Math.random() * 0.14;
  const g = ctx.createGain(); g.gain.value = (SAMPLE_GAIN[name] ?? 0.75) * k;
  src.connect(g); g.connect(sfxBus); src.start();
  if (VOICE_LINES.has(name)) voiceEnd = Math.max(voiceEnd, ctx.currentTime + b.duration);
  return true;
}
// a long piece of a staged scene: returns a function that ends it early with a quick fade (nothing to end while it can't sound)
export function playScene(name) {
  const b = buffers[name]; if (!b || ctx?.state !== 'running') return null;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = b; g.gain.value = SAMPLE_GAIN[name] ?? 0.75;
  src.connect(g); g.connect(sfxBus); src.start();
  voiceEnd = Math.max(voiceEnd, ctx.currentTime + b.duration);
  return () => { const t = ctx.currentTime; g.gain.setTargetAtTime(0, t, 0.05); src.stop(t + 0.3); voiceEnd = t + 0.3; };
}
// ---- the heroes' barks (barks.js, ADR 0108): sfx/barks/<hero>_<key>.mp3, fetched once that hero plays
const BARK_GAIN = 0.7;
const voices = {}, voicesRequested = new Set();
let voiceEnd = 0; // when the voice speaking now (a bark or the Archon) falls silent, on the audio clock
export function loadVoice(hero, keys) {
  if (!ctx || voicesRequested.has(hero)) return;
  voicesRequested.add(hero);
  for (const k of keys) {
    fetch(`sfx/barks/${hero}_${k}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => ctx.decodeAudioData(ab)).then((b) => { voices[`${hero}_${k}`] = b; })
      .catch(() => { /* this line stays unsaid */ });
  }
}
export const voiceBusy = () => !!ctx && ctx.currentTime < voiceEnd;
// is anybody going to hear it? With the sound off a one-time line is kept for later
export const voiceAudible = () => !AudioState.muted && VOL.sfx > 0;
// speaks the line and returns its length in seconds, or 0 while it can't (still loading, audio locked)
export function playVoice(hero, key, k = 1) {
  const b = voices[`${hero}_${key}`];
  if (!b || ctx.state !== 'running') return 0;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = b; g.gain.value = BARK_GAIN * k;
  src.connect(g); g.connect(sfxBus); src.start();
  voiceEnd = ctx.currentTime + b.duration;
  return b.duration;
}
// ---- the townsfolk (towntalk.js, ADR 0111): sfx/town/<clip>.mp3, fetched on arriving in the town
const talks = {}, talksRequested = new Set();
let talk = null; // what is being said: { gain, sources, end }
export function loadTalk(names) {
  if (!ctx) return;
  for (const n of names) {
    if (talksRequested.has(n)) continue;
    talksRequested.add(n);
    fetch(`sfx/town/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((ab) => ctx.decodeAudioData(ab)).then((b) => { talks[n] = b; })
      .catch(() => { /* this line stays unsaid */ });
  }
}
// speaks the clips one after the other; returns their length in seconds, or 0 while it can't
export function playTalk(names) {
  const bufs = names.map((n) => talks[n]);
  if (!ctx || ctx.state !== 'running' || bufs.some((b) => !b)) return 0;
  stopTalk();
  const gain = ctx.createGain(), t0 = ctx.currentTime; gain.gain.value = BARK_GAIN; gain.connect(sfxBus);
  let t = t0;
  const sources = bufs.map((b, i) => {
    const src = ctx.createBufferSource(); src.buffer = b; src.connect(gain);
    if (i) t += 0.06;
    src.start(t); t += b.duration; return src;
  });
  talk = { gain, sources, end: t }; voiceEnd = t;
  return t - t0;
}
// cuts the townsperson short with a quick fade
export function stopTalk() {
  if (!talk || !ctx) return;
  const t = ctx.currentTime;
  if (t < talk.end) {
    talk.gain.gain.setTargetAtTime(0, t, 0.04);
    for (const s of talk.sources) s.stop(t + 0.2);
    voiceEnd = t + 0.2;
  }
  talk = null;
}

// ---- Nightmare's sounds (nightmare.js, ADR 0135): fetched on the first Nightmare depth and placed around the
// listener's head (x right, z behind), best heard on headphones. sfx/nightmare.mp3 is 19 whole MP3 files one after the
// other, because a published version holds 512 files at most: name and size in bytes, in their order
export const DREAD_BYTES = { murmur: 66814, step_soft1: 6941, step_soft2: 6941, step_soft3: 6941, step_soft4: 6941, step_stone1: 6000, step_stone2: 6000, step_stone3: 6000, step_stone4: 6000, stone1: 29511, stone2: 29511, whisper1: 18226, whisper2: 27630, whisper3: 25749, whisper4: 34526, whisper5: 14151, whisper6: 21987, whisper7: 25749, whisper8: 21047 };
const dread = {}; let dreadRequested = false;
export function loadDread() {
  if (!ctx || dreadRequested) return;
  dreadRequested = true;
  fetch('sfx/nightmare.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((ab) => {
    let at = 0;
    for (const [n, size] of Object.entries(DREAD_BYTES)) {
      ctx.decodeAudioData(ab.slice(at, at + size)).then((b) => { dread[n] = b; }).catch(() => { /* this one stays unheard */ });
      at += size;
    }
  }).catch(() => { dreadRequested = false; });
}
// plays it at (x, z), drifting to x1 if given; returns its length in seconds, or 0 while it can't
export function playAround(name, { x = 0, z = 0.5, x1 = null, gain = 1, rate = 1, lowpass = 0 } = {}) {
  const b = dread[name];
  if (!b || ctx?.state !== 'running') return 0;
  const t = ctx.currentTime, src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createPanner();
  src.buffer = b; src.playbackRate.value = rate; g.gain.value = gain;
  p.panningModel = 'HRTF'; p.refDistance = 1; p.rolloffFactor = 1;
  p.positionX.setValueAtTime(x, t); p.positionY.value = 0; p.positionZ.value = z;
  if (x1 !== null) p.positionX.linearRampToValueAtTime(x1, t + b.duration / rate);
  let out = src;
  if (lowpass) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lowpass; src.connect(f); out = f; }
  out.connect(g); g.connect(p); p.connect(sfxBus); src.start();
  return b.duration / rate;
}

// ---- the court of Judgement (judgement.js, ADR 0141): the judge's voice in pieces (every number from 1 to 9999 can be
// put together), choir, trombones and the Eye's glassy tone. sfx/judgement.mp3 is one file because a published version
// holds 512 at most: whole MP3 files one after the other, then their index as JSON ({ name: [start, bytes] }) and its
// length in 4 bytes. tools/voice/judge_pack.py writes it. A piece is only decoded once it is needed.
let court = null, courtRequested = false, courtHall = null;
const courtClips = {};
export function loadCourt() {
  if (!ctx || courtRequested) return;
  courtRequested = true;
  fetch('sfx/judgement.mp3').then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status))).then((ab) => {
    const n = new DataView(ab).getUint32(ab.byteLength - 4, true);
    court = { ab, index: JSON.parse(new TextDecoder().decode(new Uint8Array(ab, ab.byteLength - 4 - n, n))) };
  }).catch(() => { courtRequested = false; });
}
export const courtReady = () => !!court && ctx?.state === 'running';
export const courtHas = (name) => !!court?.index[name];
function courtClip(name) {
  const [at, size] = court.index[name];
  return (courtClips[name] ||= ctx.decodeAudioData(court.ab.slice(at, at + size)));
}
// the hall the voice stands in: an impulse of noise dying away over 2.6 s
function hallNode() {
  if (courtHall) return courtHall;
  const n = Math.floor(ctx.sampleRate * 2.6), b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let low = 0; for (let i = 0; i < n; i++) { low += ((Math.random() * 2 - 1) - low) * 0.35; d[i] = low * (1 - i / n) ** 3.2; } }
  const conv = ctx.createConvolver(); conv.buffer = b;
  courtHall = ctx.createGain(); courtHall.gain.value = 0.55; courtHall.connect(conv); conv.connect(sfxBus);
  return courtHall;
}
/** Plays one of its sounds, from everywhere. Returns false while it can't. */
export function playCourt(name, gain = 1) {
  if (!courtReady() || !courtHas(name)) return false;
  courtClip(name).then((b) => { const src = ctx.createBufferSource(), g = ctx.createGain(); src.buffer = b; g.gain.value = gain; src.connect(g); g.connect(sfxBus); src.start(); }).catch(() => {});
  return true;
}
/** Speaks pieces one after the other: parts = [[clip, pause before it in seconds], ...]. `then(starts, sec)` is told when
    each piece begins (seconds from now) and how long it all takes. Returns false while it can't. */
export function speakCourt(parts, { delay = 0, gain = 1 } = {}, then = () => {}) {
  if (!courtReady() || !parts.every(([n]) => courtHas(n))) return false;
  Promise.all(parts.map(([n]) => courtClip(n))).then((clips) => {
    const g = ctx.createGain(), t0 = ctx.currentTime, starts = []; let t = t0 + delay;
    g.gain.value = gain; g.connect(sfxBus); g.connect(hallNode());
    clips.forEach((b, i) => { t += parts[i][1]; starts.push(t - t0); const src = ctx.createBufferSource(); src.buffer = b; src.connect(g); src.start(t); t += b.duration; });
    voiceEnd = Math.max(voiceEnd, t); // no bark over the court
    then(starts, t - t0);
  }).catch(() => then([], 0));
  return true;
}

const last = {};
export function sfx(name, k = 1) { // k: quieter or louder than usual (samples only)
  if (!ctx || ctx.state !== 'running') return;
  const now = performance.now();
  if (last[name] && now - last[name] < 35) return; // de-spam
  last[name] = now;
  if (playSample(name, k)) return;
  switch (name) {
    // upgrade gain floater bursting (gains.js): a bright little pop with a glassy tail
    case 'gainPop': tone('sine', 1500, 2900, 0.07, 0.09); tone('triangle', 2400, 3600, 0.12, 0.04, 0.02); hiss(7000, 2.5, 0.06, 0.08); break;
    case 'swing': hiss(1800, 0.8, 0.14, 0.35, 'bandpass', 0, 600); break;
    case 'swing3': hiss(1400, 0.7, 0.22, 0.5, 'bandpass', 0, 300); tone('sawtooth', 160, 60, 0.18, 0.12); break;
    case 'hit': tone('square', 180, 70, 0.08, 0.22); hiss(2500, 1.5, 0.06, 0.3); break;
    case 'hitMyth': tone('sine', 900, 300, 0.14, 0.18); hiss(4000, 3, 0.08, 0.15); break;
    case 'bow': tone('triangle', 520, 180, 0.12, 0.25); hiss(3000, 2, 0.08, 0.2, 'highpass'); break;
    case 'arrowHit': tone('square', 300, 120, 0.05, 0.12); break;
    case 'spell': tone('sine', 300, 1200, 0.25, 0.2); tone('triangle', 600, 1800, 0.2, 0.1, 0.03); break;
    case 'burst': hiss(900, 0.6, 0.45, 0.6, 'lowpass', 0, 200); tone('sine', 220, 40, 0.4, 0.35); tone('sine', 880, 440, 0.3, 0.1); break;
    case 'heal': [523, 659, 784, 1046].forEach((f, i) => tone('sine', f, f * 1.01, 0.35, 0.12, i * 0.06)); break;
    case 'dodge': hiss(700, 0.5, 0.18, 0.3, 'bandpass', 0, 2200); break;
    case 'trapSet': tone('square', 900, 600, 0.05, 0.12); tone('triangle', 300, 220, 0.08, 0.15, 0.04); break;
    case 'trapSnap': tone('square', 1400, 300, 0.07, 0.35); hiss(4000, 1.5, 0.12, 0.4, 'highpass'); tone('triangle', 180, 90, 0.15, 0.3); break;
    case 'ghostFlicker': tone('sine', 1400, 1900, 0.3, 0.05); tone('sine', 1430, 1880, 0.3, 0.04, 0.04); break;
    case 'ghostGlide': hiss(500, 0.6, 0.35, 0.28, 'bandpass', 0, 2600); tone('sine', 620, 240, 0.35, 0.07); break;
    case 'hurt': tone('sawtooth', 220, 90, 0.2, 0.25); hiss(800, 0.8, 0.15, 0.3); break;
    case 'enemyDie': tone('square', 240, 40, 0.3, 0.16); hiss(1200, 0.5, 0.3, 0.25, 'lowpass', 0, 200); break;
    case 'enemyShoot': tone('triangle', 700, 300, 0.18, 0.1); break;
    case 'slam': tone('sine', 90, 30, 0.5, 0.55); hiss(400, 0.5, 0.5, 0.5, 'lowpass', 0, 80); break;
    case 'pickup': tone('sine', 880, 1320, 0.12, 0.15); break;
    case 'fury': hiss(600, 1, 0.4, 0.25); tone('sawtooth', 70, 140, 0.5, 0.25); break;
    // Resonance procs (ADR 0075): a bright lance, a crackling arc, a ringing blast (synth until Chris picks takes)
    case 'resPierce': tone('sine', 1760, 2640, 0.18, 0.12); hiss(6000, 3, 0.12, 0.12, 'highpass'); break;
    case 'resChain': hiss(3500, 2.5, 0.22, 0.25, 'bandpass', 0, 6000); tone('square', 1200, 600, 0.12, 0.06); tone('square', 900, 1500, 0.1, 0.05, 0.05); break;
    case 'resDetonate': tone('sine', 160, 40, 0.45, 0.4); hiss(900, 0.6, 0.4, 0.5, 'lowpass', 0, 150); [988, 1319].forEach((f, i) => tone('sine', f, f, 0.5, 0.06, 0.03 + i * 0.04)); break;
    case 'riposte': [1568, 2093, 3136].forEach((f, i) => tone('sine', f, f, 0.6, 0.09, i * 0.03)); break;
    case 'pickItem': tone('triangle', 520, 700, 0.1, 0.14); break;
    case 'pickValuable': [784, 1175, 1568].forEach((f, i) => tone('sine', f, f, 0.35, 0.1, i * 0.05)); break;
    case 'woodHit': tone('triangle', 150, 90, 0.09, 0.3); hiss(900, 1.2, 0.08, 0.35, 'bandpass'); break;
    case 'woodBreak': tone('triangle', 130, 55, 0.22, 0.35); hiss(1400, 0.9, 0.25, 0.5, 'bandpass', 0, 500); hiss(3200, 2, 0.12, 0.25, 'highpass', 0.05); tone('square', 240, 90, 0.06, 0.12, 0.08); break;
    // amphorae and urns (dressing.js): a dull clay knock, and a crash of sherds with a ringing tail
    case 'potHit': tone('triangle', 420, 260, 0.08, 0.28); hiss(2200, 1.5, 0.06, 0.3, 'bandpass'); break;
    case 'potBreak': tone('triangle', 360, 140, 0.12, 0.3); hiss(2600, 1.2, 0.22, 0.5, 'bandpass', 0, 900); hiss(5200, 2, 0.18, 0.3, 'highpass', 0.04); [1900, 2700, 3400].forEach((f, i) => tone('sine', f, f * 0.98, 0.18, 0.05, 0.03 + i * 0.04)); break;
    case 'dustChime': [1175, 1568, 2093, 2637].forEach((f, i) => tone('sine', f, f * 1.004, 0.5, 0.07, i * 0.05)); break;
    case 'loot': [660, 880, 1320].forEach((f, i) => tone('triangle', f, f, 0.18, 0.12, i * 0.07)); break;
    case 'key': [784, 988, 1175, 1568].forEach((f, i) => tone('triangle', f, f, 0.25, 0.14, i * 0.08)); break;
    case 'door': tone('sawtooth', 70, 50, 0.9, 0.25); hiss(300, 0.5, 0.9, 0.25, 'lowpass'); break;
    case 'chest': tone('square', 200, 260, 0.15, 0.12); [523, 784, 1046].forEach((f, i) => tone('sine', f, f, 0.3, 0.12, 0.15 + i * 0.07)); break;
    case 'cleanse': [392, 523, 659, 784, 1046, 1318].forEach((f, i) => tone('sine', f, f * 1.002, 0.8, 0.09, i * 0.09)); break;
    case 'clear': [440, 554, 659].forEach((f, i) => tone('triangle', f, f, 0.3, 0.1, i * 0.08)); break;
    // the guiding wisp: a soft, airy rising shimmer
    case 'wisp': [1568, 2093, 2637, 3136].forEach((f, i) => tone('sine', f, f * 1.015, 0.9 - i * 0.12, 0.035, i * 0.11)); hiss(5200, 4, 0.7, 0.04, 'bandpass', 0, 7000); break;
    case 'stairs': tone('sine', 400, 80, 1.0, 0.25); hiss(600, 0.5, 1.0, 0.2, 'lowpass', 0, 100); break;
    case 'nomana': tone('square', 160, 150, 0.08, 0.08); break;
    case 'menu': break; // deliberately silent (Chris, sound rework 2026-12-19)
    case 'confirm': case 'equipArmor': case 'equipWeapon': case 'equipJewel': tone('triangle', 660, 990, 0.1, 0.12); break;
    case 'bossRoar': tone('sawtooth', 110, 45, 1.4, 0.35); hiss(500, 0.4, 1.4, 0.4, 'lowpass', 0, 90); break;
    case 'bossShot': tone('sine', 500, 900, 0.12, 0.07); break;
    case 'postMortem': tone('sine', 110, 104, 1.1, 0.3); tone('sine', 262, 260, 0.8, 0.08); tone('sine', 311, 309, 0.6, 0.05); hiss(300, 0.6, 0.12, 0.3, 'lowpass', 0, 80); break;
    case 'die': tone('sawtooth', 300, 40, 1.4, 0.3); break;
    case 'killBurst': tone('sine', 140, 38, 0.22, 0.4); hiss(900, 0.6, 0.25, 0.45, 'lowpass', 0, 150); break;
    case 'hitHeavy': tone('sine', 120, 35, 0.2, 0.45); tone('square', 220, 80, 0.07, 0.15); hiss(1800, 1, 0.1, 0.3); break;
    case 'itemLand': tone('triangle', 1900, 1700, 0.05, 0.08); tone('triangle', 2600, 2400, 0.05, 0.06, 0.06); break;
    case 'upgrade': [784, 988, 1175, 1568].forEach((f, i) => tone('square', f, f, 0.12, 0.05, i * 0.06)); tone('sine', 1568, 1568, 0.5, 0.07, 0.24); break;
    case 'lootRare': [988, 1319, 1976].forEach((f, i) => tone('sine', f, f, 0.5, 0.1, i * 0.05)); break;
    case 'lootEpic': tone('sine', 98, 90, 1.6, 0.3); [523, 784, 1046, 1568, 2093].forEach((f, i) => tone('sine', f, f * 1.003, 1.4, 0.08, 0.1 + i * 0.08)); break;
    case 'victory': [523, 659, 784, 1046, 1318, 1568].forEach((f, i) => tone('triangle', f, f, 0.6, 0.12, i * 0.12)); break;
  }
}

// ------------------------------------------------------------- town weather (weather.js, ADR 0039)
// rain: a looping noise bed shaped into hiss and patter; its level follows the rain (0..1)
let rain = null, brownBuf = null;
export function setRainLevel(k) {
  if (!ctx || !sfxBus) return;
  if (!rain) {
    if (k <= 0) return;
    const len = ctx.sampleRate * 2, b = ctx.createBuffer(2, len, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1; }
    const src = ctx.createBufferSource(); src.buffer = b; src.loop = true;
    const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 500;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 5200;
    const g = ctx.createGain(); g.gain.value = 0;
    src.connect(hp); hp.connect(lp); lp.connect(g); g.connect(sfxBus); src.start();
    rain = { g, lp, k: 0 };
  }
  if (Math.abs(k - rain.k) < 0.01) return;
  rain.k = k;
  rain.g.gain.setTargetAtTime(k * k * 0.16, ctx.currentTime, 0.5);
  rain.lp.frequency.setTargetAtTime(3200 + k * 3000, ctx.currentTime, 0.5);
}
// thunder: a crack (close strikes only) and a long rolling rumble; dist 0 = overhead, 1 = far off
export function thunder(dist = 0.5) {
  if (!ctx || !sfxBus) return;
  if (!brownBuf) {
    const len = ctx.sampleRate * 6; brownBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = brownBuf.getChannelData(0); let v = 0;
    for (let i = 0; i < len; i++) { v = (v + 0.02 * (Math.random() * 2 - 1)) / 1.02; d[i] = v * 3.5; }
  }
  const t = ctx.currentTime, near = 1 - dist;
  if (near > 0.45) hiss(2400, 0.7, 0.35, 0.5 * near, 'bandpass', 0, 600);
  const dur = 3 + dist * 3;
  const src = ctx.createBufferSource(); src.buffer = brownBuf; src.playbackRate.value = 0.8 + Math.random() * 0.4;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(260 + near * 500, t); lp.frequency.exponentialRampToValueAtTime(70, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.5 + near * 0.7, t + 0.08 + dist * 0.5);
  // the roll: a second swell as the echo comes back off the hills
  g.gain.exponentialRampToValueAtTime(0.2 + near * 0.2, t + dur * 0.35);
  g.gain.exponentialRampToValueAtTime(0.35 + near * 0.3, t + dur * 0.5);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(lp); lp.connect(g); g.connect(sfxBus); src.start(t); src.stop(t + dur + 0.1);
}
