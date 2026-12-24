// The mouse in play (ADR 0072): the world side of keyboard + mouse.
// input.js reads the buttons; this module turns the cursor into what the gamepad's sticks would do:
//   - the cursor on the floor is the aim (right stick), only while a skill is used, so walking still turns the hero
//   - the foe under the cursor is the hover target: attacks go to it, a soft ring marks it; middle button pins it (lock.js)
//   - preset 'click': a left press on the floor walks there (findPath), held it follows the cursor; on a foe it attacks
//     (the Blade walks into reach first); Shift + left click attacks in place; on a town NPC it walks over and talks
// It writes In.move / In.aim / In.held.attack / In.pressed.attack before the player updates (main.js updatePlay).
import * as THREE from 'three';
import { G } from './state.js';
import { In, Mouse, CONTROLS, mouseMode } from './input.js';
import { findPath, lineClear } from './dungeon.js';
import { stageW, stageH } from './view.js';
import { PLAYER } from './data.js';

export const MOUSE = {
  aimHold: 0.35,   // s the hero keeps facing the cursor after the last skill press
  hoverPx: 34,     // minimum pick radius around a foe's body, in screen pixels
  arrive: 0.3,     // m: a walk goal counts as reached
  waypoint: 0.45,  // m: a path tile counts as passed
  repath: 0.15,    // s between path updates while the button is held
  meleeReach: 2.3, // m: the Blade swings from here (sword reach in entities.js is 3.6 m with the lunge)
  talk: 1.6,       // m: close enough to talk to an NPC (main.js NEAR is 1.75)
  npcPick: 1.4,    // m around an NPC's spot that a click counts as "on" it
  propPick: 0.35,  // m around a crate, barrel or vase that a click counts as "on" it
  idle: 5,         // s without moving the mouse: 1 and Space no longer aim at the cursor
  giveUp: 6,       // s: a walk that doesn't arrive by then stops
};

const ray = new THREE.Raycaster(), ndc = new THREE.Vector2(), floor = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit = new THREE.Vector3(), v3 = new THREE.Vector3();
// walk / attack intent of the click preset, fixed at the press (like Diablo)
const st = { map: null, intent: null, target: null, npc: null, goal: null, path: null, pi: 0, repathT: 0, t: 0, aimT: 0 };

// the playfield is the 16:9 stage (the body); the canvas around it only shows the backdrop (ADR 0080)
function canvasRect() { return document.body?.getBoundingClientRect() ?? { left: 0, top: 0, width: stageW(), height: stageH() }; }

// the point on the floor under the cursor, or null
export function cursorGround() {
  if (!Mouse.seen || !G.camera) return null;
  const r = canvasRect();
  ndc.set((Mouse.x - r.left) / r.width * 2 - 1, -((Mouse.y - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ndc, G.camera);
  return ray.ray.intersectPlane(floor, hit) ? { x: hit.x, z: hit.z } : null;
}

function toScreen(x, y, z, r) {
  v3.set(x, y, z).project(G.camera);
  return { x: r.left + (v3.x + 1) / 2 * r.width, y: r.top + (1 - v3.y) / 2 * r.height };
}

// the foe whose body is under the cursor (screen space, so tall foes are picked by their body, not their feet)
function pickHover() {
  const r = canvasRect(), p = G.player;
  const a = toScreen(p.pos.x, 0, p.pos.z, r), b = toScreen(p.pos.x + 1, 0, p.pos.z, r);
  const pxPerM = Math.hypot(b.x - a.x, b.y - a.y) || 40;
  let best = null, bd = 1e9;
  for (const e of G.enemies) {
    if (e.dead || !e.active) continue;
    const h = e.isBoss ? 2 : 0.4 + e.r * 0.9;
    const s = toScreen(e.pos.x, h, e.pos.z, r);
    const d = Math.hypot(s.x - Mouse.x, s.y - Mouse.y);
    const reach = Math.max(MOUSE.hoverPx, e.r * pxPerM * 1.5);
    if (d < reach && d < bd) { bd = d; best = e; }
  }
  return best;
}

function npcAt(gp) {
  const tw = G.map?.isTown && G.built?.town;
  if (!tw) return null;
  let best = null, bd = 1e9;
  for (const o of tw.interact) {
    const d = Math.hypot(gp.x - o.x, gp.z - o.z) - (o.r ? o.r - MOUSE.npcPick : 0);
    if (d < MOUSE.npcPick && d < bd) { bd = d; best = o; }
  }
  return best;
}

// a crate, barrel or vase under the cursor
const breakableAt = (gp) => (G.built?.breakables || []).some((b) => !b.broken && Math.hypot(b.x - gp.x, b.z - gp.z) < b.r + MOUSE.propPick);

function setGoal(x, z) {
  const p = G.player;
  st.goal = { x, z }; st.t = 0; st.repathT = MOUSE.repath;
  st.path = lineClear(p.pos.x, p.pos.z, x, z) ? null : findPath(p.pos.x, p.pos.z, x, z);
  st.pi = 0;
}
function clearWalk() { st.intent = null; st.goal = null; st.path = null; st.target = null; st.npc = null; }

// direction (stick space = world x, z) towards the goal along the path; null once there
function steer() {
  const p = G.player, g = st.goal;
  if (!g) return null;
  if (Math.hypot(g.x - p.pos.x, g.z - p.pos.z) < MOUSE.arrive) return null;
  let tx = g.x, tz = g.z;
  if (st.path && st.pi < st.path.length) {
    while (st.pi < st.path.length - 1 && Math.hypot(st.path[st.pi][0] - p.pos.x, st.path[st.pi][1] - p.pos.z) < MOUSE.waypoint) st.pi++;
    if (st.pi < st.path.length - 1) { tx = st.path[st.pi][0]; tz = st.path[st.pi][1]; }
  }
  const dx = tx - p.pos.x, dz = tz - p.pos.z, l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, y: dz / l };
}

function aimAt(x, z) {
  const p = G.player, dx = x - p.pos.x, dz = z - p.pos.z, l = Math.hypot(dx, dz);
  if (l < 0.05) return;
  In.aim.x = dx / l; In.aim.y = dz / l; In.aimActive = true;
}

// ---- small markers: a soft ring under the hovered foe, a fading ring where a click sends the hero
let hoverRing = null, goalRing = null;
function ring(color, r0, r1) {
  const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 32).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.55, depthWrite: false, depthTest: false }));
  m.renderOrder = 9; m.visible = false; m.position.y = 0.05;
  return m;
}
function markers(dt) {
  if (!G.scene) return;
  if (!hoverRing) { hoverRing = ring(0xffffff, 0.86, 1); goalRing = ring(0xf2c048, 0.3, 0.42); }
  for (const m of [hoverRing, goalRing]) if (m.parent !== G.scene) G.scene.add(m);
  const h = G.hover && !G.player?.lock ? G.hover : null;
  hoverRing.visible = !!h;
  if (h) { hoverRing.position.x = h.pos.x; hoverRing.position.z = h.pos.z; hoverRing.scale.setScalar(Math.max(0.55, h.r * 1.4)); }
  const g = st.goal && (st.intent === 'move' || st.intent === 'walk') ? st.goal : null;
  if (g) { goalRing.visible = true; goalRing.position.x = g.x; goalRing.position.z = g.z; goalRing.material.opacity = 0.65; }
  else if (goalRing.visible) { goalRing.material.opacity -= dt * 2.5; if (goalRing.material.opacity <= 0) goalRing.visible = false; }
}

export function resetMouse() { clearWalk(); st.aimT = 0; G.hover = null; G.cursor = null; }

// Call once per frame in play, after poll() and before the player updates.
export function updateMouse(dt) {
  const p = G.player;
  const cv = G.renderer?.domElement;
  const active = mouseMode() && In.lastDevice === 'kb' && p && !p.dead && G.mode === 'play';
  if (cv) cv.classList.toggle('aimcursor', !!active);
  if (!active || !Mouse.seen) { resetMouse(); markers(dt); return; }
  if (st.map !== G.map) { st.map = G.map; clearWalk(); } // a new depth or the town: no walking on to an old spot
  const gp = cursorGround();
  G.cursor = gp;
  if (!gp) { markers(dt); return; }
  G.hover = pickHover();
  const mA = In.mouseAttack, click = CONTROLS.preset === 'click';
  const keysMove = Math.hypot(In.move.x, In.move.y) > 0.2; // WASD (or a stick) always wins over a click walk

  // the left button: in the click preset its meaning is fixed when it goes down
  let atkHeld = mA.held, atkPressed = mA.pressed;
  if (click) {
    if (mA.pressed) {
      const npc = npcAt(gp);
      clearWalk();
      if (npc) { st.intent = 'npc'; st.npc = npc; setGoal(npc.x, npc.z); }
      else if (In.shift || (p.path !== 'sword' && breakableAt(gp))) st.intent = 'stand'; // a crate or vase is shot, not walked into
      else if (G.hover) { st.intent = 'attack'; st.target = G.hover; }
      else { st.intent = 'move'; setGoal(gp.x, gp.z); }
    }
    if (keysMove && st.intent !== 'attack' && st.intent !== 'stand') clearWalk();
    atkHeld = false; atkPressed = false;
    if (st.intent === 'move') {
      if (!mA.held) st.intent = 'walk'; // let go: walk on to the last point
      else { st.repathT -= dt; if (st.repathT <= 0) setGoal(gp.x, gp.z); }
    }
    if (st.intent === 'stand') {
      if (!mA.held) st.intent = null;
      else { atkHeld = true; atkPressed = mA.pressed; }
    }
    if (st.intent === 'attack') {
      const t = st.target;
      if (!mA.held) clearWalk();
      else if (!t || t.dead || !t.active) { if (G.hover) st.target = G.hover; else { atkHeld = true; } } // keep firing at the cursor
      if (st.intent === 'attack' && st.target && !st.target.dead) {
        const d = Math.hypot(st.target.pos.x - p.pos.x, st.target.pos.z - p.pos.z) - (st.target.r || 0.4);
        if (p.path === 'sword' && d > MOUSE.meleeReach && !keysMove) {
          st.repathT -= dt;
          if (!st.goal || st.repathT <= 0) setGoal(st.target.pos.x, st.target.pos.z);
        } else { st.goal = null; st.path = null; atkHeld = true; atkPressed = atkPressed || mA.pressed; }
      }
    }
    if (st.intent === 'npc') {
      const o = st.npc, d = Math.hypot(o.x - p.pos.x, o.z - p.pos.z) - (o.r ? o.r - MOUSE.talk : 0);
      if (d < MOUSE.talk) { In.pressed.interact = true; clearWalk(); }
    }
    if (st.goal && !keysMove) {
      st.t += dt;
      const s = steer();
      if (!s || st.t > MOUSE.giveUp) { if (st.intent === 'move' || st.intent === 'walk') clearWalk(); else { st.goal = null; st.path = null; } }
      else { In.move.x = s.x; In.move.y = s.y; }
    }
  } else if (mA.pressed && G.map?.isTown) {
    // WASD preset: a click on an NPC you stand next to talks to it (townInteract reads interact)
    const npc = npcAt(gp);
    if (npc && Math.hypot(npc.x - p.pos.x, npc.z - p.pos.z) - (npc.r ? npc.r - MOUSE.talk : 0) < MOUSE.talk + 0.3) In.pressed.interact = true;
  }
  // hold the right button: Multishot again as soon as it is ready, like a held skill in Diablo (ADR 0109).
  // Only while it can be cast, so an empty mana pool doesn't complain every frame; the first press still does.
  if (p.path === 'bow' && Mouse.held.has(2) && (p.multiCd || 0) <= 0 && p.mana >= Math.round(PLAYER.multishot.cost * p.stats.costMul)) In.pressed.bow = true;
  // the mouse's share of the primary attack; keys and the pad keep theirs
  In.held.attack = In.keyAttack.held || atkHeld;
  In.pressed.attack = In.keyAttack.pressed || atkPressed;

  // aim: at the hovered foe (or the cursor) while a skill is in use, and for a moment after
  // a cursor left alone (a trackpad while both hands are on the keys) aims nothing: the aim assist takes over
  const fresh = Mouse.held.size > 0 || performance.now() - Mouse.t < MOUSE.idle * 1000;
  const using = atkHeld || (fresh && In.cursorSkill);
  if (using) st.aimT = MOUSE.aimHold; else st.aimT -= dt;
  const arrows = In.aimActive; // arrow keys already aim: they win
  if (In.mouseLock) { if (!arrows) { In.aim.x = 0; In.aim.y = 0; In.aimActive = false; } } // the pinned foe is the aim (lock.js)
  else if (!arrows && st.aimT > 0) {
    const t = st.intent === 'attack' && st.target && !st.target.dead ? st.target : G.hover;
    if (t) aimAt(t.pos.x, t.pos.z); else aimAt(gp.x, gp.z);
    // a dodge without movement rolls toward the cursor (entities.js rolls along the facing when the hero stands)
  }
  markers(dt);
}
// for tests and the console
export const mouseDebug = () => ({ intent: st.intent, goal: st.goal && { ...st.goal }, path: st.path?.length ?? null, pi: st.pi, t: st.t, target: !!st.target });
