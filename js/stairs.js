// Staircases between depths (ADR 0012).
//
// Every depth below the first has a stair UP in its start room (back to the depth above), and every depth
// that is not the Archon's sanctum has a stair DOWN in its exit room (heaven and the way into it keep their
// portal). A staircase takes 2 x 3 tiles and always runs along -z, away from the camera, so its steps can be
// seen: the hero steps onto the near row ("entry row", walkable) and walks the stairs; the two rows behind it
// are blocked (`map.blockSet`) so nothing walks over the hole or through the flight.
//
// The down stair is a real shaft: the floor tiles under it are left out, the steps drop into a walled pit that
// fades to black, and an iron grate lies over it while the exit room's crowned guardians still live.
//
// Tile layout, (ax, az) = the entry row's right tile:
//     z = az - 2   [B][B]   blocked (far end: bottom of the shaft / top landing with the doorway)
//     z = az - 1   [B][B]   blocked
//     z = az       [E][E]   entry row: stepping on it starts the walk
//     z = az + 1   [A]      arrival spot (where the hero stands after taking these stairs from the other side)
import * as THREE from 'three';
import { GEO, part, basicC, toonC } from './gfx.js';
import { texMat } from './textures.js';

export const STAIRS = {
  walk: 0.65,     // seconds of the walk down / up while the screen fades
  stepDown: 7,    // steps in the shaft
  dropTo: -1.55,  // height of the lowest step
  stepUp: 6,      // steps of the flight up (plus the landing)
  riseTo: 1.05,   // height of the landing
};

const T_FLOOR = 1;

// Find a spot for a staircase in a room: the 2 x 3 flight plus its arrival tile, all plain floor of that room,
// as close to the room's centre as possible. With `ring`, one tile of floor all around it as well, so paths
// can go round. Deterministic (no randomness): a rebuilt depth finds the same spot.
function findSpot(map, room, avoid) {
  const { W, grid, roomId, doorSet } = map;
  const ok = (x, y) => x >= 0 && y >= 0 && x < W && y < map.H && grid[y * W + x] === T_FLOOR && roomId[y * W + x] === room.id
    && !doorSet.has(y * W + x) && !(avoid && avoid.has(y * W + x));
  const fits = (ax, az, ring) => {
    const m = ring ? 1 : 0;
    for (let y = az - 2 - m; y <= az + 1 + m; y++) for (let x = ax - 1 - m; x <= ax + m; x++) if (!ok(x, y)) return false;
    return true;
  };
  const cands = [];
  for (let az = room.y + 2; az < room.y + room.h - 1; az++) for (let ax = room.x + 1; ax < room.x + room.w; ax++) {
    cands.push([ax, az, Math.hypot(ax - 0.5 - room.cx + 0.5, az - 1 - room.cy + 0.5)]);
  }
  cands.sort((a, b) => a[2] - b[2]);
  for (const ring of [true, false]) for (const [ax, az] of cands) if (fits(ax, az, ring)) return { ax, az };
  return null;
}

// Decide where the stairs of a depth go and block their tiles. Called by buildLevel before anything spawns.
// Returns { down, up }: each null or { ax, az, x, z (centre of the entry row), ax0 (arrival x), az0 (arrival z) }.
export function placeStairs(map, { down, up }) {
  map.blockSet = new Set();
  const W = map.W;
  const mk = (room) => {
    const s = findSpot(map, room, map.blockSet) || { ax: Math.floor(room.cx), az: Math.floor(room.cy) + 1 };
    for (const y of [s.az - 2, s.az - 1]) for (const x of [s.ax - 1, s.ax]) map.blockSet.add(y * W + x);
    return { ...s, x: s.ax - 0.5, z: s.az, arrive: { x: s.ax - 0.5, z: s.az + 1.35 } };
  };
  const res = { down: down ? mk(map.rooms[map.stairs]) : null, up: up ? mk(map.rooms[map.start]) : null };
  map.stairsDown = res.down; map.stairsUp = res.up;
  return res;
}
// tiles of the down shaft whose floor tile is left out (the whole 2 x 3 flight)
export function shaftTiles(s) {
  const out = [];
  for (let y = s.az - 2; y <= s.az; y++) for (let x = s.ax - 1; x <= s.ax; x++) out.push([x, y]);
  return out;
}

// Close the way up (Depth Trials, ADR 0059): iron bars across the foot of the flight, the entry row blocked too, and
// `map.upShut` for the maps. Called once the depth is populated, so a trial's foes stand where a run's would.
export function shutStairsUp(map, group, biome) {
  const s = map.stairsUp; if (!s || map.upShut) return;
  map.upShut = true;
  for (const x of [s.ax - 1, s.ax]) map.blockSet.add(s.az * map.W + x);
  group.userData.glow.material.color.set(0xff3020); // the light over the arch turns red
  group.add(makeUpGate(biome));
}

// ---------------------------------------------------------------- meshes
function stepMat(biome) {
  const flat = biome.id === 'hell' ? 0x4a1c14 : biome.id === 'forest' ? 0x3a3a2c : 0x8a7050;
  return biome.id === 'heaven'
    ? texMat('heaven', 'floor', { color: 0xd8d0c0, flat: 0xd8d0c0, uv: 'mesh' })
    : texMat(biome.tex?.set ?? biome.id, 'cap', { color: 0xc8c0b8, flat, uv: 'mesh' });
}
function nosingMat(biome) {
  return toonC(biome.id === 'heaven' ? 0xf0e0b0 : biome.id === 'hell' ? 0x9a5a40 : biome.id === 'forest' ? 0x8a8a70 : 0xd8c0a0);
}
function wallMat(biome) {
  const set = biome.tex?.set ?? biome.id;
  return biome.id === 'heaven'
    ? texMat('heaven', 'wall', { color: 0xcfc6b8, flat: 0xcfc6b8, uv: 'mesh', repeat: [1, 1] })
    : texMat(set, 'wall', { color: 0xb0a8a0, flat: biome.wall ?? 0x5a4a3a, uv: 'mesh', repeat: [1, 1] });
}
// a glowing marker on a post, pulsed by main.js through userData.glow (own material: the pulse changes it)
function glowOrb(color) {
  const m = new THREE.Mesh(GEO.sphereLo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false }));
  m.scale.setScalar(0.13);
  return m;
}
function vPlane(w, h, mat) { return new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); }

// The way down: a walled shaft with steps dropping into darkness. Origin = centre of the entry row at floor
// height; the flight runs to -z. Returns a group with userData.glow (accent pulse) and userData.grate.
export function makeStairsDown(biome) {
  const g = new THREE.Group();
  const step = stepMat(biome), wall = wallMat(biome), nosing = nosingMat(biome);
  const W2 = 1.0, zNear = 0.5, zFar = -2.5, depth = 2.3; // shaft half-width, near / far edge, pit depth
  // steps: the first sits just below the floor, each lower one a little further in
  const n = STAIRS.stepDown, len = (zNear - zFar) / n;
  for (let i = 0; i < n; i++) {
    const top = -0.07 - i * ((-STAIRS.dropTo - 0.07) / (n - 1));
    const h = depth + top;
    g.add(part(GEO.box, step, 2 * W2 - 0.04, h, len, 0, top - h / 2, zNear - len * (i + 0.5), false));
    // a worn, paler edge on every tread so the steps read from above
    g.add(part(GEO.box, nosing, 2 * W2 - 0.06, 0.05, 0.08, 0, top + 0.005, zNear - len * i - 0.04, false));
  }
  // shaft walls (inner faces), a hair inside the hole so they don't fight with the floor tiles' sides
  const back = vPlane(2 * W2, depth, wall); back.position.set(0, -depth / 2, zFar + 0.01); g.add(back);
  for (const sx of [-1, 1]) {
    const s = vPlane(zNear - zFar, depth, wall); s.rotation.y = -sx * Math.PI / 2; s.position.set(sx * (W2 - 0.01), -depth / 2, (zNear + zFar) / 2); g.add(s);
  }
  // darkness: stacked veils, so the lower steps sink into black
  const veils = [[-0.7, 0.16], [-1.0, 0.26], [-1.3, 0.42], [-1.6, 0.62], [-1.9, 1]];
  for (const [y, o] of veils) {
    const v = new THREE.Mesh(GEO.plane, new THREE.MeshBasicMaterial({ color: 0x000000, transparent: o < 1, opacity: o, depthWrite: o >= 1 }));
    v.scale.set(2 * W2 - 0.02, 1, zNear - zFar - 0.02); v.position.set(0, y, (zNear + zFar) / 2); g.add(v);
  }
  // a low kerb around the far end and the sides; the near side is open, that's where the stairs start
  const kerb = stepMat(biome);
  g.add(part(GEO.box, kerb, 2 * W2 + 0.36, 0.22, 0.18, 0, 0.11, zFar - 0.09, true));
  for (const sx of [-1, 1]) g.add(part(GEO.box, kerb, 0.18, 0.22, zNear - zFar, sx * (W2 + 0.09), 0.11, (zNear + zFar) / 2, true));
  // two posts at the top of the stairs with the depth's accent light
  const posts = [];
  for (const sx of [-1, 1]) {
    const post = part(GEO.box, kerb, 0.26, 0.7, 0.26, sx * (W2 + 0.09), 0.35, zNear - 0.05, true);
    g.add(post);
    const orb = glowOrb(biome.accent); orb.position.set(sx * (W2 + 0.09), 0.82, zNear - 0.05); g.add(orb); posts.push(orb);
  }
  // the grate over the shaft while the exit is sealed
  const grate = new THREE.Group();
  const bar = toonC(biome.bars ?? 0x55555f, biome.id === 'heaven' ? 0x806010 : 0, biome.id === 'heaven' ? 0.4 : 0);
  for (let i = 0; i < 7; i++) grate.add(part(GEO.box, bar, 2 * W2 + 0.1, 0.07, 0.07, 0, 0.04, zNear - 0.2 - i * 0.43, false));
  for (const x of [-0.55, 0, 0.55]) grate.add(part(GEO.box, bar, 0.07, 0.07, zNear - zFar, x, 0.05, (zNear + zFar) / 2, false));
  const lock = new THREE.Mesh(GEO.sphere, basicC(0xffd24a)); lock.scale.setScalar(0.11); lock.position.set(0, 0.1, (zNear + zFar) / 2); grate.add(lock);
  g.add(grate);
  g.userData.glow = posts[0]; g.userData.glow2 = posts[1]; g.userData.grate = grate;
  return g;
}

// the bars that close the way up: a portcullis in front of the lowest step, with a red lock in the middle
function makeUpGate(biome) {
  const gate = new THREE.Group(), bar = toonC(biome.bars ?? 0x55555f), z = 0.46, h = 1.35;
  for (let i = 0; i < 7; i++) gate.add(part(GEO.box, bar, 0.08, h, 0.08, -0.9 + i * 0.3, h / 2, z, true));
  for (const y of [0.3, 0.8, h]) gate.add(part(GEO.box, bar, 2.1, 0.09, 0.1, 0, y, z, true));
  const lock = new THREE.Mesh(GEO.sphere, basicC(0xff3020)); lock.scale.setScalar(0.15); lock.position.set(0, 0.8, z + 0.08); gate.add(lock);
  return gate;
}

// gradient for the doorway at the top of the stairs up: faint light from above, black where it meets the landing
let doorTex = null;
function doorwayTexture() {
  if (doorTex) return doorTex;
  const c = document.createElement('canvas'); c.width = 4; c.height = 64;
  const x = c.getContext('2d'), gr = x.createLinearGradient(0, 0, 0, 64);
  gr.addColorStop(0, '#5a5040'); gr.addColorStop(0.45, '#1a1612'); gr.addColorStop(1, '#000000');
  x.fillStyle = gr; x.fillRect(0, 0, 4, 64);
  doorTex = new THREE.CanvasTexture(c); doorTex.colorSpace = THREE.SRGBColorSpace;
  return doorTex;
}

// The way up: a flight between low side walls, up to a landing and an archway into the dark.
// Origin = centre of the entry row at floor height; the flight rises toward -z.
export function makeStairsUp(biome) {
  const g = new THREE.Group();
  const step = stepMat(biome), wall = wallMat(biome), nosing = nosingMat(biome);
  const W2 = 1.0, zNear = 0.5, zFar = -2.5;
  const n = STAIRS.stepUp, landing = 0.75, len = (zNear - zFar - landing) / n;
  for (let i = 0; i < n; i++) {
    const top = STAIRS.riseTo * (i + 1) / (n + 1);
    g.add(part(GEO.box, step, 2 * W2 - 0.04, top, len, 0, top / 2, zNear - len * (i + 0.5), false));
    g.add(part(GEO.box, nosing, 2 * W2 - 0.06, 0.05, 0.08, 0, top + 0.005, zNear - len * i - 0.04, false));
    // stepped side walls, a little higher than the step they flank
    for (const sx of [-1, 1]) g.add(part(GEO.box, wall, 0.2, top + 0.35, len, sx * (W2 + 0.0), (top + 0.35) / 2, zNear - len * (i + 0.5), true));
  }
  const lTop = STAIRS.riseTo;
  g.add(part(GEO.box, step, 2 * W2 - 0.04, lTop, landing, 0, lTop / 2, zFar + landing / 2, false));
  for (const sx of [-1, 1]) g.add(part(GEO.box, wall, 0.2, lTop + 0.35, landing, sx * W2, (lTop + 0.35) / 2, zFar + landing / 2, true));
  // the archway: two jambs, a lintel and the dark doorway between them
  const hDoor = 1.45, wDoor = 1.3, wallT = 0.3, zw = zFar + wallT / 2, top = lTop + hDoor;
  const jw = (2 * W2 + 0.4 - wDoor) / 2;
  for (const sx of [-1, 1]) g.add(part(GEO.box, wall, jw, top + 0.35, wallT, sx * (wDoor / 2 + jw / 2), (top + 0.35) / 2, zw, true));
  g.add(part(GEO.box, wall, 2 * W2 + 0.4, 0.35, wallT, 0, top + 0.175, zw, true));
  const capM = stepMat(biome);
  g.add(part(GEO.box, capM, 2 * W2 + 0.55, 0.14, wallT + 0.14, 0, top + 0.42, zw, true));
  const door = vPlane(wDoor, hDoor, new THREE.MeshBasicMaterial({ map: doorwayTexture() }));
  door.position.set(0, lTop + hDoor / 2, zFar + wallT + 0.005); g.add(door);
  // the accent light above the arch
  const orb = glowOrb(biome.accent); orb.position.set(0, top + 0.62, zw + 0.05); g.add(orb);
  g.userData.glow = orb;
  return g;
}
