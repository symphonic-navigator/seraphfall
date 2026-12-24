// Town talk (ADR 0111): the three townsfolk greet you when their window opens and, now and then, see you off when it
// closes. Corvin's parrot Ha'penny always has the last word. Never two voices at once, never the same line twice in a
// row, and silence for whoever has only just spoken, so hopping in and out of a window stays quiet.
// To add a line: put sfx/town/<voice>_<n>.mp3 there and its entry into TALK (for Corvin also the parrot's answer).
import { G } from './state.js';
import { loadTalk, playTalk, stopTalk, voiceBusy, voiceAudible } from './audio.js';

// NPCS id (town.js) -> voice, lines as [clip number, what is said], echo: who answers with the clip of the same number
export const TALK = {
  priest: { // Upper Austrian parish priest: world-weary, kind, foul-mouthed
    voice: 'aldric',
    hello: [[1, 'Ah, you are back. Und ze praying hed fuck all to do viz it.'], [2, 'Gott bless you, my child. Somebody has to, und He cannot be arsed.'],
      [3, 'Grüß Gott, my child. You have a bit of demon on you zere.'], [4, 'Ze heaven is gone to shit. But ze altar still works.'], [5, 'Any sins today? No? Old boots vill do.']],
    bye: [[6, 'Go in peace. Or go in pieces. Just go.'], [7, 'Pfiat di. Und be careful. I am so tired of funerals.']],
  },
  wisewoman: { // nan from the Welsh valleys: warm and merciless
    voice: 'wenna',
    hello: [[1, 'There you are, my lovely. You look like shit, you do.'], [2, "I knew you'd come, I did. I'm a wise woman. Also, you stink."],
      [3, "Three the same, lovely. Three! It's not fuckin' hard, is it?"], [4, "Don't touch the pot, now. Last one who touched it is in it."], [5, "I've seen your death, I have. Very silly, it was."]],
    bye: [[6, "Off you go, then. Don't die, mind. I'm out of shrouds."], [7, 'And eat something! All bones and no arse, you are.']],
  },
  gambler: { // French corsair, and a macaw that gives him away
    voice: 'corvin', echo: 'parrot',
    hello: [[1, "Ahoy! 'Ere comes my favourite loser."], [2, "Luck, she is a lady, mon ami. And she 'ates your guts."],
      [3, 'Ze dice, zey are honest. It is me you want to watch.'], [4, "You 'ave dust, non? Let me 'old it. Forever."], [5, "Say 'ello, 'Apenny!"]],
    bye: [[6, "You are leaving? Wiz dust still in ze pocket? Zat 'urts."], [7, 'Fair winds, you poor bastard. Poor, zat is ze word.']],
  },
};
// what Ha'penny answers to Corvin's line of the same number
export const PARROT = {
  1: 'Rraaak! Loser! Loser!', 2: 'Hates you! Hates you! Rraaak!', 3: "Cheat! Cheat! He's a cheat!", 4: 'Squaaawk! Gimme dust! Gimme dust!',
  5: 'Rraaak! Fuck off!', 6: 'Coward! Coward! Squaaawk!', 7: 'Skint! Skint! Skint! Rraaak!',
};
export const TOWN_TALK = {
  again: 45,       // seconds before the same person greets you again
  bye: 0.4,        // chance of a farewell
  byeAfter: 5,     // seconds the window must have been open for one
  patience: 6,     // seconds a greeting waits for a voice still speaking or a clip still loading
};

const clips = (t, n) => [`${t.voice}_${n}`, ...(t.echo ? [`${t.echo}_${n}`] : [])];
const heard = {};   // '<id>.<hello|bye>' -> clip numbers said since the last full round, the newest last
const spokeAt = {}; // id -> when this person last fell silent
let openedAt = 0, visit = 0, speaker = null;
const now = () => performance.now() / 1000;

// fetches every clip once, on arriving in the town
export const loadTownTalk = () => loadTalk(Object.values(TALK).flatMap((t) => [...t.hello, ...t.bye].flatMap(([n]) => clips(t, n))));

// each line once before any returns, and the first of a new round is never the last of the old one
function pick(id, kind) {
  const all = TALK[id][kind].map((l) => l[0]), h = (heard[`${id}.${kind}`] ||= []);
  let left = all.filter((n) => !h.includes(n));
  if (!left.length) { const last = h[h.length - 1]; h.length = 0; left = all.filter((n) => n !== last); }
  return left[Math.floor(Math.random() * left.length)];
}
// speaks now and returns true, or false while the clip is still loading
function say(id, kind) {
  const n = pick(id, kind), dur = playTalk(clips(TALK[id], n));
  if (!dur) return false;
  heard[`${id}.${kind}`].push(n); spokeAt[id] = now() + dur; speaker = id;
  return true;
}

// a townsperson's window has opened
export function greet(id) {
  if (!TALK[id]) return;
  loadTownTalk();
  const v = ++visit, t0 = now(); openedAt = t0;
  if (speaker !== id) { stopTalk(); speaker = null; } // the other one stops talking when you turn away
  if (now() - (spokeAt[id] ?? -1e9) < TOWN_TALK.again || !voiceAudible()) return;
  (function attempt() {
    if (v !== visit || G.mode !== 'altar' || now() - t0 > TOWN_TALK.patience) return;
    if (voiceBusy() || !say(id, 'hello')) setTimeout(attempt, 150); // the hero is speaking, or still loading
  })();
}
// the window has closed; a greeting still being spoken runs on
export function farewell(id) {
  visit++;
  if (!TALK[id] || !voiceAudible() || voiceBusy()) return;
  if (now() - openedAt < TOWN_TALK.byeAfter || Math.random() >= TOWN_TALK.bye) return;
  say(id, 'bye');
}
