// Foe damage per type and attack on two depths, as whole numbers and as a share of the hero's life (ADR 0093).
// Three blocks of columns: the raw blow before armor, what the hero loses, and the same with Glass Cannon.
// Usage: node tools/curve/blowtable.mjs <depth>:<life>:<armor> <depth>:<life>:<armor>
import { TM, runShip, trialDmgMul } from '../../js/trialmul.js';

const BASE = { swarmer: 7.5, warrior: 14, caster: 12.5, brute: 30, shade: 11 }; // ENEMIES.dmg (data.js)
const mul = (L) => (L === 1 ? 1.375 : 1 + 0.3 * (L + 1)); // enemyDmgMul
const NAME = { swarmer: 'Swarmer (Hellhound, Fallen Cherub)', warrior: 'Warrior (Demon, Corrupted Seraph)', caster: 'Caster (Imp Pyromancer, Heretic Oracle)', brute: 'Brute (Pit Fiend, Defiled Colossus)', shade: 'Shade (Shadow, Void Angel)' };
const ATTACKS = { swarmer: [['Bite / Pounce', 1]], warrior: [['Strike', 1]], caster: [['Bolt', 1], ['Volley (each of 3)', 0.6]],
  brute: [['Slam / Leap', 1]], shade: [['Shadow bolt', 1]] };
const ELITE = { swarmer: [['Opening charge', 1.3]], warrior: [['Opening charge', 1.3]], brute: [['Opening charge', 1.3]], caster: [['Opening salvo', 0.6]], shade: [['Opening salvo', 0.6]] };
const cols = process.argv.slice(2).map((a) => { const [L, hp, armor] = a.split(':').map(Number); return { L, hp, armor }; });

export function blow(type, rank, mighty, what, k, { L, hp, armor }, glass) {
  TM.ship = runShip(0, L);
  const e = { type, named: rank !== 'normal', uber: rank === 'uber', affixes: mighty ? ['mighty'] : [] };
  const raw = BASE[type] * mul(L) * (rank !== 'normal' ? 1.2 : 1) * (rank === 'uber' ? 1.1 : 1) * (mighty ? 1.4 : 1) * k * trialDmgMul(e, what);
  const avg = 13 * mul(L) * trialDmgMul(null);
  const x = raw * (glass ? 1 + 0.5 * (raw > avg ? avg / raw : 1) : 1);
  if (glass === 'raw') return `${Math.round(raw)}`;
  const dmg = Math.max(1, Math.round(x * (1 - armor / (armor + 60))));
  return `${dmg} (${Math.round(100 * dmg / hp)} %)`;
}
const say = (rank, mighty, type, what, k) => console.log(`| ${NAME[type]}${mighty ? ' (mighty)' : ''} | ${what} | ${['raw', 0, 1].flatMap((g) => cols.map((c) => blow(type, rank, mighty, what, k, c, g))).join(' | ')} |`);
for (const rank of ['normal', 'named', 'uber']) {
  console.log(`\n${rank}\n| Foe | Attack | ${[' raw', '', ' Glass Cannon'].flatMap((g) => cols.map((c) => `D${c.L}${g}`)).join(' | ')} |\n|${'---|'.repeat(2 + cols.length * 3)}`);
  for (const type of Object.keys(BASE)) for (const m of rank === 'normal' ? [false] : [false, true]) {
    const list = [...ATTACKS[type], ...(rank === 'normal' ? [] : ELITE[type]), ...(rank === 'uber' ? [['Follow-up', 0.8], ...(type === 'caster' || type === 'shade' ? [['Bolt stream', 0.7]] : [])] : [])];
    for (const [what, k] of list) say(rank, m, type, what, k);
    if (rank !== 'normal') say(rank, m, type, 'Searing aura', 0.3);
  }
}
