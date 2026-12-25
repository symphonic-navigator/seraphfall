// Post mortem (ADR 0092): why did the hero fall? While a fight runs this module counts what later explains a death
// (could a heal be afforded, what ate the mana, which attack hurt most, how fast life went), and the death screen
// presents the facts that mattered, one by one, each fading in with a bell. For every player, not only dev mode.
// It states facts and never the remedy: which gem or habit closes the gap is the player's to find.
// Presentation only: nothing here changes damage or balance.
//
// A fight starts with the first blow either way and ends after PM.quiet seconds without one; it never ends while a
// boss is awake. The hooks (pm*) are called from entities.js, tickPostMortem from main.js updatePlay.
import { G } from './state.js';
import { PLAYER, TRAP, RUN, DIFFICULTIES, MAX_ALTAR_TIER, fuseCap, refineCap } from './data.js';
import { deathRecap, fmtSrc, esc, renderHits } from './recap.js';
import { sfx } from './audio.js';
import { multishotCost } from './scarcemana.js';

export const PM = {
  quiet: 6,         // seconds without a blow that end a fight
  max: 5,           // points shown after the two fixed ones (who killed you, how the fight stood)
  first: 450, gap: 800, // ms before the first point and between points
  low: 0.5,         // "low life" for the heal points
  high: 0.7,        // life share the sudden-death point falls from
  sudden: 4,        // seconds from there to death that count as sudden
  noHeal: 0.2,      // share of the fight without mana for a heal that is worth a point
  crowd: 4, crowdR: 4, // foes within crowdR metres at the moment of death
  leaky: 0.5,       // life won back is only worth a point below this share of the damage taken
  share: 0.4,       // share of all damage one attack must have dealt
  thin: 0.1,        // armor is only worth a point when it stopped less than this
  unused: 12,       // a skill never used is only worth a word in fights this long
};

const SKILLS = {
  sword: { cleave: ['Cleave', (s) => s.cleaveCost], charge: ['Shield Charge', (s) => s.chargeCost] },
  bow: { multishot: ['Multishot', multishotCost], trap: ['Snare trap', () => TRAP.cost] },
  magic: { burst: ['Burst', (s) => s.spellCost], nova: ['Arcane Nova', (s) => s.novaCost] },
};
const skillName = (id) => (id === 'heal' ? 'Heal' : id === 'block' ? 'Block' : Object.values(SKILLS).map((o) => o[id]?.[0]).find(Boolean) || id);

let f = null; // the fight in progress
const active = () => !G.lab && G.mode === 'play' && G.player && !G.player.dead && !G.map?.isTown;

function contact() {
  if (!active()) return null;
  const p = G.player;
  if (!f) {
    f = {
      t0: G.time, T: 0, last: G.time, hp0: p.hp, mana0: p.mana, leech0: p.leeched || 0,
      foes: new Map(), kills: 0, taken: 0, stopped: 0, healCast: 0,
      attacks: new Map(), casts: {}, spent: {}, manaHit: 0, denied: 0,
      noHealT: 0, noHealLowT: 0, lowT: 0, readyLowT: 0, highAt: G.time, rich: {},
    };
  }
  f.last = G.time;
  return f;
}
export function clearPostMortem() { f = null; stopReveal(); }

// ---- hooks
export function pmHit(e, dmg) {
  if (e.prop || !contact()) return;
  let o = f.foes.get(e);
  if (!o) f.foes.set(e, (o = { hp0: e.hp + dmg, t0: f.T, dealt: 0 }));
  o.dealt += dmg;
}
const attackOf = (src) => {
  const k = `${src?.who || 'Unknown'}|${src?.what || 'Hit'}`;
  let a = f.attacks.get(k);
  if (!a) f.attacks.set(k, (a = { src: src || { who: 'Unknown', what: 'Hit' }, hits: 0, dmg: 0, dodged: 0, dodgedAt: -9 }));
  return a;
};
// called before the hero is marked dead, so the killing blow counts too
export function pmHurt(src, raw, dmg) {
  if (!contact()) return;
  const a = attackOf(src);
  a.hits++; a.dmg += dmg; f.taken += dmg; f.stopped += Math.max(0, raw - dmg);
  if (src?.e && !f.foes.has(src.e)) f.foes.set(src.e, { hp0: src.e.hp, t0: f.T, dealt: 0 });
}
// an attack the hero rolled through; lasting hazards ask every frame, so one roll counts once
export function pmDodged(src) {
  if (!contact()) return;
  const a = attackOf(src);
  if (G.time - a.dodgedAt > 0.8) a.dodged++;
  a.dodgedAt = G.time;
}
export function pmCast(skill, cost, healed = 0) {
  if (!f || !active()) return;
  f.casts[skill] = (f.casts[skill] || 0) + 1;
  f.spent[skill] = (f.spent[skill] || 0) + cost;
  f.healCast += healed;
}
export function pmMana(gained) { if (f && active()) f.manaHit += gained; }
export function pmHealDenied() { if (f && active()) f.denied++; }

// ---- per frame
export function tickPostMortem(dt) {
  const p = G.player;
  if (!f || p.dead) return;
  if (!active()) { f = null; return; }
  const boss = G.bossActive || G.enemies.some((e) => e.unique && e.active && !e.dead);
  if (!boss && G.time - f.last > PM.quiet) { f = null; return; }
  const s = p.stats, life = p.hp / s.maxHp;
  f.T += dt;
  if (life >= PM.high) f.highAt = G.time;
  if (life < PM.low) f.lowT += dt;
  if (p.mana < s.healCost) { f.noHealT += dt; if (life < PM.low) f.noHealLowT += dt; }
  // how long a heal has been waiting, unused, while life was low
  if (p.mana >= s.healCost && p.healCd <= 0 && life < PM.low) f.readyLowT += dt; else f.readyLowT = 0;
  for (const [id, [, cost]] of Object.entries(SKILLS[p.path] || {})) if (p.mana >= (cost(s) || 0)) f.rich[id] = (f.rich[id] || 0) + dt;
}

// ---- the facts
const pct = (v) => `${Math.round(v * 100)}%`;
const secs = (v) => `${v < 10 ? Math.max(0.1, v).toFixed(1) : Math.round(v)} s`;
const clock = (v) => `${Math.floor(v / 60)}:${String(Math.floor(v % 60)).padStart(2, '0')}`;
const times = (n) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);
const plural = (n, one, many) => (n === 1 ? one : many);
const tough = (e) => e.isBoss || e.unique || e.named || e.guardian || e.elite;

// Socketed gems that lag behind (Chris, 2026-12-23): below what could be made during the depth before this one, so a
// tier that has only just opened never counts against the hero. On the first depth of a harder difficulty the bar is
// the last depth of the one before; on depth 1 of Normal there is none. Legendary gems are refined, not fused, and
// have their own cap. Jewellery sockets only count while they are open ("active").
export function laggingGems(p = G.player, L = G.level) {
  const prev = L > 1 ? null : DIFFICULTIES[RUN.tier - 1];
  if (L <= 1 && !prev) return { n: 0, of: 0 };
  const fuse = prev ? Math.max(MAX_ALTAR_TIER, prev.fuseTo || 0) : fuseCap(L - 1);
  const refine = Math.min(fuse, prev ? prev.refineTo.at(-1)[1] : refineCap(L - 1));
  const slots = ['main', 'off', 'armor', ...(p.stats.resonant ? ['ring1', 'ring2', 'amulet'] : [])];
  const gems = slots.flatMap((k) => p.eq[k]?.gems || []).filter(Boolean);
  return { n: gems.filter((g) => g.t < (g.gem2 ? refine : fuse)).length, of: gems.length };
}

// extra: what other modules know at the moment of death: { upgrades, gemUpgrades }
// Returns [{ id, w, val, text, sub }]: the killing blow, the state of the fight, then the rest, weightiest first.
export function postMortem(extra = {}) {
  const p = G.player, s = p.stats, out = [], add = (id, w, val, text, sub = '') => out.push({ id, w, val: String(val), text, sub });
  const r = deathRecap(), k = r?.killer;
  if (k) {
    const before = Math.min(k.max, k.hpBefore ?? k.hp + k.dmg);
    add('killer', 99, `-${k.dmg}`, `Slain by ${fmtSrc(k.src)}: <i>${esc(k.src.what)}</i>`, `You had ${before} of ${k.max} life left before it.`);
  }
  if (!f) return out;
  const T = Math.max(0.1, f.T);

  // how the fight stood: the strongest foe still up, else how many fell
  const foes = [...f.foes.entries()], alive = foes.filter(([e]) => !e.dead);
  const big = alive.filter(([e]) => tough(e)).sort((a, b) => b[0].maxHp - a[0].maxHp)[0];
  if (big) {
    const [e, o] = big, left = Math.max(0, e.hp), dps = Math.max(0, o.hp0 - left) / Math.max(1, T - o.t0);
    add('fight', 98, clock(T), `into the fight, <b>${esc(e.name)}</b> still had <b>${pct(left / e.maxHp)}</b> of its life`,
      dps > 0 && T - o.t0 > 3 ? `You wore it down by ${dps < 10 ? dps.toFixed(1) : Math.round(dps)} life per second. At that pace it would have stood another ${clock(left / dps)}.` : '');
  } else if (foes.length >= 3) {
    const dead = foes.length - alive.length;
    add('fight', 98, clock(T), `into the fight, <b>${dead}</b> of ${foes.length} ${plural(foes.length, 'foe', 'foes')} had fallen`);
  }

  // healing: no mana for it, or ready and not used, or still recovering
  const dry = f.noHealT / T;
  if (dry >= PM.noHeal && T > 3) {
    const sub = [];
    if (f.noHealLowT >= 1) sub.push(`For ${secs(f.noHealLowT)} of that you were below half your life.`);
    if (f.denied) sub.push(`You reached for it ${times(f.denied)} in vain.`);
    add('noheal', 0.55 + dry * 0.45, pct(dry), `of this fight you could not afford a <b>heal</b> (${s.healCost} mana)`, sub.join(' '));
    const spent = Object.entries(f.spent).filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]);
    const total = Math.round(spent.reduce((n, [, v]) => n + v, 0));
    const from = `Your hits won back ${Math.round(f.manaHit)} mana, time alone ${(Math.round(s.manaRegen * 10) / 10)} per second.`;
    add('mana', 0.54 + dry * 0.45, total, total ? `mana spent: ${spent.map(([id, v]) => `<b>${skillName(id)}</b> ${Math.round(v)}`).join(', ')}` : `mana spent; you entered this fight with ${Math.floor(f.mana0)}`, from);
  }
  if (f.readyLowT >= 1.5) add('healready', 0.92, secs(f.readyLowT), 'a <b>heal</b> was ready while you were below half your life', `It was still ready when you fell: ${Math.floor(p.mana)} mana, ${s.healCost} needed.`);
  else if (f.lowT >= 1 && p.healCd > 0.5 && p.mana >= s.healCost) add('healcd', 0.5, secs(p.healCd), 'until your next <b>heal</b> when you fell', `You healed ${times(f.casts.heal || 0)} in this fight.`);

  // how life went
  const fall = k ? k.t - f.highAt : Infinity;
  const n = k ? r.hits.filter((h) => h.t >= f.highAt).length : 0;
  if (n >= 2 && fall <= PM.sudden) { // a single blow already says so in the first point
    add('sudden', 0.85, secs(fall), `from over ${pct(PM.high)} life to death`, `${n} hits in that time.`);
  }
  const hits = [...f.attacks.values()].reduce((m, a) => m + a.hits, 0);
  if (hits >= 3) {
    const leech = Math.round(Math.max(0, (p.leeched || 0) - f.leech0)), cast = Math.round(f.healCast);
    const healed = Math.max(leech + cast, Math.round(f.taken - (k?.over || 0) - (f.hp0 - p.hp))); // everything that came back, orbs and regeneration too
    const rest = healed - leech - cast, parts = [cast && `heal ${cast}`, leech && `life steal ${leech}`, rest > 0 && `other ${rest}`].filter(Boolean);
    if (healed < f.taken * PM.leaky) add('healed', 0.45 + 0.35 * (1 - healed / f.taken), healed, `life won back against <b>${f.taken}</b> taken`, parts.length > 1 || leech ? `${parts.join(', ')}.`.replace(/^./, (c) => c.toUpperCase()) : '');
  }

  // which attack hurt most
  const top = [...f.attacks.values()].sort((a, b) => b.dmg - a.dmg)[0];
  if (top && top.hits >= 2 && top.dmg / f.taken >= PM.share) {
    add('attack', 0.4 + 0.45 * top.dmg / f.taken, pct(top.dmg / f.taken), `of the damage came from <i>${esc(top.src.what)}</i> (${esc(top.src.who)})`,
      `It hit you ${times(top.hits)} for ${top.dmg}${top.dodged ? ` and you rolled through it ${times(top.dodged)}` : ''}.`);
  }
  const hard = r ? r.hardest : null;
  if (hard && hard !== k && hard.dmg / hard.max >= 0.35) add('hardest', 0.3 + 0.6 * hard.dmg / hard.max, pct(hard.dmg / hard.max), `of your life in one blow: <i>${esc(hard.src.what)}</i> for ${hard.dmg}`, `From ${esc(hard.src.who)}.`);
  if (f.taken >= s.maxHp && f.stopped / (f.stopped + f.taken) < PM.thin) add('armor', 0.5, pct(f.stopped / (f.stopped + f.taken)), 'of the damage was stopped by your <b>armor</b>');

  const near = G.enemies.filter((e) => !e.dead && !e.prop && e.active && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) <= PM.crowdR).length;
  if (near >= PM.crowd) add('crowd', Math.min(0.9, 0.4 + near * 0.06), near, `foes stood within ${PM.crowdR} m of you when you fell`);

  // what lay ready and was not used
  if (extra.upgrades > 0) add('upgrades', 0.7, extra.upgrades, `item ${plural(extra.upgrades, 'upgrade', 'upgrades')} waited in your bag`);
  if (extra.gemUpgrades > 0) add('gems', 0.62, extra.gemUpgrades, `${plural(extra.gemUpgrades, 'gem', 'gems')} in your pouch would have improved a socket`);
  const lag = laggingGems(p);
  if (lag.n) add('gemtier', 0.5 + 0.3 * lag.n / lag.of, lag.n, `underleveled active ${plural(lag.n, 'gem', 'gems')}`);
  if (T >= PM.unused) {
    const idle = Object.keys(SKILLS[p.path] || {}).filter((id) => !f.casts[id] && (f.rich[id] || 0) > T * 0.5).map(skillName);
    if (!f.casts.dodge) idle.push('Roll');
    if (idle.length) add('unused', 0.42, 0, `times used in this fight: ${idle.map((n) => `<b>${n}</b>`).join(', ')}`);
  }
  out.sort((a, b) => b.w - a.w);
  return out.slice(0, PM.max + (k ? 2 : 1));
}

// ---- the presentation: one point after the other, with a bell; skipReveal shows the rest at once
let timer = 0, steps = [], onDone = null;
export const revealing = () => steps.length > 0;
function stopReveal() { clearTimeout(timer); steps = []; onDone = null; }
function next() {
  steps.shift()?.classList.add('on'); sfx('postMortem');
  if (steps.length) timer = setTimeout(next, PM.gap); else finish();
}
function finish() { const cb = onDone; stopReveal(); cb?.(); }
export function skipReveal() {
  if (!steps.length) return false;
  for (const el of steps) el.classList.add('on');
  sfx('postMortem'); finish();
  return true;
}
// a long list at a large interface size: shrink the text until it fits, a gamepad cannot scroll here
function fit(list, hits) {
  const box = list.parentElement, side = hits.parentElement;
  list.style.zoom = side.style.zoom = '';
  const over = box.scrollHeight - box.clientHeight, h = Math.max(list.offsetHeight, side.offsetHeight);
  if (over > 0 && h > 0) list.style.zoom = side.style.zoom = Math.max(0.65, (h - over) / h - 0.01).toFixed(3);
}
export function renderPostMortem(listId, hitsId, extra, done) {
  stopReveal();
  const el = document.getElementById(listId), pts = postMortem(extra);
  el.innerHTML = (pts.length ? '<h3 class="pm-step">Post mortem</h3>' : '')
    + pts.map((o) => `<div class="pm-row pm-step" data-pm="${o.id}"><span class="pm-val">${esc(o.val)}</span><span class="pm-text">${o.text}${o.sub ? `<small>${o.sub}</small>` : ''}</span></div>`).join('');
  const hits = document.getElementById(hitsId);
  hits.innerHTML = renderHits();
  el.querySelector('h3')?.classList.add('on'); // the heading is there from the start
  steps = [...el.querySelectorAll('.pm-row')];
  if (hits.innerHTML) { hits.classList.remove('on'); steps.push(hits); }
  fit(el, hits);
  onDone = done;
  if (steps.length) timer = setTimeout(next, PM.first); else finish();
  return pts;
}

if (typeof window !== 'undefined') window.__pm = { PM, fight: () => f, points: postMortem, revealing };
