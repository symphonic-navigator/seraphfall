# ADR 0076: Resonance procs for the Hunter (Pierce, Chain, Detonation)

- Status: accepted
- Date: 2026-12-21
- Context: Resonance (three jewels of the own path), Fury display (ADR 0038), crits (ADR 0060), jewellery sockets

## Context

Chris (2026-12-21, voice): Resonance should stay from depth 1, but today it is on/off and "alternativlos": once
three matching pieces are found, every arrow is a triple shot. He wanted it to scale with the strength of the
items, and each harder difficulty to unlock one more effect that starts around 5 % and grows to 25-33 % by the
end of that difficulty, with a Fury-like display instead of an item toast, effects that put action on screen
and are not overtuned.

The analysis (artifact "Resonance over 24 depths", tools/resonance/sim.py) found:

- Strength (amulet + both rings) is a depth clock: a very good set (p90) is only ~5 % above a typical one (p50),
  because a player keeps the best of 5-12 own-path jewels per depth. Typical strength is 35 / 102 / 182 / 264 at
  the end of depths 1 / 8 / 16 / 24.
- The triple shot gives about +71 % pack damage from depth 2 on, more than all three procs together at depth 24.
- 33 % is overtuned less by damage than by feel: with three effects at 33 %, 70 % of all shots proc something.

Chris approved the recommendation ("wie vorgeschlagen").

## Decision

1. **The always-on triple shot and the two extra Multishot arrows are gone; the triple shot comes back as a proc.**
   With a full set, every normal bow shot has a flat 25 % chance (`PLAYER.resonance.triple.chance`, any difficulty,
   not scaled by strength) to fire two more arrows 0.2 rad to the sides (Chris 2026-12-21, after the first build:
   "a bit of action and something we can show"). It shows like the other procs. The +25 % path damage of a full set
   stays. Blade and Mystic keep their Resonance effects for now.
2. **Three procs, one per difficulty, earlier ones stay:**
   - Normal: **Pierce**, 5 → 25 %: the arrow passes through every foe in its line.
   - Nightmare: **Chain**, 5 → 25 %: on its first hit the arrow arcs on to 2 foes within 5 m at 75 % damage.
   - Judgement: **Detonation**, 5 → 20 %: on its first hit the arrow explodes, +60 % to the target and 60 % to
     foes within 2.5 m. It replaces the Split arrow because it is the only one that helps on one target
     (Uber Elites, the Archon), which matters most on Judgement.
3. **Chance from strength:** linear from `from` at the strength a typical set has at the end of the difficulty's
   first depth to `to` at the strength of a very good set at the end of its last depth (`RES_STRENGTH` =
   [35, 107], [111, 188], [191, 270]), clamped. Only with a full 3/3 set of the path.
4. **Rolls:** every arrow (bow and each Multishot arrow) rolls each unlocked effect on its own when it is fired.
   A chain arc or a blast never procs again (no cascades).
5. **Display like Fury:** on the first proc of a streak the effect's name pops big over the hero; every proc
   refreshes a bar under the hero ring (a third buff slot) that counts repeats ("Chain ×3", 1.4 s). Proc arrows
   leave a trail in the effect's colour; Chain draws a spark arc, Detonation a ring, blast and a small shake.
   Synth sounds `resPierce`, `resChain`, `resDetonate` until sampled takes are picked.
6. **Never hide it:** the inventory shows strength and chances under the Resonance row plus the next unlock
   ("Nightmare: Chain"); the Compendium lists all three with their numbers; the gear simulator counts
   Detonation's average on one target.
7. **Numbers in tables:** `PLAYER.resonance` (data.js, Lab knobs in the Hunter group), `RES_STRENGTH` and the
   logic in `js/resonance.js`, the effects in entities.js (`resChain`, `resDetonate`, `resProc`).

## Consequences

- The Hunter clears packs slower than with the always-on triple shot (Lab bot, Volatile Dead horde vs typical
  gear, 5 seeds: 2.6 s before, 3.8 s with procs only, 3.4 s with the 25 % triple shot back). This is wanted: the
  game was far too easy, and the effect now grows with the run.
- Proc chances follow depth almost exactly; luck in the jewel rolls barely matters. If set quality should matter
  more, the jewel roll range or the anchors are the lever.
- Combat log: `{ k: 'resonance', what }` events and hits with `skill: 'res-chain' | 'res-detonate'`.
