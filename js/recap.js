// Death recap: remembers the last hits the player took (who, with what, how much) and explains the death
// on the "You have fallen" screen. Presentation only: nothing here changes damage or balance.
import { G } from './state.js';

export const RECAP = { keep: 24, window: 6, rows: 6 };

const log = [];
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// A source of harm, as the recap names it: `who` hit you, `what` it used. `kind` adds the base creature
// for named elites (e.g. "Grimtooth" the Skeleton), `tags` lists elite affixes.
export function foeSrc(e, what) {
  if (!e) return { who: 'Unknown', what };
  const src = {
    who: e.name || 'Unknown', what,
    kind: e.named ? e.kind : null,
    tags: e.affixes ? e.affixes.slice() : null,
    boss: !!e.isBoss, elite: !!(e.unique || e.named || e.elite || e.guardian),
  };
  // the enemy itself, for the Balancing Lab's combat log (combatlog.js); hidden so copies of the source don't carry it
  Object.defineProperty(src, 'e', { value: e });
  return src;
}

// melee/ranged attack names per enemy role (the creature names come from the biome skins)
const ATTACK = { swarmer: 'Bite', warrior: 'Strike', caster: 'Bolt', brute: 'Ground slam', shade: 'Shadow bolt' };
export const attackName = (e) => ATTACK[e?.type] || 'Attack';

export function noteHurt(dmg, hpAfter, maxHp, src) {
  log.push({ t: G.time, dmg, hp: Math.max(0, hpAfter), max: maxHp, src: src || { who: 'Unknown', what: 'Hit' } });
  if (log.length > RECAP.keep) log.shift();
}
export function clearRecap() { log.length = 0; }

// The recap of the last death: the killing blow, the hits inside the window before it and who dealt most.
export function deathRecap() {
  if (!log.length) return null;
  const last = log[log.length - 1];
  const hits = log.filter((h) => last.t - h.t <= RECAP.window);
  const total = hits.reduce((s, h) => s + h.dmg, 0);
  const by = new Map();
  for (const h of hits) by.set(h.src.who, (by.get(h.src.who) || 0) + h.dmg);
  const top = [...by.entries()].sort((a, b) => b[1] - a[1])[0];
  const startHp = Math.min(hits[0].max, hits[0].hp + hits[0].dmg);
  const span = Math.max(0.1, last.t - hits[0].t);
  return { killer: last, hits, total, top, startHp, span };
}

const fmtSrc = (s) => {
  const extra = [s.kind, ...(s.tags || []).map((k) => k[0].toUpperCase() + k.slice(1))].filter(Boolean);
  return `<b class="${s.boss ? 'rc-boss' : s.elite ? 'rc-elite' : ''}">${esc(s.who)}</b>${extra.length ? ` <small>(${esc(extra.join(', '))})</small>` : ''}`;
};

export function renderRecap(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const r = deathRecap();
  if (!r) { el.innerHTML = ''; return; }
  const k = r.killer;
  const rows = r.hits.slice(-RECAP.rows).reverse().map((h) => {
    const ago = k.t - h.t;
    const before = Math.min(h.max, h.hp + h.dmg);
    return `<div class="rc-row"><span class="rc-ago">${ago < 0.05 ? 'final' : `-${ago.toFixed(1)}s`}</span>
      <span class="rc-src">${fmtSrc(h.src)} <i>${esc(h.src.what)}</i></span>
      <span class="rc-dmg">-${h.dmg}</span>
      <span class="rc-bar"><span class="rc-lost" style="left:${(h.hp / h.max * 100).toFixed(1)}%;width:${((before - h.hp) / h.max * 100).toFixed(1)}%"></span><span class="rc-left" style="width:${(h.hp / h.max * 100).toFixed(1)}%"></span></span></div>`;
  }).join('');
  const more = r.hits.length > RECAP.rows ? `<div class="rc-more">and ${r.hits.length - RECAP.rows} earlier hits</div>` : '';
  const pct = Math.round(r.total / (k.max || 1) * 100);
  const sum = r.hits.length === 1 ? `One blow, ${pct}% of your life, with ${r.startHp} life left before it.`
    : `${r.total} damage in the last ${r.span.toFixed(1)} s (${pct}% of your life) from ${r.hits.length} hits.${r.top && r.top[0] !== k.src.who ? ` Most of it from <b>${esc(r.top[0])}</b> (${r.top[1]}).` : ''}`;
  el.innerHTML = `<div class="rc-head">Slain by ${fmtSrc(k.src)}, <i>${esc(k.src.what)}</i> for <b class="rc-num">${k.dmg}</b></div>
    <div class="rc-sum">${sum}</div>
    <div class="rc-list">${rows}${more}</div>`;
}

if (typeof window !== 'undefined') window.__recap = { log, deathRecap };
