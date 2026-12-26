// Upgrade signals: make "this is better than what you wear" readable at a glance.
//   - a small green arrow hops above every drop that would be an upgrade right now (re-checked live, so it
//     disappears once you equip something better), with its own sound when the drop lands;
//   - ground labels over nearby drops: the item's name plus a green/red delta against your gear;
//   - the pickup toast carries the same delta;
//   - bad-luck protection: if no real class upgrade has dropped for a while, the next item drop is
//     re-forged into one (tuning in LUCK, data.js).
// Only the bad-luck protection touches what drops; everything else is presentation.
import * as THREE from 'three';
import { G } from './state.js';
import { LUCK, GEMS, PATHS, rand, pick, lootLevel, rollLoot, makeWeapon, makeArmor, makeJewel, SLOT_KINDS, LOOT_CAP } from './data.js';
import { isUpgrade, compareItem, deltaLine, icon } from './inventory.js';
import { sfx } from './audio.js';
import { toast } from './ui.js';
import { stageW, stageH } from './view.js';

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const UP_GREEN = 0x6dff8a;

// ------------------------------------------------------------- the hopping arrow
let arrowGeo = null, shaftGeo = null;
function makeArrow() {
  if (!arrowGeo) {
    arrowGeo = new THREE.ConeGeometry(0.17, 0.26, 4).rotateX(Math.PI).rotateY(Math.PI / 4);
    shaftGeo = new THREE.BoxGeometry(0.1, 0.2, 0.1);
  }
  const g = new THREE.Group();
  const fill = new THREE.MeshBasicMaterial({ color: UP_GREEN, transparent: true, opacity: 0, depthWrite: false });
  const dark = new THREE.MeshBasicMaterial({ color: 0x0b2a12, side: THREE.BackSide, transparent: true, opacity: 0 });
  const head = new THREE.Mesh(arrowGeo, fill); g.add(head);
  const shaft = new THREE.Mesh(shaftGeo, fill); shaft.position.y = 0.21; g.add(shaft);
  // dark outline so the arrow reads on bright heaven marble as well as on dark cellar stone (drawn first)
  const oh = new THREE.Mesh(arrowGeo, dark); oh.scale.setScalar(1.3); g.add(oh);
  const os = new THREE.Mesh(shaftGeo, dark); os.scale.set(1.5, 1.25, 1.5); os.position.y = 0.21; g.add(os);
  oh.renderOrder = os.renderOrder = 5; head.renderOrder = shaft.renderOrder = 6;
  g.userData.mats = [fill, dark];
  g.renderOrder = 5;
  return g;
}

// Called every frame for item pickups (entities.js updatePickups).
export function updateUpgradeMark(pk, dt) {
  pk.upT = (pk.upT ?? 0) - dt;
  if (pk.upT <= 0) { pk.upT = 0.4; pk.isUp = !!G.player && isUpgrade(pk.item); }
  const show = pk.isUp && pk.bounced;
  if (!pk.arrow) {
    if (!show) return;
    pk.arrow = makeArrow(); pk.arrowA = 0; pk.arrowT = 0;
    pk.mesh.add(pk.arrow);
  }
  const a = pk.arrow;
  pk.arrowA = Math.max(0, Math.min(1, pk.arrowA + (show ? dt * 4 : -dt * 4)));
  const [fill, dark] = a.userData.mats;
  fill.opacity = pk.arrowA; dark.opacity = pk.arrowA * 0.85;
  a.visible = pk.arrowA > 0.01;
  if (!a.visible) return;
  // a gentle hop: up quickly, float, drop, squash on the "ground" of its hop
  pk.arrowT += dt;
  const ph = (pk.arrowT * 1.6) % 1;
  const hop = Math.sin(Math.min(1, ph / 0.7) * Math.PI);
  const land = ph > 0.7 ? Math.sin((ph - 0.7) / 0.3 * Math.PI) : 0;
  a.position.y = 0.95 + hop * 0.28 - (pk.mesh.position.y - pk.y0) * 0.5;
  a.scale.set(1 + land * 0.22, 1 - land * 0.25, 1 + land * 0.22);
  // keep the arrow upright and slowly turning, whatever the item below it does
  a.rotation.y = -pk.mesh.rotation.y + pk.arrowT * 1.5;
}

// The moment a drop hits the ground (juice.js dropLanded): upgrades get their own sound.
export function upgradeLanded(pk) {
  if (pk.kind !== 'item' || pk.fx?.quiet || !G.player || !isUpgrade(pk.item)) return;
  pk.isUp = true; pk.upT = 0.4;
  setTimeout(() => sfx('upgrade'), 140);
}

// ------------------------------------------------------------- ground labels
const labels = new Map(); // pk -> element
let box = null;
const V = new THREE.Vector3();
function labelBox() {
  if (!box) { box = document.getElementById('lootLabels'); if (!box) { box = document.createElement('div'); box.id = 'lootLabels'; document.body.appendChild(box); } }
  return box;
}
function nameColor(it) {
  if (it.kind === 'gem') return it.gem2 ? '#ffd86a' : GEMS[it.gem].css;
  if (it.kind === 'ring' || it.kind === 'amulet') return PATHS[it.school].css;
  return '#f2ead8';
}
function labelHtml(pk) {
  const it = pk.item, dl = deltaLine(it);
  // icon on the left, spanning both lines (name, delta) on the right (Chris 2026-12-21, ADR 0081)
  return `${icon(it)}<div class="lt"><b style="color:${nameColor(it)}">${pk.isUp ? '<i>▲</i> ' : ''}${esc(it.name)}</b>${dl.text ? `<span class="${dl.cls}">${esc(dl.text)}</span>` : ''}</div>`;
}
function updateLabels() {
  const p = G.player, el = labelBox();
  const on = !!p && !p.dead && G.mode === 'play' && G.camera;
  el.style.display = on ? '' : 'none';
  const want = [];
  if (on) {
    for (const pk of G.pickups) {
      if (pk.kind !== 'item' || !pk.bounced) continue;
      const m = pk.mesh.position, d = Math.hypot(p.pos.x - m.x, p.pos.z - m.z);
      if (d < LUCK.labelRange) want.push([d, pk]);
    }
    want.sort((a, b) => a[0] - b[0]);
    want.length = Math.min(want.length, LUCK.labelMax);
  }
  const keep = new Set(want.map((w) => w[1]));
  for (const [pk, e] of labels) if (!keep.has(pk)) { e.remove(); labels.delete(pk); }
  const w = stageW(), h = stageH(), placed = [];
  for (const [d, pk] of want) {
    let e = labels.get(pk);
    if (!e) { e = document.createElement('div'); e.className = 'llab'; el.appendChild(e); labels.set(pk, e); }
    // the text changes when you equip something else, so rebuild it when the comparison changes
    const key = `${pk.isUp ? 1 : 0}|${p.eq.main.id}|${p.eq.off.id}|${p.eq.armor.id}|${p.eq.ring1?.id}|${p.eq.ring2?.id}|${p.eq.amulet?.id}|${p.stats?.maxHp}|${p.lvl}`;
    if (e.dataset.k !== key) { e.dataset.k = key; e.innerHTML = labelHtml(pk); e.classList.toggle('isup', !!pk.isUp); e.dataset.g = pk.fx?.grade ?? 0; }
    const m = pk.mesh.position;
    V.set(m.x, m.y + (pk.isUp ? 1.75 : 1.05), m.z).project(G.camera);
    // nearest label keeps its spot; the others step up until they no longer overlap
    const lw = e.offsetWidth, lh = e.offsetHeight, x = (V.x * 0.5 + 0.5) * w;
    let y = (-V.y * 0.5 + 0.5) * h;
    for (let guard = 0; guard < 6; guard++) {
      const hit = placed.find((r) => Math.abs(r.x - x) < (r.w + lw) / 2 + 4 && Math.abs(r.y - y) < (r.h + lh) / 2 + 3);
      if (!hit) break;
      y = hit.y - (hit.h + lh) / 2 - 3;
    }
    placed.push({ x, y, w: lw, h: lh });
    e.style.transform = `translate(${x}px, ${y}px) translate(-50%,-100%)`;
    e.style.opacity = d > LUCK.labelRange - 1.5 ? Math.max(0, (LUCK.labelRange - d) / 1.5) : 1;
  }
}

// ------------------------------------------------------------- pickup toast with the delta
export function pickupToast(it) {
  const dl = deltaLine(it), up = isUpgrade(it);
  const tail = dl.later ? ` (${dl.text}, kept for you)` : dl.text && dl.cls !== 'muted' ? ` (${dl.text})` : '';
  toast(`${up ? '▲ ' : ''}Picked up: ${it.name}${tail}`, up ? 'up' : it.kind === 'gem' ? 'gem' : 'item');
}

// ------------------------------------------------------------- bad-luck protection
const luck = () => (G.run.luck ??= { dry: 0, forged: 0 });
// a real class upgrade: gear (not gems) your path can use, clearly better than what you wear
export const isClassUpgrade = (it) => it && it.kind !== 'gem' && compareItem(it).gain >= LUCK.minGain;

// Per frame (from updatePickups); also drives the ground labels.
export function tickLuck(dt) {
  updateLabels();
  if (!G.player || G.player.dead || G.mode !== 'play' || !G.map || G.map.isTown) return;
  luck().dry += dt;
}
// chance that the next item drop gets re-forged into an upgrade
export function luckChance() {
  const over = luck().dry - LUCK.softAfter;
  return over <= 0 ? 0 : Math.min(1, over / (LUCK.hardAfter - LUCK.softAfter));
}

// Forge an item that is a real upgrade for this hero, if one can exist at (or one above) this item level.
function forgeUpgrade(il, path) {
  const slots = ['main', 'off', 'armor', 'ring', 'amulet'].sort(() => Math.random() - 0.5);
  // a reset depth (LOOT_CAP) forges at its own level only and below the top rolls
  const hi = LOOT_CAP.il ? LOOT_CAP.roll : 1.18;
  for (const lvl of LOOT_CAP.il ? [il] : [il, il + 1]) {
    for (const slot of slots) {
      for (let tries = 0; tries < 5; tries++) {
        let it;
        if (slot === 'main' || slot === 'off') it = makeWeapon(pick(SLOT_KINDS[slot][path]), lvl, { roll: rand(1.04, hi) });
        else if (slot === 'armor') it = makeArmor(lvl, { roll: rand(1.04, hi) });
        else it = makeJewel(slot, lvl, path);
        if (isClassUpgrade(it)) return it;
      }
    }
  }
  return null;
}

// Every enemy, chest and keybearer item drop in the dungeon goes through here.
export function rollDrop() {
  const il = lootLevel(G.level), path = G.player.path;
  let it = rollLoot(il, path);
  if (!isClassUpgrade(it) && Math.random() < luckChance()) {
    const forged = forgeUpgrade(il, path);
    if (forged) { it = forged; luck().forged++; }
  }
  if (isClassUpgrade(it)) luck().dry = 0;
  return it;
}
export const luckState = () => ({ ...luck(), chance: +luckChance().toFixed(2) });
