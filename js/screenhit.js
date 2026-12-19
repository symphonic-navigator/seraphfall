// "What you see is what you hit" for the player's shots.
// The camera looks down at an angle, so a bolt flying at chest height is drawn over ground that lies
// further from the camera than the bolt really is. Without this, shots that clearly pass over a crate
// or an enemy on screen fly by in the game. Height is therefore ignored: a target is hit when the shot
// overlaps its silhouette on screen, i.e. a capsule on the ground from its feet towards the camera.
import { CAM_YAW } from './input.js';

// keep in step with CAM_DIST_H / CAM_H in main.js: ground distance per unit of height on screen
export const VIEW_COT = 17 / 13.5;
// unit vector on the ground pointing towards the camera
const TOWARD = { x: Math.sin(CAM_YAW), z: Math.cos(CAM_YAW) };

// distance between segments p0-p1 and q0-q1 in the XZ plane
function segDist(p0x, p0z, p1x, p1z, q0x, q0z, q1x, q1z) {
  const ux = p1x - p0x, uz = p1z - p0z, vx = q1x - q0x, vz = q1z - q0z, wx = p0x - q0x, wz = p0z - q0z;
  const a = ux * ux + uz * uz, b = ux * vx + uz * vz, c = vx * vx + vz * vz, d = ux * wx + uz * wz, e = vx * wx + vz * wz;
  const D = a * c - b * b;
  let s, t;
  if (a < 1e-9 && c < 1e-9) return Math.hypot(wx, wz);
  if (a < 1e-9) { s = 0; t = Math.min(1, Math.max(0, e / c)); }
  else if (c < 1e-9) { t = 0; s = Math.min(1, Math.max(0, -d / a)); }
  else {
    s = D > 1e-9 ? Math.min(1, Math.max(0, (b * e - c * d) / D)) : 0;
    t = (b * s + e) / c;
    if (t < 0) { t = 0; s = Math.min(1, Math.max(0, -d / a)); }
    else if (t > 1) { t = 1; s = Math.min(1, Math.max(0, (b - d) / a)); }
  }
  return Math.hypot(wx + s * ux - t * vx, wz + s * uz - t * vz);
}

/**
 * Does a shot that moved from (x0, z0) to (x1, z1) at height y, with radius r, overlap on screen a target
 * standing at (cx, cz) with ground radius R and height H? Swept, so fast shots can't tunnel through.
 */
export function shotHits(x0, z0, x1, z1, y, r, cx, cz, R, H) {
  // the target's silhouette as seen at the shot's height: from where its foot point would appear
  // (towards the camera by y * cot) to where its top would (away from the camera, if it is taller than y)
  const near = y * VIEW_COT, far = Math.max(0, H - y) * VIEW_COT;
  return segDist(x0, z0, x1, z1, cx + TOWARD.x * near, cz + TOWARD.z * near, cx - TOWARD.x * far, cz - TOWARD.z * far) <= R + r;
}
