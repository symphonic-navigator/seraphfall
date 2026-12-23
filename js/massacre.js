// Kill streaks ("massacres"), in the spirit of Diablo 3/4: kill foes in quick succession and a counter climbs at the
// top of the screen; every kill refills a short timer. When the timer runs out and the streak reached `min` kills,
// it pays a little magic dust (ADR 0044). The reward stays modest on purpose: the game is already generous.
//   dust = round(perKill * kills * depth * tier bonus), credited at once (no mote to chase)
// Not in town, not in the Balancing Lab, and foes the Archon summons don't count (e.summoned).
import { G } from './state.js';
import { rlDust } from './runlog.js';
import { sfx } from './audio.js';
import { dmgNum, toast } from './ui.js';
import { spawnParticles } from './particles.js';

export const MASSACRE = {
  window: 2.2,   // seconds a kill keeps the streak alive
  show: 5,       // the counter appears from this many kills
  min: 10,       // kills needed for a reward
  perKill: 0.4, // magic dust per kill and depth (depth 3, 15 kills: 18 dust)
  // names and bonus by streak length; the last one reached names the streak
  tiers: [
    { n: 10, name: 'Massacre', bonus: 1 },
    { n: 20, name: 'Slaughter', bonus: 1.15 },
    { n: 35, name: 'Carnage', bonus: 1.3 },
    { n: 50, name: 'Annihilation', bonus: 1.5 },
  ],
};

const S = { n: 0, t: 0, tier: -1, el: null };
const $ = (id) => document.getElementById(id);

export const streakTier = (n) => { let k = -1; MASSACRE.tiers.forEach((t, i) => { if (n >= t.n) k = i; }); return k; };
export const streakDust = (n, depth) => {
  const k = streakTier(n);
  return k < 0 ? 0 : Math.max(1, Math.round(MASSACRE.perKill * n * Math.max(1, depth) * MASSACRE.tiers[k].bonus));
};

function hud() {
  if (S.el) return S.el;
  S.el = $('streak');
  return S.el;
}

// called by killEnemy for every slain foe
export function noteKill(e) {
  if (G.lab || G.map?.isTown || e?.summoned || e?.isBoss) return;
  S.n++; S.t = MASSACRE.window;
  const k = streakTier(S.n);
  if (k > S.tier) {
    S.tier = k;
    sfx('confirm');
    const el = hud(); if (el) { el.classList.remove('up'); void el.offsetWidth; el.classList.add('up'); }
  }
  draw();
}

function draw() {
  const el = hud(); if (!el) return;
  if (S.n < MASSACRE.show) { el.classList.remove('show'); return; }
  el.classList.add('show');
  el.querySelector('.sn').textContent = `${S.n}`;
  el.querySelector('.st').textContent = S.tier >= 0 ? MASSACRE.tiers[S.tier].name : `${MASSACRE.min - S.n} to a massacre`;
  el.classList.toggle('paid', S.tier >= 0);
}

function finish() {
  const n = S.n, k = S.tier;
  S.n = 0; S.t = 0; S.tier = -1;
  draw();
  const p = G.player;
  if (k < 0 || !p || p.dead) return;
  const dust = streakDust(n, G.level || 1);
  G.run.dust = (G.run.dust || 0) + dust; rlDust(dust, 'kill streaks');
  G.run.bestStreak = Math.max(G.run.bestStreak || 0, n);
  dmgNum(p.pos, `+✦ ${dust}`, '#ffd86a', true);
  toast(`${MASSACRE.tiers[k].name}! ${n} kills · +${dust} magic dust`, 'gold');
  sfx('dustChime');
  spawnParticles(p.pos.x, 0.9, p.pos.z, 22, [0xffe9a0, 0xc8a0ff, 0xffffff], { speed: 3, up: 2.5, life: 0.7, size: 0.08 });
}

export function updateMassacre(dt) {
  if (S.n <= 0) return;
  S.t -= dt;
  const el = hud();
  if (el && S.n >= MASSACRE.show) el.querySelector('.sb i').style.width = `${Math.max(0, S.t / MASSACRE.window) * 100}%`;
  if (S.t <= 0) finish();
}

// leaving the depth (stairs, portal) pays a streak that already earned its dust
export const endMassacre = () => { if (S.n > 0) finish(); };
// a new run drops the streak without paying it
export function resetMassacre() { S.n = 0; S.t = 0; S.tier = -1; draw(); }
