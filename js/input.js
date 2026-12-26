// Unified gamepad + keyboard + mouse input. Gamepad is the primary device.
// Call poll() once per frame, then read `In`.
// Keyboard and mouse follow Diablo (ADR 0072): three presets, picked in the pause menu or cycled with F9:
//   'wasd'  WASD moves, the hero aims at the cursor, left click = primary attack (Path of Exile 2 style)
//   'click' left click on the floor walks there, on a foe attacks it, Shift + click attacks in place (Diablo)
//   'keys'  keyboard only: J/K/L skills, arrow keys aim (the old scheme, for laptops without a mouse)
// WASD moves in every preset. The world side of the mouse (cursor ray, hover target, click-to-move) is js/mouse.js.
import { DEV } from './dev.js';

export const CONTROL_PRESETS = ['wasd', 'click', 'keys'];
export const CONTROL_NAMES = { wasd: 'WASD + mouse', click: 'Click to move', keys: 'Keyboard only' };
const CTRL_KEY = 'seraphfall.controls';
export const CONTROLS = { preset: 'wasd' };
try { const v = localStorage.getItem(CTRL_KEY); if (CONTROL_PRESETS.includes(v)) CONTROLS.preset = v; } catch { /* private mode */ }
export function setControlPreset(v) {
  if (!CONTROL_PRESETS.includes(v)) return;
  CONTROLS.preset = v;
  try { localStorage.setItem(CTRL_KEY, v); } catch { /* ignore */ }
  In.glyphRev++;
}
export function cycleControlPreset(d = 1) {
  const i = CONTROL_PRESETS.indexOf(CONTROLS.preset);
  setControlPreset(CONTROL_PRESETS[(i + d + CONTROL_PRESETS.length) % CONTROL_PRESETS.length]);
  return CONTROLS.preset;
}
export const mouseMode = () => CONTROLS.preset !== 'keys';

const keys = new Set();
const keysPressed = new Set();
// typing into a text field (the Balancing Lab's editor) is not game input
const typing = (e) => !!e.target?.closest?.('input, textarea, select');
addEventListener('keydown', (e) => {
  if (typing(e)) return;
  if (['Tab', ...(DEV ? ['F2'] : []), 'Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) keysPressed.add(e.code);
  keys.add(e.code);
  In.lastDevice = 'kb';
});
addEventListener('keyup', (e) => keys.delete(e.code));
addEventListener('blur', () => { keys.clear(); Mouse.held.clear(); });

// ---- mouse: position always, buttons only when they go down on the game canvas (not on HUD, menus or the map)
// Mouse.x/y: client pixels; buttons: 0 left, 1 middle, 2 right
// t: when it was last moved or clicked (ms)
export const Mouse = { x: 0, y: 0, seen: false, t: -1e9, held: new Set(), pressed: new Set() };
const onCanvas = (e) => e.target?.id === 'c';
addEventListener('pointermove', (e) => {
  if (e.pointerType !== 'mouse') return;
  Mouse.x = e.clientX; Mouse.y = e.clientY; Mouse.seen = true; Mouse.t = performance.now();
  // a release the page never saw (outside the window, a browser menu): the move event knows better
  for (const [b, bit] of [[0, 1], [1, 4], [2, 2]]) if (!(e.buttons & bit)) Mouse.held.delete(b);
  if (Math.abs(e.movementX) + Math.abs(e.movementY) > 2) In.lastDevice = 'kb';
});
// Buttons come from mousedown / mouseup: while one button is held, pointer events don't report a second one at all
// (no pointerdown, and pointerup only for the last release), so Multishot was dead while the left button shot (ADR 0109).
let ptr = 'mouse';
addEventListener('pointerdown', (e) => { ptr = e.pointerType; }, true); // a touch sends emulated mouse events: ignored
addEventListener('mousedown', (e) => {
  if (ptr !== 'mouse') return;
  Mouse.x = e.clientX; Mouse.y = e.clientY; Mouse.seen = true; Mouse.t = performance.now(); In.lastDevice = 'kb';
  if (!onCanvas(e)) return;
  if (e.button === 1) e.preventDefault(); // no auto-scroll on the middle button
  if (!Mouse.held.has(e.button)) Mouse.pressed.add(e.button);
  Mouse.held.add(e.button);
});
addEventListener('mouseup', (e) => { Mouse.held.delete(e.button); Mouse.t = performance.now(); });
// a clicked button (the speaker on the title) must not keep the focus: Enter and Space would press it again
addEventListener('click', (e) => { if (e.detail > 0 && document.activeElement?.tagName === 'BUTTON') document.activeElement.blur(); }, true);
// trackpads: two fingers on the playfield neither zoom the page (pinch) nor scroll or swipe it away
addEventListener('wheel', (e) => { if (onCanvas(e)) e.preventDefault(); }, { passive: false });
// the right button is a skill on the canvas, never the browser menu
addEventListener('contextmenu', (e) => { if (onCanvas(e)) e.preventDefault(); });

// ---- touch (touch.js, ADR 0136): the sticks and buttons on the glass write here, poll() merges them like a pad.
// aim: a unit vector or 0; held / pressed: by action name, the same names as In.held / In.pressed
export const Touch = { move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, held: {}, pressed: new Set() };

export const In = {
  move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false,
  held: {}, pressed: {},
  nav: { up: false, down: false, left: false, right: false },
  lastDevice: 'kb', padConnected: false, anyPressed: false,
  glyphRev: 0, // bumps when the control preset or the pad family changes, so the glyphs redraw
  padType: 'xbox', // 'ps' once a DualSense / DualShock is used: PlayStation glyphs (ADR 0079)
  shift: false, // Shift held: attack in place (click-to-move preset)
};

const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };
let prevPad = {};
const navRepeat = { dir: null, t: 0 };

// Sony pads by name or USB vendor id 054c (Chrome: "DualSense Wireless Controller (... Vendor: 054c ...)",
// Firefox: "054c-0ce6-Wireless Controller"). Everything else shows the Xbox glyphs.
export const isPlayStationPad = (id = '') => /054c|dualsense|dualshock|playstation|ps[345] controller/i.test(id);
function setPadType(t) { if (In.padType !== t) { In.padType = t; In.glyphRev++; } }

function dz(v, d = 0.22) { return Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d); }

export function poll(dt) {
  // Read ALL connected gamepads and merge them: some devices (e.g. keyboard/mouse dongles)
  // register as a gamepad too, so we never trust just the first slot.
  const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter((p) => p && p.connected) : [];
  // prefer properly mapped controllers for the sticks if there are any
  const stickPads = pads.some((p) => p.mapping === 'standard') ? pads.filter((p) => p.mapping === 'standard') : pads;
  In.padConnected = pads.length > 0;

  const padHeld = {};
  let mx = 0, my = 0, ax = 0, ay = 0;
  for (const pad of pads) {
    let used = false;
    for (const [k, i] of Object.entries(BTN)) {
      const b = pad.buttons[i];
      if (b && (b.pressed || b.value > 0.5)) { padHeld[k] = true; used = true; }
    }
    if (!used) used = Math.hypot(dz(pad.axes[0] || 0), dz(pad.axes[1] || 0)) > 0.3;
    // the glyphs follow the pad in use: the last one touched decides Xbox or PlayStation
    if (used || pads.length === 1) setPadType(isPlayStationPad(pad.id) ? 'ps' : 'xbox');
  }
  for (const pad of stickPads) {
    const lx = dz(pad.axes[0] || 0), ly = dz(pad.axes[1] || 0);
    const rx = dz(pad.axes[2] || 0, 0.3), ry = dz(pad.axes[3] || 0, 0.3);
    if (Math.hypot(lx, ly) > Math.hypot(mx, my)) { mx = lx; my = ly; }
    if (Math.hypot(rx, ry) > Math.hypot(ax, ay)) { ax = rx; ay = ry; }
  }
  if (Object.values(padHeld).some(Boolean) || Math.hypot(mx, my) > 0.3) In.lastDevice = 'pad';
  const padPressed = {};
  for (const k in padHeld) padPressed[k] = padHeld[k] && !prevPad[k];
  prevPad = padHeld;

  const k = (c) => keys.has(c);
  const kp = (c) => keysPressed.has(c);
  // keyboard movement
  let kx = (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0);
  let ky = (k('KeyS') ? 1 : 0) - (k('KeyW') ? 1 : 0);
  if (kx || ky) { const l = Math.hypot(kx, ky); mx = kx / l; my = ky / l; }
  // arrow keys aim (keyboard), also move if nothing else
  let akx = (k('ArrowRight') ? 1 : 0) - (k('ArrowLeft') ? 1 : 0);
  let aky = (k('ArrowDown') ? 1 : 0) - (k('ArrowUp') ? 1 : 0);
  if (akx || aky) { ax = akx; ay = aky; }

  if (Touch.move.x || Touch.move.y) { mx = Touch.move.x; my = Touch.move.y; }
  if (Touch.aim.x || Touch.aim.y) { ax = Touch.aim.x; ay = Touch.aim.y; }
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  In.move.x = mx; In.move.y = my;
  In.aim.x = ax; In.aim.y = ay;
  In.aimActive = Math.hypot(ax, ay) > 0.35;

  const H = In.held, P = In.pressed;
  const mm = mouseMode(), keysOnly = !mm;
  const ctrl = k('ControlLeft') || k('ControlRight');
  const mb = (b) => mm && Mouse.held.has(b), mp = (b) => mm && Mouse.pressed.has(b);
  In.shift = k('ShiftLeft') || k('ShiftRight');
  // primary attack (pad A). Mouse: left button; in the click preset mouse.js decides whether a left press
  // walks or attacks and rewrites these two. J stays as the keyboard key in every preset.
  H.attack = padHeld.a || k('KeyJ') || mb(0);
  P.attack = padPressed.a || kp('KeyJ') || mp(0);
  In.keyAttack = { held: !!(padHeld.a || k('KeyJ')), pressed: !!(padPressed.a || kp('KeyJ')) };
  In.mouseAttack = { held: mb(0), pressed: mp(0) };
  // core skill (pad X; RT is the same button, shown as "X / RT" in the legend): right mouse button or K
  H.bow = padHeld.x || padHeld.rt || k('KeyK') || mb(2);
  P.bow = padPressed.x || padPressed.rt || kp('KeyK') || mp(2);
  // dodge: Space (Diablo IV's evade); Shift only in the keyboard-only preset, the mouse presets need it for "attack in place"
  P.dodge = padPressed.b || kp('Space') || (keysOnly && kp('ShiftLeft'));
  // target lock (hold): left trigger, so the right thumb stays on the face buttons.
  // Mouse: hovering a foe aims at it anyway; hold the middle button or F (trackpads have no middle button) to pin it.
  // F is interact as well: that only matters in town and at waypoints, where there is nothing to lock.
  H.lock = padHeld.lt || mb(1) || k('KeyF');
  In.mouseLock = mb(1) || (mm && k('KeyF'));
  // skills that aim at the cursor (mouse.js); J / K / L don't: played without the mouse they use the aim assist
  In.cursorSkill = mb(2) || mp(2) || k('Digit1') || kp('Digit1') || kp('Space');
  // signature skill (pad Y: Shield Charge / trap / Burst): 1 like Diablo's first skill slot, L as before
  H.spell = padHeld.y || k('KeyL') || k('Digit1');
  P.spell = padPressed.y || kp('KeyL') || kp('Digit1');
  P.heal = padPressed.lb || kp('KeyQ') || kp('KeyH');
  // talk / use in town: pad A, F (Diablo IV's interact), Enter, or the attack key / a click on the NPC (main.js townInteract)
  P.interact = padPressed.a || kp('KeyF') || kp('Enter') || kp('KeyJ');
  // inventory: View, I or C (Diablo); map: D-pad down, Tab or M (Diablo), N as before
  P.inv = padPressed.back || kp('KeyI') || kp('KeyC');
  P.debug = DEV && kp('F2'); // dev mode only (dev.js, ADR 0041)
  P.volDown = kp('Comma') || kp('NumpadSubtract');
  P.volUp = kp('Period') || kp('NumpadAdd');
  P.mute = ctrl && kp('KeyM'); // M alone opens the map now
  P.controls = kp('F9'); // cycle the control preset (like Path of Exile 2's movement toggle)
  P.tabL = padPressed.lb || kp('KeyQ') || kp('PageUp');
  P.tabR = padPressed.rb || kp('KeyE') || kp('PageDown');
  P.portal = padPressed.rb || kp('KeyT');
  // full-screen map (bigmap.js, ADR 0064): D-pad down toggles it, like Diablo's console map
  P.map = padPressed.down || kp('Tab') || (!ctrl && kp('KeyM')) || kp('KeyN');
  P.pause = padPressed.start || kp('Escape') || kp('KeyP');
  // menus
  P.confirm = padPressed.a || kp('Enter') || kp('Space') || kp('KeyJ');
  P.back = padPressed.b || kp('Escape') || kp('Backspace');
  P.discard = padPressed.x || kp('KeyX') || kp('Delete');
  // lock / unlock a bag item (inventory, altar Sacrifice tab): locked items can't be sacrificed or dropped (ADR 0028)
  P.lockItem = padPressed.y || kp('KeyR');
  // inventory: hand the focused item to the companion, who carries it to town (js/companion.js errand)
  P.givePet = padPressed.rt || kp('KeyG');
  // inventory: "Upgrade all" puts on every upgrade at once, the best set for every slot and socket (ADR 0061)
  // D-pad up does it too, the same button as the quick upgrade in play (Chris 2026-12-21: one meaning everywhere)
  P.upgradeAll = padPressed.up || padPressed.lt || kp('KeyU');
  P.padUp = !!padPressed.up; P.upgradeAllHard = !!(padPressed.lt || kp('KeyU')); // so the inventory can tell a D-pad up from LT/U (it doesn't close the bag on an empty one)
  // in play: quick upgrade, the same item upgrades without opening the inventory, gains pop at once (ADR 0062)
  P.quickUpgrade = padPressed.up || kp('KeyU');
  // flip pages (gem pouch, ADR 0050): D-pad left/right or the arrow keys, no auto-repeat
  P.pageL = padPressed.left || kp('ArrowLeft');
  P.pageR = padPressed.right || kp('ArrowRight');

  for (const n in Touch.held) if (Touch.held[n]) H[n] = true;
  for (const n of Touch.pressed) P[n] = true;
  if (Touch.pressed.has('attack')) P.interact = true; // like pad A

  // menu navigation with auto-repeat (dpad, stick, arrows, WASD)
  const up = padHeld.up || my < -0.6 || k('ArrowUp') || k('KeyW');
  const down = padHeld.down || my > 0.6 || k('ArrowDown') || k('KeyS');
  const left = padHeld.left || mx < -0.6 || k('ArrowLeft') || k('KeyA');
  const right = padHeld.right || mx > 0.6 || k('ArrowRight') || k('KeyD');
  const dir = up ? 'up' : down ? 'down' : left ? 'left' : right ? 'right' : null;
  In.nav.up = In.nav.down = In.nav.left = In.nav.right = false;
  // did this left/right come from the D-pad or the arrow keys (the gem pouch uses those to flip pages)?
  // did this up come from the D-pad (the inventory uses it for Upgrade all, so it doesn't move the focus there)?
  In.navPadUp = dir === 'up' && !!padHeld.up && !(my < -0.6);
  In.navHard = (dir === 'left' && (padHeld.left || k('ArrowLeft'))) || (dir === 'right' && (padHeld.right || k('ArrowRight')));
  if (dir) {
    if (navRepeat.dir !== dir) { navRepeat.dir = dir; navRepeat.t = 0.38; In.nav[dir] = true; }
    else { navRepeat.t -= dt; if (navRepeat.t <= 0) { navRepeat.t = 0.11; In.nav[dir] = true; } }
  } else navRepeat.dir = null;

  In.anyPressed = Object.values(padPressed).some(Boolean) || keysPressed.size > 0 || Mouse.pressed.size > 0 || Touch.pressed.size > 0;
  keysPressed.clear();
  Mouse.pressed.clear();
  Touch.pressed.clear();
}

// Camera yaw: the camera sits at (sin(YAW), cos(YAW)) around the player, looking back at it.
export const CAM_YAW = 30 * Math.PI / 180;
// Stick -> world XZ. Stick y is +down.
// The stick follows the dungeon's grid axes: up = -z (away from the camera), right = +x.
export function stickToWorld(sx, sy) {
  return { x: sx, z: sy };
}
