// Full-screen map overlay (ADR 0063). D-pad down (keyboard N) lays the whole explored depth over the screen,
// half transparent, with every point of interest and a legend. The game keeps running underneath (Diablo-style):
// the hero can walk with the map open. Only what the minimap's fog of war has revealed is drawn.
import { G } from './state.js';
import { W as MW, H as MH, T } from './dungeon.js';
import { companionState } from './companion.js';
import { rimArrowPos } from './ui.js';

export const BIGMAP = {
  tilePx: 4,        // resolution of the cached floor plan (px per tile)
  maxScale: 16,     // screen px per tile at most (a small, fresh depth does not blow up to giant tiles)
  maxTall: 96,      // never zoom out further than this many tiles over the screen height; what lies beyond
                    // scrolls off the edge, and the way down gets a rim arrow like on the minimap
  minSpan: 36,      // frame at least this many tiles, so the first hall is not zoomed in absurdly
  pad: 3,           // tiles of margin around the explored area
  fitW: 0.84, fitH: 0.78, // share of the screen the map may use
  redraw: 0.25,     // s between floor-plan rebuilds (fog of war changes slowly)
  dim: 'rgba(4,3,8,.42)', // veil over the game so the lines read on any biome
};

// colours shared by the markers and the legend
const C = {
  floor: 'rgba(222,200,170,.26)', floorDone: 'rgba(255,236,200,.36)', edge: 'rgba(255,226,170,.85)',
  lava: 'rgba(255,96,24,.55)', door: '#ffd24a',
  exit: '#6af0ff', exitBoss: '#d040ff', up: '#f0e6c8', portal: '#6ab8ff', chest: '#ffb040',
  item: '#ffffff', key: '#ffd24a', foe: '#ff4a4a', elite: '#d080ff', guardian: '#ff9a2a', uber: '#ffd24a',
  pet: '#9fe870', hero: '#ffffff',
  npc: { fountain: '#4aa8ff', priest: '#ff5a3a', wisewoman: '#b070ff', gambler: '#ffc050' },
};

let cv = null, ctx = null, plan = null, pctx = null, planT = 0, planKey = null, wasOpen = false;

function ensure() {
  if (cv) return;
  cv = document.createElement('canvas'); cv.id = 'bigmap';
  document.body.appendChild(cv);
  ctx = cv.getContext('2d');
  plan = document.createElement('canvas'); pctx = plan.getContext('2d');
}

export function bigmapOpen() { return !!G.bigmap; }
export function toggleBigmap(on = !G.bigmap) { G.bigmap = on; planT = 0; }

// Bounding box of everything revealed, in tiles. Exported for the smoke test.
export function revealedBox(rev, W, H) {
  let x0 = W, y0 = H, x1 = -1, y1 = -1;
  for (let y = 0; y < H; y++) { const o = y * W; for (let x = 0; x < W; x++) if (rev[o + x]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } }
  return x1 < 0 ? null : { x0, y0, x1, y1 };
}

// Where the map sits on a w x h screen: { s (px per tile), ox, oy (screen px of tile 0,0) }. Pure, for tests.
// The hero stays in the middle of the screen, where the hero stands in the game (Diablo-style), and the
// zoom fits everything explored around them: the half-span is the farthest revealed edge from the hero.
export function fitBox(box, w, h, W, H, hx = W / 2, hz = H / 2) {
  const B = BIGMAP;
  const { x0, y0, x1, y1 } = box || { x0: 0, y0: 0, x1: W - 1, y1: H - 1 };
  const hw = Math.max(B.minSpan / 2, hx - x0 + B.pad + 0.5, x1 - hx + B.pad + 0.5);
  const hh = Math.max(B.minSpan / 2, hz - y0 + B.pad + 0.5, y1 - hz + B.pad + 0.5);
  const s = Math.max(h / B.maxTall, Math.min(B.maxScale, (w * B.fitW) / (2 * hw), (h * B.fitH) / (2 * hh)));
  return { s, ox: w / 2 - hx * s, oy: h / 2 - hz * s };
}

const walk = (t) => t === T.FLOOR || t === T.PILLAR || t === T.LAVA;

// The floor plan (floors, wall outlines, lava, closed doors) into an offscreen canvas, tilePx per tile.
function buildPlan() {
  const map = G.map, rev = G.revealed, W = MW, H = MH, P = BIGMAP.tilePx;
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
    if (y === 0 || !walk(g[i - W])) pctx.fillRect(X, Y, P, 1);
    if (y === H - 1 || !walk(g[i + W])) pctx.fillRect(X, Y + P - 1, P, 1);
    if (x === 0 || !walk(g[i - 1])) pctx.fillRect(X, Y, 1, P);
    if (x === W - 1 || !walk(g[i + 1])) pctx.fillRect(X + P - 1, Y, 1, P);
  }
  return { W, H };
}

// ---- marker shapes (screen px)
function dot(x, y, r, col, ring = true) { ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fillStyle = col; ctx.fill(); if (ring) { ctx.lineWidth = 1.5; ctx.strokeStyle = 'rgba(0,0,0,.8)'; ctx.stroke(); } }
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
function hero(x, y, r, a) {
  const dx = Math.sin(a), dy = Math.cos(a);
  ctx.save(); ctx.translate(x, y); ctx.rotate(Math.atan2(dy, dx));
  ctx.beginPath(); ctx.moveTo(r * 1.5, 0); ctx.lineTo(-r, r * 0.95); ctx.lineTo(-r * 0.4, 0); ctx.lineTo(-r, -r * 0.95); ctx.closePath();
  ctx.fillStyle = C.hero; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = '#000'; ctx.stroke(); ctx.restore();
}

// Draw one frame. Called every frame from main.js; cheap when closed.
export function updateBigmap(dt) {
  ensure();
  const open = !!G.bigmap && G.mode === 'play' && !!G.map && !!G.player && !!G.revealed && !G.lab;
  cv.classList.toggle('show', open);
  document.body.classList.toggle('bigmap-open', open);
  if (!open) { wasOpen = false; return; }
  const w = innerWidth, h = innerHeight, dpr = Math.min(2, devicePixelRatio || 1);
  if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
  const key = G.map;
  planT -= dt;
  if (!wasOpen || planT <= 0 || planKey !== key) { planT = BIGMAP.redraw; planKey = key; plan.dims = buildPlan(); }
  wasOpen = true;
  const { W, H } = plan.dims, map = G.map, rev = G.revealed, p = G.player, t = performance.now() / 1000;
  const f = fitBox(revealedBox(rev, W, H), w, h, W, H, p.pos.x, p.pos.z), s = f.s;
  const X = (x) => f.ox + x * s, Y = (z) => f.oy + z * s;
  const seen = (x, z) => { const i = Math.floor(z + 0.5) * W + Math.floor(x + 0.5); return i >= 0 && i < rev.length && rev[i]; };
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = BIGMAP.dim; ctx.fillRect(0, 0, w, h);
  ctx.imageSmoothingEnabled = true;
  // tiles sit centred on integer coordinates (tile x covers x-0.5..x+0.5)
  ctx.drawImage(plan, X(-0.5), Y(-0.5), W * s, H * s);

  const r = Math.max(4, Math.min(9, s * 0.55)), used = new Set();
  // way down / exit (once seen)
  const sp = map.rooms?.[map.stairs], sd = map.stairsDown;
  if (!map.isTown && sp && rev[Math.floor(sp.cy) * W + Math.floor(sp.cx)]) {
    const mx = sd ? sd.x : sp.cx, mz = sd ? sd.z - 1 : sp.cy, col = map.isBoss ? C.exitBoss : C.exit;
    ring(X(mx), Y(mz), r * 2.1, col, t); tri(X(mx), Y(mz), r * 1.15, col, true); used.add(map.isBoss ? 'boss' : 'exit');
    rimArrow(X(mx), Y(mz), X(p.pos.x), Y(p.pos.z), w, h, col, t);
  }
  const su = map.stairsUp;
  if (su && !map.isTown) { tri(X(su.x), Y(su.z - 1), r * 1.05, C.up); used.add('up'); }
  if (map.isTown && G.built?.town) {
    const tw = G.built.town;
    dot(X(tw.spots.portal[0]), Y(tw.spots.portal[1]), r, C.portal); ring(X(tw.spots.portal[0]), Y(tw.spots.portal[1]), r * 1.8, C.portal, t); used.add('portal');
    for (const o of tw.interact) { sq(X(o.x), Y(o.z), r * 0.8, C.npc[o.id] || '#c35cff'); label(o.label?.replace(/^(Talk to|Drink from the|Use the|Visit) /i, '') || o.id, X(o.x), Y(o.z) - r * 1.6); }
  } else if (G.portal && G.portal.level === G.level) { dot(X(G.portal.x), Y(G.portal.z), r, C.portal); ring(X(G.portal.x), Y(G.portal.z), r * 1.8, C.portal, t); used.add('portal'); }
  for (const ch of G.chests) if (!ch.open && seen(ch.x, ch.z)) { sq(X(ch.x), Y(ch.z), r * 0.7, C.chest); used.add('chest'); }
  for (const pk of G.pickups) {
    if (pk.kind === 'key') { keyIcon(X(pk.x), Y(pk.z), r, C.key); used.add('key'); }
    else if (pk.kind === 'item') { dot(X(pk.x), Y(pk.z), r * 0.42, C.item); used.add('item'); }
  }
  // foes on revealed ground: the minimap's rule, at full-map scale
  for (const e of G.enemies) {
    if (e.dead || !seen(e.pos.x, e.pos.z)) continue;
    const x = X(e.pos.x), y = Y(e.pos.z);
    if (e.uber || e.keybearer) { crown(x, y, r * 1.05, C.uber); if (e.keybearer) keyIcon(x + r * 1.3, y + r * 0.9, r * 0.7, C.key); used.add('uber'); }
    else if (e.named) { dot(x, y, r * 0.6, C.elite); used.add('elite'); }
    else if (e.guardian) { dot(x, y, r * 0.5, C.guardian); used.add('guardian'); }
    else { dot(x, y, Math.max(2, r * 0.32), C.foe, false); used.add('foe'); }
  }
  if (G.boss && !G.boss.dead && G.boss.pos && seen(G.boss.pos.x, G.boss.pos.z)) { crown(X(G.boss.pos.x), Y(G.boss.pos.z), r * 1.5, C.exitBoss); used.add('bossfoe'); }
  const pet = companionState?.();
  if (pet && pet.state !== 'away' && pet.x != null) { dot(X(pet.x), Y(pet.z), r * 0.5, C.pet); used.add('pet'); }
  hero(X(p.pos.x), Y(p.pos.z), r * 1.1, p.face || 0);

  legend(w, h, used);
}

// the way down lies off screen: a pulsing arrow on the screen rim points at it
function rimArrow(tx, ty, fx, fy, w, h, col, t) {
  const at = rimArrowPos(tx, ty, fx, fy, w, h, 40); if (!at) return;
  const s = 14;
  ctx.save(); ctx.translate(at.x, at.y); ctx.rotate(at.a); ctx.globalAlpha = 0.7 + 0.3 * Math.sin(t * 4);
  ctx.fillStyle = col; ctx.strokeStyle = '#000'; ctx.lineWidth = 2; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(s, 0); ctx.lineTo(-s * 0.8, s * 0.75); ctx.lineTo(-s * 0.35, 0); ctx.lineTo(-s * 0.8, -s * 0.75); ctx.closePath();
  ctx.stroke(); ctx.fill(); ctx.restore();
}
function label(txt, x, y) {
  ctx.font = '600 12px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
  ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(0,0,0,.85)'; ctx.strokeText(txt, x, y); ctx.fillStyle = '#f4e8d0'; ctx.fillText(txt, x, y);
}

const LEGEND = [
  ['exit', 'Way down', (x, y, r) => tri(x, y, r, C.exit, true)],
  ['boss', 'Boss gate', (x, y, r) => tri(x, y, r, C.exitBoss, true)],
  ['up', 'Way up', (x, y, r) => tri(x, y, r, C.up)],
  ['portal', 'Portal', (x, y, r) => dot(x, y, r * 0.8, C.portal)],
  ['chest', 'Chest', (x, y, r) => sq(x, y, r * 0.6, C.chest)],
  ['key', 'Key', (x, y, r) => keyIcon(x, y, r, C.key)],
  ['item', 'Item', (x, y, r) => dot(x, y, r * 0.42, C.item)],
  ['uber', 'Uber Elite', (x, y, r) => crown(x, y, r, C.uber)],
  ['elite', 'Elite', (x, y, r) => dot(x, y, r * 0.6, C.elite)],
  ['guardian', 'Guardian', (x, y, r) => dot(x, y, r * 0.5, C.guardian)],
  ['foe', 'Foe', (x, y, r) => dot(x, y, r * 0.35, C.foe, false)],
  ['bossfoe', 'Boss', (x, y, r) => crown(x, y, r * 1.2, C.exitBoss)],
  ['pet', 'Companion', (x, y, r) => dot(x, y, r * 0.5, C.pet)],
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
