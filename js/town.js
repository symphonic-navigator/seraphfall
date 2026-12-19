// Seraphfall — the town: a safe hub reached by town portal.
// Holds the Fountain of Renewal (refills life and mana once per depth), the Altar of Sacrifice
// (unwanted items -> magic dust) and the Altar of Chance (dust -> a random gem, or three identical gems fused
// into one of the next tier).
import * as THREE from 'three';
import { makeFire } from './fire.js';
import { makeBiomePortal, portalTheme } from './portal.js';
import { G } from './state.js';
import { W, H, T, buildLevel, makeTorch } from './dungeon.js';
import { toonC, basicC, GEO, part, spawnParticles } from './gfx.js';
import { texMat } from './textures.js';
import { biomeFor, GEMS, GEM_TIERS, TOWN, PLAYER, dustValue, rollGambleTier, dropTierFor, MAX_GEM_TIER, makeGem, makeLegendaryGem, rand, bagAdd, stackCount, canFuse, fusedGem, altarGemCap } from './data.js';
import { In } from './input.js';
import { sfx } from './audio.js';
import { toast, glyph } from './ui.js';
import { icon, bagUpgrades, onInventoryChanged } from './inventory.js';
import { computeStats, dropItem } from './entities.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const TOWN_BIOME = {
  id: 'town', title: 'Emberhold',
  floor: 0xb9a07a, wall: 0x6f5a44, corridor: 0xb9a07a, cap: 0x8a7458,
  tex: { set: 'cellar', floor: 'b', wall: 'a', tint: { floor: 0xf0e4d0, wall: 0xe0d0b8, corridor: 0xf0e4d0 } },
  bg: 0x161a2c, hemiSky: 0xd8c8ff, hemiGround: 0x2a2030, hemiI: 0.6,
  sun: 0xb8c4ff, sunI: 0.55, plight: 0xffb070, plightI: 22,
  accent: 0x6ab8ff, bars: 0x55555f, music: 'town',
};

// plaza bounds (tiles)
const PX = 23, PY = 23, PW = 20, PH = 17;
const SPOTS = {
  fire: [33, 31],
  fountain: [27, 27],
  sacrifice: [39, 27],
  chance: [39, 35],
  portal: [27, 36],
};

export function generateTown() {
  const grid = new Uint8Array(W * H);
  const roomId = new Int16Array(W * H).fill(-1);
  const room = { id: 0, x: PX, y: PY, w: PW, h: PH, cx: PX + PW / 2, cy: PY + PH / 2, enemies: [], cleared: true, start: true, visited: true, activated: true, clean: 1 };
  for (let y = PY; y < PY + PH; y++) for (let x = PX; x < PX + PW; x++) { grid[y * W + x] = T.FLOOR; roomId[y * W + x] = 0; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (grid[y * W + x] !== T.VOID) continue;
    let near = false;
    for (let oy = -1; oy <= 1 && !near; oy++) for (let ox = -1; ox <= 1; ox++) { const X = x + ox, Y = y + oy; if (X >= 0 && Y >= 0 && X < W && Y < H && grid[Y * W + X] === T.FLOOR) { near = true; break; } }
    if (near) grid[y * W + x] = T.WALL;
  }
  // solid props block their tile
  for (const k of ['fire', 'fountain', 'sacrifice', 'chance']) { const [x, y] = SPOTS[k]; grid[y * W + x] = T.PILLAR; }
  return {
    L: 0, W, H, grid, roomId, rooms: [room], start: 0, stairs: 0, keyRoom: -1,
    doorTiles: [], doorSet: new Set(), doorsOpen: true, isBoss: false, isTown: true, biome: TOWN_BIOME,
  };
}

// ---------------------------------------------------------------- meshes
function makeFountain() {
  const g = new THREE.Group();
  const stone = texMat('town', 'stone', { flat: 0xa8a090, scale: 1 }), dark = texMat('town', 'stone', { color: 0xb0aaa0, flat: 0x7a7468, scale: 1 });
  g.add(part(GEO.cyl, stone, 1.15, 0.45, 1.15, 0, 0.22, 0));
  const water = new THREE.Mesh(GEO.circle, basicC(0x4aa8ff, 0.85)); water.scale.setScalar(1.0); water.position.y = 0.46; g.add(water);
  g.add(part(GEO.cyl, dark, 0.18, 1.2, 0.18, 0, 0.9, 0));
  g.add(part(GEO.cyl, stone, 0.5, 0.15, 0.5, 0, 1.45, 0));
  const jet = new THREE.Mesh(GEO.sphere, basicC(0x9ad8ff, 0.7, true)); jet.scale.set(0.18, 0.35, 0.18); jet.position.y = 1.7; g.add(jet);
  g.userData.water = water; g.userData.jet = jet;
  return g;
}
function makeAltar(kind) {
  const g = new THREE.Group();
  const sac = kind === 'sacrifice';
  const stone = sac ? texMat('town', 'altar', { flat: 0x5a4048, scale: 1 }) : texMat('town', 'stone', { color: 0xf4f0e8, flat: 0xd8d0c0, scale: 1 }), trim = toonC(sac ? 0x8a2a2a : 0xf0c850, sac ? 0x400808 : 0x705010, 0.3);
  g.add(part(GEO.box, stone, 1.3, 0.35, 1.0, 0, 0.17, 0));
  g.add(part(GEO.box, stone, 1.0, 0.55, 0.75, 0, 0.6, 0));
  g.add(part(GEO.box, trim, 1.15, 0.1, 0.88, 0, 0.92, 0));
  const orbCol = sac ? 0xff5a3a : 0xc35cff;
  const orb = new THREE.Mesh(sac ? GEO.cone : new THREE.OctahedronGeometry(0.28), basicC(orbCol));
  if (sac) { orb.scale.set(0.22, 0.45, 0.22); orb.position.y = 1.2; } else orb.position.y = 1.35;
  g.add(orb);
  const halo = new THREE.Mesh(GEO.ring, basicC(orbCol, 0.7, true)); halo.scale.setScalar(1.25); halo.position.y = 0.03; g.add(halo);
  g.userData.orb = orb; g.userData.halo = halo; g.userData.flame = sac ? orb : null;
  return g;
}
function makeCampfire() {
  const g = new THREE.Group();
  for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; g.add(part(GEO.sphereLo, toonC(0x6a6460), 0.2, 0.14, 0.2, Math.cos(a) * 0.55, 0.07, Math.sin(a) * 0.55, false)); }
  for (let i = 0; i < 3; i++) { const l = part(GEO.cyl, texMat('town', 'bark', { flat: 0x5a3a20, uv: 'mesh', repeat: [1, 1] }), 0.07, 0.9, 0.07, 0, 0.15, 0, false); l.rotation.z = Math.PI / 2; l.rotation.y = i * Math.PI / 3; g.add(l); }
  const f = makeFire(0.35, 0.8, 'campfire'); f.position.y = 0.5; g.add(f);
  g.userData.flame = f;
  return g;
}
// the return portal wears the theme of the depth it leads back to (portal.js); themeTownPortal swaps it on arrival
export function makeTownPortal(biome = biomeFor(G.level || 1)) {
  return makeBiomePortal(biome);
}
export function themeTownPortal(biome) {
  const tw = G.built?.town; if (!tw) return;
  const key = portalTheme(biome);
  if (tw.portal?.userData.portal === key) return;
  const { group, decor } = G.built;
  if (tw.portal) { group.remove(tw.portal); const k = decor.indexOf(tw.portal); if (k >= 0) decor.splice(k, 1); }
  const m = makeTownPortal(biome); m.position.set(SPOTS.portal[0], 0, SPOTS.portal[1]);
  group.add(m); decor.push(m); tw.portal = m;
}
function makeTree(x, z) {
  const g = new THREE.Group();
  g.add(part(GEO.cyl, texMat('town', 'bark', { flat: 0x5a3e26, uv: 'mesh', repeat: [1, 1] }), 0.16, 1.0, 0.16, 0, 0.5, 0));
  const i = Math.floor(Math.random() * LEAVES.length);
  const leaf = texMat('town', 'leaves', { color: LEAF_TINTS[i], flat: LEAVES[i], uv: 'mesh', repeat: [2, 1] });
  g.add(part(GEO.cone, leaf, 0.9, 1.4, 0.9, 0, 1.5, 0));
  g.add(part(GEO.cone, leaf, 0.7, 1.1, 0.7, 0, 2.2, 0));
  g.position.set(x, 0, z); g.scale.setScalar(rand(0.85, 1.3)); g.rotation.y = rand(0, 6);
  return g;
}
const LEAVES = [0x2e5a3a, 0x3a6a44, 0x28503a];
const LEAF_TINTS = [0xe8f0e8, 0xffffff, 0xd0dcd0]; // multiply the painted foliage texture

export function buildTown(map) {
  const built = buildLevel(map);
  const { group, decor } = built;
  const at = (k, obj) => { const [x, z] = SPOTS[k]; obj.position.set(x, 0, z); group.add(obj); decor.push(obj); return obj; };
  const fountain = at('fountain', makeFountain());
  at('sacrifice', makeAltar('sacrifice'));
  at('chance', makeAltar('chance'));
  at('fire', makeCampfire());
  const portal = at('portal', makeTownPortal());
  // lanterns along the plaza edge
  for (const [x, z] of [[PX, PY], [PX + PW - 1, PY], [PX, PY + PH - 1], [PX + PW - 1, PY + PH - 1], [PX + PW / 2, PY]]) {
    const t = makeTorch(); t.position.set(x, 1.0, z); group.add(t); decor.push(t);
  }
  // a ring of trees outside the walls, and grass beyond
  const grass = new THREE.Mesh(new THREE.PlaneGeometry(140, 140).rotateX(-Math.PI / 2), toonC(0x2a3a28));
  grass.position.set(W / 2, -0.32, H / 2); grass.receiveShadow = true; group.add(grass);
  for (let i = 0; i < 70; i++) {
    const a = Math.random() * Math.PI * 2, r = rand(12.5, 24);
    group.add(makeTree(PX + PW / 2 + Math.cos(a) * r * 1.1, PY + PH / 2 + Math.sin(a) * r));
  }
  built.stairsPos = null;
  built.town = {
    fountain,
    portal,
    spots: SPOTS,
    interact: [
      { id: 'fountain', x: SPOTS.fountain[0], z: SPOTS.fountain[1], label: 'Drink from the Fountain of Renewal' },
      { id: 'sacrifice', x: SPOTS.sacrifice[0], z: SPOTS.sacrifice[1], label: 'Altar of Sacrifice' },
      { id: 'chance', x: SPOTS.chance[0], z: SPOTS.chance[1], label: 'Altar of Chance' },
    ],
  };
  return built;
}

// spawn spot in town (next to the return portal)
export const townArrival = () => ({ x: SPOTS.portal[0] + 1.4, z: SPOTS.portal[1] - 1.0 });

// ---------------------------------------------------------------- fountain
export function fountainUsed() { return G.fountainUsed.has(G.level); }
export function useFountain() {
  const p = G.player;
  if (fountainUsed()) { toast('The fountain lies still. It will flow again once you descend deeper.'); sfx('menu'); return; }
  G.fountainUsed.add(G.level);
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  sfx('heal'); toast('The Fountain of Renewal restores you', 'gold');
  const [x, z] = SPOTS.fountain;
  spawnParticles(x, 1.0, z, 40, [0x9ad8ff, 0xffffff, 0x4aa8ff], { speed: 2.5, up: 4, life: 1.0, size: 0.12 });
  spawnParticles(p.pos.x, 0.8, p.pos.z, 24, [0x6dff8a, 0x9ad8ff], { speed: 2, up: 3, life: 0.8 });
}

export function animateTown(t) {
  const tw = G.built?.town; if (!tw) return;
  const dry = fountainUsed();
  const f = tw.fountain.userData;
  f.water.material.opacity = dry ? 0.35 : 0.85;
  f.jet.visible = !dry;
  f.jet.scale.y = 0.35 + Math.sin(t * 6) * 0.06;
  if (!dry && Math.random() < 0.25) spawnParticles(SPOTS.fountain[0], 1.8, SPOTS.fountain[1], 1, [0x9ad8ff, 0xffffff], { speed: 0.8, up: 1.5, grav: 4, life: 0.7, size: 0.08 });
  if (Math.random() < 0.3) spawnParticles(SPOTS.fire[0] + rand(-0.2, 0.2), 0.8, SPOTS.fire[1] + rand(-0.2, 0.2), 1, [0xffa040, 0xffe08a], { speed: 0.3, up: 2, grav: -1, life: 1.1, size: 0.07 });
}

// ---------------------------------------------------------------- altars (UI)
const A = { kind: null, i: 0, marked: new Set(), last: null };

export function openAltar(kind) {
  A.kind = kind; A.i = 0; A.marked.clear(); A.last = null;
  G.mode = 'altar';
  $('altar').classList.add('show'); sfx('menu');
  renderAltar();
}
export function closeAltar() {
  G.mode = 'play'; $('altar').classList.remove('show'); sfx('menu');
}

function rows() {
  if (A.kind === 'chance') return [...TOWN.stakes, ...G.player.bag.filter((it) => canFuse(it, G.deepest)).map((it) => ({ fuse: it }))];
  return [{ all: true }, ...G.player.bag];
}

const pct = (v) => (v >= 0.1 ? `${Math.round(v * 100)}%` : `${(v * 100).toFixed(1).replace(/\.0$/, '')}%`);
export function stakeOdds(stake, deepest) {
  const top = dropTierFor(deepest), cap = Math.min(MAX_GEM_TIER, top + 1);
  const out = [];
  if (cap > top && stake.capChance > 0) out.push([cap, stake.capChance]);
  const lower = Math.max(1, top - 1);
  if (lower === top) out.push([top, 1 - (cap > top ? stake.capChance : 0)]);
  else { out.push([top, stake.topChance]); out.push([lower, 1 - stake.topChance - (cap > top ? stake.capChance : 0)]); }
  return out;
}

export function renderAltar() {
  const p = G.player, list = rows();
  if (A.i >= list.length) A.i = Math.max(0, list.length - 1);
  const dust = G.run.dust;
  let body = '', hints = '';
  if (A.kind === 'sacrifice') {
    const total = [...A.marked].reduce((s, it) => s + dustValue(it), 0);
    const ups = bagUpgrades();
    body = list.map((it, i) => {
      if (it.all) return `<div class="arow ${i === A.i ? 'sel' : ''}" data-i="${i}"><span class="ic"></span><span class="an">Mark everything except upgrades</span><span class="av"></span></div>`;
      const up = ups.has(it);
      return `<div class="arow ${i === A.i ? 'sel' : ''} ${A.marked.has(it) ? 'marked' : ''}" data-i="${i}">${icon(it)}<span class="an">${esc(it.name)}${stackCount(it) > 1 ? ` ×${stackCount(it)}` : ''}${up ? ' <em class="aup">▲ upgrade</em>' : ''}</span><span class="av">✦ ${dustValue(it)}</span></div>`;
    }).join('') + (list.length === 1 ? '<div class="muted" style="padding:10px">Your bag is empty. Bring back what the dungeon gives you.</div>' : '');
    hints = `<span>${glyph('confirm')} Mark</span><span>${glyph('discard')} Sacrifice ${A.marked.size ? `${A.marked.size} for ✦ ${total}` : ''}</span><span>${glyph('back')} Leave</span>`;
  } else {
    const deep = G.deepest;
    body = list.map((s, i) => {
      if (s.fuse) {
        const st = s.fuse, cost = TOWN.fuse[st.t], to = fusedGem(st);
        return `<div class="arow fuse ${i === A.i ? 'sel' : ''} ${dust < cost ? 'poor' : ''}" data-i="${i}">${icon(st)}<span class="an">Fuse ${TOWN.fuseCount} ${esc(st.name)} → ${esc(to.name)}<small>you hold ${stackCount(st)}</small></span><span class="av">✦ ${cost}</span></div>`;
      }
      const odds = stakeOdds(s, deep).map(([t, c]) => `<span class="odd t${t}">${GEM_TIERS[t - 1]} ${pct(c)}</span>`).join(' ')
        + (s.legendary ? ` <span class="odd leg">Legendary ${pct(s.legendary)}</span>` : '');
      return `<div class="arow ${i === A.i ? 'sel' : ''} ${dust < s.cost ? 'poor' : ''}" data-i="${i}"><span class="an">${s.name}<small>${odds}</small></span><span class="av">✦ ${s.cost}</span></div>`;
    }).join('');
    const cap = altarGemCap(deep);
    body += `<div class="muted anote">The altar knows how deep you have gone (depth ${deep}). It never grants more than one tier beyond what the dungeon gives you there: ${GEM_TIERS[cap - 1]}. Sometimes it fuses two colours into one legendary gem: both bonuses, each a little weaker.</div>`;
    if (!list.some((r) => r.fuse)) body += `<div class="muted anote">Bring ${TOWN.fuseCount} identical gems and the altar fuses them into one of the next tier, up to ${GEM_TIERS[cap - 1]}.</div>`;
    if (A.last) body += `<div class="alast t${A.last.t}">${icon(A.last, true)} ${esc(A.last.name)}</div>`;
    hints = `<span>${glyph('confirm')} ${list[A.i]?.fuse ? 'Fuse' : 'Make offering'}</span><span>${glyph('back')} Leave</span>`;
  }
  $('altarTitle').textContent = A.kind === 'sacrifice' ? 'Altar of Sacrifice' : 'Altar of Chance';
  $('altarSub').textContent = A.kind === 'sacrifice' ? 'Give up what you no longer need. The altar returns it as magic dust.' : 'Offer magic dust and receive a gem, or fuse three identical gems into a stronger one. The greater the offering, the kinder the odds.';
  $('altarDust').textContent = `✦ ${dust} magic dust`;
  $('altarList').innerHTML = body;
  $('altarHints').innerHTML = hints;
  const sel = $('altarList').querySelector('.arow.sel'); if (sel) sel.scrollIntoView({ block: 'nearest' });
}

function toggleRow() {
  const list = rows(), it = list[A.i]; if (!it) return;
  if (it.all) {
    A.marked.clear();
    const ups = bagUpgrades();
    for (const b of G.player.bag) if (!ups.has(b)) A.marked.add(b);
  } else if (A.marked.has(it)) A.marked.delete(it); else A.marked.add(it);
  sfx('menu'); renderAltar();
}
function sacrifice() {
  const p = G.player;
  if (!A.marked.size) { toast('Mark the items you want to give up first'); return; }
  let total = 0;
  for (const it of A.marked) { total += dustValue(it); const i = p.bag.indexOf(it); if (i >= 0) p.bag.splice(i, 1); }
  const n = A.marked.size;
  A.marked.clear();
  G.run.dust += total;
  sfx('burst'); toast(`The altar accepts ${n} offering${n > 1 ? 's' : ''}: +${total} magic dust`, 'gold');
  const [x, z] = SPOTS.sacrifice;
  spawnParticles(x, 1.1, z, 40, [0xff5a3a, 0xffd860, 0xffffff], { speed: 3, up: 5, life: 0.9 });
  onInventoryChanged(); computeStats();
  renderAltar();
}
// three identical gems of a bag stack -> one gem of the next tier, for a fixed price in dust.
// Rows: bag stacks with canFuse(it, G.deepest); cost TOWN.fuse[it.t]; result fusedGem(it).
export function fuseStack(st) {
  const p = G.player, cost = TOWN.fuse[st.t];
  if (!canFuse(st, G.deepest) || !p.bag.includes(st)) return;
  if (G.run.dust < cost) { toast(`You need ✦ ${cost} magic dust for that`); sfx('menu'); return; }
  G.run.dust -= cost;
  const n = stackCount(st) - TOWN.fuseCount;
  if (n > 0) st.n = n; else p.bag.splice(p.bag.indexOf(st), 1);
  const gem = fusedGem(st);
  if (!bagAdd(p.bag, gem, PLAYER.bagSize)) { dropItem(gem); toast('Your bag is full: the gem lies at your feet'); }
  A.last = gem;
  onInventoryChanged(); computeStats();
  toast(`The altar fuses three into one: ${gem.name}`, 'gem');
  sfx('loot');
  const [x, z] = SPOTS.chance;
  spawnParticles(x, 1.3, z, 45, [GEMS[gem.gem].hex, 0xffffff, GEMS[gem.gem2 ?? gem.gem].hex], { speed: 3.5, up: 5, life: 1.0 });
  // keep the cursor on the next fusion row (or the last row) when this stack can't fuse again
  renderAltar();
}
function gamble() {
  const row = rows()[A.i]; if (row?.fuse) { fuseStack(row.fuse); return; }
  const s = TOWN.stakes[A.i]; if (!s) return;
  if (G.run.dust < s.cost) { toast(`You need ✦ ${s.cost} magic dust for that`); sfx('menu'); return; }
  G.run.dust -= s.cost;
  const t = rollGambleTier(s, G.deepest);
  const gem = Math.random() < (s.legendary || 0) ? makeLegendaryGem(G.deepest, t) : makeGem(G.deepest, t);
  A.last = gem;
  const p = G.player;
  if (bagAdd(p.bag, gem, PLAYER.bagSize)) onInventoryChanged();
  else { dropItem(gem); toast('Your bag is full: the gem lies at your feet'); }
  const top = dropTierFor(G.deepest);
  const lucky = t > top || !!gem.gem2;
  toast(`The altar grants: ${gem.name}${lucky ? '!' : ''}`, lucky ? 'gold' : 'gem');
  sfx(lucky ? 'victory' : 'loot');
  const [x, z] = SPOTS.chance;
  spawnParticles(x, 1.3, z, lucky ? 90 : 30, [GEMS[gem.gem].hex, 0xffffff, gem.gem2 ? GEMS[gem.gem2].hex : lucky ? 0xffd860 : GEMS[gem.gem].hex], { speed: lucky ? 5 : 3, up: 5, life: lucky ? 1.4 : 0.9 });
  if (lucky) G.shake = Math.max(G.shake, 0.3);
  renderAltar();
}

export function handleAltarInput() {
  const n = rows().length;
  if (In.pressed.back || In.pressed.pause || In.pressed.inv) { closeAltar(); return; }
  if (In.nav.up && n) { A.i = (A.i + n - 1) % n; sfx('menu'); renderAltar(); }
  if (In.nav.down && n) { A.i = (A.i + 1) % n; sfx('menu'); renderAltar(); }
  if (A.kind === 'sacrifice') {
    if (In.pressed.confirm) toggleRow();
    if (In.pressed.discard) sacrifice();
  } else if (In.pressed.confirm) gamble();
}
addEventListener('click', (e) => {
  if (G.mode !== 'altar') return;
  const r = e.target.closest('#altarList .arow');
  if (r) { A.i = +r.dataset.i; if (A.kind === 'sacrifice') toggleRow(); else gamble(); return; }
  const h = e.target.closest('#altarHints span');
  if (h) { const t = h.textContent; if (/Sacrifice/.test(t)) sacrifice(); else if (/Leave/.test(t)) closeAltar(); }
});
