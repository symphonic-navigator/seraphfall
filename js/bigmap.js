// Full-screen map overlay (ADR 0064). D-pad down (keyboard N) lays the whole explored depth over the screen,
// half transparent, with every point of interest and a legend. The game keeps running underneath (Diablo-style):
// the hero can walk with the map open. Only what the minimap's fog of war has revealed is drawn.
// It is drawn in the camera's isometric angle, like the 3D view, and it does not scroll: the whole level (its
// size is bounded) always fits the screen. Open ground that leads on into the unexplored is drawn frayed.
import { G } from './state.js';
import { W as MW, H as MH, T } from './dungeon.js';
import { companionState } from './companion.js';
import { stageW, stageH } from './view.js';
import { waypointPick } from './waypoints.js';

export const BIGMAP = {
  tilePx: 6,        // resolution of the cached floor plan (px per tile)
  pad: 1.5,         // tiles of margin around the level
  fitW: 0.97, fitH: 0.76, // share of the screen the level may use (the legend and skill bar sit below)
  redraw: 0.25,     // s between floor-plan rebuilds (fog of war changes slowly)
  dim: 'rgba(4,3,8,.42)', // veil over the game so the lines read on any biome
  fray: { tongues: 3, reach: [0.7, 1.9], steps: 4, alpha: 0.9 }, // frayed edge where open ground leads into the unknown
  calm: 1.5, fadeOut: 0.15, fadeIn: 0.35, // a fight hides the open map; it returns after this many quiet seconds
  opacity: { def: 0.65, min: 0.25, max: 1, step: 0.05 }, // whole overlay; the player sets it in the pause menu
};

// player preference: opacity of the whole map overlay (Map opacity in the pause menu), kept in localStorage
const PREF_KEY = 'seraphfall.map';
export const MAP_PREFS = { opacity: BIGMAP.opacity.def };
try { Object.assign(MAP_PREFS, JSON.parse(localStorage.getItem(PREF_KEY) || '{}')); } catch (e) { /* storage unavailable */ }
export function setMapOpacity(v) {
  const O = BIGMAP.opacity;
  MAP_PREFS.opacity = Math.round(Math.min(O.max, Math.max(O.min, +v || O.def)) / O.step) * O.step;
  try { localStorage.setItem(PREF_KEY, JSON.stringify(MAP_PREFS)); } catch (e) { /* ignore */ }
  return MAP_PREFS.opacity;
}

// colours shared by the markers and the legend
const C = {
  floor: 'rgba(222,200,170,.26)', floorDone: 'rgba(255,236,200,.36)', edge: 'rgba(255,226,170,.85)', fray: [255, 222, 150],
  lava: 'rgba(255,96,24,.55)', door: '#ffd24a',
  exit: '#6af0ff', exitBoss: '#d040ff', up: '#f0e6c8', upShut: '#c04038', portal: '#6ab8ff', chest: '#ffb040',
  item: '#ffffff', key: '#ffd24a', foe: '#ff4a4a', elite: '#d080ff', guardian: '#ff9a2a', uber: '#ffd24a',
  pet: '#9fe870', hero: '#ffffff', wayp: '#6af0ff', waypOff: '#8a93a6', shrine: '#ffd23a', spring: '#4affc8',
  npc: { fountain: '#4aa8ff', priest: '#ff5a3a', wisewoman: '#b070ff', gambler: '#ffc050' },
};

let cv = null, ctx = null, plan = null, pctx = null, planT = 0, planKey = null, wasOpen = false;
// a fight is on (or ended just now) / the player called the map up in this fight / how much of the map shows (fades)
let fight = false, peek = false, vis = 1;

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas'); cv.id = 'bigmap';
  document.body.appendChild(cv);
  ctx = cv.getContext('2d');
  plan = document.createElement('canvas'); pctx = plan.getContext('2d', { willReadFrequently: true }); // kept by the CPU: survives a graphics loss (ADR 0112)
}

export function bigmapOpen() { return !!G.bigmap; }
// for tests: how many frayed edges the last floor plan drew, and the level frame
export const bigmapStats = () => ({ frays: plan?.dims?.frays ?? null, box: plan?.box ?? null });
// The map button. While a fight hides the open map, a press shows it for the rest of that fight; else it toggles.
export function toggleBigmap() {
  if (!(G.bigmap && fight && !peek)) G.bigmap = !G.bigmap;
  peek = G.bigmap && fight; vis = 1; planT = 0;
}
// Fights hide the map (Chris 2026-12-24): G.inCombat / G.calmT come from updateCombatCalm() in main.js.
// G.bigmapHeld = open, but hidden until the fight is over (the skill bar shows it).
function updateFight(dt) {
  if (G.inCombat) fight = true;
  else if ((G.calmT ?? 0) >= BIGMAP.calm || G.map?.isTown) fight = peek = false;
  G.bigmapHeld = !!G.bigmap && fight && !peek;
  vis = G.bigmapHeld ? Math.max(0, vis - dt / BIGMAP.fadeOut) : Math.min(1, vis + dt / BIGMAP.fadeIn);
}

// Bounding box of the level's open ground (revealed or not), in tiles: it fixes the frame, so the map never
// scrolls. The level's size is no secret; only what lies inside is. Exported for the smoke test.
export function levelBox(grid, W, H, open = walk) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) if (open(grid[o + x])) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return x1 < 0 ? { x0: 0, y0: 0, x1: W - 1, y1: H - 1 } : { x0, y0, x1, y1 };
}

// Screen directions of one tile along world x and z, as the game camera sees them (orthographic, so exact):
// the camera's right and up axes from its world matrix. Fallback: the 30 deg yaw / 38 deg pitch of main.js.
export function isoBasis(cam) {
  let r, u;
  if (cam?.matrixWorld) { const e = cam.matrixWorld.elements; r = [e[0], e[1], e[2]]; u = [e[4], e[5], e[6]]; }
  else { const a = Math.PI / 6, c = Math.cos(a), sn = Math.sin(a), sp = 0.62, cp = 0.78; r = [c, 0, -sn]; u = [-sn * sp, cp, -c * sp]; }
  return { ex: [r[0], -u[0]], ez: [r[2], -u[2]] }; // screen y grows downwards
}

// Where the map sits on a w x h screen: tile (x, z) lands at (ox + x*ax + z*bx, oy + x*ay + z*by). Pure, for tests.
export function isoFit(box, w, h, B0) {
  const B = BIGMAP, { ex, ez } = B0;
  const xs = [box.x0 - 0.5 - B.pad, box.x1 + 0.5 + B.pad], zs = [box.y0 - 0.5 - B.pad, box.y1 + 0.5 + B.pad];
  let mnx = Infinity, mxx = -Infinity, mny = Infinity, mxy = -Infinity;
  for (const x of xs) for (const z of zs) {
    const sx = x * ex[0] + z * ez[0], sy = x * ex[1] + z * ez[1];
    mnx = Math.min(mnx, sx); mxx = Math.max(mxx, sx); mny = Math.min(mny, sy); mxy = Math.max(mxy, sy);
  }
  const s = Math.min((w * B.fitW) / (mxx - mnx), (h * B.fitH) / (mxy - mny));
  const cy = h * 0.06 + (h * B.fitH) / 2; // a little below the depth title
  return { s, ax: ex[0] * s, ay: ex[1] * s, bx: ez[0] * s, by: ez[1] * s, ox: w / 2 - ((mnx + mxx) / 2) * s, oy: cy - ((mny + mxy) / 2) * s };
}

const walk = (t) => t === T.FLOOR || t === T.PILLAR || t === T.LAVA;

// The floor plan (floors, wall outlines, lava, closed doors) into an offscreen canvas, tilePx per tile.
function buildPlan() {
  const map = G.map, rev = map.left || G.revealed, W = MW, H = MH, P = BIGMAP.tilePx;
  if (plan.width !== W * P || plan.height !== H * P) { plan.width = W * P; plan.height = H * P; }
  pctx.clearRect(0, 0, plan.width, plan.height);
  const g = map.grid;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!rev[i]) continue;
    const t = g[i]; if (!walk(t)) continue;
    const rid = map.roomId[i];
    pctx.fillStyle = t === T.LAVA ? C.lava : map.doorSet?.has(i) && !map.doorsOpen ? C.door : rid >= 0 && map.rooms[rid].cleared ? C.floorDone : C.floor;
    pctx.fillRect(x * P, y * P, P, P);
  }
  // wall outline: an edge wherever revealed open ground meets something that is not
  pctx.fillStyle = C.edge;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x; if (!rev[i] || !walk(g[i])) continue;
    const X = x * P, Y = y * P;
    if (y === 0 || !walk(g[i - W])) pctx.fillRect(X, Y, P, 2);
    if (y === H - 1 || !walk(g[i + W])) pctx.fillRect(X, Y + P - 2, P, 2);
    if (x === 0 || !walk(g[i - 1])) pctx.fillRect(X, Y, 2, P);
    if (x === W - 1 || !walk(g[i + 1])) pctx.fillRect(X + P - 2, Y, 2, P);
  }
  // frayed edge: revealed open ground whose neighbour is open ground nobody has seen yet. Ragged tongues of
  // floor reach into the unknown and fade, so the player sees "there is more this way".
  const F = BIGMAP.fray, [fr, fg, fb] = C.fray;
  let frays = 0;
  const hash = (a, b, c) => { const v = Math.sin(a * 127.1 + b * 311.7 + c * 74.7) * 43758.5453; return v - Math.floor(v); };
  const DIRS = [[0, -1], [0, 1], [-1, 0], [1, 0]];
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!rev[i] || !walk(g[i])) continue;
    DIRS.forEach(([dx, dy], d) => {
      const j = i + dy * W + dx; if (rev[j] || !walk(g[j])) return;
      frays++;
      const w = P / F.tongues;
      for (let k = 0; k < F.tongues; k++) {
        const L = P * (F.reach[0] + (F.reach[1] - F.reach[0]) * hash(x, y, d * 8 + k));
        for (let st = 0; st < F.steps; st++) {
          const a = F.alpha * (1 - st / F.steps), l0 = (L * st) / F.steps, l1 = (L * (st + 1)) / F.steps;
          pctx.fillStyle = `rgba(${fr},${fg},${fb},${a.toFixed(3)})`;
          const along = k * w + 0.5, across = w - 1;
          if (dy) pctx.fillRect(x * P + along, dy < 0 ? y * P - l1 : (y + 1) * P + l0, across, l1 - l0);
          else pctx.fillRect(dx < 0 ? x * P - l1 : (x + 1) * P + l0, y * P + along, l1 - l0, across);
        }
      }
    });
  }
  return { W, H, frays };
}

// ---- marker shapes (screen px)
function dot(x, y, r, col, ring = true) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = col; ctx.fill(); if (ring) { ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke(); } }
function diamond(x, y, r, col) { ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke(); }
function sq(x, y, r, col) { ctx.fillStyle = col; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.lineWidth = 1.5; ctx.fillRect(x - r, y - r, r * 2, r * 2); ctx.strokeRect(x - r, y - r, r * 2, r * 2); }
function tri(x, y, r, col, down = false) {
  const k = down ? -1 : 1;
  ctx.beginPath(); ctx.moveTo(x, y - r * k); ctx.lineTo(x + r, y + r * 0.75 * k); ctx.lineTo(x - r, y + r * 0.75 * k); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke();
}
function ring(x, y, r, col, t) {
  ctx.save(); ctx.globalAlpha = 0.55 + 0.45 * Math.sin(t * 4); ctx.lineWidth = 2.5; ctx.strokeStyle = col;
  ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke(); ctx.restore();
}
function crown(x, y, r, col) {
  ctx.beginPath(); ctx.moveTo(x - r, y + r * 0.6); ctx.lineTo(x - r, y - r * 0.4); ctx.lineTo(x - r * 0.45, y + r * 0.05); ctx.lineTo(x, y - r * 0.8);
  ctx.lineTo(x + r * 0.45, y + r * 0.05); ctx.lineTo(x + r, y - r * 0.4); ctx.lineTo(x + r, y + r * 0.6); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.stroke();
}
function keyIcon(x, y, r, col) {
  ctx.save(); ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.lineWidth = r * 0.9; ctx.lineCap = 'round';
  const draw = () => { ctx.beginPath(); ctx.arc(x - r * 0.5, y, r * 0.45, 0, 7); ctx.moveTo(x - r * 0.05, y); ctx.lineTo(x + r, y); ctx.moveTo(x + r * 0.7, y); ctx.lineTo(x + r * 0.7, y + r * 0.45); ctx.stroke(); };
  draw(); ctx.strokeStyle = col; ctx.lineWidth = r * 0.4; draw(); ctx.restore();
}
// a waypoint pillar: a slim obelisk with a gem on top
function obelisk(x, y, r, col, lit) {
  ctx.beginPath(); ctx.moveTo(x - r * 0.42, y + r); ctx.lineTo(x - r * 0.28, y - r * 0.5); ctx.lineTo(x, y - r * 1.05); ctx.lineTo(x + r * 0.28, y - r * 0.5); ctx.lineTo(x + r * 0.42, y + r); ctx.closePath();
  ctx.fillStyle = col; ctx.fill(); ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.stroke();
  if (lit) { ctx.save(); ctx.globalAlpha = 0.5; ctx.lineWidth = 2; ctx.strokeStyle = col; ctx.beginPath(); ctx.arc(x, y, r * 1.55, 0, 7); ctx.stroke(); ctx.restore(); }
}
function hero(x, y, r, ang) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(ang);
  ctx.beginPath(); ctx.moveTo(r * 1.5, 0); ctx.lineTo(-r, r * 0.95); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r * 0.95); ctx.closePath();
  ctx.fillStyle = C.hero; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
}

// Draw one frame. Called every frame from main.js; cheap when closed.
export function updateBigmap(dt) {
  ensure();
  const can = !!G.bigmap && G.mode === 'play' && !!G.map && !!G.player && !!G.revealed && !G.lab;
  if (G.mode === 'play') updateFight(dt);
  const open = can && vis > 0;
  cv.classList.toggle('show', open);
  document.body.classList.toggle('bigmap-open', can && !G.bigmapHeld); // the minimap is back as soon as a fight starts
  if (!open) { wasOpen = false; return; }
  const w = stageW(), h = stageH(), dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const key = G.map;
  planT -= dt;
  if (!wasOpen || planT <= 0 || planKey !== key) {
    if (planKey !== key) plan.box = levelBox(G.map.grid, MW, MH);
    planT = BIGMAP.redraw; planKey = key; plan.dims = buildPlan();
  }
  wasOpen = true;
  const { W, H } = plan.dims, map = G.map, rev = map.left || G.revealed, p = G.player, t = performance.now() / 1000;
  const f = isoFit(plan.box, w, h, isoBasis(G.camera)), s = f.s;
  // world (x, z) -> screen; markers call X(x, z) and Y(x, z)
  const X = (x, z) => f.ox + x * f.ax + z * f.bx, Y = (x, z) => f.oy + x * f.ay + z * f.by;
  const seen = (x, z) => { const i = Math.floor(z + 0.5) * W + Math.floor(x + 0.5); return i >= 0 && i < rev.length && rev[i]; };
  const op = (MAP_PREFS.opacity * vis).toFixed(2); if (cv.style.opacity !== op) cv.style.opacity = op;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = BIGMAP.dim; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  // tiles sit centred on integer coordinates (tile x covers x-0.5..x+0.5); the plan is sheared into the iso view
  const P = BIGMAP.tilePx;
  ctx.setTransform(dpr * f.ax / P, dpr * f.ay / P, dpr * f.bx / P, dpr * f.by / P, dpr * X(-0.5, -0.5), dpr * Y(-0.5, -0.5));
  ctx.drawImage(plan, 0, 0);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const r = Math.max(4, Math.min(9, s * 0.5)), used = new Set();
  if (plan.dims.frays) used.add('fray');
  // way down / exit (once seen)
  const sp = map.rooms?.[map.stairs], sd = map.stairsDown;
  if (!map.isTown && sp && rev[Math.floor(sp.cy) * W + Math.floor(sp.cx)]) {
    const mx = sd ? sd.x : sp.cx, mz = sd ? sd.z - 1 : sp.cy, col = map.isBoss ? C.exitBoss : C.exit;
    ring(X(mx, mz), Y(mx, mz), r * 2.1, col, t); tri(X(mx, mz), Y(mx, mz), r * 1.15, col, true); used.add(map.isBoss ? 'boss' : 'exit');
  }
  const su = map.stairsUp;
  if (su && !map.isTown && !map.left) { const shut = !!map.upShut; tri(X(su.x, su.z - 1), Y(su.x, su.z - 1), r * 1.05, shut ? C.upShut : C.up); used.add(shut ? 'upShut' : 'up'); }
  if (map.isTown && G.built?.town) {
    const tw = G.built.town;
    dot(X(tw.spots.portal[0], tw.spots.portal[1]), Y(tw.spots.portal[0], tw.spots.portal[1]), r, C.portal); ring(X(tw.spots.portal[0], tw.spots.portal[1]), Y(tw.spots.portal[0], tw.spots.portal[1]), r * 1.8, C.portal, t); used.add('portal');
    for (const o of tw.interact) { sq(X(o.x, o.z), Y(o.x, o.z), r * 0.8, C.npc[o.id] || '#c35cff'); label(o.label?.replace(/^(Talk to|Drink from the|Use the|Visit) /i, '') || o.id, X(o.x, o.z), Y(o.x, o.z) - r * 1.6); }
  } else if (G.portal && G.portal.level === G.level) { dot(X(G.portal.x, G.portal.z), Y(G.portal.x, G.portal.z), r, C.portal); ring(X(G.portal.x, G.portal.z), Y(G.portal.x, G.portal.z), r * 1.8, C.portal, t); used.add('portal'); }
  // waypoint pillars (ADR 0084): awake ones glow, seen or revealed dormant ones are grey
  for (const wp of map.pillars || []) {
    if (map.left ? !seen(wp.x, wp.z) : !(wp.state > 0 || seen(wp.x, wp.z))) continue;
    const on = wp.state === 2;
    obelisk(X(wp.x, wp.z), Y(wp.x, wp.z), r * 1.15, on ? C.wayp : C.waypOff, on); used.add(on ? 'wayp' : 'waypOff');
    if (on) label(wp.name, X(wp.x, wp.z), Y(wp.x, wp.z) - r * 1.5);
  }
  // the destination picked in the travel list pulses, so the names in the list find their place on the map
  const pick = map.pillars?.[waypointPick()];
  if (pick) ring(X(pick.x, pick.z), Y(pick.x, pick.z), r * 2.6, C.wayp, t);
  for (const ch of G.chests) if (!ch.open && !ch.foe && seen(ch.x, ch.z)) { sq(X(ch.x, ch.z), Y(ch.x, ch.z), r * 0.7, C.chest); used.add('chest'); }
  // unspent omen fountains (in their omen's colour) and healing springs (ADR 0085)
  if (!map.isTown) for (const s of G.built?.shrines || []) if (!s.used && seen(s.x, s.z)) { diamond(X(s.x, s.z), Y(s.x, s.z), r * 0.85, s.type === 'heal' ? C.spring : '#' + s.color.toString(16).padStart(6, '0')); used.add(s.type === 'heal' ? 'spring' : 'shrine'); }
  for (const pk of G.pickups) {
    if (pk.kind === 'key') { keyIcon(X(pk.x, pk.z), Y(pk.x, pk.z), r, C.key); used.add('key'); }
    else if (pk.kind === 'item') { dot(X(pk.x, pk.z), Y(pk.x, pk.z), r * 0.42, C.item); used.add('item'); }
  }
  // foes on revealed ground: the minimap's rule, at full-map scale
  for (const e of G.enemies) {
    if (e.dead || !seen(e.pos.x, e.pos.z)) continue;
    const x = X(e.pos.x, e.pos.z), y = Y(e.pos.x, e.pos.z);
    if (e.prop) continue;
    if (e.unique) { skull(x, y, r * 1.35, '#ff7a3a'); used.add('unique'); }
    else if (e.uber || e.keybearer) { crown(x, y, r * 1.05, C.uber); if (e.keybearer) keyIcon(x + r * 1.3, y + r * 0.9, r * 0.7, C.key); used.add('uber'); }
    else if (e.named || e.mimic) { dot(x, y, r * 0.6, C.elite); used.add('elite'); }
    else if (e.guardian) { dot(x, y, r * 0.5, C.guardian); used.add('guardian'); }
    else { dot(x, y, Math.max(2, r * 0.32), C.foe, false); used.add('foe'); }
  }
  if (G.boss && !G.boss.dead && G.boss.pos && seen(G.boss.pos.x, G.boss.pos.z)) { crown(X(G.boss.pos.x, G.boss.pos.z), Y(G.boss.pos.x, G.boss.pos.z), r * 1.5, C.exitBoss); used.add('bossfoe'); }
  const pet = companionState?.();
  if (pet && pet.state !== 'away' && pet.x != null) { dot(X(pet.x, pet.z), Y(pet.x, pet.z), r * 0.5, C.pet); used.add('pet'); }
  const fa = p.face || 0, hdx = Math.sin(fa) * f.ax + Math.cos(fa) * f.bx, hdy = Math.sin(fa) * f.ay + Math.cos(fa) * f.by;
  hero(X(p.pos.x, p.pos.z), Y(p.pos.x, p.pos.z), r * 1.1, Math.atan2(hdy, hdx));

  legend(w, h, used);
}

function skull(x, y, r, col) {
  ctx.save(); ctx.translate(x, y); ctx.lineWidth = 2; ctx.strokeStyle = 'rgba(0,0,0,.9)'; ctx.fillStyle = col;
  ctx.beginPath(); ctx.arc(0, -r * 0.2, r * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.fill();
  ctx.beginPath(); ctx.rect(-r * 0.42, r * 0.35, r * 0.84, r * 0.5); ctx.stroke(); ctx.fill();
  ctx.fillStyle = '#120808'; for (const s of [-1, 1]) { ctx.beginPath(); ctx.arc(s * r * 0.32, -r * 0.15, r * 0.23, 0, Math.PI * 2); ctx.fill(); ctx.fillRect(s * r * 0.18 - r * 0.04, r * 0.45, r * 0.08, r * 0.4); }
  ctx.restore();
}

function label(txt, x, y) {
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, x, y); ctx.fillStyle = '#f4e8d0'; ctx.fillText(txt, x, y);
}

const LEGEND = [
  ['exit', 'Way down', (x, y, r) => tri(x, y, r, C.exit, true)],
  ['boss', 'Boss gate', (x, y, r) => tri(x, y, r, C.exitBoss, true)],
  ['up', 'Way up', (x, y, r) => tri(x, y, r, C.up)],
  ['upShut', 'Way up (closed)', (x, y, r) => tri(x, y, r, C.upShut)],
  ['portal', 'Portal', (x, y, r) => dot(x, y, r * 0.8, C.portal)],
  ['wayp', 'Waypoint', (x, y, r) => obelisk(x, y, r, C.wayp, false)],
  ['waypOff', 'Dormant waypoint', (x, y, r) => obelisk(x, y, r, C.waypOff, false)],
  ['chest', 'Chest', (x, y, r) => sq(x, y, r * 0.6, C.chest)],
  ['key', 'Key', (x, y, r) => keyIcon(x, y, r, C.key)],
  ['shrine', 'Omen fountain', (x, y, r) => diamond(x, y, r * 0.8, C.shrine)],
  ['spring', 'Healing spring', (x, y, r) => diamond(x, y, r * 0.8, C.spring)],
  ['item', 'Item', (x, y, r) => dot(x, y, r * 0.42, C.item)],
  ['unique', 'Unique boss', (x, y, r) => skull(x, y, r, '#ff7a3a')],
  ['uber', 'Uber Elite', (x, y, r) => crown(x, y, r, C.uber)],
  ['elite', 'Elite', (x, y, r) => dot(x, y, r * 0.6, C.elite)],
  ['guardian', 'Guardian', (x, y, r) => dot(x, y, r * 0.5, C.guardian)],
  ['foe', 'Foe', (x, y, r) => dot(x, y, r * 0.35, C.foe, false)],
  ['bossfoe', 'Boss', (x, y, r) => crown(x, y, r * 1.2, C.exitBoss)],
  ['pet', 'Companion', (x, y, r) => dot(x, y, r * 0.5, C.pet)],
  ['fray', 'Unexplored', (x, y, r) => { for (let k = 0; k < 4; k++) { ctx.fillStyle = `rgba(${C.fray},${0.75 - k * 0.12})`; ctx.fillRect(x - r + k * r * 0.5, y - r * 0.5, r * 0.38, r * (0.6 + ((k * 7) % 5) * 0.12)); } }],
];
function legend(w, h, used) {
  const rows = LEGEND.filter(([k]) => used.has(k));
  ctx.font = '600 13px system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const gap = 22, icon = 18, widths = rows.map(([, t]) => icon + ctx.measureText(t).width);
  const total = widths.reduce((a, b) => a + b, 0) + gap * Math.max(0, rows.length - 1);
  let x = w / 2 - total / 2; const y = h - 104; // above the skill bar
  if (rows.length) { ctx.fillStyle = 'rgba(8,6,12,.72)'; ctx.beginPath(); ctx.roundRect(x - 14, y - 14, total + 28, 28, 14); ctx.fill(); }
  rows.forEach(([, t, draw], i) => {
    draw(x + 7, y, 7);
    ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.strokeText(t, x + icon, y); ctx.fillStyle = '#efe3cc'; ctx.fillText(t, x + icon, y);
    x += widths[i] + gap;
  });
}
