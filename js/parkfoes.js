// Foes nobody can see cost nothing to draw (ADR 0113).
// A depth holds up to 360 foes, most of them asleep rooms away, and together they are 12,000 bones. three.js walks all
// of them in every frame: once for their matrices, once for the picture and once more for every shadow. So right
// before the level is drawn, foes far outside the picture and foes in the dark (lighting.js) are parked: they are left
// out of all three. Their animation stands still meanwhile and catches up when they return (updateRig in rigged.js).
// The game itself notices nothing: `visible` is back as it was as soon as the picture is drawn.
import * as THREE from 'three';
import { G } from './state.js';

export const PARK = {
  on: typeof location === 'undefined' || new URLSearchParams(location.search).get('park') !== 'off',
  margin: 9, // metres beyond the corners of the picture: room for shadows that fall into it and for big foes
};
export const parkInfo = { foes: 0, parked: 0 };

const walk = THREE.Object3D.prototype.updateMatrixWorld;
function matrices(force) { if (!this._parked) walk.call(this, force); }

const hidden = [];
/** Before the level is drawn: takes the foes out that cannot be in the picture. */
export function parkFoes(camera) {
  parkInfo.foes = parkInfo.parked = 0;
  if (!G.enemies) return;
  if (!PARK.on) { for (const e of G.enemies) if (e.model?.group._parked) e.model.group._parked = false; return; }
  // the point on the floor in the middle of the picture, and how far the corners are from it
  camera.updateMatrixWorld();
  const m = camera.matrixWorld.elements, down = Math.max(0.2, m[9]), t = m[13] / down; // the camera looks along its -z
  const cx = m[12] - m[8] * t, cz = m[14] - m[10] * t;
  const reach = Math.hypot((camera.right - camera.left) / 2, (camera.top - camera.bottom) / 2 / down) + PARK.margin;
  for (const e of G.enemies) {
    const g = e.model?.group;
    if (!g || e.isBoss || e.unique) continue;
    if (g._parked === undefined) g.updateMatrixWorld = matrices;
    const far = !(Math.hypot(e.pos.x - cx, e.pos.z - cz) < reach + (e.scale || 1));
    g._parked = far || !g.visible;
    parkInfo.foes++;
    if (g._parked) parkInfo.parked++;
    if (far && g.visible) { g.visible = false; hidden.push(g); }
  }
}
/** After the level is drawn: everything as the game left it. */
export function unparkFoes() {
  for (const g of hidden) g.visible = true;
  hidden.length = 0;
}
if (typeof window !== 'undefined') window.__park = { PARK, parkInfo };
