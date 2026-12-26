// The parade of the end credits (docs/adr/0128-credits-parade.md): while the names roll on the right, the cast steps out of the
// dark on the left, a new group every two bars of Seraphfall's song, and strikes on the downbeat between them. A small
// scene of its own with its own camera and lights; while it is on the screen the level is not drawn at all (main.js asks
// paradeView()). The groups are fetched and drawn once unseen while the picture is still black, so no cut stutters. What
// isn't loaded in time stays out of its group.
import * as THREE from 'three';
import { G } from './state.js';
import { SKINS, heroName } from './data.js';
import { hasRig, loadRig, makeRiggedModel, play } from './rigged.js';
import { archonRigReady, makeArchonModel, animateArchon, fallArchon } from './archon.js';
import { heroReady, loadHero, makeRiggedHero } from './heroes.js';
import { petFigure, PETS } from './companion.js';
import { UNIQUES, rigOf } from './uniques.js';
import { getModel, loadModel } from './assets.js';
import { retire } from './gpufree.js';

export const PARADE = { fadeIn: 0.1, fadeOut: 0.22, blow: 14 / 30, turn: 0.5, side: 3.7 }; // side: how far left of the middle, in 16ths of the picture
const cl = (v) => Math.max(0, Math.min(1, v)), sm = (v) => { v = cl(v); return v * v * (3 - 2 * v); };

const foe = (b, ...kinds) => ({ label: kinds.map((k) => SKINS[b][k][0]), rigs: kinds.map((k) => ({ swarmer: { forest: 'briar_wolf_forest', hell: 'hound_hell', cellar: 'rat_cellar' }, warrior: { cellar: 'skeleton_cellar' }, shade: { forest: 'dryad_forest', cellar: 'wraith_cellar' }, brute: { forest: 'antlered_forest', cellar: 'ghoul_brute_cellar', hell: 'pit_fiend_hell' }, caster: { hell: 'imp_hell' } })[k][b]) });
const heroOf = (p) => p.hero || { bow: 'ranger', sword: 'warrior', magic: 'mage' }[p.path];
const boss = (...ids) => ({ label: ids.map((i) => UNIQUES[i].name), rigs: ids.map(rigOf) });
// the middle one of three stands in front
const groups = () => [
  { hero: true },
  { label: ['Mother Wenna', 'Father Aldric', 'Corvin Saltgrave'], rigs: ['npc_wisewoman', 'npc_priest', 'npc_gambler'] },
  foe('forest', 'swarmer', 'brute', 'shade'),
  foe('cellar', 'warrior', 'brute', 'shade'),
  boss('sexton', 'rootwife', 'moth'),
  boss('bell', 'warden', 'tithe'),
  { ...boss('nurse', 'herald', 'recorder'), prop: ['boss_cradle', 1.15, -1.05, 1.15] },
  { archon: true, label: ['The Fallen Archon', 'Seraphfall'] },
];

let P = null;
/** Fetches what is missing; the credits call this as soon as they begin. */
export function openParade() {
  closeParade();
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x000000);
  const camera = new THREE.PerspectiveCamera(26, 16 / 9, 0.1, 60); camera.setViewOffset(16, 9, PARADE.side, 0, 16, 9);
  const hemi = new THREE.HemisphereLight(0xfff0dc, 0x4a2010, 1.1), key = new THREE.DirectionalLight(0xfff2e0, 1.7), rim = new THREE.DirectionalLight(0xff6a1c, 2);
  key.position.set(2.5, 4, 5); rim.position.set(-3, 2.5, -4); scene.add(hemi, key, rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: glowTexture(), color: 0xff7a2a, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false }));
  floor.rotation.x = -Math.PI / 2; floor.position.y = -0.01; scene.add(floor);
  P = { scene, camera, rim, floor, groups: groups().map((g) => ({ ...g, built: null, seen: false })), show: 0, now: -1 };
  if (G.player) loadHero(heroOf(G.player));
  for (const g of P.groups) if (g.prop) loadModel(g.prop[0]);
  for (const g of P.groups) for (const r of g.rigs || []) if (!hasRig(r)) loadRig(r);
}
export function closeParade() {
  if (!P) return;
  for (const g of P.groups) if (g.built) retire(g.built.root);
  P.floor.geometry.dispose(); P.floor.material.map.dispose(); P.floor.material.dispose(); P = null;
}

function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), q = x.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, '#fff'); q.addColorStop(0.45, '#666'); q.addColorStop(1, '#000'); x.fillStyle = q; x.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

// one figure: its object, how to move it, and what it does on the downbeat
const rigFigure = (name) => { const m = makeRiggedModel(name); return { obj: m.group, h: m.rig.cfg.height, step: (dt) => m.rig.mixer.update(dt), strike: () => { if (!name.startsWith('npc_')) play(m.rig, 'attack', 0.12); } }; };
function heroFigure(p) {
  const m = makeRiggedHero(heroOf(p)), r = m.rig, clip = { bow: 'shoot', sword: 'slash3', magic: 'nova' }[p.path];
  m.setWeapons(p.eq.main.kind, p.eq.off.kind); m.bow.visible = p.eq.main.kind === 'bow'; m.orb.visible = false;
  let t = -1;
  return { obj: m.group, h: r.cfg.height, strike: () => { t = 0; r.actions[clip]?.reset(); },
    step: (dt) => {
      if (t >= 0) { t += dt; const a = r.actions[clip], d = a?.getClip().duration || 0, w = Math.min(cl(t / 0.1), cl((d + 0.35 - t) / 0.3)); a?.setEffectiveWeight(w); r.actions.idle.setEffectiveWeight(1 - w); if (t > d + 0.4) t = -1; }
      r.mixer.update(dt);
    } };
}
function petOf(p) {
  const f = petFigure(p.path); if (!f) return null;
  const fly = !!PETS[p.path].fly, go = (n) => f.actions[n]?.reset().play(); go(fly ? 'fly' : 'idle'); let said = false;
  return { obj: f.group, h: PETS[p.path].height, y: fly ? 1.2 : 0, step: (dt) => f.mixer.update(dt), strike: () => { const a = f.actions.howl || f.actions.stretch; if (said || !a) return; said = true; go(f.actions.howl ? 'howl' : 'stretch').crossFadeFrom(f.actions.idle, 0.2, false); } };
}
function build(g) {
  const root = new THREE.Group(), p = G.player; let figs = [], label = g.label;
  if (g.hero) {
    if (!p || !heroReady(heroOf(p))) return null;
    const pet = petOf(p); figs = [heroFigure(p), ...(pet ? [pet] : [])]; label = [...(pet ? [`The ${PETS[p.path].name}`] : []), `The ${heroName(p)}`];
    figs[0].obj.position.x = pet ? 0.4 : 0; figs[0].obj.rotation.y = 0.85; // half in profile, or the bow is only a line
    if (pet) { pet.obj.position.set(-0.6, pet.y, 0.25); pet.obj.rotation.y = 0.35; }
  } else if (g.archon) {
    if (!archonRigReady()) return null;
    const m = makeArchonModel(), eye = new THREE.Vector3(0, 0, 6); let t = 0, fallen = false;
    figs = [{ obj: m.group, h: 4, w: 4.8, step: (dt) => { t += dt; animateArchon(m, dt, t, eye); }, fall: () => { if (!fallen) { fallen = true; fallArchon(m); } } }];
  } else {
    if (!g.rigs.every(hasRig)) return null;
    figs = g.rigs.map(rigFigure); const gap = Math.max(...figs.map((f) => f.h)) * 0.5;
    figs.forEach((f, i) => { f.obj.position.set((i - 1) * gap, 0, i === 1 ? 0.5 : -0.4); f.obj.rotation.y = (1 - i) * 0.3; });
  }
  const prop = g.prop && getModel(g.prop[0], g.prop[1]);
  if (prop) { prop.position.set(g.prop[2], 0, g.prop[3]); prop.rotation.y = 0.7; root.add(prop); }
  for (const f of figs) { root.add(f.obj); f.ry = f.obj.rotation.y; f.step(0); }
  const h = Math.max(...figs.map((f) => f.h + (f.y || 0))), xs = figs.map((f) => Math.abs(f.obj.position.x) + (f.w || f.h * 0.8) / 2);
  root.visible = false; P.scene.add(root);
  return { root, figs, label, h, w: 2 * Math.max(...xs) };
}
function frame(g, k) { // k: 0..1 through its two bars; a slow push in
  const { h, w } = g.built, need = Math.max(h * 1.3, w / 0.88), d = need / 2 / Math.tan(P.camera.fov * Math.PI / 360) * (1.06 - 0.08 * k);
  P.camera.position.set(0, h * 0.56, d); P.camera.lookAt(0, h * 0.47, 0); P.floor.scale.set(w * 1.5, w * 0.9, 1);
}

/** While the picture is black: builds and draws one group after the other, unseen. */
export function warmParade() {
  if (!P) return;
  const g = P.groups.find((q) => !q.seen && (q.built ||= build(q)));
  for (const q of P.groups) if (q.built) q.built.root.visible = q === g;
  P.warm = true; if (g) { g.seen = true; frame(g, 0); }
}
/** t: seconds into the parade; len: seconds per group. Returns how visible it is (0..1) and whose turn it is. */
export function runParade(t, len, dt, pulse) {
  if (!P) return { show: 0, i: -1 };
  P.warm = false;
  const i = t < 0 ? -1 : Math.floor(t / len), g = P.groups[i], l = t - i * len;
  for (const q of P.groups) if (q.built) q.built.root.visible = q === g;
  if (!g || !(g.built ||= build(g))) { P.show = 0; return { show: 0, i: -1 }; }
  g.built.root.visible = true;
  for (const f of g.built.figs) {
    if (!f.struck && l > len / 2 - PARADE.blow) { f.struck = true; f.strike?.(); }
    if (l > len / 2) f.fall?.();
    f.obj.rotation.y = f.ry + (l / len - 0.5) * PARADE.turn; f.step(dt);
  }
  frame(g, l / len); P.rim.intensity = 1.6 + 2.6 * pulse; P.floor.material.opacity = 0.28 + 0.3 * pulse;
  P.show = sm(l / PARADE.fadeIn) * sm((len - l) / PARADE.fadeOut);
  return { show: P.show, i, label: g.archon ? [g.built.label[l > len / 2 ? 1 : 0]] : g.built.label };
}
/** What main.js draws instead of the level, or null. */
export const paradeView = () => (P && (P.warm || P.show > 0) ? P : null);
export const paradeState = () => P && { show: P.show, built: P.groups.map((g) => !!g.built), seen: P.groups.map((g) => g.seen) }; // tests
