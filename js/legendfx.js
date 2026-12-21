// A legendary gem picked up sweeps across the screen (Chris, 2026-12-21, ADR 0068): it flies in from the right,
// holds in the middle, flies out to the left. Any pickup counts (floor, chest, the companion fetching it); the
// small "Picked up" toast stays as well. Several in a row queue up instead of stacking.
import { GEMS } from './data.js';
import { sfx } from './audio.js';

const DUR = 3600, queue = [];
let busy = false;
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export function legendaryFly(gem) {
  if (!gem?.gem2) return;
  queue.push(gem);
  if (!busy) next();
}
function next() {
  const gem = queue.shift();
  if (!gem) { busy = false; return; }
  busy = true;
  let box = document.getElementById('legFly');
  if (!box) { box = document.createElement('div'); box.id = 'legFly'; document.body.appendChild(box); }
  const c = GEMS[gem.gem]?.css ?? '#ffd86a', c2 = GEMS[gem.gem2]?.css ?? '#ffd86a';
  box.innerHTML = `<div class="lf" style="--c:${c};--c2:${c2}"><b>LEGENDARY</b><span>${esc(gem.name)}</span></div>`;
  sfx('victory');
  setTimeout(() => { box.innerHTML = ''; next(); }, DUR + 100);
}
