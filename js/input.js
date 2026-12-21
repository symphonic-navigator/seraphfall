// Unified gamepad + keyboard input. Gamepad is the primary device.
// Call poll() once per frame, then read `In`.
import { DEV } from './dev.js';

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
addEventListener('blur', () => keys.clear());

export const In = {
  move: { x: 0, y: 0 }, aim: { x: 0, y: 0 }, aimActive: false,
  held: {}, pressed: {},
  nav: { up: false, down: false, left: false, right: false },
  lastDevice: 'kb', padConnected: false, anyPressed: false,
};

const BTN = { a: 0, b: 1, x: 2, y: 3, lb: 4, rb: 5, lt: 6, rt: 7, back: 8, start: 9, up: 12, down: 13, left: 14, right: 15 };
let prevPad = {};
const navRepeat = { dir: null, t: 0 };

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
    for (const [k, i] of Object.entries(BTN)) {
      const b = pad.buttons[i];
      if (b && (b.pressed || b.value > 0.5)) padHeld[k] = true;
    }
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

  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  In.move.x = mx; In.move.y = my;
  In.aim.x = ax; In.aim.y = ay;
  In.aimActive = Math.hypot(ax, ay) > 0.35;

  const H = In.held, P = In.pressed;
  H.attack = padHeld.a || k('KeyJ');
  P.attack = padPressed.a || kp('KeyJ');
  H.bow = padHeld.x || padHeld.rt || k('KeyK');
  P.bow = padPressed.x || padPressed.rt || kp('KeyK');
  P.dodge = padPressed.b || kp('Space') || kp('ShiftLeft');
  // target lock (hold): left trigger, so the right thumb stays on the face buttons
  H.lock = padHeld.lt || k('KeyF');
  H.spell = padHeld.y || k('KeyL');
  P.spell = padPressed.y || kp('KeyL');
  P.heal = padPressed.lb || kp('KeyH') || kp('KeyQ');
  P.inv = padPressed.back || kp('KeyI') || kp('Tab');
  P.debug = DEV && kp('F2'); // dev mode only (dev.js, ADR 0041)
  P.volDown = kp('Comma') || kp('NumpadSubtract');
  P.volUp = kp('Period') || kp('NumpadAdd');
  P.mute = kp('KeyM');
  P.tabL = padPressed.lb || kp('KeyQ') || kp('PageUp');
  P.tabR = padPressed.rb || kp('KeyE') || kp('PageDown');
  P.portal = padPressed.rb || kp('KeyT');
  // full-screen map (bigmap.js, ADR 0064): D-pad down toggles it, like Diablo's console map
  P.map = padPressed.down || kp('KeyN');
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

  In.anyPressed = Object.values(padPressed).some(Boolean) || keysPressed.size > 0;
  keysPressed.clear();
}

// Camera yaw: the camera sits at (sin(YAW), cos(YAW)) around the player, looking back at it.
export const CAM_YAW = 30 * Math.PI / 180;
// Stick -> world XZ. Stick y is +down.
// The stick follows the dungeon's grid axes: up = -z (away from the camera), right = +x.
export function stickToWorld(sx, sy) {
  return { x: sx, z: sy };
}
