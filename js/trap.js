// The Hunter's snare trap (Y / L): set at your feet, it arms after a moment and snaps shut on the first
// enemy that steps in, holding it in place (no moving, no attacking) for a while. Named elites, keybearers
// and crowned guardians break free sooner so they stay dangerous (Chris, 2026-12-19); the Archon ignores it.
import * as THREE from 'three';
import { G } from './state.js';
import { TRAP } from './data.js';
import { GEO, part, toonC, basicC, spawnParticles, flashRing } from './gfx.js';
import { sfx } from './audio.js';
import { dmgNum } from './ui.js';


const tough = (e) => !!(e.named || e.elite || e.keybearer || e.guardian);

function makeTrapMesh() {
  const g = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.045, 6, 20), toonC(0x6a6a72, 0x202028, 0.3));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.05; g.add(ring);
  // iron teeth on two jaws, open and lying flat
  const jaws = [];
  for (const side of [-1, 1]) {
    const jaw = new THREE.Group(); jaw.position.set(0, 0.05, side * 0.05); g.add(jaw);
    for (let i = 0; i < 5; i++) {
      const t = part(GEO.cone, toonC(0xc8ccd4, 0x404048, 0.3), 0.05, 0.14, 0.05, -0.28 + i * 0.14, 0, side * 0.32, false);
      t.rotation.x = side * Math.PI / 2; jaw.add(t);
    }
    jaws.push(jaw);
  }
  g.add(part(GEO.cyl, toonC(0x8a6a40), 0.08, 0.04, 0.08, 0, 0.04, 0, false)); // trigger plate
  const glow = new THREE.Mesh(new THREE.RingGeometry(0.5, 0.62, 24), basicC(0x7dff9a, 0.0, true));
  glow.rotation.x = -Math.PI / 2; glow.position.y = 0.03; g.add(glow);
  return { g, jaws, glow };
}

export function placeTrap() {
  const p = G.player, s = p.stats;
  if ((p.trapCd || 0) > 0) return false;
  if (p.mana < TRAP.cost) return 'mana';
  p.mana -= TRAP.cost; p.trapCd = TRAP.cd; p.castShow = 0.2;
  G.traps = (G.traps || []).filter((t) => t.group === G.levelGroup && !t.gone);
  while (G.traps.length >= TRAP.max) removeTrap(G.traps.shift());
  const m = makeTrapMesh();
  m.g.position.set(p.pos.x, 0, p.pos.z);
  G.levelGroup.add(m.g);
  G.traps.push({ x: p.pos.x, z: p.pos.z, t: 0, mesh: m, group: G.levelGroup, sprung: null, gone: false });
  sfx('trapSet');
  spawnParticles(p.pos.x, 0.15, p.pos.z, 6, 0xb8a890, { speed: 1.5, up: 0.6, life: 0.35 });
  return true;
}
function removeTrap(t) { t.gone = true; t.group?.remove(t.mesh.g); }

export function updateTraps(dt) {
  const p = G.player;
  if (p) p.trapCd = (p.trapCd || 0) - dt;
  if (!G.traps?.length) return;
  for (const t of G.traps) {
    if (t.gone) continue;
    if (t.group !== G.levelGroup) { t.gone = true; continue; }
    t.t += dt;
    const { jaws, glow } = t.mesh;
    if (t.sprung) {
      // jaws closed; the trap lingers while it holds its prey, then crumbles
      const e = t.sprung;
      if (e.dead || (e.snareT || 0) <= 0) { t.fade = (t.fade || 0) + dt; t.mesh.g.scale.setScalar(Math.max(0.01, 1 - t.fade * 3)); if (t.fade > 0.35) removeTrap(t); }
      else t.mesh.g.position.set(e.pos.x, 0, e.pos.z);
      continue;
    }
    if (t.t > TRAP.life) { removeTrap(t); continue; }
    const armed = t.t >= TRAP.arm;
    glow.material.opacity = armed ? 0.25 + 0.15 * Math.sin(t.t * 4) : 0.08;
    if (!armed) continue;
    for (const e of G.enemies) {
      if (e.dead || e.isBoss || e.glide?.phase === 'dash' || e.gap?.phase === 'air' || (e.snareT || 0) > 0) continue;
      if (Math.hypot(e.pos.x - t.x, e.pos.z - t.z) > TRAP.radius + e.r * 0.5) continue;
      spring(t, e);
      break;
    }
  }
  G.traps = G.traps.filter((t) => !t.gone);
}

function spring(t, e) {
  const hold = tough(e) ? TRAP.eliteHold : TRAP.hold;
  t.sprung = e; e.snareT = hold; e.snareMax = hold; e.active = true;
  e.kbx = 0; e.kbz = 0;
  for (const [i, jaw] of t.mesh.jaws.entries()) jaw.rotation.x = (i ? -1 : 1) * 1.25;
  t.mesh.glow.material.opacity = 0;
  t.mesh.g.position.set(e.pos.x, 0, e.pos.z);
  sfx('trapSnap');
  flashRing(e.pos.x, e.pos.z, 1.1, 0x7dff9a, 0.35);
  spawnParticles(e.pos.x, 0.3, e.pos.z, 10, [0xc8ccd4, 0x7dff9a], { speed: 3, up: 1.5, life: 0.4 });
  dmgNum(e.pos, tough(e) ? 'Snared!' : 'Snared', '#7dff9a', false);
}

// for the HUD
export const trapReady = () => { const p = G.player; return p && (p.trapCd || 0) <= 0; };
