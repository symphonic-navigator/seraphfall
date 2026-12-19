// Named elites: tougher enemies with a name, an epithet and one to three affixes. Every side chamber
// is guarded by one, and a few roam the main halls from depth 2 on. They drop better loot.
import * as THREE from 'three';
import { foeSrc } from './recap.js';
import { G } from './state.js';
import { rand, randi, pick, rollEnemyType, rollLoot, biomeFor, biomeTier, lootLevel, MAX_CHAR_LEVEL, threat } from './data.js';
import { freeAt, lineClear } from './dungeon.js';
import { GEO, basicC, spawnParticles, flashRing } from './gfx.js';
import { sfx } from './audio.js';
import { toast, dmgNum } from './ui.js';
import { startGlide, GLIDE } from './glide.js';
import { spawnEnemy, spawnPickup, spawnProj, damagePlayer, randomRoomSpot, isThorough, gainXp } from './entities.js';

// ---------------------------------------------------------------- tuning
export const ELITES = {
  hpMul: 3.2, dmgMul: 1.2, scale: 1.35, xpMul: 6,
  affixes: (L) => biomeTier(threat(L)) + 1, // follows the threat, not the look (see THREAT_SHIFT)
  roaming: (L) => { const T = threat(L); return T < 2 ? 0 : T < 5 ? 1 : 2; }, // elites in the main halls besides the side chambers
  loot: [1, 2], // items, rolled one depth deeper than the current one
};

export const AFFIXES = {
  swift: { label: 'Swift', color: 0x6af0ff, desc: 'Moves 45% faster, attacks 25% more often and winds up quicker.', apply: (e) => { e.speed *= 1.45; e.def = { ...e.def, cd: e.def.cd * 0.75, windup: e.def.windup * 0.8 }; } },
  mighty: { label: 'Mighty', color: 0xff5a3a, desc: 'Hits 40% harder.', apply: (e) => { e.dmg *= 1.4; } },
  stoneskin: { label: 'Stoneskin', color: 0xc8b48a, desc: '+40% physical resistance (up to 75%): blades and arrows bite less.', apply: (e) => { e.def = { ...e.def, resPhys: Math.min(0.75, (e.def.resPhys || 0) + 0.4) }; } },
  warded: { label: 'Spellwarded', color: 0x8a6aff, desc: 'Takes less than half damage from mythic spells, wand bolts and mythic bonus damage.', apply: (e) => { e.def = { ...e.def, myth: (e.def.myth ?? 1) * 0.45 }; } },
  regenerating: { label: 'Regenerating', color: 0x6dff8a, desc: 'Heals 3% of its life per second after 2.5 s without being hit. Keep up the pressure.' },
  searing: { label: 'Searing', color: 0xff9a20, desc: 'A burning aura: standing within 2.4 m hurts every 0.8 s.' },
  blinking: { label: 'Blinking', color: 0xd070ff, desc: 'Glides to a spot right beside you every few seconds.' },
  volatile: { label: 'Volatile', color: 0xffd24a, desc: 'Bursts into a ring of bolts when it dies. Step back or roll.' },
  packleader: { label: 'Packleader', color: 0xe0e0e0, desc: 'Arrives with three followers of its kind.' },
};

const NAMES = {
  forest: {
    first: ['Hollin', 'Mossgrave', 'Ysra', 'Thornwick', 'Elder Bran', 'Wenna', 'Gallow', 'Ruskin', 'Brakka', 'Sedge', 'Nettlemoth', 'Old Ashe'],
    epithet: ['the Rootbound', 'of the Black Glade', 'Mothmother', 'the Hollowed', 'Barkskin', 'the Lantern-Eater', 'of the Hanged Oak', 'Whisperbough'],
  },
  cellar: {
    first: ['Grimwald', 'Morrok', 'Ysolde', 'Brannoc', 'Hesk', 'Varga', 'Tollan', 'Agna', 'Corvin', 'Mabeth', 'Osric', 'Dunmoor'],
    epithet: ['the Unbowed', 'Bonegnawer', 'the Twice-Buried', 'of the Damp Crypt', 'the Mouldering', 'Ratking', 'the Forgotten', 'Gravewarden'],
  },
  hell: {
    first: ['Azkhar', 'Belphoth', 'Xul’gora', 'Mordrith', 'Vexa', 'Kragmaw', 'Ishtorr', 'Malgrim', 'Zarekh', 'Nyxaris', 'Gor’thul', 'Sablethorn'],
    epithet: ['the Flayer', 'of the Ninth Pyre', 'Soulrender', 'the Cinder-Crowned', 'Ashmaw', 'the Unquenched', 'Chainbreaker', 'the Smouldering'],
  },
  heaven: {
    first: ['Seraphiel', 'Auriel', 'Cassiel', 'Zophiel', 'Remiel', 'Thavael', 'Orifiel', 'Sariel', 'Penemue', 'Haniel', 'Barachiel', 'Raziel'],
    epithet: ['of the Hollow Choir', 'the Fallen Lamp', 'of Broken Wings', 'the Unhallowed', 'Ninth Trumpet', 'the Penitent', 'Lightdrinker', 'the Last Psalm'],
  },
};

// ---------------------------------------------------------------- spawning
// Called once per depth after the regular enemies are placed.
export function spawnElites(map) {
  const used = new Set();
  const count = () => { G.run.eliteTotal = (G.run.eliteTotal || 0) + 1; }; // run-wide, for the top-level gate
  for (const r of map.rooms) if (r.side) {
    const pos = randomRoomSpot(r, 1.5) || { x: r.cx - 0.5, z: r.cy - 0.5 };
    makeElite(pos.x, pos.z, r, map.L, used); count();
  }
  const halls = map.rooms.filter((r) => !r.start && !r.stairs && !r.boss && !r.branch && r.id !== map.keyRoom);
  for (let i = 0; i < ELITES.roaming(map.L) && halls.length; i++) {
    const r = halls.splice(randi(0, halls.length - 1), 1)[0];
    const pos = randomRoomSpot(r, 2); if (pos) { makeElite(pos.x, pos.z, r, map.L, used); count(); }
  }
}

function rollName(biome, used) {
  const n = NAMES[biome] || NAMES.cellar;
  for (let t = 0; t < 20; t++) {
    const first = pick(n.first);
    if (used.has(first)) continue;
    used.add(first);
    return `${first} ${pick(n.epithet)}`;
  }
  return `${pick(n.first)} ${pick(n.epithet)}`;
}

// opts (the Balancing Lab, lab.js): affixes (ids, instead of rolled ones), biome (the skin), name
export function makeElite(x, z, room, L, used = new Set(), type, opts = {}) {
  const biome = opts.biome || biomeFor(L).id;
  type = type || (() => { let t = rollEnemyType(L); if (t === 'swarmer' && Math.random() < 0.6) t = rollEnemyType(L); return t; })();
  const e = spawnEnemy(type, x, z, room, biome, L);
  const kind = e.name;
  e.named = true; e.kind = kind; e.name = opts.name || rollName(biome, used);
  e.scale = ELITES.scale; e.model.group.scale.setScalar(e.scale); e.r *= ELITES.scale;
  e.hp = e.maxHp = Math.round(e.hp * ELITES.hpMul); e.dmg *= ELITES.dmgMul;
  e.xpMul = ELITES.xpMul; e.barColor = 0xc070ff; e.leash *= 0.6;
  const keys = opts.affixes ? opts.affixes.filter((k) => AFFIXES[k]) : Object.keys(AFFIXES).sort(() => Math.random() - 0.5).slice(0, ELITES.affixes(L));
  if (!keys.length) keys.push('mighty'); // an elite has at least one affix
  e.affixes = keys;
  for (const k of keys) AFFIXES[k].apply?.(e);
  const col = AFFIXES[keys[0]].color;
  // glowing ring at its feet (inside the scaled model group)
  const ring = new THREE.Mesh(GEO.ring, basicC(col, 0.75, true)); ring.scale.setScalar(0.85); ring.position.y = 0.04;
  e.model.group.add(ring); e.eliteRing = ring;
  if (keys.includes('searing')) {
    const aura = new THREE.Mesh(GEO.circle, basicC(0xff7a1a, 0.16, true)); aura.scale.setScalar(SEAR_R / e.scale); aura.position.y = 0.03;
    e.model.group.add(aura); e.aura = aura;
  }
  e.plate = makePlate(e.name, `${kind} · ${keys.map((k) => AFFIXES[k].label).join(' · ')}`, col);
  e.plate.visible = false;
  G.levelGroup.add(e.plate);
  if (keys.includes('packleader')) {
    for (let i = 0; i < 3; i++) {
      for (let t = 0; t < 8; t++) {
        const a = rand(0, Math.PI * 2), d = rand(1, 2);
        const mx = x + Math.sin(a) * d, mz = z + Math.cos(a) * d;
        if (!freeAt(mx, mz, 0.4)) continue;
        spawnEnemy(type === 'brute' ? 'warrior' : type, mx, mz, room, biome, L);
        break;
      }
    }
  }
  return e;
}

// name plate: canvas sprite, drawn on top of everything
function makePlate(name, sub, color) {
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 112;
  const c = cv.getContext('2d');
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = '600 44px Georgia, "Times New Roman", serif';
  c.lineWidth = 8; c.strokeStyle = 'rgba(10,4,12,.9)'; c.strokeText(name, 256, 36);
  c.fillStyle = '#f0d8ff'; c.fillText(name, 256, 36);
  c.font = '600 34px Georgia, "Times New Roman", serif';
  c.lineWidth = 6; c.strokeText(sub, 256, 84);
  c.fillStyle = '#' + new THREE.Color(color).getHexString(); c.fillText(sub, 256, 84);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.set(4.2, 0.92, 1); s.renderOrder = 12;
  s.userData.ownTex = tex;
  return s;
}

// ---------------------------------------------------------------- behaviour
const SEAR_R = 2.4;
export function updateElites(dt) {
  const p = G.player;
  if (!p || !G.enemies) return;
  for (const e of G.enemies) {
    if (!e.named) continue;
    if (e.dead) { if (e.plate) { G.levelGroup.remove(e.plate); e.plate.material.dispose(); e.plate.userData.ownTex.dispose(); e.plate = null; } continue; }
    const d = Math.hypot(p.pos.x - e.pos.x, p.pos.z - e.pos.z);
    if (e.plate) {
      e.plate.visible = e.active || d < 11;
      e.plate.position.set(e.pos.x, (e.type === 'brute' ? 2.3 : 1.85) * e.scale + 0.55, e.pos.z);
    }
    e.eliteRing.material.opacity = 0.55 + Math.sin(G.time * 4 + e.bob) * 0.2;
    if (!e.active) continue;
    if (!e.announced) {
      e.announced = true;
      toast(`${e.name}, ${e.affixes.map((k) => AFFIXES[k].label).join(', ')}`, 'warn');
      sfx('bossRoar');
    }
    const A = e.affixes;
    if (A.includes('regenerating')) {
      e._sinceHit = e.flash > 0 ? 0 : (e._sinceHit || 0) + dt;
      if (e._sinceHit > 2.5 && e.hp < e.maxHp) {
        e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.03 * dt);
        if (Math.random() < dt * 4) spawnParticles(e.pos.x, 1, e.pos.z, 1, 0x6dff8a, { speed: 0.5, up: 2, grav: -1, life: 0.6 });
      }
    }
    if (A.includes('searing')) {
      e.aura.material.opacity = 0.12 + Math.sin(G.time * 6) * 0.05;
      e._searT = (e._searT || 0) - dt;
      if (e._searT <= 0 && d < SEAR_R + p.r) { e._searT = 0.8; damagePlayer(Math.round(e.dmg * 0.3), e.pos.x, e.pos.z, foeSrc(e, 'Searing aura')); }
      if (Math.random() < dt * 10) { const a = rand(0, 7), r = rand(0, SEAR_R); spawnParticles(e.pos.x + Math.sin(a) * r, 0.1, e.pos.z + Math.cos(a) * r, 1, [0xff9a20, 0xff4a10], { speed: 0.3, up: 1.5, grav: -1, life: 0.5, size: 0.08 }); }
    }
    if (A.includes('blinking')) {
      e._blinkT = (e._blinkT ?? rand(3, 5)) - dt;
      if (e._blinkT <= 0 && d > 2.5 && d < 14) {
        e._blinkT = rand(4, 6.5);
        for (let t = 0; t < 12; t++) {
          const a = rand(0, Math.PI * 2), r = rand(2, 3.5);
          const nx = p.pos.x + Math.sin(a) * r, nz = p.pos.z + Math.cos(a) * r;
          if (!freeAt(nx, nz, 0.5) || !lineClear(p.pos.x, p.pos.z, nx, nz) || !lineClear(e.pos.x, e.pos.z, nx, nz)) continue;
          if (e.glide || e.state === 'windup') break;
          startGlide(e, nx, nz, { flicker: GLIDE.flickerElite, color: 0xd070ff });
          break;
        }
      }
    }
  }
}

// Called from killEnemy for named elites.
export function onEliteDeath(e) {
  const p = G.player;
  if (e.affixes?.includes('volatile')) {
    flashRing(e.pos.x, e.pos.z, 2, 0xffd24a, 0.4);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      spawnProj({ kind: 'bolt', owner: 'e', x: e.pos.x + Math.sin(a) * 0.6, z: e.pos.z + Math.cos(a) * 0.6, a, speed: 5.5, dmg: Math.round(e.dmg * 0.6), life: 2.2, r: 0.25, color: 0xffd24a, by: foeSrc(e, 'Volatile death bolts') });
    }
    sfx('burst');
  }
  const n = randi(...ELITES.loot);
  for (let i = 0; i < n; i++) spawnPickup('item', e.pos.x + rand(-0.7, 0.7), e.pos.z + rand(-0.7, 0.7), rollLoot(lootLevel(G.level) + 1, p.path));
  spawnPickup('hp', e.pos.x, e.pos.z);
  spawnParticles(e.pos.x, 1, e.pos.z, 40, [0xc070ff, 0xffffff, 0xffd860], { speed: 5, up: 5, life: 1 });
  G.shake = Math.max(G.shake || 0, 0.35);
  G.run.elites = (G.run.elites || 0) + 1;
  dmgNum({ x: e.pos.x, z: e.pos.z }, 'Slain!', '#d8a0ff', true);
  toast(`${e.name} has fallen`, 'gold');
  if (isThorough()) {
    setTimeout(() => toast(p.lvl + p.levelUps < MAX_CHAR_LEVEL ? `Every elite so far has fallen. Level ${MAX_CHAR_LEVEL} is within reach.` : 'Every elite so far has fallen.', 'gold'), 1200);
    gainXp(0); // a held-back top level comes through now
  }
}
