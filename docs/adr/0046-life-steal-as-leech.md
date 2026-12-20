# ADR 0046: Life steal is leech: credited over time, capped, small instant share

- Status: accepted
- Date: 2026-12-20
- Context: Emerald gems (`GEM_SPEC.emerald`: weapon/quiver `lsteal`, spellbook `slsteal`), Balancing Lab (ADR 0035/0037)

## Context

Chris (2026-12-19/20, voice): life steal is massively overpowered, an "I win" button; with heavy life steal the
game plays nearly AFK. Every hit healed `dealt × rate` at once, with no cap, so one Cleave or Nova into a pack
refilled the hero completely, and burst damage never mattered. He asked to follow Path of Exile, where leech feels
strong without making the player overpowered, and added: a very small share may still heal at once on small
foes, so you see it working, and the HUD should show in light red how far the pending life steal will take your
life, so you watch that bar grow.

## Decision

1. **Leech pool** (`leech()` / `updateLeech()` in `js/entities.js`): each hit adds `dealt × rate` to `p.leech`.
   The pool flows into life at no more than `PLAYER.leech.rate` (6 %) of max life per second. It holds at most
   `pool` (35 %) of max life, and it empties the moment life is full; at full life a hit steals nothing. Leech
   never banks healing for later, and a big burst hits a hero whose pool can't catch up.
2. **Instant share on small foes:** `instant` (20 %) of what a small foe gives heals at once; the rest goes into
   the pool. Tough foes (elites, named, guardians, keybearers: `toughFoe`) give only `elite` (50 %) of the normal
   leech and nothing instant; the Archon gives `boss` (30 %).
3. **Per foe, not per cast:** Arcane Nova and the burst now leech per foe hit (they used to sum the damage of all
   foes first), so the elite/boss shares apply to each target.
4. **HUD:** a light red, softly pulsing ghost behind the life fill (`#hpLeech`) and under the ring's life arc
   (`#ringHpL`) reaches to `hp + pending` (`leechTo()` in `js/ui.js`).
5. **Tuning:** all five numbers live in `PLAYER.leech` (data.js), so every one is a Balancing Lab experiment knob.
   The Lab result gains `leeched` (life that reached the hero through leech); the runner shows it.
6. **Lab material:** example characters "Blade/Hunter/Mystic L3 depth 4 (life steal)" (tier III emeralds) and the
   situation "Depth 6 hell siege" (16 foes, two elites), scenario file `tools/lab/scenarios/leech.json`.

## Measurements (bot, 5 seeds, before → after)

- Life steal heroes vs "Depth 6 hell siege", novice bot (after = first try at a 8 %/s rate): still 5/5 wins for all three (plain heroes without
  emeralds: Blade 2/5, Hunter 3/5, Mystic 5/5), life left at the end Blade 200 → 163, Hunter 161 → 158,
  Mystic 156 → 133. Clearing speed unchanged.
- Tier VI emeralds (Judgement-grade) vs the siege, novice, seed 1: the Blade's lowest life in the fight 87 → 45 of
  230, Hunter 107 → 91 of 190, Mystic unchanged (it barely gets hit). Life healed through leech over the fight:
  Blade 239, Hunter 272, Mystic 146.
- Short fights (horde, gauntlet): no change in outcome; leech now gives 0-35 life there.

## Consequences

- Life steal still keeps a hero going through a long fight, but no longer erases a burst or a pack in one swing;
  dodging and the heal matter again. Elites and the Archon are no longer out-sustained.
- Lab fights are short and the bot heals itself; in the real dungeon the cap bites harder. If it feels too weak or
  too strong, tune `PLAYER.leech.rate` first (Lab knob), then `instant`.
- The Compendium (Gems chapter) renders the rule from `PLAYER.leech`.
