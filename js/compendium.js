// The Compendium: every rule of the game in short entries, reachable from the pause menu (and the title screen).
// Entries are built from the tuning tables (data.js, elites.js, modifiers.js, branches.js, ...) each time the
// book opens, so the numbers stay current when the tuning changes. Only the prose around them is written here.
// Navigation: up/down picks a chapter, LB/RB (Q/E, PgUp/PgDn) or the right stick scroll the page, B/Esc closes.
import { G } from './state.js';
import { In } from './input.js';
import { glyph, show, RING } from './ui.js';
import { sfx } from './audio.js';
import { DEV } from './dev.js';
import { LAVA } from './lava.js';
import { STRIDE, SCALING,
  SHRINES, PATHS, HEROES, PLAYER, TRAP, LEVEL_CHOICES, LEVELUP, XP_TABLE, MAX_CHAR_LEVEL, THOROUGH, archonTune, GEMS, GEM_TIERS, GEM_NUMERALS,
  LEGENDARY, WEAPONS, SLOT_KINDS, TOWN, DIFFICULTIES, LUCK, BIOMES, SKINS, SKIN_TUNE, ENEMIES, THREAT_SHIFT, MAX_LEVEL, dropTierFor,
  dustValue, RUN, GEM_SPEC, JEWEL,
} from './data.js';
import { MODIFIERS, modName } from './modifiers.js';
import { MIMIC } from './mimic.js';
import { AFFIXES, ELITES, eliteLegendaryChance } from './elites.js';
import { UNIQUE, UNIQUES, UNIQUE_DEPTHS, bossOf, uniqueDrawOn, uniqueDepths } from './uniques.js';
import { oldOnes } from './entities.js';
import { BRANCHES } from './branches.js';
import { BREAK } from './breakables.js';
import { MASSACRE, streakDust } from './massacre.js';
import { LOCK } from './lock.js';
import { PRESSURE, PATIENCE, ESCAPE } from './pressure.js';
import { PETS, COMPANION } from './companion.js';
import { RES_PROCS, RES_NAMES, RES_STRENGTH, resLine } from './resonance.js';

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pct = (v) => `${v < 0.01 ? Math.round(v * 1000) / 10 : Math.round(v * 100)}%`;
const sec = (v) => `${Math.round(v * 100) / 100} s`;
const r1 = (v) => Math.round(v * 10) / 10;
const g = glyph;
const KIND_NAME = { sword: 'sword', axe: 'axe', wand: 'wand', bow: 'bow', crossbow: 'crossbow', tome: 'spellbook', quiver: 'quiver', shield: 'shield' };
const kinds = (list) => list.map((k) => KIND_NAME[k] || k).join(' or ');
const run = () => (G.player && G.mode !== 'title' && G.mode !== 'settings' ? G.player : null);
const youTag = (on, label = 'you') => (on ? ` <span class="cx-you">${label}</span>` : '');
const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
const table = (rows) => `<table class="cx-t">${rows.join('')}</table>`;

// ---------------------------------------------------------------- chapters
// Each chapter: id, title, html() -> string. Built fresh on every open.
const CHAPTERS = [
  { id: 'controls', title: 'Controls', html() {
    const p = run();
    const ms = PLAYER.multishot, cl = PLAYER.cleave, ch = PLAYER.charge, bl = PLAYER.block;
    const cols = ['sword', 'bow', 'magic'];
    const head = `<tr><th></th>${cols.map((c) => `<th class="cx-p" style="color:${PATHS[c].css}">${PATHS[c].name}${youTag(p?.path === c)}</th>`).join('')}</tr>`;
    const line = (gl, a, b, c) => `<tr><th>${g(gl)}</th><td>${a}</td><td>${b}</td><td>${c}</td></tr>`;
    return `<p>The same buttons do different things on each path.</p>
      <table class="cx-t cx-ctl">${head}
      ${line('attack', 'Sword or axe: a 3-hit combo, hold to keep swinging', 'Shoot (hold to keep firing)', 'Wand bolts (hold)')}
      ${line('bow', `Cleave: ${pct(cl.dmg)} damage in a wide arc, ${cl.cost} mana, ${sec(cl.cd)} cooldown`, `Multishot: ${ms.arrows} arrows at ${pct(ms.dmg)} damage${ms.cost ? `, ${ms.cost} mana` : ''}, ${sec(ms.cd)} cooldown`, `Arcane Nova: ${PLAYER.novaCost} mana, ${sec(PLAYER.novaCd)} cooldown`)}
      ${line('spell', `Hold: block. Tap (let go within ${sec(bl.tap)}): Shield Charge, ${ch.cost} mana, ${sec(ch.cd)} cooldown`, `Snare trap: ${TRAP.cost} mana, ${sec(TRAP.cd)} cooldown`, `Mythic Burst: ${PLAYER.spellCost} mana, fast recast`)}
      ${line('heal', `Heal, ${PLAYER.healCd.sword} s cooldown`, `Heal, ${PLAYER.healCd.bow} s cooldown`, `Heal, ${PLAYER.healCd.magic} s cooldown`)}
      </table>
      ${table([
        row(g('dodge'), `Dodge roll: invulnerable for ${sec(PLAYER.iframes)}, ${sec(PLAYER.dodgeCd)} cooldown (the Hunter rolls farther, see Paths).`),
        row(g('lock'), `Target lock (hold): face the enemy you hit last (else the nearest one in front, up to ${LOCK.range} m), move freely, every attack goes to it. Flick the right stick (keyboard only: an arrow key) to switch target. Breaks beyond ${LOCK.keep} m. With a mouse: hold the middle button or F to pin the foe under the cursor.`),
        row(g('interact'), 'Talk to the townsfolk, use the altars and the fountain.'),
        row(g('map'), 'Full-screen map of the depth; the game keeps running. A fight hides it and it comes back once the fight is over; press again to see it during the fight.'),
        row(g('portal'), `Town portal: stand still for ${TOWN.portalChannel} s. Not while an alerted enemy is within ${TOWN.portalAlertRange} m; a hit cancels it.`),
        row('Swift stride', `As long as the town portal would open and no foe is in sight, you walk ${pct(STRIDE.boost)} faster, with a faint trail behind you, in town too. Danger, an attack or the threshold of a new room brings your normal pace back at once. Push the stick only a little to walk slowly.`),
        row('Speed limit', `Nobody walks faster than ${STRIDE.cap} m/s, whatever adds up. A hero without bonuses walks ${r1(PLAYER.speed * SCALING.move)} m/s, ${r1(PLAYER.speed * SCALING.move * (1 + STRIDE.boost))} in swift stride. The limit is reached in swift stride with ${pct(STRIDE.cap / (PLAYER.speed * SCALING.move * (1 + STRIDE.boost)) - 1)} move speed from topazes, or ${pct(STRIDE.cap / (PLAYER.speed * SCALING.move * (1 + STRIDE.boost) * 1.2) - 1)} under the omen Quicksilver.${p?.stats ? ` <b>You:</b> ${r1(Math.min(STRIDE.cap, p.stats.speed))} m/s, ${r1(Math.min(STRIDE.cap, p.stats.speed * (1 + STRIDE.boost)))} in swift stride${p.stats.speed * (1 + STRIDE.boost) > STRIDE.cap ? ' (at the limit)' : ''}.` : ''}`),
        row(g('inv'), 'Inventory: gear, gems, jewelry, sockets.'),
        row(g('pause'), 'Pause menu, settings and this Compendium.'),
      ])}
      <p><b>The hero ring</b> around your hero: <b style="color:var(--hp)">life</b> on the right and <b style="color:var(--mp)">mana</b> on the left (both fill from the bottom up), <b style="color:#ffd860">experience</b> below and the <b>bag</b> above (${PLAYER.bagSize} places for gear; gems go to the pouch, which has no limit). Loot close to you glides to you on its own, unless the bag is full. The bag arc turns <b style="color:#ffd24a">yellow</b> at ${RING.bagWarn} items and <b style="color:#ff3b30">red</b> when the bag is full; below ${pct(RING.lowHp)} life the life arc pulses red, below ${pct(RING.edgeHp)} the edges of the screen pulse red too. Short buffs (Riposte, Momentum, Fury) show as bars under the ring that shrink as they run out. Exact numbers stay in the top-left corner.</p>
      <p class="cx-note">Without the lock, attacks go where the right stick points, else a light aim assist picks the nearest enemy in the direction you move. On the pad, RT (PlayStation: R2) fires the same skill as X (□). A PlayStation pad (DualSense, DualShock) is recognised by itself and shows its own symbols: ✕ ○ □ △, L1 / R1, L2.</p>
      <p><b>Keyboard and mouse</b> follow Diablo. Three presets, switched in the pause menu (Controls) or with F9:</p>
      ${table([
        row('WASD + mouse', 'WASD moves, the hero aims at the cursor. Left click: primary attack, right click: the X skill (the Hunter’s Multishot repeats while you hold it), 1: the Y skill, Q: heal, Space: dodge (toward the cursor when you stand), T: town portal, F (or the middle button): target lock. J / K / L work too and aim by themselves, handy on a trackpad.'),
        row('Click to move', 'Like Diablo: left click on the floor walks there, hold to follow the cursor; left click on a foe attacks it (the Blade walks into reach first); Shift + left click attacks in place; a click on a townsperson walks over and talks. WASD moves too.'),
        row('Keyboard only', 'No mouse: WASD moves, the arrow keys aim, J / K / L are the three skills, F holds the target lock.'),
      ])}
      <p class="cx-note">In every preset: Tab or M map, I or C inventory, U quick upgrade, F talk, Esc pause. Attacks go to the foe under the cursor (white ring). In the inventory a right click equips, X or Delete drops. , and . change music volume, Ctrl + M mutes all sound (also the speaker button on the title screen)${DEV ? ', F3 shows the frame rate' : ''}.</p>`;
  } },

  { id: 'paths', title: 'Paths & heroes', html() {
    const p = run();
    const ms = PLAYER.multishot, h = PLAYER.hunter, cl = PLAYER.cleave, ch = PLAYER.charge, bl = PLAYER.block, cx = PLAYER.chargeX, fu = PLAYER.fury;
    const extra = {
      sword: `<li>Main hand: ${kinds(SLOT_KINDS.main.sword)}. Off hand: ${kinds(SLOT_KINDS.off.sword)}, passive: adds armor and has two sockets whose gems work like gems in body armor.</li>
        <li>Cleave on ${g('bow')}: one heavy sweep at ${pct(cl.dmg)} weapon damage that hits every foe in a ${Math.round(cl.arc * 180 / Math.PI)}° arc up to ${cl.range} m away and throws them back. ${cl.cost} mana, ${sec(cl.cd)} cooldown.</li>
        <li>Block: press and hold ${g('spell')} and the shield comes up at once. It stops ${pct(bl.reduce)} of every hit from the front (${Math.round(bl.arc * 2 * 180 / Math.PI)}° around where you face) for ${bl.mana} mana a hit; out of mana, the guard breaks for ${sec(bl.breakT)}. Behind the shield you move at ${pct(bl.move)} speed and turn slowly. Attacking lowers it; it comes back up while you hold.</li>
        <li>Perfect block: a hit in the first ${sec(bl.perfect)} after you raise the shield is stopped completely, and your next blow that lands (combo, Cleave or Charge) deals ${pct(bl.parryMul - 1)} more damage, as long as it lands within ${sec(bl.parryWin)} after the shield comes down. A gold <b>Riposte</b> bar under the hero ring shows the window.</li>
        <li>Even lowered, the shield stops ${pct(bl.ranged)} of ranged damage (shots, beams, the Archon's Hymn) from the front.</li>
        <li>Shield Charge: tap ${g('spell')} (let go within ${sec(bl.tap)}) to rush ${ch.dist} m shield-first. Every foe in the way takes ${pct(ch.dmg)} weapon damage, is flung aside and stunned for ${sec(ch.stun)} (named elites, Uber Elites and crowned guardians ${sec(ch.eliteStun)}; the Archon is never stunned). A stun during a wind-up interrupts the attack: the red warning vanishes and the foe waits half its cooldown after the stun. Any hit that lands during a red wind-up also breaks it, by chance: ${pct(PLAYER.interrupt.chance)} (${pct(PLAYER.interrupt.tough)} against named elites, Uber Elites and crowned guardians; never the Archon). You can't be hurt during the rush; a wall stops it. ${ch.cost} mana, ${sec(ch.cd)} cooldown.</li>
        <li>Slam: where the rush ends, every foe within ${cx.slam.r} m takes ${pct(cx.slam.dmg)} weapon damage and small foes are hurled away (brutes and the Archon stand firm). A hurled foe that hits a wall takes ${pct(cx.hurl.wall)} weapon damage and is stunned for ${sec(cx.hurl.stun)}; one that hits another foe deals ${pct(cx.hurl.foe)} to both and knocks it on.</li>
        <li>Chain: every kill by the charge (rush, slam or impact) takes ${sec(cx.refund.kill)} off its cooldown, every red wind-up it breaks ${sec(cx.refund.interrupt)}.</li>
        <li>Momentum: for ${sec(cx.after.t)} after the rush you deal ${pct(cx.after.dmg)} more weapon damage and take ${pct(cx.after.guard)} less damage (an amber bar under the hero ring).</li>
        <li>No bow and no Mythic Burst.</li>`,
      bow: `<li>Main hand: ${kinds(SLOT_KINDS.main.bow)}. Off hand: ${kinds(SLOT_KINDS.off.bow)}, passive: +% bow damage and two sockets whose gems work like gems in the bow.</li>
        <li>Multishot on ${g('bow')}: a fan of ${ms.arrows} arrows at ${pct(ms.dmg)} damage each${ms.cost ? `, costs ${ms.cost} mana` : ''}, ${sec(ms.cd)} cooldown. Each arrow rolls the Resonance procs, but its hits bring no mana.</li>
        <li>Mana on hit pays once per normal shot, however many foes the arrow goes through.</li>
        <li>Snare trap on ${g('spell')}: ${TRAP.cost} mana, ${sec(TRAP.cd)} cooldown. Arms after ${sec(TRAP.arm)}, holds a foe for ${sec(TRAP.hold)}. Named elites, Uber Elites and crowned guardians break free after ${sec(TRAP.eliteHold)}, but while the jaws hold them they are exposed: every hit deals ${Math.round(TRAP.eliteBonus * 100)} % more damage (green numbers, a pulsing halo in the jaws). Ordinary foes get no bonus; the Archon is immune. When it bites, it drags every ordinary small foe within ${TRAP.pull.radius} m into its jaws and holds them ${sec(TRAP.pull.time + TRAP.pull.hold)} in all: a knot for Multishot (elites, big foes and the Archon are not pulled). Emergency switch: set it while a foe within ${TRAP.snapReach} m winds up a red attack (or tells a pounce, rush or leap) and the trap is flung under that foe and bites at once, breaking the attack; a tough foe caught like this is held, and exposed, for ${sec(TRAP.breakHold)}. At most ${TRAP.max} traps at once: setting another removes the oldest. Unsprung traps vanish after ${TRAP.life} s.</li>
        <li>Dodge roll covers ${pct(h.dodge)} of the normal distance, but the base cooldown is ${pct(h.dodgeCd - 1)} longer. No Mythic Burst.</li>
        <li>Fury: roll out of a red warning before it strikes (you can start the roll at its edge, or a moment after stepping out of it), and you are furious for ${sec(fu.t)}: ${pct(fu.dmg)} more weapon damage (a red bar under the hero ring).</li>`,
      magic: `<li>Main hand: ${kinds(SLOT_KINDS.main.magic)} (bolts, sets your spell power). Off hand: ${kinds(SLOT_KINDS.off.magic)}, passive, with two sockets for spell gems.</li>
        <li>Arcane Nova on ${g('bow')}: a ring of force around you (${PLAYER.novaCost} mana). Mythic Burst on ${g('spell')} recasts quickly.</li>
        <li>Heals 30% more than the other paths, and heals most often.</li>`,
    };
    const heroes = (k) => Object.values(HEROES).filter((x) => x.path === k).map((x) => x.name.replace(/^The /, '')).join(' and ');
    return `<p>Three paths, two heroes each. The hero is look and feel only; the path sets the rules.</p>` +
      Object.entries(PATHS).map(([k, P]) => `<div class="cx-card"><h4 style="color:${P.css}">${P.title}${youTag(p?.path === k)} <small>${heroes(k)}</small></h4>
        <ul>${P.perks.map((x) => `<li>${esc(x)}</li>`).join('')}${extra[k]}
        <li>Heal: ${PLAYER.healCost} mana, restores ${pct(PLAYER.healFrac)} of max life, ${PLAYER.healCd[k]} s cooldown.</li>
        <li>Level-up choices: ${LEVEL_CHOICES[k].map((c) => `<b>${c.name}</b> (${c.text})`).join(', ')}.</li></ul></div>`).join('');
  } },

  { id: 'companions', title: 'Companions', html() {
    const p = run();
    const pet = (k) => `<li><b style="color:${PATHS[k].css}">${PATHS[k].name}</b>: the ${PETS[k].name.toLowerCase()}${youTag(p?.path === k, 'yours')}</li>`;
    return `<p>Every hero has an animal companion that follows them everywhere, the town included.</p>
      <ul>${Object.keys(PETS).map(pet).join('')}</ul>
      <ul><li>Your companion fetches <b>gems</b>: a gem on the floor within ${COMPANION.fetchRange} m of you is picked up and goes straight into your pouch, as if you had walked over it. Gear stays where it fell, so the bag never fills behind your back.</li>
      <li>Gems you drop yourself are left alone. A gem it can't reach (behind a wall, across lava) is left too; the owl flies, so it reaches more.</li>
      <li>It never fights, and nothing attacks it. When foes are within ${COMPANION.shy.range} m of you it keeps behind you, away from them, and turns see-through, so you never take it for a foe. It fetches again once the fight is over.</li>
      <li>It has a nose for secrets: in a room with a crumbling wall it runs to the wall and gives tongue (the wolf barks, the puma chirps, the owl hoots). Walk up to the wall and it caves in, opening the hidden chamber.</li>
      <li>If it falls far behind, it finds its way back to your side.</li>
      <li>Stand still for a moment and it settles beside you.</li>
      <li><b>Errand:</b> in the inventory, ${g('givePet')} sends your companion to town with everything in your bag that is not an upgrade, not locked and not a gem (gear that still holds a gem stays too). It is <b>sacrificed</b> there for the same dust you would get by hand, and the dust is yours at once: the ✦ on the screen tells you when a trip to town pays off. The inventory closes (unless upgrades are still waiting) and it is gone for ${COMPANION.errand.time} s. What it takes is gone for good, so lock what you want to keep. Spending the dust (fusing, refining, gambling) still takes you to town. Go there while it is away and it is back at your side.</li></ul>`;
  } },

  { id: 'levels', title: 'Levels & thoroughness', html() {
    const p = run();
    const rows = XP_TABLE.slice(1).map((xp, i) => row(`Level ${i + 2}`, `${xp.toLocaleString('en')} XP${i + 2 === MAX_CHAR_LEVEL ? ' (needs thoroughness)' : ''}`));
    return `<p>Every hero starts at level 1 and can reach level ${MAX_CHAR_LEVEL}. The levels stretch over three runs with the same hero: levels 2 to 5 on Normal, 6 and 7 on Nightmare, ${MAX_CHAR_LEVEL} on Judgement. Each level-up pauses the game for one choice once the fight is over (no alerted foe within ${LEVELUP.range} m and no hit taken for ${LEVELUP.calm} s): more life, more path damage, or your path's capacity (Blade: armor, Hunter: Fleetfoot, Mystic: mana). See Paths for the exact numbers.</p>
      ${table(rows)}
      <p>Kills on deeper depths are worth more XP. Uber Elites give ${ELITES.uber.xpMul}x, named elites ${ELITES.xpMul}x, crowned guardians 2x.</p>
      <h4>Thoroughness</h4>
      <p>Level ${MAX_CHAR_LEVEL} only opens while <b>every named elite of the run</b> has been slain (the elite counter on the HUD); until then XP stops just short of it.
      A thorough hero faces a stronger Archon (+${pct(THOROUGH.bossHp - 1)} life, +${pct(THOROUGH.bossDmg - 1)} damage), who leaves an extra relic as good as depth ${THOROUGH.relicDepth} of the next difficulty tier. If you can go on to a harder difficulty, whatever lies in the sanctum comes to you by itself; if your bag is too full for it, your companion first takes to the altar what the errand would take.</p>
      ${uniqueDepths().length ? '<p>Some of what the Archon knows it tells only to a hero who left <b>no named elite and no old one</b> standing on the way down (see The dungeon).</p>' : ''}
      ${p ? `<p class="cx-now">This run: elites slain ${G.run?.elites || 0} of ${G.run?.eliteTotal || 0}${oldOnes().met ? `, old ones ${oldOnes().slain} of ${oldOnes().met}` : ''} so far.</p>` : ''}`;
  } },

  { id: 'resonance', title: 'Resonance', html() {
    const p = run(), s = p?.stats;
    return `<p>Rings and amulets belong to a school: <b>the Blade</b>, <b>the Hunt</b> or <b>Arcana</b>. Jewelry of your own path works at full strength; jewelry of another path only at half.</p>
      <p>Wear <b>three pieces of your own path</b> (two rings and the amulet) and you are <b>resonant</b>: +25% path damage and a path effect:</p>
      ${table(Object.entries(PATHS).map(([k, P]) => row(`<span style="color:${P.css}">${P.name}</span>${youTag(p?.path === k)}`, esc(P.perks.find((x) => x.startsWith('Resonance'))?.replace(/^Resonance:\s*/, '') || ''))))}
      <p>For the Hunter, Resonance <b>procs</b>: every normal shot has a ${pct(PLAYER.resonance.triple.chance)} chance to be a <b>triple shot</b>, on every difficulty. On top, every arrow, the Multishot fan included, rolls each unlocked effect on its own. Each difficulty unlocks one more, and earlier ones stay. The chance grows with your set's <b>strength</b>, the power of the amulet and both rings added up.</p>
      ${table(RES_PROCS.map((k, i) => { const R = PLAYER.resonance[k]; return row(`${esc(RES_NAMES[k])} <small>(${esc(DIFFICULTIES[i]?.name || '')})</small>`,
        `${pct(R.from)} at strength ${RES_STRENGTH[i][0]} up to ${pct(R.to)} at ${RES_STRENGTH[i][1]}. ${k === 'pierce' ? 'The arrow passes through every foe in its line.' : k === 'chain' ? `On its first hit the arrow arcs on to ${R.jumps} foes within ${R.range} m at ${pct(R.dmg)} damage.` : `On its first hit the arrow explodes: ${pct(R.bonus)} more to the target, ${pct(R.splash)} to foes within ${R.radius} m.`}`); }))}
      <p>A proc shows its name over the hero and as a bar under the hero ring; repeats count up (Chain ×3). Arcs and blasts never proc themselves.</p>
      <p><b>Jewellery sockets.</b> Every ring and amulet has one gem socket. It stays greyed and locked until you are resonant; lose Resonance and its gem stays where it is but falls silent. <b>The amulet says how much, the rings say how often</b> (the two rings add up). Jewellery gems work in full against normal foes and at ${Math.round(JEWEL.eliteShare * 100)}% against named elites, Uber Elites, guardians and bosses. Per gem tier:</p>
      ${table(Object.entries(GEMS).map(([c, g]) => row(`<span style="color:${g.css}">${g.name}</span>`, `Amulet: ${esc(g.am(1))} · Ring: ${esc(g.rg(1))}`)))}
      ${s ? `<p class="cx-now">You: Resonance ${s.resonance}/3${s.resonant ? ' — active, jewellery sockets open' : ' — jewellery sockets locked'}${s.resonant && p.path === 'bow' ? `. Strength ${s.resStrength}: ${esc(resLine(s, p.path))}` : ''}.</p>` : ''}`;
  } },

  { id: 'gear', title: 'Gear & sockets', html() {
    const w = WEAPONS;
    return `<p>Slots: main hand, off hand, armor, two rings and an amulet. Items roll damage (or power, armor) from their item level; deeper depths and harder tiers drop higher levels. Items of level 9 and up (Nightmare) need character level 3, those of level 17 and up (Judgement) level 5; the best find per slot stays locked in your bag until you have the level. Names show the material: Iron, Infernal, Seraphic.</p>
      ${table([
        row('Sword / axe', `The axe hits ~30% harder per blow (alpha strike), the sword keeps ~7% more damage per second.`),
        row('Bow / crossbow', 'The same trade for the Hunter: the crossbow is the axe.'),
        row('Sockets', `Weapons ${w.sword.sockets}, armor 3, spellbook and quiver ${w.tome.sockets}. Rings and the amulet 1 each, open at Resonance 3/3.`),
        row('Spellbook, quiver, shield', 'Passive off-hand items: no attack of their own. The spellbook and quiver add power to your spells or bow, the shield adds armor; gems in a shield work like gems in body armor.'),
        row('Off-path loot', 'Items of other paths still drop; sacrifice them at the altar for dust.'),
      ])}
      <p>The inventory filter greys out what you cannot use. Only the best gear upgrade per slot type is marked; every gem counts as an upgrade until all your sockets hold stronger gems. Gem effects your path never uses don't count (see Gems).</p>
      <p><b>Gem pouch:</b> gems don't take bag places. The Gems tab is a fixed grid with no limit and two pages, flipped with ${g('pageL')}${g('pageR')}: <b>Gems</b> (a row per colour) and <b>Legendary</b> (a pyramid of all ten pairings, owned or not; the strip beside it shows the tiers of the pair you pick; ${g('confirm')} on a pair sockets its gem at once, or enters the strip when you own several tiers). Gems show tiers I–VI, legendaries III–VI; tiers this difficulty can't give you yet are greyed. A golden frame marks three or more that Mother Wenna can fuse right now.</p>
      <p><b>Locking:</b> ${g('lockItem')} locks or unlocks a bag item (🔒). Locked items are never sacrificed, not even by "mark everything", and can't be dropped; locked gems can still be socketed, fused and refined. In the gem pouch a lock belongs to the cell: lock an empty cell and every such gem you find arrives locked; lock a colour's name to lock that colour at every tier.</p>
      <p><b>Throwaway (🗑):</b> as soon as you lock anything on the Gems page, every unlocked normal gem becomes throwaway. Throwaway gems never count as upgrades, and the Altar of Sacrifice marks them for you: whatever you offer, they go along (unmark one there to keep it this time). No lock on the Gems page, no throwaway: then "mark everything" takes gear only, and a gem goes only if you mark it yourself. Legendary gems are never throwaway, whatever you lock.</p>
      <p><b>Throw away all gems:</b> once every open socket holds a gem of tier VI or a legendary, the field beside the colours on the Gems page opens. Switched on, every normal gem is throwaway without any lock, also the ones you find later; locked gems and legendaries stay. If new gear brings a socket that could use a gem, it waits until that socket is done too.</p>`;
  } },

  { id: 'gems', title: 'Gems', html() {
    const tiers = GEM_TIERS.map((n, i) => row(`${GEM_NUMERALS[i]} ${n}`, i < 3 ? `drops from ${['the forest and the cellars', 'the cellars and hell', 'heaven'][i]} on` : ['Corvin\'s gamble, refining a legendary gem, and deep drops on harder tiers', 'Nightmare and Judgement only: rare drops from depth 1 on (likelier the deeper you go), or refining a legendary gem from Nightmare depth 3', 'Judgement only: rare drops from depth 1 on, or refining a legendary gem from Judgement depth 3'][i - 3]));
    const fx = Object.values(GEMS).map((x) => `<tr><th style="color:${x.css}">${x.name}</th><td>${x.w(1)}</td><td>${x.a(1)}</td><td>${x.s(1)}</td><td>${x.b(1)}</td></tr>`).join('');
    return `<p>Gems go into sockets. The same gem does something different in a weapon, in armor and in a spellbook. Effects scale with the tier (I-IV, shown on the gem): a tier II gem has twice the effect of tier I.</p>
      ${table(tiers)}
      <p>Effects at tier I:</p>
      <table class="cx-t cx-gems"><tr><th></th><th>Weapon / quiver</th><th>Armor</th><th>Shield</th><th>Spellbook</th></tr>${fx}</table>
      <p>In a weapon, <b style="color:${GEMS.ruby.css}">Ruby</b> raises every hit, against every foe. The armor effects of <b style="color:${GEMS.topaz.css}">Topaz</b> add up over all your sockets (armor and shield) instead of multiplying: three tier III topazes roll about ${Math.round(GEM_SPEC.topaz.a.rollRec * 9)} % more often and run ${Math.round(GEM_SPEC.topaz.a.move * 9)} % faster.</p>
      <h4>Critical hits</h4>
      <p>Every hit and spell you land has a ${pct(PLAYER.crit.chance)} chance (a natural 20) to be a <b>critical hit</b> for ${PLAYER.crit.mul} x damage: a big golden number that shoots up and bursts. <b style="color:${GEMS.amethyst.css}">Amethyst</b> is the crit gem, for every path: in body armor it raises the chance (+${GEM_SPEC.amethyst.a.critChance} points per tier), on the weapon side (weapon, quiver, shield, spellbook) the multiplier (+${GEM_SPEC.amethyst.w.critDmg} % per tier). One kind alone does little; both together make a build. Your chance and multiplier are on the inventory's stat panel.</p>
      <h4>Life steal</h4>
      <p><b style="color:${GEMS.emerald.css}">Emerald</b> life steal works like leech: a hit steals its share of the damage, but most of it does not heal at once. It flows into your life at up to ${pct(PLAYER.leech.rate)} of your max life per second; the health bar and the life arc show in light red where your life is heading. Small foes give ${pct(PLAYER.leech.instant)} of it right away. Elites, named foes, guardians and Uber Elites give only ${pct(PLAYER.leech.elite)} of the usual amount, the Archon ${pct(PLAYER.leech.boss)}. At most ${pct(PLAYER.leech.pool)} of your max life can be waiting, and once your life is full, whatever was still waiting is gone: life steal keeps you going through a fight, but a big hit still hurts.</p>
      <h4>Seraphic and legendary gems</h4>
      <p><b>Seraphic</b> (IV) gems come from Corvin Saltgrave's gamble once you reach heaven. On Nightmare and Judgement they also drop deep in the dungeon and <b>awaken</b>: they count as ${DIFFICULTIES.slice(1).map((d) => `tier ${4 + d.awaken} on ${d.name}`).join(', ')}.</p>
      <p><b>Legendary</b> gems (from Corvin's gamble, and now and then from a slain named elite: ${pct(eliteLegendaryChance({}))}, Uber Elites ${pct(eliteLegendaryChance({ uber: true }))}) hold two colours, each at ${pct(LEGENDARY.split)} of a normal gem of that tier: stronger than one gem, weaker than two.${uniqueDrawOn() ? ` Most of them lie with the old ones, the optional bosses of depths ${UNIQUE_DEPTHS.join(', ')}: on every difficulty one or two of the four carry one, and the others drop a normal gem of the best tier. Fell all four, and the last has a ${pct(UNIQUE.legendary.last)} chance of one more, or ${pct(UNIQUE.legendary.lastLean)} if luck has been lean and you have found no more than ${UNIQUE.legendary.lean} on that difficulty (Corvin's don't count).` : ''} They come at a tier set by your depth and grow by <b>refining</b> them for dust with Mother Wenna, up to Seraphic (see Town). They give ${LEGENDARY.dust}x dust when sacrificed.</p>
      <h4>Stacks and fusion</h4>
      <p>Identical gems (same colour or colours, same tier) <b>stack</b> in one bag place; the count shows on the gem. Socketing takes one, sacrificing gives dust for the whole stack. <b>Mother Wenna</b> (Fuse tab) lets ${TOWN.fuseCount} identical gems <b>fuse</b> into one of the next tier for a fixed price: ${TOWN.fuse.slice(1).map((c, i) => `${GEM_NUMERALS[i]}→${GEM_NUMERALS[i + 1]} ${c} dust`).join(', ')}. Fusion is certain, so the step into the top tier costs more than the Grand offering's gamble; on Normal it reaches no higher than Corvin's gifts (one tier above the best gem of your deepest depth); on ${DIFFICULTIES.filter((d) => d.fuseTo).map((d) => `${d.name} up to ${GEM_TIERS[d.fuseTo - 1]}`).join(', on ')} at any depth. Legendary gems fuse too and keep both colours.</p>
      <h4>What your path can use</h4>
      <p>One effect does nothing for a path: the Mystic's wand bolts ignore weapon damage (<b style="color:${GEMS.ruby.css}">Ruby</b> in the wand). Every other gem works for every path: <b style="color:${GEMS.sapphire.css}">Sapphire</b> pays for the skills and the heal of the Blade and the Hunter too. A gem without use never counts as an upgrade, a socket holding it counts as empty, and the comparison greys the stat out.</p>
      <h4>Comparing gems</h4>
      <p>Select a gem in the bag to see, for every socket you have, exactly what would change if it went there: gains in green, losses in red (a legendary gem lists both colours; a gem it would replace counts as lost). Sockets with the same outcome share a row, and the socket with the biggest gain in usable gem power is starred. While choosing a socket, the panel lists the changes for that socket line by line, plus the gem power before and after.</p>`;
  } },

  { id: 'loot', title: 'Loot & upgrade arrows', html() {
    return `<p>Enemies drop life and mana orbs and sometimes items; chests open on touch; named elites drop 1-2 items rolled one depth deeper.</p>
      ${table([
        row('<span class="cx-up">▼</span> Green arrow', 'Hops above a drop that would be an upgrade for you right now. Re-checked live, so it disappears once you wear something better.'),
        row('Upgrade all', `${g('upgradeAll')} in the inventory puts on every item upgrade at once: the best piece per slot and the two best rings. Gems you socket yourself. Locked items stay as they are and don't count. While there is an item upgrade, the Upgrades tab glows and a gold +N sits next to the bag arc around your hero; gem upgrades light the Gems tab and show as a violet ◆+N beside it. The inventory closes by itself once nothing is left to do.`),
        row('Quick upgrade', `${g('quickUpgrade')} outside the inventory does the same without opening it. Whatever your gear gained (or lost) rises over your hero and bursts: right away after a quick upgrade, and when you close the inventory after changing your gear there.`),
        row('Ground labels', `Items within ${LUCK.labelRange} m show their name and a green/red difference to your gear (at most ${LUCK.labelMax} at once), with the item's icon beside them.`),
        row('Bad-luck protection', `If no real upgrade for your path (gear, not gems, at least ${pct(LUCK.minGain)} better) has dropped for ${LUCK.softAfter} s, the odds rise; after ${LUCK.hardAfter} s the next item drop is guaranteed to be one. Only time in the dungeon counts.`),
        row('Crates, barrels and vases', `Break in one hit; ${pct(BREAK.dustChance)} hold a pinch of magic dust. Amphorae and urns stand in the cellars and in hell.`),
        row('Kill streaks', `Each kill within ${sec(MASSACRE.window)} of the last keeps a streak going; the count shows at the top from ${MASSACRE.show} kills. A streak of ${MASSACRE.tiers.map((t) => `${t.n}+ is a <b>${t.name}</b>`).join(', ')}. When it ends (or you leave the depth) it pays ${MASSACRE.perKill} magic dust per kill and depth${MASSACRE.tiers.slice(1).map((t) => `, ×${t.bonus} from ${t.n}`).join('')}: ${MASSACRE.min} kills on depth 3 give ${streakDust(MASSACRE.min, 3)} dust. Not in town; foes the Archon calls don't count.`),
      ])}`;
  } },

  { id: 'omens', title: 'Omens', html() {
    const now = G.mods || [];
    const kindName = { curse: 'Curse', mixed: 'Mixed', boon: 'Blessing' };
    const rows = Object.entries(MODIFIERS).map(([k, m]) => `<tr class="${now.includes(k) && run() ? 'cx-on' : ''}"><th>${m.icon} ${esc(m.name)}${now.includes(k) && run() ? youTag(true, 'now') : ''}</th><td><i>${kindName[m.kind]}</i>${m.biome ? ` · only in ${m.biome}` : m.minL > 1 ? ` · from depth ${m.minL}` : ''}<br>${esc(m.desc)}</td></tr>`);
    return `<p>Every depth rolls its omens: one curse on depth 1, one or two on depths 2-4, two from depth 5 on, often with a blessing on top. They are shown when you arrive. No omens in town. On the Archon's depth they all end the moment his fight begins.</p>
      <p>The forest, the cellars and hell are always dark: your own light shows the way. Heaven shines, until Lights Out takes that light too.</p>
      ${table(rows)}`;
  } },

  { id: 'elites', title: 'Elites & affixes', html() {
    return `<p>Named elites guard every side chamber; a few more roam the main halls (two on the deepest depths). They have ${ELITES.hpMul}x life, +${pct(ELITES.dmgMul - 1)} damage, a name plate and one to three affixes (more the deeper you go). They drop 1-2 items rolled one depth deeper and count toward thoroughness.</p>
      <p>A named elite acts the moment it notices you (within ${ELITES.opener.range} m and in sight): a caster marks a red cone and ${sec(ELITES.opener.tell)} later fires a salvo of ${ELITES.opener.shots} bolts down it, any other elite marks a red lane and charges down it for ${pct(ELITES.opener.chargeDmg)} of its hit. The warning is your window: roll out of the red (Hunter Fury counts it), set a trap under it or stun it to cancel the opener.</p>
      ${table(Object.values(AFFIXES).map((a) => row(`<span style="color:#${a.color.toString(16).padStart(6, '0')}">${a.label}</span>`, esc(a.desc || ''))))}`;
  } },

  { id: 'dungeon', title: 'The dungeon', html() {
    const B = BRANCHES;
    return `<p>${MAX_LEVEL} depths: ${BIOMES.forest.title} (1-2), ${BIOMES.cellar.title} (3-4), ${BIOMES.hell.title} (5-6), ${BIOMES.heaven.title} (7-8, the Archon waits at the bottom). The second depth of every biome is a transition into the next: the Root Hollows beneath the forest break into the old masonry of the cellars, depth 4 already smoulders with hellfire, depth 6 glows with heaven's light. There, some foes already come from the biome ahead.</p>
      ${table([
        row('Uber Elites', `Every depth has two Uber Elites in gold, almost mini-bosses: named elites with ${ELITES.uber.extraAffixes} affix more than the other elites of the depth, ${ELITES.uber.hpMul}x their life, ${ELITES.uber.dmgMul}x their damage and ${ELITES.uber.bonusItems} extra item on top of the elite loot, and a ${pct(eliteLegendaryChance({ uber: true }))} chance of a legendary gem (named elites ${pct(eliteLegendaryChance({}))}). One carries the key to the sealed gate: slay it, take the key, open the gate. Until then nothing passes the bars, neither your shots, spells and traps nor a foe's blows. The other wears a crown and guards the stairs hall with the crowned guardians: the way on opens only once it falls. Both have to fall anyway, so they stay out of the elite counter and the thoroughness gate.`),
        row('The Archon’s gate', 'The point of no return. Standing before it with the key keeps your run there: fall in the Archon’s fight and you rise right before the gate, with full life and mana and everything you had when you last stood there. Not in a Hardcore run.'),
        row('Exit room', 'The stairs down only work once the crowned guardians of the exit room are dead. Until then an iron grate lies over the stairwell.'),
        row('Stairs up', 'From depth 2 on, the stairs you came down by stand in the start room. Walk up them to return to the depth above: it is as you left it, and you arrive at its stairs down.'),
        row('Forgotten depths', 'Go two depths further down and a depth is forgotten: walk back up and it has been rebuilt, with fresh foes and the usual amount of loot, but none of its best (no items above the depth\'s own level, no top rolls, no top-tier gems).'),
        ...(uniqueDepths().length ? [row('The old ones', `On depth ${uniqueDepths().join(', ')} something old waits in a large side chamber half way down: ${uniqueDepths().map((d) => `${UNIQUES[bossOf(d)].name} (${d})`).join(', ')}. They wait on every difficulty, are optional and stronger than any Uber Elite, but the Archon remembers which of them still breathe. Each has a weakness; the line under its life bar tells you what to do. Leave its chamber and it gives up, but slowly heals; leave the depth and it is back at full strength. It pays with items rolled one depth deeper and a chance of a legendary gem.`)] : []),
        row('Side chambers', 'Optional rooms off the main path, each guarded by a named elite.'),
        row('Secret rooms', `Hidden behind cracked, crumbling walls. Pass within ${B.crackNear} m of one and it caves in by itself. From further away it breaks after ${B.crackHp} hits: a sword or arrow hit counts 1, a combo finisher or Cleave 2, a Mythic Burst ${B.crackHp}. Each secret room holds ${B.secretDust[0]}-${B.secretDust[1]} magic dust.`),
        row('Chests', 'Every cleared hall (except the exit) leaves a chest.'),
        row('Mimics', `From depth ${MIMIC.minLevel} on, about one chest in ${Math.round(1 / MIMIC.chance)} is a monster. Watch it for a moment: now and then the lid of a mimic lifts a crack and something glows inside. Walk up to it and it wakes with a bite. Shoot or strike it first and it is the one caught out, stunned for ${MIMIC.caught} s. It is about as strong as a named elite, bites, leaps, spits cursed coins and drags you in with its tongue (roll to tear free; a tongue that misses leaves it open). It drops what the chest would have held and stays out of the elite counter.`),
        row('Omen fountains', `${SHRINES.boosts[0]}-${SHRINES.boosts[1]} per depth, a slim pillar with an orb glowing in the colour of its omen. Walk into one and its positive omen holds for you for ${SHRINES.omen.t} s: ${Object.keys(SHRINES.omen.pool).map((k) => MODIFIERS[k].name).join(', ')} (see Omens). Each fountain of a depth gives a different one, never one the depth already has, and works once: save it for a hard fight. Its omen shows at the top with a bar that shrinks and blinks in its last ${SHRINES.omen.blink} s. It rests while you are in town.`),
        row('Healing springs', `${SHRINES.springs[0]}-${SHRINES.springs[1]} per depth, a small basin of glowing water. Walk into one while hurt and it restores your life and mana, once. At full strength it keeps its water for later. Fountains and springs stand far apart and show on both maps (diamonds) until they are spent.`),
        row('Lava', `Many halls of hell hold lava: pools, rivers, and lava pouring over a wall. Nobody can walk through it, but shots fly over it, and you can dodge roll across it when the roll ends on solid ground. Knock a foe into it (at ${LAVA.hurlSpeed} m/s or more: Shield Charge and its slam, Cleave, Nova, a Mythic Burst) and it burns at once. Its loot stays on the bank. The Archon never burns.`),
        row('Threat', `Foes fight as if the depth were ${THREAT_SHIFT} deeper than it looks (depth 1 a little less, to ease a fresh hero in): more life and damage, tougher mixes, packs that hunt you. Loot, gems and XP follow the real depth.`),
      ])}
      <h4>Foes per biome</h4>
      <table class="cx-t"><tr><th></th><th>Forest</th><th>Cellars</th><th>Hell</th><th>Heaven</th></tr>${Object.keys(ENEMIES).map((t) => `<tr><th>${{ swarmer: 'Swarmer', warrior: 'Warrior', caster: 'Caster', brute: 'Brute', shade: 'Shade' }[t]}</th>${['forest', 'cellar', 'hell', 'heaven'].map((b) => `<td>${SKINS[b][t][0]}</td>`).join('')}</tr>`).join('')}</table>
      ${Object.entries(SKIN_TUNE).flatMap(([b, m]) => Object.entries(m).map(([t, v]) => `<p class="cx-note">The ${SKINS[b][t][0]} is lighter than other ${t}s: ${pct(v.hp ?? 1)} of the life and ${pct(v.dmg ?? 1)} of the damage.</p>`)).join('')}
      <h4>No safe distance</h4>
      <p>A foe that chases you for ${PATIENCE} s without reaching you closes the gap. A red ring marks where a pounce or leap lands: roll out of it.</p>
      ${table([
        row('Swarmers: Pounce', `From ${PRESSURE.pounce.min}-${PRESSURE.pounce.max} m: crouch ${sec(PRESSURE.pounce.tell)}, leap, bite on landing (${pct(PRESSURE.pounce.dmg)} of a hit).`),
        row('Warriors: Rush', `From threat ${PRESSURE.rush.minThreat}: a war cry, then a sprint at ${PRESSURE.rush.speed}x speed until they reach you.`),
        row('Brutes: Leaping Slam', `From threat ${PRESSURE.leap.minThreat}: ${sec(PRESSURE.leap.tell)} wind-up, then they come down as their slam where you stood.`),
        row('Casters: Escape', `Aim at a caster, lock onto it or hit it for about ${sec(ESCAPE.notice)} and it flickers, then glides ${ESCAPE.min}-${ESCAPE.max} m away from you (never behind a wall). It can do that again after ${ESCAPE.cd[0]}-${ESCAPE.cd[1]} s.`),
        row('Casters: Volley', `From threat ${PRESSURE.volley.minThreat}: every second spell is a fan of ${PRESSURE.volley.shots} bolts (${pct(PRESSURE.volley.dmg)} each).`),
      ])}
      <p class="cx-note">Shades resist physical damage (${pct(ENEMIES.shade.resPhys)}) and take more mythic damage: use spells.</p>`;
  } },

  { id: 'town', title: 'Town', html() {
    const st = TOWN.stakes.map((s) => row(s.name, `${s.cost} dust${s.costPerfect ? ` (${s.costPerfect} once ${GEM_TIERS[2]} gems drop)` : ''} · best tier ${pct(s.topChance)}${s.capChance ? ` · one tier higher ${pct(s.capChance)}` : ''} · legendary ${pct(s.legendary)}`));
    return `<p>Open a town portal with ${g('portal')} (stand still ${TOWN.portalChannel} s, not while hunted). You return to the same spot; the depth stays as you left it.</p>
      ${table([
        row('Fountain of Renewal', 'Refills life and mana, once per depth.'),
        row('Father Aldric', `Folk priest at the Altar of Sacrifice. <b>Sacrifice</b>: items into magic dust, higher item levels give more, gems by tier (${TOWN.dust.gem.slice(1).join(' / ')} dust).`),
        row('Mother Wenna', `Wise woman, two tabs (${g('tabL')}${g('tabR')}). <b>Fuse</b>: ${TOWN.fuseCount} identical gems into one of the next tier (${TOWN.fuse.slice(1).join(' / ')} dust), up to Corvin's cap on Normal, ${DIFFICULTIES.filter((d) => d.fuseTo).map((d) => `${GEM_TIERS[d.fuseTo - 1]} on ${d.name}`).join(', ')}. <b>Refine legendary</b>: a legendary gem one tier up, even in its socket. Fuse and refine show the cost and what changes in every socket.`),
        row('Corvin Saltgrave', 'Pirate gambler with his parrot Ha\'penny. Turns dust into a random gem. Tiers depend on the deepest depth you reached: mostly the best tier the dungeon drops there, sometimes one lower, rarely one higher (Seraphic once you reach heaven).'),
      ])}
      <h4>Stakes</h4>${table(st)}
      <h4>Refining legendary gems</h4>
      <p>Corvin's gamble and the named elites grant legendary gems at ${GEM_TIERS[LEGENDARY.min - 1]} or better, never lower; on ${DIFFICULTIES.filter((d) => d.legendaryMin > 1).map((d) => `${d.name} at least ${GEM_TIERS[d.legendaryMin - 1]}`).join(', on ')}. Refining with Mother Wenna is the only way up from there, an investment you save for. Seraphic is the top on Normal; ${GEM_TIERS[4]} unlocks from depth 3 of Nightmare, ${GEM_TIERS[5]} from depth 3 of Judgement.</p>
      ${table(GEM_TIERS.slice(1).map((n, i) => row(`${GEM_TIERS[i]} → ${n}`, `${LEGENDARY.refine[i + 1]} dust`)).concat([row(`Chipped → Seraphic`, `${LEGENDARY.refine.slice(0, 4).reduce((a, b) => a + b, 0)} dust in all`)]))}`;
  } },

  { id: 'tiers', title: 'Difficulty tiers', html() {
    return `<p>Every hero starts on ${DIFFICULTIES[0].name}. The harder tiers can't be picked: slay the Archon and ascend with the same hero, gear, levels and dust included, and start again at depth 1. A hero who has won waits in the save slot until you do.</p>
      ${table(DIFFICULTIES.map((d, i) => row(`<span style="color:${d.css}">${d.name}</span>${run() && i > RUN.tier ? ` <small>(slay the Archon on ${DIFFICULTIES[i - 1].name})</small>` : ''}${run() && RUN.tier === i ? youTag(true, 'now') : ''}`,
        `${esc(d.blurb)}<br><small>Foes ${d.hp}x life, ${d.dmg}x damage, ${d.speed}x speed, ${d.count}x numbers · Archon ${+(d.bossHp * archonTune(i, 'hp') / archonTune(0, 'hp')).toFixed(1)}x life${d.il ? ` · items +${Math.round(d.il * MAX_LEVEL)} levels` : ''}${d.seraphic ? ` · Seraphic drops ${pct(d.seraphic)}` : ''}</small>`)))}
      <p>A thorough win on ${DIFFICULTIES[DIFFICULTIES.length - 1].name} ends in the Apotheosis.</p>`;
  } },
];

// ---------------------------------------------------------------- open / close / input
const state = { i: 0, back: 'pause' };

function renderList() {
  $('cxList').innerHTML = CHAPTERS.map((c, i) => `<div class="opt${i === state.i ? ' sel' : ''}" data-i="${i}">${c.title}</div>`).join('');
}
function renderPage() {
  const c = CHAPTERS[state.i];
  let html;
  try { html = c.html(); } catch (e) { console.error(e); html = '<p>This entry could not be written.</p>'; }
  $('cxPage').innerHTML = `<h3>${c.title}</h3>${html}`;
  $('cxPage').scrollTop = 0;
}

// `back`: the mode to return to on close
export function openCompendium(back = 'pause') { // 'pause' or 'settings'
  state.back = back;
  G.mode = 'codex';
  renderList(); renderPage();
  $('cxHint').innerHTML = `${g('nav')} chapter · ${g('tabL')} ${g('tabR')} or right stick scroll · ${g('back')} back`;
  show('compendium');
  sfx('menu');
}
function close() {
  show('compendium', false);
  G.mode = state.back;
  show('pause'); // the same menu, in a run or from the title
  sfx('menu');
}
function pick(i) {
  if (i === state.i) return;
  state.i = (i + CHAPTERS.length) % CHAPTERS.length;
  renderList(); renderPage(); sfx('menu');
}

export function handleCompendiumInput(dt) {
  if (In.pressed.back || In.pressed.pause) { close(); return; }
  if (In.nav.up) pick(state.i - 1);
  if (In.nav.down) pick(state.i + 1);
  const pg = $('cxPage');
  if (In.pressed.tabL) pg.scrollBy({ top: -pg.clientHeight * 0.8, behavior: 'smooth' });
  if (In.pressed.tabR) pg.scrollBy({ top: pg.clientHeight * 0.8, behavior: 'smooth' });
  if (In.lastDevice === 'pad' && Math.abs(In.aim.y) > 0.25) pg.scrollTop += In.aim.y * 900 * dt;
}

export function initCompendium() {
  $('cxList').addEventListener('click', (ev) => { const o = ev.target.closest('.opt'); if (o && G.mode === 'codex') pick(+o.dataset.i); });
  $('cxClose').addEventListener('click', () => { if (G.mode === 'codex') close(); });
}

// for tests: every chapter renders without throwing
export const _chapters = () => CHAPTERS.map((c) => ({ id: c.id, html: c.html() }));
