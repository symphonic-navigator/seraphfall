// HUD, floating damage numbers, toasts, minimap, inventory and menu screens.
import * as THREE from 'three';
import { G } from './state.js';
import { DEV } from './dev.js';
import { RELEASED_PATHS, HEROES, HERO_ORDER, heroName, GEMS, PATHS, SCHOOL_NAME, PLAYER, GEM_TIERS, RUN, MAX_LEVEL, MAX_CHAR_LEVEL, TRAP, TOWN, gearCount } from './data.js';
import { computeStats, spellDamage, weaponDamage, xpProgress, oldOnes } from './entities.js';
import { In, CONTROLS, CONTROL_NAMES } from './input.js';
import { sfx } from './audio.js';
import { W, H, T } from './dungeon.js';
import { countsAsElite } from './elites.js';
import { resBuffs, RES_COLORS } from './resonance.js';
import { stageW, stageH, uiScale } from './view.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// ---------------------------------------------------------------- damage numbers
const nums = [];
const V = new THREE.Vector3();
export function dmgNum(pos, text, color, big = false, tag = '') {
  const el = document.createElement('div');
  el.className = 'num' + (big ? ' big' : '') + (tag ? ' ' + tag : '');
  el.textContent = text + (tag === 'weak' ? '!' : '');
  el.style.color = color;
  $('nums').appendChild(el);
  nums.push({ el, x: pos.x + (Math.random() - 0.5) * 0.6, y: 1.8, z: pos.z + (Math.random() - 0.5) * 0.6, t: 0 });
  if (nums.length > 60) { const n = nums.shift(); n.el.remove(); }
}
// A critical hit (ADR 0060): an extra-big golden number that pops in, shoots up, slows, swells and bursts into
// sparks. Timings in CRIT_NUM; the shards are plain DOM stars flying out in screen space. They are shapes, not
// letters: letters that turn and scale freely leak shared memory in Chromium until the tab freezes (ADR 0119).
export const CRIT_NUM = { life: 0.95, burst: 0.68, rise: 4.4, shards: 10, shardLife: 0.42, shardDist: 70 };
export function critNum(pos, dmg, color, lethal = false) {
  const el = document.createElement('div');
  el.className = 'num crit' + (lethal ? ' critkill' : '');
  el.textContent = `${dmg}!`;
  el.style.color = color;
  $('nums').appendChild(el);
  nums.push({ el, x: pos.x + (Math.random() - 0.5) * 0.3, y: 2.0, z: pos.z + (Math.random() - 0.5) * 0.3, t: 0, crit: true, color, burst: false, sx: 0, sy: 0 });
  if (nums.length > 60) { const n = nums.shift(); n.el.remove(); }
}
const shards = [];
function burstShards(n) {
  const C = CRIT_NUM;
  for (let i = 0; i < C.shards; i++) {
    const el = document.createElement('div');
    el.className = i % 3 ? 'critshard' : 'critshard thin';
    el.style.color = i % 2 ? n.color : '#fff6d0';
    $('nums').appendChild(el);
    const a = (i / C.shards) * Math.PI * 2 + Math.random() * 0.5, d = C.shardDist * (0.7 + Math.random() * 0.6);
    shards.push({ el, x: n.sx, y: n.sy, dx: Math.cos(a) * d, dy: Math.sin(a) * d - 12, t: 0, spin: (Math.random() - 0.5) * 540 });
  }
}
export function updateNums(dt) {
  const w = stageW(), h = stageH();
  for (let i = nums.length - 1; i >= 0; i--) {
    const n = nums[i]; n.t += dt;
    if (n.crit) {
      const C = CRIT_NUM, life = n.t / C.life;
      if (n.t > C.life) { n.el.remove(); nums.splice(i, 1); continue; }
      // fast launch that eases off, like a thrown coin
      n.y += dt * C.rise * Math.max(0.15, 1 - n.t / C.burst);
      V.set(n.x, n.y, n.z).project(G.camera);
      n.sx = (V.x * 0.5 + 0.5) * w; n.sy = (-V.y * 0.5 + 0.5) * h;
      let sc, op = 1, blur = 0;
      if (n.t < 0.12) sc = 2.4 - n.t / 0.12 * 1.2; // slam in big
      else if (n.t < C.burst) sc = 1.2 + Math.sin((n.t - 0.12) * 18) * 0.05 * (1 - life) + (n.t - 0.12) * 0.25; // throb and swell
      else { const k = (n.t - C.burst) / (C.life - C.burst); sc = 1.35 + k * 1.4; op = 1 - k; blur = k * 6; } // burst
      if (n.t >= C.burst && !n.burst) { n.burst = true; burstShards(n); }
      n.el.style.transform = `translate(${n.sx}px, ${n.sy}px) translate(-50%,-50%) scale(${sc})`;
      n.el.style.opacity = op;
      n.el.style.filter = blur ? `blur(${blur}px) brightness(${1 + blur * 0.3})` : '';
      continue;
    }
    n.y += dt * 1.4;
    if (n.t > 0.9) { n.el.remove(); nums.splice(i, 1); continue; }
    V.set(n.x, n.y, n.z).project(G.camera);
    n.el.style.transform = `translate(${(V.x * 0.5 + 0.5) * w}px, ${(-V.y * 0.5 + 0.5) * h}px) translate(-50%,-50%) scale(${n.t < 0.1 ? 1.4 - n.t * 4 : 1})`;
    n.el.style.opacity = n.t > 0.6 ? (0.9 - n.t) / 0.3 : 1;
  }
  for (let i = shards.length - 1; i >= 0; i--) {
    const s = shards[i]; s.t += dt;
    const k = s.t / CRIT_NUM.shardLife;
    if (k >= 1) { s.el.remove(); shards.splice(i, 1); continue; }
    const e = 1 - (1 - k) * (1 - k); // ease out
    s.el.style.transform = `translate(${s.x + s.dx * e}px, ${s.y + s.dy * e + 40 * k * k}px) translate(-50%,-50%) rotate(${s.spin * k}deg) scale(${1.3 - k * 0.8})`;
    s.el.style.opacity = 1 - k * k;
  }
}
export function clearNums() { for (const n of [...nums, ...shards]) n.el.remove(); nums.length = 0; shards.length = 0; }

// ---------------------------------------------------------------- toasts
export function toast(msg, kind = '') {
  const box = $('toasts');
  if (box.lastChild && box.lastChild.textContent === msg) return;
  const el = document.createElement('div');
  el.className = 'toast ' + kind; el.textContent = msg;
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.classList.add('out'), 2600);
  setTimeout(() => el.remove(), 3200);
}

export function showBanner(title, sub) {
  const b = $('banner');
  b.querySelector('h2').textContent = title;
  b.querySelector('p').textContent = sub;
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
}

// ---------------------------------------------------------------- HUD
// Skill-slot cooldowns, World of Warcraft style. The full length of a cooldown is learned when it starts
// (the remaining time jumps up), so every path works without knowing its tuning: a dark sector sweeps away
// clockwise, the remaining seconds sit on top (for cooldowns of 2 s and more), and the slot flashes when it
// is ready again (1 s and more). Short swing timers only get the sweep, like WoW's global cooldown.
const CD_NUM = 2, CD_FLASH = 1;
const slots = {};
export function cdSlot(id, rem, o = {}) {
  const el = $(id); if (!el) return;
  const st = slots[id] || (slots[id] = { v: 0, max: 0, txt: '', num: null });
  const v = Math.max(0, rem || 0);
  if (v > st.v + 1e-3) st.max = v;            // a new cooldown started
  if (v <= 0 && st.v > 0 && st.max >= CD_FLASH) { el.classList.remove('ready'); void el.offsetWidth; el.classList.add('ready'); }
  st.v = v;
  const f = v > 0 && st.max > 0 ? Math.min(1, v / st.max) : 0;
  el.style.setProperty('--cd', f.toFixed(3));
  el.classList.toggle('cding', f > 0);
  const txt = v > 0 && st.max >= CD_NUM ? (v >= 3 ? String(Math.ceil(v)) : v.toFixed(1)) : '';
  if (txt !== st.txt) {
    st.txt = txt;
    if (!st.num) { st.num = document.createElement('i'); st.num.className = 'cdn'; el.appendChild(st.num); }
    st.num.textContent = txt; st.num.classList.toggle('soon', v > 0 && v < 3);
  }
  el.classList.toggle('nomana', !!o.nomana);
  el.classList.toggle('blocked', !!o.blocked);
  const ch = o.chan ?? -1;
  el.classList.toggle('chan', ch >= 0);
  if (ch >= 0) el.style.setProperty('--ch', Math.min(1, ch).toFixed(3));
}

// ---------------------------------------------------------------- hero ring
// Four arcs around the hero, drawn in the direction they fill: bag (top, left to right), life (right, bottom up),
// XP (bottom, left to right), mana (left, bottom up). The ring follows the hero on screen and scales with the zoom.
// Warnings: the bag arc turns yellow at RING.bagWarn items and red when the bag is full; the life arc pulses red
// below RING.lowHp of maximum life; below RING.edgeHp the screen edges pulse red as well (#lowLife, ADR 0104).
// Heal call: while the heal is ready (off cooldown, mana for it) and life is below RING.healHint, the life bar
// and the life arc flash green; below RING.healUrgent they flash faster and brighter (see healCall()).
export const RING = { bagWarn: 14, lowHp: 1 / 3, edgeHp: 0.25, healHint: 0.75, healUrgent: 0.5, span: 70, r: 50, worldR: 1.45, minPx: 46, maxPx: 150 };
const RING_ARCS = { Bag: [-90 - RING.span / 2, -90 + RING.span / 2], Hp: [RING.span / 2, -RING.span / 2],
  Xp: [90 + RING.span / 2, 90 - RING.span / 2], Mp: [180 - RING.span / 2, 180 + RING.span / 2] };
function arcPath([a0, a1]) {
  const r = RING.r, pt = (a) => `${(60 + r * Math.cos(a * Math.PI / 180)).toFixed(2)} ${(60 + r * Math.sin(a * Math.PI / 180)).toFixed(2)}`;
  return `M${pt(a0)} A${r} ${r} 0 0 ${a1 > a0 ? 1 : 0} ${pt(a1)}`;
}
const ringSt = { init: false, f: {}, cls: '' };
const RV = new THREE.Vector3(), RR = new THREE.Vector3();
function ringFill(k, f) {
  f = Math.max(0, Math.min(1, f));
  if (Math.abs((ringSt.f[k] ?? -1) - f) < 0.002) return;
  ringSt.f[k] = f;
  $('ring' + k).style.strokeDasharray = `${f.toFixed(4)} 1`;
  $('ring' + k).style.opacity = f > 0 ? 1 : 0;
}
// '' | 'healcall' | 'healcall urgent': the heal is ready and life is low enough that using it would pay off
export function healCall(p = G.player) {
  if (!p || p.hp <= 0) return '';
  const s = p.stats, f = p.hp / s.maxHp;
  if (f >= RING.healHint || p.healCd > 0 || p.mana < s.healCost) return '';
  return f < RING.healUrgent ? 'healcall urgent' : 'healcall';
}
// where life will be once the pending life steal has flowed in (ADR 0046), as a fraction of max life
export function leechTo(p) {
  const s = p.stats;
  return p.dead ? 0 : Math.min(s.maxHp, p.hp + Math.max(0, p.leech || 0)) / s.maxHp;
}
export function updateRing() {
  const p = G.player, el = $('ring'); if (!p || !el || !G.camera) return;
  if (!ringSt.init) {
    ringSt.init = true;
    for (const [k, a] of Object.entries(RING_ARCS)) { const d = arcPath(a); $('tr' + k).setAttribute('d', d); $('ring' + k).setAttribute('d', d); }
    $('ringHpL').setAttribute('d', arcPath(RING_ARCS.Hp)); // pending life steal, under the life arc
  }
  // place: project the hero's middle, and a point RING.worldR to the camera's right for the radius
  RV.set(p.pos.x, 0.9, p.pos.z);
  RR.setFromMatrixColumn(G.camera.matrixWorld, 0).normalize().multiplyScalar(RING.worldR).add(RV);
  RV.project(G.camera); RR.project(G.camera);
  const w = stageW(), h = stageH(), cx = (RV.x * 0.5 + 0.5) * w, cy = (-RV.y * 0.5 + 0.5) * h;
  const px = Math.max(RING.minPx, Math.min(RING.maxPx, Math.abs(RR.x - RV.x) * 0.5 * w));
  const sc = px / RING.r * uiScale(); // interface size (ADR 0080) grows the ring around its centre
  el.style.transform = `translate(${(cx - 60 * sc).toFixed(1)}px,${(cy - 60 * sc).toFixed(1)}px) scale(${sc.toFixed(3)})`;
  el.style.transformOrigin = '0 0';
  const s = p.stats, hpF = p.hp / s.maxHp, n = gearCount(p.bag), max = PLAYER.bagSize;
  ringFill('HpL', leechTo(p)); ringFill('Hp', hpF); ringFill('Mp', p.mana / s.maxMana); ringFill('Xp', xpProgress()); ringFill('Bag', n / max);
  const held = p.lvl === MAX_CHAR_LEVEL - 1 && p.levelUps === 0 && xpProgress() >= 0.999;
  const cls = [hpF < RING.lowHp && p.hp > 0 ? 'lowhp' : '', n >= max ? 'bagfull' : n >= RING.bagWarn ? 'bagwarn' : '',
    held ? 'held' : '', p.levelUps > 0 ? 'ready' : '', healCall(p)].filter(Boolean).join(' ');
  if (cls !== ringSt.cls) { ringSt.cls = cls; el.setAttribute('class', cls); }
  const bt = `${n}/${max}`;
  if ($('ringBagN').textContent !== bt) $('ringBagN').textContent = bt;
  // "+N": how many upgrades "Upgrade all" would put on right now (inventory.js sets G.upgradesN, ADR 0061)
  // gold "+N" = item upgrades (LT puts them on), violet "◆+N" to its right = gem upgrades (socketed by hand)
  // violet "◆+N" = new gems, gold "★+N" = new legendaries since the Gems tab was last looked at (ADR 0068)
  const un = G.upgradesN || 0, gn = (G.newGemsN || 0) + (G.newLegN || 0), ue = $('ringUpN'), ge = $('ringGemN');
  // the quick upgrade key rides along (D-pad up / U puts them on without opening the bag, ADR 0062)
  const ut = un > 0 ? `+${un} ${In.lastDevice === 'pad' || In.lastDevice === 'touch' ? '▲' : 'U'}` : '', gt = gn > 0 ? `${G.newGemsN ? `◆+${G.newGemsN}` : ''}${G.newGemsN && G.newLegN ? ' ' : ''}${G.newLegN ? `★+${G.newLegN}` : ''}` : '';
  if (ue && ue.textContent !== ut) { ue.textContent = ut; ue.classList.toggle('on', un > 0); }
  if (ge && ringSt.gt !== gt) {
    ringSt.gt = gt; ge.classList.toggle('on', gn > 0);
    ge.innerHTML = gt.replace(/★\+\d+/, (m) => `<tspan class="lg">${m}</tspan>`);
  }
  // the gem "+N" sits right of the gold one: placed whenever the gold text changes, not only the gem text (a quick
  // upgrade changes the gold count alone, which left the gem one on top of it); measured, as ▲ and U differ in width
  if (ge && ue && ringSt.ut !== ut) {
    ringSt.ut = ut;
    ge.setAttribute('x', un > 0 ? Math.round(93 + (ue.getComputedTextLength?.() || 7 * ut.length) + 5) : 93);
  }
  updateBuffBars(p);
}

// Timed buffs as bars under the ring that shrink as they run out (ADR 0038), no numbers. Riposte (perfect
// block) stays full while the shield is still up: its second only starts when the shield comes down.
export const BUFF_LOOK = { riposte: ['Riposte', '#ffd860'], momentum: ['Momentum', '#ffb347'], fury: ['Fury', '#ff4a2a'] };
function activeBuffs(p) {
  const L = [];
  if (p.parry) L.push(['riposte', p.blocking ? 1 : p.parryT / PLAYER.block.parryWin]);
  if (p.momentumT > 0) L.push(['momentum', p.momentumT / PLAYER.chargeX.after.t]);
  if (p.furyT > 0) L.push(['fury', p.furyT / PLAYER.fury.t]);
  // Resonance procs (ADR 0076): a bar per effect that just fired, labelled "Chain ×3" when it repeats
  for (const [k, f, label] of resBuffs(p)) L.push([k, f, label, RES_COLORS[k]]);
  return L;
}
function updateBuffBars(p) {
  const L = activeBuffs(p);
  for (let i = 0; i < 3; i++) {
    const g = $('buff' + i); if (!g) continue;
    const b = L[i], st = ringSt['b' + i] || (ringSt['b' + i] = {});
    const on = !!b && !p.dead;
    if (on !== st.on) { st.on = on; g.classList.toggle('on', on); }
    if (!on) continue;
    const [name, col] = BUFF_LOOK[b[0]] || [b[2], b[3]], label = b[2] || name;
    if (st.k !== b[0]) { st.k = b[0]; g.style.setProperty('--bc', col); }
    if (st.label !== label) { st.label = label; g.querySelector('text').textContent = label; }
    g.querySelector('.bf').setAttribute('width', (60 * Math.max(0, Math.min(1, b[1]))).toFixed(2));
  }
}

// toggles a class only when it changes (updateHud runs every frame)
function setCls(id, cls, on) { const el = $(id); if (el && el.classList.contains(cls) !== on) el.classList.toggle(cls, on); }
// a named elite or Uber Elite (e.named covers both) is awake within TRAP.hintRange and the trap can be set right now
export function trapHint(p) {
  if (!p || p.dead || G.map?.isTown || (p.trapCd || 0) > 0 || p.mana < TRAP.cost) return false;
  const r2 = (TRAP.hintRange ?? 16) ** 2;
  for (const e of G.enemies || []) {
    if (!e.named || e.dead || !e.active) continue;
    const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z;
    if (dx * dx + dz * dz <= r2) return true;
  }
  return false;
}

export function updateHud() {
  const p = G.player; if (!p) return;
  const s = p.stats;
  $('hpFill').style.width = `${Math.max(0, p.hp / s.maxHp * 100)}%`;
  $('hpLeech').style.width = `${Math.max(0, leechTo(p) * 100)}%`;
  $('hpText').textContent = `${Math.ceil(p.hp)} / ${s.maxHp}`;
  $('mpFill').style.width = `${Math.max(0, p.mana / s.maxMana * 100)}%`;
  $('mpText').textContent = `${Math.floor(p.mana)} / ${s.maxMana}`;
  $('keySlot').classList.toggle('have', G.keyHeld);
  const dust = G.run?.dust ?? 0;
  if ($('dust').dataset.v !== String(dust)) { $('dust').dataset.v = String(dust); $('dust').textContent = `✦ ${dust}`; }
  const tome = p.eq.off.kind === 'tome', hunter = p.eq.off.kind === 'quiver', blade = p.path === 'sword';
  const main = p.eq.main.kind, ranged = main === 'wand' || main === 'bow' || main === 'crossbow';
  // every slot: cooldown sweep + seconds + ready flash, blue when mana is short, grey when unusable
  const rest = !!G.map?.isTown; // no skills in town (ADR 0150): their slots rest
  cdSlot('skSword', ranged ? p.bowCd : p.atkT, { blocked: rest && In.lastDevice !== 'touch' }); // on a phone this button talks
  if (tome) cdSlot('skBow', p.novaCd, { blocked: rest, nomana: !rest && p.mana < s.novaCost });
  else if (hunter) cdSlot('skBow', p.multiCd, { blocked: rest, nomana: !rest && p.mana < Math.round((PLAYER.multishot.cost ?? 0) * (s.costMul ?? 1)) });
  else if (blade) cdSlot('skBow', p.cleaveCd, { blocked: rest, nomana: !rest && p.mana < s.cleaveCost });
  else cdSlot('skBow', p.bowCd, { blocked: rest });
  if (hunter) cdSlot('skSpell', p.trapCd, { blocked: rest, nomana: !rest && p.mana < TRAP.cost });
  else if (blade) cdSlot('skSpell', p.chargeCd, { blocked: rest, nomana: !rest && p.mana < s.chargeCost });
  else cdSlot('skSpell', p.spellCd, { blocked: rest, nomana: !rest && p.mana < s.spellCost });
  // trap reminder (Chris 2026-12-21): the trap slot blinks while an elite or Uber Elite is awake nearby and the trap is ready
  setCls('skSpell', 'hint', hunter && trapHint(p));
  cdSlot('skHeal', p.healCd, { blocked: rest, nomana: !rest && p.mana < s.healCost });
  cdSlot('skDodge', p.dodgeCd, { blocked: rest });
  cdSlot('skPortal', 0, { blocked: !G.channel && !!G.portalWhy, chan: G.channel ? G.channel.t / TOWN.portalChannel : -1 });
  $('skLock').classList.toggle('on', !!p.lock);
  // D-pad down = map (lit while open), D-pad up = quick upgrade (glows while an item upgrade waits; ADR 0064/0062)
  setCls('skMap', 'on', !!G.bigmap && !G.bigmapHeld);
  setCls('skMap', 'held', !!G.bigmapHeld); // open, but a fight hides it: it comes back by itself
  const upN = G.upgradesN || 0;
  setCls('skUpg', 'glow', upN > 0 && !p.dead);
  const ub = $('skUpgN'), ut = upN > 0 ? `+${upN}` : '';
  if (ub && ub.textContent !== ut) ub.textContent = ut;
  const names = { sword: 'Sword', axe: 'Axe', wand: 'Wand', bow: 'Bow', crossbow: 'Crossbow', tome: 'Nova', quiver: 'Multishot', shield: 'Cleave' };
  const lbl = `${p.eq.main.kind}|${p.eq.off.kind}|${p.lvl}`;
  if ($('skSword').dataset.k !== lbl) {
    $('skSword').dataset.k = lbl;
    $('skSword').querySelector('b').textContent = names[p.eq.main.kind];
    $('skBow').querySelector('b').textContent = names[p.eq.off.kind];
    $('skSpell').querySelector('b').textContent = hunter ? 'Trap' : blade ? 'Shield' : 'Burst';
    $('pathBadge').textContent = `${heroName(p)} · Lv ${p.lvl}`;
  }
  $('xpFill').style.width = `${(xpProgress() * 100).toFixed(1)}%`;
  // this depth's count and the run's (Chris, 2026-12-20; both named, ADR 0148): named elites at generation (levelSig)
  // minus those still alive; Uber Elites stay out (they must fall anyway). Hidden in town and where no level signature exists.
  const es = G.run?.elites || 0, et = G.run?.eliteTotal || 0;
  const dt = !G.map?.isTown ? (G.levelSig?.named ?? 0) : 0;
  let da = 0; if (dt) for (const e of G.enemies) if (countsAsElite(e) && !e.dead) da++;
  const ds = Math.max(0, dt - da), ek = `${es}/${et}/${ds}/${dt}`;
  if ($('eliteCount').dataset.v !== ek) {
    $('eliteCount').dataset.v = ek;
    // the depth first, then the run as soon as it is a different number
    const here = dt ? `${ds}/${dt} here` : '', all = !dt || et !== dt || es !== ds ? `${es}/${et} in all` : '';
    $('eliteCount').innerHTML = !et ? '' : `☠ Elites ${here && all ? `${here}<span class="runTot">, ${all}</span>` : here || all}`; // a phone has room for one
    $('eliteCount').classList.toggle('all', et > 0 && es >= et);
  }
  $('xpBar').classList.toggle('held', p.lvl === MAX_CHAR_LEVEL - 1 && p.levelUps === 0 && xpProgress() >= 0.999);
  $('xpBar').classList.toggle('ready', p.levelUps > 0);
  const b = G.boss;
  const showBoss = b && b.active && !b.dead;
  $('bossBar').classList.toggle('show', !!showBoss);
  if (showBoss) {
    $('bossFill').style.width = `${Math.max(0, b.hp / b.maxHp * 100)}%`;
    const name = b.transT !== undefined ? '…' : b.name;
    if ($('bossName').textContent !== name) $('bossName').textContent = name;
    $('bossBar').classList.toggle('unbound', b.form === 2);
    const gz = $('gazeBar'), gv = G.gaze || 0;
    gz.classList.toggle('show', b.form === 1 && b.ai.phase >= 2 && b.transT === undefined);
    gz.classList.toggle('seen', !!b.seen);
    $('gazeFill').style.width = `${gv * 100}%`;
  }
  $('hud').classList.toggle('lowhp', p.hp > 0 && p.hp / s.maxHp < RING.edgeHp);
  const hc = healCall(p), hb = $('hpFill').parentNode;
  if (hb.dataset.hc !== hc) { hb.dataset.hc = hc; hb.classList.toggle('healcall', !!hc); hb.classList.toggle('urgent', hc.includes('urgent')); }
  updateRing();
}
export function setLevelLabel(text) { $('lvl').textContent = text; }

// glyph sets: the pad, keyboard + mouse (presets 'wasd' and 'click') and keyboard only ('keys'), ADR 0072
const GLYPHS = {
  pad: { attack: 'A', bow: 'X', spell: 'Y', heal: 'LB', portal: 'RB', dodge: 'B', lock: 'LT', inv: 'View', pause: 'Menu', confirm: 'A', discard: 'X', back: 'B', tabL: 'LB', tabR: 'RB', nav: '✚', lockItem: 'Y', givePet: 'RT', upgradeAll: '▲', quickUpgrade: '▲', pageL: '◀', pageR: '▶', map: '▼', interact: 'A', rt: 'RT' },
  // PlayStation (DualSense / DualShock, picked by the pad's id in input.js, ADR 0079): same buttons, Sony names
  ps: { attack: '✕', bow: '□', spell: '△', heal: 'L1', portal: 'R1', dodge: '○', lock: 'L2', inv: 'Create', pause: 'Options', confirm: '✕', discard: '□', back: '○', tabL: 'L1', tabR: 'R1', nav: '✚', lockItem: '△', givePet: 'R2', upgradeAll: '▲', quickUpgrade: '▲', pageL: '◀', pageR: '▶', map: '▼', interact: '✕', rt: 'R2' },
  kb: { attack: 'LMB', bow: 'RMB', spell: '1', heal: 'Q', portal: 'T', dodge: 'Space', lock: 'MMB / F', inv: 'I', pause: 'Esc', confirm: 'Enter', discard: 'X', back: 'Esc', tabL: 'Q', tabR: 'E', nav: 'Arrows', lockItem: 'R', givePet: 'G', upgradeAll: 'U', quickUpgrade: 'U', pageL: '←', pageR: '→', map: 'Tab', interact: 'F', rt: 'RT' },
  keys: { attack: 'J', bow: 'K', spell: 'L', heal: 'Q', portal: 'T', dodge: 'Space', lock: 'F', inv: 'I', pause: 'Esc', confirm: 'Enter', discard: 'X', back: 'Esc', tabL: 'Q', tabR: 'E', nav: 'Arrows', lockItem: 'R', givePet: 'G', upgradeAll: 'U', quickUpgrade: 'U', pageL: '←', pageR: '→', map: 'Tab', interact: 'J', rt: 'RT' },
};
// touch (ADR 0136): drawn signs, the same on the skill buttons and in the menus' hints, where they are buttons too (touch.js)
const ic = '<svg class="tic" viewBox="0 0 24 24" aria-hidden="true">';
const TI = {
  arrow: '<path d="M4 20 19 5M19 5v6M19 5h-6M4 20l1-5M4 20l5-1"/>', fan: '<path d="M12 21V4M9 7l3-3 3 3M10 20 4 8M4 12V8l4 1M14 20l6-12M16 9l4-1v4"/>',
  trap: '<path d="M3 14a9 5 0 0 0 18 0M3 14l2-6 3 5 2-7 2 7 2-7 2 7 3-5 2 6"/>', cross: '<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>',
  roll: '<path d="M20 12a8 8 0 1 1-3-6.2M20 3v5h-5"/>', ring: '<ellipse cx="12" cy="12" rx="6" ry="9"/><path d="M12 8c3 2 1 6-1 7"/>', aim: '<circle cx="12" cy="12" r="6"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
  map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2zM9 4v14M15 6v14"/>', up: '<path d="M12 20V5M5 12l7-7 7 7"/>', bag: '<path d="M5 9h14l1 11H4zM8 9V7a4 4 0 0 1 8 0v2"/>', pause: '<path d="M8 5v14M16 5v14"/>',
  ok: '<path d="M4 13l5 5L20 6"/>', no: '<path d="M5 5l14 14M19 5L5 19"/>', bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>', lock: '<path d="M6 11h12v9H6zM8 11V8a4 4 0 0 1 8 0v3"/>', paw: '<path d="M7 17c0-3 2-5 5-5s5 2 5 5-3 3-5 3-5 0-5-3zM6 10V8M10 7V5M14 7V5M18 10V8"/>',
  left: '<path d="M15 4l-8 8 8 8"/>', right: '<path d="M9 4l8 8-8 8"/>', hand: '<path d="M8 12V5a1.5 1.5 0 0 1 3 0v6M11 11V4a1.5 1.5 0 0 1 3 0v7M14 11V6a1.5 1.5 0 0 1 3 0v9c0 4-2 6-5 6s-4-1-7-7l3-1"/>',
};
GLYPHS.touch = Object.fromEntries(Object.entries({ attack: 'arrow', bow: 'fan', spell: 'trap', heal: 'cross', portal: 'ring', dodge: 'roll', lock: 'aim', inv: 'bag', pause: 'pause', confirm: 'ok', discard: 'bin', back: 'no', tabL: 'left', tabR: 'right', nav: 'hand', lockItem: 'lock', givePet: 'paw', upgradeAll: 'up', quickUpgrade: 'up', pageL: 'left', pageR: 'right', map: 'map', interact: 'hand', rt: 'fan' }).map(([k, v]) => [k, `${ic}${TI[v]}</svg>`]));
// mouse buttons are drawn, not named: a mouse with the button lit (ADR 0109); the name stays in the text for screen readers
const MOUSE_ICON = { LMB: 'M7 1.2A5.8 5.8 0 0 0 1.2 7v2H7z', RMB: 'M7 1.2A5.8 5.8 0 0 1 12.8 7v2H7z', MMB: 'M5.4 3h3.2v5H5.4z' };
const face = (txt) => txt.replace(/\b[LRM]MB\b/, (b) => `<svg class="mbtn" viewBox="0 0 14 20" aria-hidden="true"><rect x="1.2" y="1.2" width="11.6" height="17.6" rx="5.8"/><path class="on" d="${MOUSE_ICON[b]}"/><path d="M1.2 9h11.6M7 1.2V9"/></svg><i class="sr">${b}</i>`);
let lastDev = null;
const GMAP = { confirm: 'attack', discard: 'bow', back: 'dodge', tabL: 'heal', tabR: 'heal', nav: 'heal', portal: 'heal', lock: 'heal', lockItem: 'spell', givePet: 'heal', upgradeAll: 'heal', quickUpgrade: 'heal', pageL: 'heal', pageR: 'heal', map: 'heal', interact: 'attack', rt: 'heal' };
const glyphSet = () => In.lastDevice === 'touch' ? 'touch' : In.lastDevice === 'pad' ? (In.padType === 'ps' ? 'ps' : 'pad') : CONTROLS.preset === 'keys' ? 'keys' : 'kb';
const isPadSet = (set) => set === 'pad' || set === 'ps';
const glyphLook = (set, name) => (isPadSet(set) ? (GMAP[name] || name) : set === 'touch' ? 'touch' : 'kb');
export function glyph(name) {
  const dev = glyphSet();
  return `<span data-glyph="${name}" class="glyph g-${glyphLook(dev, name)}">${face(GLYPHS[dev][name])}</span>`;
}
let renderInventoryLazy = () => {};
export function setInventoryRenderer(fn) { renderInventoryLazy = fn; }
export function updateGlyphs() {
  const set = glyphSet(), key = `${set}:${In.glyphRev}`;
  if (key === lastDev) return;
  lastDev = key;
  if (G.mode === 'inv') renderInventoryLazy();
  const g = GLYPHS[set];
  document.querySelectorAll('[data-glyph]').forEach((el) => { el.innerHTML = face(g[el.dataset.glyph]); el.className = 'glyph g-' + glyphLook(set, el.dataset.glyph); });
  document.body.dataset.device = isPadSet(set) ? 'pad' : set === 'touch' ? 'touch' : 'kb';
  document.body.dataset.pad = In.padType; // PlayStation glyph colours (index.html)
  document.body.dataset.controls = isPadSet(set) ? 'pad' : set === 'touch' ? 'touch' : CONTROLS.preset;
  document.querySelectorAll('.ctlName').forEach((el) => { el.textContent = CONTROL_NAMES[CONTROLS.preset]; });
}

// ---------------------------------------------------------------- minimap
let mmT = 0;
export function updateMinimap(dt, force) {
  mmT -= dt; if (mmT > 0 && !force) return; mmT = 0.15;
  const p = G.player, map = G.map; if (!p || !map) return;
  let rev = G.revealed;
  const px = Math.floor(p.pos.x + 0.5), pz = Math.floor(p.pos.z + 0.5);
  for (let y = pz - 7; y <= pz + 7; y++) for (let x = px - 7; x <= px + 7; x++) if (x >= 0 && y >= 0 && x < W && y < H) rev[y * W + x] = 1;
  const pr = map.roomId[pz * W + px];
  if (pr >= 0) { const r = map.rooms[pr]; for (let y = r.y - 1; y <= r.y + r.h; y++) for (let x = r.x - 1; x <= r.x + r.w; x++) rev[y * W + x] = 1; }
  if (map.left) rev = map.left; // heaven has fallen: only the sanctum is left (opening.js)
  const cv = $('mini'), c = cv.getContext('2d', { willReadFrequently: true }); // drawn by the CPU: survives a graphics loss (ADR 0112)
  // the depths are 128 x 128 now: show a window of VIEW tiles around the player
  const VIEW = Math.min(W, 72);
  const S = cv.width / VIEW;
  const ox = Math.max(0, Math.min(W - VIEW, px - VIEW / 2)), oz = Math.max(0, Math.min(H - VIEW, pz - VIEW / 2));
  c.clearRect(0, 0, cv.width, cv.height);
  c.save(); c.translate(-ox * S, -oz * S);
  for (let y = oz; y < oz + VIEW; y++) for (let x = ox; x < ox + VIEW; x++) {
    const i = y * W + x; if (!rev[i]) continue;
    const t = map.grid[i];
    if (t === T.FLOOR || t === T.PILLAR) {
      const rid = map.roomId[i];
      c.fillStyle = map.doorSet.has(i) && !map.doorsOpen ? '#ffd24a' : rid >= 0 && map.rooms[rid].cleared ? 'rgba(255,240,210,.75)' : 'rgba(200,180,160,.55)';
    } else if (t === T.WALL) c.fillStyle = 'rgba(70,55,45,.8)';
    else if (t === T.LAVA) c.fillStyle = 'rgba(255,96,24,.85)';
    else continue;
    c.fillRect(x * S, y * S, S + 0.2, S + 0.2);
  }
  const sp = map.rooms[map.stairs], sd = map.stairsDown;
  const exitCol = map.isBoss ? '#d040ff' : '#6af0ff';
  let exit = null;
  if (!map.isTown && rev[Math.floor(sp.cy) * W + Math.floor(sp.cx)]) {
    const mx = sd ? sd.x : sp.cx, mz = sd ? sd.z - 1 : sp.cy;
    exit = { x: mx, z: mz };
    c.fillStyle = exitCol; c.beginPath(); c.arc(mx * S, mz * S, 3.5, 0, 7); c.fill();
  }
  // the stairs up: a pale triangle pointing up, red while a Depth Trial keeps them closed
  const su = map.stairsUp;
  if (su && !map.isTown && !map.left) { const x = su.x * S, z = (su.z - 1) * S; c.fillStyle = map.upShut ? '#c04038' : '#f0e6c8'; c.beginPath(); c.moveTo(x, z - 4); c.lineTo(x + 3.5, z + 2.5); c.lineTo(x - 3.5, z + 2.5); c.closePath(); c.fill(); }
  if (map.isTown && G.built?.town) { const tw = G.built.town; c.fillStyle = '#6ab8ff'; c.beginPath(); c.arc(tw.spots.portal[0] * S, tw.spots.portal[1] * S, 3.5, 0, 7); c.fill(); for (const o of tw.interact) { c.fillStyle = { fountain: '#4aa8ff', priest: '#ff5a3a', wisewoman: '#b070ff', gambler: '#ffc050' }[o.id] || '#c35cff'; c.fillRect(o.x * S - 2.5, o.z * S - 2.5, 5, 5); } }
  else if (G.portal && G.portal.level === G.level) { c.fillStyle = '#6ab8ff'; c.beginPath(); c.arc(G.portal.x * S, G.portal.z * S, 3, 0, 7); c.fill(); }
  for (const ch of G.chests) if (!ch.open && !ch.foe) { c.fillStyle = '#ffb040'; c.fillRect(ch.x * S - 2, ch.z * S - 2, 4, 4); }
  // unspent omen fountains and healing springs once seen (ADR 0085): small diamonds
  if (!map.isTown) for (const s of G.built?.shrines || []) if (!s.used && rev[s.z * W + s.x]) { c.fillStyle = s.type === 'heal' ? '#4affc8' : '#' + s.color.toString(16).padStart(6, '0'); c.beginPath(); c.moveTo(s.x * S, s.z * S - 3); c.lineTo(s.x * S + 3, s.z * S); c.lineTo(s.x * S, s.z * S + 3); c.lineTo(s.x * S - 3, s.z * S); c.closePath(); c.fill(); }
  for (const pk of G.pickups) if (pk.kind === 'key' || pk.kind === 'item') { c.fillStyle = pk.kind === 'key' ? '#ffd24a' : '#ffffff'; c.fillRect(pk.x * S - 1.5, pk.z * S - 1.5, 3, 3); }
  for (const e of G.enemies) if (!e.dead && rev[Math.floor(e.pos.z + 0.5) * W + Math.floor(e.pos.x + 0.5)]) { c.fillStyle = e.unique ? '#ff7a3a' : e.uber ? '#ffd24a' : e.named || e.mimic ? '#d080ff' : e.guardian ? '#ff9a2a' : '#ff4a4a'; c.fillRect(e.pos.x * S - 1.5, e.pos.z * S - 1.5, 3, 3); }
  c.fillStyle = '#ffffff'; c.strokeStyle = '#000'; c.lineWidth = 1.5;
  c.beginPath(); c.arc(p.pos.x * S, p.pos.z * S, 3.5, 0, 7); c.fill(); c.stroke();
  c.restore();
  // once the way down has been seen, an arrow on the rim points to it while it lies outside the window
  if (exit) exitArrow(c, (exit.x - ox) * S, (exit.z - oz) * S, (p.pos.x - ox) * S, (p.pos.z - oz) * S, exitCol);
}

// Minimap rim arrow (see docs/adr/0015-minimap-exit-arrow.md). Pure geometry, exported for the smoke test.
export const MM_ARROW = { inset: 9, size: 8 };
export function rimArrowPos(tx, ty, fx, fy, w, h, inset = MM_ARROW.inset) {
  if (tx >= inset && ty >= inset && tx <= w - inset && ty <= h - inset) return null;  // on the map already
  fx = Math.max(inset, Math.min(w - inset, fx)); fy = Math.max(inset, Math.min(h - inset, fy));  // hero hugging the map edge
  const dx = tx - fx, dy = ty - fy; if (!dx && !dy) return null;
  // walk from the hero towards the target until the ray meets the inset rim
  let k = Infinity;
  if (dx > 0) k = Math.min(k, (w - inset - fx) / dx); else if (dx < 0) k = Math.min(k, (inset - fx) / dx);
  if (dy > 0) k = Math.min(k, (h - inset - fy) / dy); else if (dy < 0) k = Math.min(k, (inset - fy) / dy);
  k = Math.max(0, Math.min(1, k));
  return { x: fx + dx * k, y: fy + dy * k, a: Math.atan2(dy, dx) };
}
function exitArrow(c, tx, ty, fx, fy, col) {
  const at = rimArrowPos(tx, ty, fx, fy, c.canvas.width, c.canvas.height); if (!at) return;
  const s = MM_ARROW.size, pulse = 0.7 + 0.3 * Math.sin(performance.now() / 260);
  c.save(); c.translate(at.x, at.y); c.rotate(at.a);
  c.globalAlpha = pulse; c.fillStyle = col; c.strokeStyle = '#000'; c.lineWidth = 1.5; c.lineJoin = 'round';
  c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * 0.8, s * 0.75); c.lineTo(-s * 0.35, 0); c.lineTo(-s * 0.8, -s * 0.75); c.closePath();
  c.stroke(); c.fill(); c.restore();
}

// ---------------------------------------------------------------- inventory (see inventory.js)
export { openInventory, closeInventory, handleInventoryInput, onInventoryChanged, renderInventory, quickUpgrade } from './inventory.js';

// ---------------------------------------------------------------- menus
export function show(id, on = true) { $(id).classList.toggle('show', on); }
// Can this hero (or path) be played? Outside dev mode only the released paths can (ADR 0057).
export const pathOpen = (path) => DEV || RELEASED_PATHS.includes(path);
export const heroOpen = (hero) => pathOpen(HEROES[hero]?.path);
// h walks the six heroes, skipping the ones still in the works; the path card of the chosen hero lights up with it
export const classSel = { h: 0, keys: ['sword', 'bow', 'magic'], get i() { return this.keys.indexOf(this.path); },
  get hero() { return HERO_ORDER[this.h]; }, get path() { return HEROES[HERO_ORDER[this.h]].path; },
  step(dir) { const n = HERO_ORDER.length; for (let k = 1; k <= n; k++) { const h = (this.h + dir * k + n * k) % n; if (heroOpen(HERO_ORDER[h])) { this.h = h; return true; } } return false; },
  // land on a hero that can be played (the first released one when the last pick is locked)
  settle() { if (!heroOpen(this.hero)) { const h = HERO_ORDER.findIndex(heroOpen); this.h = Math.max(0, h); } } };
export function renderClassSel() {
  classSel.settle();
  document.querySelectorAll('.cls').forEach((el) => {
    el.classList.toggle('sel', el.dataset.path === classSel.path);
    el.classList.toggle('wip', !pathOpen(el.dataset.path));
  });
  document.querySelectorAll('.hero').forEach((el) => el.classList.toggle('sel', el.dataset.hero === classSel.hero));
}
export const pauseSel = { i: 0 };
export function renderPause() { document.querySelectorAll('#pause .opt').forEach((el, i) => { el.classList.toggle('sel', i === pauseSel.i); if (i === pauseSel.i) el.scrollIntoView({ block: 'nearest' }); }); }

export function fmtTime(s) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; }
// short: a death the hero rises from; the run goes on, so only where it happened and how often (ADR 0092)
export function renderRunStats(id, short = false) {
  const r = G.run, p = G.player, old = oldOnes();
  if (short) { $(id).innerHTML = `<div><span>Depth</span><b>${G.level} / ${MAX_LEVEL}</b></div><div><span>Deaths</span><b>${r.deaths || 0}</b></div>`; return; }
  $(id).innerHTML = `<div><span>Depth reached</span><b>${G.level} / ${MAX_LEVEL}</b></div><div><span>Difficulty</span><b style="color:${RUN.diff.css}">${RUN.diff.name}</b></div><div><span>Path</span><b>${esc(heroName(p))} (${esc(PATHS[p.path].name)}) · level ${p.lvl}</b></div>
    <div><span>Enemies slain</span><b>${r.kills}</b></div><div><span>Time</span><b>${fmtTime((performance.now() - r.startTime) / 1000)}</b></div>
    <div><span>Magic dust</span><b>✦ ${r.dust ?? 0}</b></div><div><span>Named elites slain</span><b>${r.elites || 0} of ${r.eliteTotal || 0}</b></div>${old.met ? `<div><span>Old ones slain</span><b>${old.slain} of ${old.met}</b></div>` : ''}<div><span>Secret chambers found</span><b>${r.secrets || 0}</b></div>
    <div><span>${r.hardcore ? 'Mode' : 'Deaths'}</span><b>${r.hardcore ? '<span style="color:#ff6a6a">☠ Hardcore</span>' : r.deaths || 0}</b></div>`;
}
