// Barks (ADR 0108): the hero says a line, rarely, and only when something has just changed: the first visit to the
// town, a new depth, an empty mana pool, life falling below a quarter. Never two lines at once, never as chatter.
// To add a line: put sfx/barks/<hero>_<key>.mp3 there and its key into LINES. A depth speaks as soon as a hero has
// a `depth<N>` entry. A hero without an entry stays silent, so heroes can get their voices one at a time.
// The Archon's scenes call barkScene (opening.js, archonscenes.js): `archon` as the hero meets him, `seraphfall` as it
// crawls out of the dark.
// The memory lives in G.run.barks and so in the save: a reload or a death doesn't make the hero repeat himself.
import { G } from './state.js';
import { RUN } from './data.js';
import { loadVoice, playVoice, voiceBusy, voiceAudible } from './audio.js';

// hero -> moment -> [clip key, what is said]
export const LINES = {
  archer: { // Highlander: deep, calm, bone-dry
    town: [['town', "A fire, a roof, and nae bastard screamin'. I dinnae trust it."]],
    depth1: [['depth1', "Dark. Damp. Smells like a dead man's arse. Aye, this is it."]],
    mana: [['mana', 'Nae mana. Shite.']],
    archon: [['archon', "So. You're the Archon. Ye're a big lad. Ye'll fall a long way."]],
    seraphfall: [['seraphfall', "I said ye'd fall. I didnae say crawl."]],
    life: [['life1', "That's ma blood, ye prick."], ['life2', 'Bollocks. That one hurt.'], ['life3', "No' dead yet, ye bastards."], ['life4', "I've shat worse than you."]],
  },
  ranger: { // Glaswegian: fast, cheeky, spoiling for a fight
    town: [['town', "A town! Thank fuck. Who's pourin'?"]],
    depth1: [['depth1', "Spooky wee forest, is it? I'm shitein' masel'."]],
    mana: [['mana', "Mana's fucked!"]],
    archon: [['archon', "You're the Archon? I've seen scarier things in ma granny's cupboard."]],
    seraphfall: [['seraphfall', "Aw naw. Naw, naw, naw. Put the wings back oan!"]],
    life: [['life1', 'Ow! Ya wee fucker!'], ['life2', "I'm leakin'! I'm fuckin' leakin'!"], ['life3', "Is that aw ye've got, ya dick?"], ['life4', "Right. Noo I'm ragin'."]],
  },
  mage: { // Russian: haughty, smug, surrounded by idiots
    town: [['town', 'Ah, civilisation. Somebody bring wine. Not the local piss. Wine.']],
    depth1: [['depth1', 'A forest. Everything pisses on everything. Charming.']],
    mana: [['mana', 'No mana? Blyat!']],
    archon: [['archon', "You are the Archon? All this fuss, for one fat pigeon."]],
    seraphfall: [['seraphfall', "So. Under all that marble, a cockroach."]],
    life: [['life1', 'My blood! Do you know what this robe cost?'], ['life2', 'You touch me? With those filthy paws?'], ['life3', 'Enough. Now I am pissed off.'], ['life4', 'Pah! Cheap vodka hurts more.']],
  },
  witch: { // Russian: flawless manners, filthy mouth
    town: [['town', 'What a charming little shithole. Do try not to touch me.']],
    depth1: [['depth1', 'Dark, wet and ugly. Like my second husband.']],
    mana: [['mana', 'No mana. Suka!']],
    archon: [['archon', "So. The great Archon. I have had bigger disappointments in bed. Not many."]],
    seraphfall: [['seraphfall', "Ah. My first husband, before breakfast."]],
    life: [['life1', 'You hit me? You ugly little shit!'], ['life2', 'Blood on my dress. Somebody dies for this.'], ['life3', 'Is that all? My mother hits harder.'], ['life4', 'Careful, darling. Now I am a bitch.']],
  },
  warrior: { // Norwegian: a huge, deadpan fisherman turned Viking
    town: [['town', 'A fire. Beer. Nobody is screaming. I give it five minutes.']],
    depth1: [['depth1', 'Trees. Fog. Wolf shit. Just like home.']],
    mana: [['mana', 'No mana. Faen.']],
    archon: [['archon', "You are the Archon. I am supposed to be impressed. I need a piss."]],
    seraphfall: [['seraphfall', "Too many legs. At home, we boil those."]],
    life: [['life1', 'Hm. That is my blood. Shit.'], ['life2', 'I have cut myself worse shaving.'], ['life3', 'Ow. There. I said it. Happy?'], ['life4', 'Not dead. Just fucking annoyed.']],
  },
  valkyrie: { // Norwegian: bone-dry, unbothered, sick of the living
    town: [['town', 'A town. People. Small talk. Take me back to the demons.']],
    depth1: [['depth1', 'Dark forest. Dead things. Finally some fucking peace.']],
    mana: [['mana', 'No mana. Fy faen.']],
    archon: [['archon', "Nice wings. Mine are on the helmet. Yours are coming off."]],
    seraphfall: [['seraphfall', "No wings. No face. Valhalla has a dress code."]],
    life: [['life1', 'If I die here, I must carry myself. Shit.'], ['life2', 'That hurt. Good. I was getting bored.'], ['life3', 'Dead men hit harder than you.'], ['life4', 'You will regret that. Briefly.']],
  },
};
export const BARKS = {
  gap: 8,        // seconds of silence after any line before the next one
  patience: 5,   // seconds a line waits for its clip to load before it is dropped
  town: { delay: 1.3 },
  depth: { delay: 2.2 },                 // after the stairs' sound and the depth's banner
  scene: { gain: 1.05 },                 // over the boss music, a little louder than in passing
  mana: { delay: 0.1, every: 300, refill: 0.75 }, // again after 5 minutes, and only if the pool was above 75 % since
  life: {
    delay: 0.3, below: 0.25,             // life falling through a quarter
    every: [180, 240],                   // at most one line per 3 to 4 minutes
    trash: 60, recovered: 0.9,           // against trash one per minute, if life was above 90 % in between
    bigRange: 20, bigMemory: 5,          // named and Uber elites, Uniques, the Archon near now or seconds ago: no trash fight
  },
};

// Settings → Hero's voice (ADR 0147): the heroes swear, so a player may switch the lines off. Kept in this browser.
export const VOICE_PREFS = { on: true };
try { VOICE_PREFS.on = localStorage.getItem('seraphfall.heroVoice') !== '0'; } catch { /* storage unavailable */ }
export function setHeroVoice(on) {
  VOICE_PREFS.on = !!on;
  try { localStorage.setItem('seraphfall.heroVoice', on ? '1' : '0'); } catch { /* storage unavailable */ }
}

let pending = null;      // the one line about to be spoken: { moment, run, wait, patience, once, spoken }
let run = null, prevHp = null, bigT = -1e9, lastEnd = -1e9; // live values, not saved
// what the hero remembers. t counts seconds of play; manaT and lifeT are moments on that clock
function memory() {
  const m = (G.run.barks ||= {});
  m.t ||= 0; m.said ||= {}; m.heard ||= [];
  return m;
}
const voiceOf = () => (VOICE_PREFS.on ? LINES[G.player?.hero] : undefined);
const quiet = () => !G.run || G.lab || G.trial || !G.player; // the Lab and Depth Trials stay exactly comparable

function queue(moment, delay, opts = {}) {
  if (quiet() || pending || !voiceOf()?.[moment] || !voiceAudible()) return false;
  if (opts.once && memory().said[opts.once]) return false;
  pending = { moment, run: G.run, wait: delay, patience: BARKS.patience, ...opts };
  return true;
}
// a line of the moment: each is heard once before any comes back, and never the same one twice in a row
function pick(lines, m) {
  const keys = lines.map((l) => l[0]);
  let left = keys.filter((k) => !m.heard.includes(k));
  if (!left.length) { m.heard = m.heard.filter((k) => !keys.includes(k)); left = keys; }
  const other = left.filter((k) => k !== m.last);
  if (other.length) left = other;
  return left[Math.floor(Math.random() * left.length)];
}

// ---------------------------------------------------------------- moments
export const barkTown = () => queue('town', BARKS.town.delay, { once: 'town' });
// a depth entered for the first time; each difficulty counts anew
export const barkDepth = (L) => queue(`depth${L}`, BARKS.depth.delay, { once: `depth${L}.${RUN.tier}` });
// a cast failed for lack of mana
export function barkNoMana() {
  if (quiet()) return false;
  const m = memory(), B = BARKS.mana;
  if (m.manaT !== undefined && (!m.manaFull || m.t - m.manaT < B.every)) return false;
  return queue('mana', B.delay, { spoken: () => { m.manaT = m.t; m.manaFull = false; } });
}
const isBig = (e) => e.named || e.uber || e.unique || e.isBoss;
function bigFoeNear(p) {
  if (G.bossActive) return true;
  const r = BARKS.life.bigRange;
  return G.enemies.some((e) => !e.dead && e.active && isBig(e) && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < r);
}
// may the hero complain about his wounds now?
function lifeReady(m, trash) {
  if (m.lifeT === undefined) return true;
  const since = m.t - m.lifeT, B = BARKS.life;
  return since >= (m.lifeGap ?? B.every[1]) || (trash && !!m.lifeFull && since >= B.trash);
}
function watchLife(m, p) {
  const B = BARKS.life, max = p.stats.maxHp;
  if (p.hp > max * B.recovered) m.lifeFull = true;
  if (bigFoeNear(p)) bigT = m.t;
  const fell = prevHp !== null && p.hp < prevHp && prevHp >= max * B.below && p.hp < max * B.below;
  prevHp = p.hp;
  if (!fell || p.dead || !lifeReady(m, m.t - bigT > B.bigMemory)) return;
  queue('life', B.delay, { spoken: () => {
    m.lifeT = m.t; m.lifeFull = false; m.lifeGap = B.every[0] + Math.random() * (B.every[1] - B.every[0]);
  } });
}

// a line that belongs to a staged scene: spoken at once, also in the boss test, and each time the scene is watched. Who
// skips the scene hears it only if this hero hasn't said it yet (in this run; in trials, since the page was loaded).
const trialSaid = {};
export function barkScene(moment, skipped = false) {
  const p = G.player, line = voiceOf()?.[moment];
  if (!G.run || G.lab || !line || p.dead || !voiceAudible()) return 0;
  const m = G.trial ? null : memory(), said = m ? m.said : trialSaid, id = `${moment}.${m ? RUN.tier : p.hero}`;
  if (skipped && said[id]) return 0;
  const key = line[0][0], dur = playVoice(p.hero, key, BARKS.scene.gain);
  if (!dur) return 0;
  said[id] = 1; pending = null;
  if (m) { m.last = key; lastEnd = m.t + dur; }
  return dur;
}

// once per frame while playing (main.js updatePlay), in real seconds
export function updateBarks(dt) {
  const p = G.player;
  if (G.run !== run) { run = G.run; prevHp = null; bigT = -1e9; lastEnd = -1e9; } // another run, or this one restored
  if (pending && (quiet() || p.dead || pending.run !== run)) pending = null;
  const voice = voiceOf();
  if (!p || G.lab || !voice) return;
  loadVoice(p.hero, Object.values(voice).flat().map((l) => l[0])); // in trials too: the Archon's scenes need them
  if (quiet()) return;
  const m = memory();
  m.t += dt;
  if (p.mana > p.stats.maxMana * BARKS.mana.refill) m.manaFull = true;
  watchLife(m, p);
  if (!pending || (pending.wait -= dt) > 0) return;
  // someone is speaking, or was a moment ago: a wound or an empty pool is old news by then, an arrival can wait
  if (voiceBusy() || m.t - lastEnd < BARKS.gap) { if (!pending.once) pending = null; return; }
  const key = pick(voice[pending.moment], m), dur = playVoice(p.hero, key);
  if (!dur) { if ((pending.patience -= dt) <= 0) pending = null; return; } // still loading
  lastEnd = m.t + dur; m.last = key; m.heard.push(key);
  if (pending.once) m.said[pending.once] = 1;
  pending.spoken?.();
  pending = null;
}
