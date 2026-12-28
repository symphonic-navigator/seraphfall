// Title menu and save slots (ADR 0018).
//
// The title screen offers Continue (the run played last), New hero (into the first empty slot) and Save slots.
// The slot screen lists every slot: a slot holds exactly one run, overwritten as it goes, never older copies of
// it. Picking a slot with a run resumes it; picking an empty one starts a new hero there. A run can be abandoned
// from here (press twice), which empties its slot. The last victory (Judgement) empties the slot too; any other leaves
// the hero there, at the start of the next tier (ADR 0134). Death in a Hardcore run empties it; any other death sends
// the run back to its depth checkpoint (ADR 0086).
//
// main.js owns starting and resuming runs; it hands them in with initSlots().
import { SAVE, listSlots, latestSlot, firstEmptySlot, clearSave } from './save.js';
import { DIFFICULTIES, MAX_LEVEL, heroName, PATHS, PREVIEW } from './data.js';
import { In } from './input.js';
import { sfx, setTrack, unlockAudio, AudioState } from './audio.js';
import { DEV } from './dev.js';
import { show, fmtTime, glyph, pathOpen } from './ui.js';
import { G } from './state.js';
import { openAch, achSummary } from './achievements.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

let cb = { resume: () => {}, fresh: () => {} };
const title = { i: 0, opts: [] };
const slots = { i: 0, list: [], arm: 0, note: '' }; // arm: the slot waiting for a second press to abandon

export function initSlots(callbacks) {
  cb = callbacks;
  $('titleMenu').addEventListener('click', (ev) => {
    const o = ev.target.closest('.opt'); if (!o || G.mode !== 'title') return;
    ev.stopPropagation(); title.i = +o.dataset.i; titleConfirm();
  });
  $('slotList').addEventListener('click', (ev) => {
    if (G.mode !== 'slots') return;
    const del = ev.target.closest('.del'), row = ev.target.closest('.sslot');
    if (!row) return;
    slots.i = +row.dataset.i;
    if (del) abandon(); else slotConfirm();
  });
  $('slotsBack').addEventListener('click', () => { if (G.mode === 'slots') openTitle(); });
}

// what a slot's run looks like in one line
export function slotSummary(s) {
  const p = { path: s.player.path, hero: s.player.hero };
  const d = DIFFICULTIES[s.tier || 0] || DIFFICULTIES[0];
  const where = s.inTown ? `Town (depth ${s.level})` : `Depth ${s.level} / ${MAX_LEVEL}`;
  return {
    name: heroName(p), path: PATHS[p.path]?.name || p.path, color: PATHS[p.path]?.css || '#fff',
    lvl: s.player.lvl || 1, where, tier: d, time: fmtTime((s.run?.elapsed || 0) / 1000), ago: ago(s.t),
    hc: !!s.run?.hardcore, deaths: s.run?.deaths || 0,
  };
}
function ago(t) {
  if (!t) return '';
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} h ago`;
  return `${Math.round(h / 24)} d ago`;
}

// ---------------------------------------------------------------- title
export function openTitle() {
  for (const id of ['slots', 'ach', 'classSel', 'dead', 'win', 'pause', 'inv']) show(id, false);
  $('hud').classList.remove('show');
  // Continue picks the newest run the player can resume: a hero still in the works waits for dev mode (ADR 0057)
  const open = listSlots().filter((x) => x.s && pathOpen(x.s.player?.path)).sort((a, b) => (b.s.t || 0) - (a.s.t || 0));
  const last = open[0]?.slot || 0;
  title.opts = [];
  if (last) {
    const x = slotSummary(listSlots()[last - 1].s);
    title.opts.push({ label: 'Continue', sub: `${esc(x.name)} · level ${x.lvl} · ${x.where}${x.tier.id !== DIFFICULTIES[0].id ? ` · ${x.tier.name}` : ''}${x.hc ? ' · ☠ Hardcore' : ''}`, run: () => cb.resume(last) });
  }
  title.opts.push({ label: 'New hero', sub: '', run: newHero });
  title.opts.push({ label: 'Save slots', sub: `${listSlots().filter((x) => x.s).length} of ${SAVE.slots} in use`, run: () => openSlots() });
  title.opts.push({ label: 'Achievements', sub: `${achSummary()} earned`, run: () => openAch() });
  title.opts.push({ label: 'Settings', sub: 'Sound, controls, frame rate', run: () => cb.settings() });
  if (PREVIEW.feedback) title.opts.push({ label: 'Feedback', sub: 'Tell us what you think on itch.io', run: () => window.open(PREVIEW.feedback, '_blank', 'noopener') });
  if (cb.trial && DEV) title.opts.push({ label: 'Depth Trials', sub: 'One depth with a gear set, again and again', run: () => { show('title', false); cb.trial(); } });
  if (cb.lab && DEV) title.opts.push({ label: 'Balancing Lab', sub: 'Set up a fight, read the combat log', run: () => { show('title', false); cb.lab(); } });
  title.i = 0; $('version').textContent = `Preview ${PREVIEW.version} · ${PREVIEW.date}`;
  G.mode = 'title'; show('title'); renderTitle();
  setTrack('title'); // plays on through the slots and the hero choice, until a depth or the town brings its own (ADR 0126)
}
function renderTitle() {
  $('titleMenu').innerHTML = title.opts.map((o, i) => `<div class="opt ${i === title.i ? 'sel' : ''}" data-i="${i}">${i === title.i ? glyph('confirm') + ' ' : ''}${o.label}${o.sub ? `<small>${o.sub}</small>` : ''}</div>`).join('');
}
function titleConfirm() { const o = title.opts[title.i]; if (o) { sfx('confirm'); o.run(); } }
export function newHero() {
  const n = firstEmptySlot();
  if (n) { show('title', false); cb.fresh(n); }
  else openSlots('Every slot holds a run. Abandon one to make room for a new hero.');
}
export function handleTitleInput() {
  // clicks and keys unlock the sound in main.js; a gamepad sends no such event, so its first press does it here
  if (!AudioState.unlocked && (In.nav.up || In.nav.down || In.pressed.confirm)) unlockAudio();
  if (In.nav.up) { title.i = (title.i + title.opts.length - 1) % title.opts.length; renderTitle(); sfx('menu'); }
  if (In.nav.down) { title.i = (title.i + 1) % title.opts.length; renderTitle(); sfx('menu'); }
  if (In.pressed.confirm) titleConfirm();
}

// ---------------------------------------------------------------- slots
export function openSlots(note = '') {
  show('title', false);
  slots.list = listSlots(); slots.arm = 0; slots.note = note;
  const cur = slots.list.findIndex((x) => x.slot === latestSlot());
  slots.i = cur >= 0 ? cur : 0;
  G.mode = 'slots'; show('slots'); renderSlots();
}
function renderSlots() {
  $('slotList').innerHTML = slots.list.map(({ slot, s, bytes }, i) => {
    const sel = i === slots.i ? 'sel' : '';
    if (!s && bytes) return `<div class="sslot opt wip ${sel} ${slots.arm === slot ? 'armed' : ''}" data-i="${i}"><span class="n">${slot}</span><div><b>Unreadable run</b><small>This version of the game can't read it. It is kept until you abandon it.</small>${slots.arm === slot ? `<small class="warn">Abandon this run for good? Press ${glyph('discard')} again.</small>` : ''}</div><span class="del" title="Abandon this run">✕</span></div>`;
    if (!s) return `<div class="sslot opt empty ${sel}" data-i="${i}"><span class="n">${slot}</span><div><b>Empty</b><small>Start a new hero here</small></div></div>`;
    const x = slotSummary(s), armed = slots.arm === slot, wip = !pathOpen(s.player?.path);
    return `<div class="sslot opt ${sel} ${armed ? 'armed' : ''} ${wip ? 'wip' : ''}" data-i="${i}" style="--c:${x.color}"><span class="n">${slot}</span>
      <div><b>${esc(x.name)}</b> <span class="muted">${esc(x.path)} · level ${x.lvl}</span>
      <small>${x.where} · <span style="color:${x.tier.css}">${x.tier.name}</span>${x.hc ? ' · <span style="color:#ff6a6a">☠ Hardcore</span>' : x.deaths ? ` · ${x.deaths} death${x.deaths > 1 ? 's' : ''}` : ''} · ${x.time} played · ${x.ago}</small>
      ${wip ? '<small class="wipNote">Work in progress: this path is not balanced yet. The run is kept safe until it is.</small>' : ''}
      ${armed ? `<small class="warn">Abandon this run for good? Press ${glyph('discard')} again.</small>` : ''}</div>
      <span class="del" title="Abandon this run">✕</span></div>`;
  }).join('');
  $('slotNote').textContent = slots.note;
  $('slotNote').style.display = slots.note ? '' : 'none';
}
function slotConfirm() {
  const x = slots.list[slots.i]; if (!x) return;
  if (!x.s && x.bytes) { sfx('menu'); return; } // kept, not readable (ADR 0142)
  if (x.s && !pathOpen(x.s.player?.path)) { // kept, not playable yet (ADR 0057)
    slots.note = `The ${slotSummary(x.s).path} is still a work in progress. This run waits here until it is balanced.`;
    sfx('menu'); renderSlots(); return;
  }
  sfx('confirm'); show('slots', false);
  if (x.s) cb.resume(x.slot); else cb.fresh(x.slot);
}
function abandon() {
  const x = slots.list[slots.i]; if (!x || !(x.s || x.bytes)) return;
  if (slots.arm !== x.slot) { slots.arm = x.slot; sfx('menu'); renderSlots(); return; }
  clearSave(x.slot); sfx('confirm');
  slots.list = listSlots(); slots.arm = 0; slots.note = '';
  renderSlots();
}
export function handleSlotsInput() {
  const n = slots.list.length;
  if (In.nav.up) { slots.i = (slots.i + n - 1) % n; slots.arm = 0; renderSlots(); sfx('menu'); }
  if (In.nav.down) { slots.i = (slots.i + 1) % n; slots.arm = 0; renderSlots(); sfx('menu'); }
  if (In.pressed.discard) abandon();
  else if (In.pressed.confirm) slotConfirm();
  else if (In.pressed.back) { sfx('menu'); openTitle(); }
}
