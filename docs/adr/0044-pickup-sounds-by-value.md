# ADR 0044: Pickup sounds for normal and valuable loot

- Status: accepted
- Date: 2026-12-20
- Context: drop grades and their landing sounds (game feel pass, `js/juice.js`), SFX rework (PR #64), equip sounds (PR #90)

## Context

Chris (2026-12-20, voice): picking something up needs its own sound, one for ordinary loot and one for something
valuable. Until now every item pickup played the same tiny `pickup` blip that life and mana orbs and magic dust
use, so taking a piece of gear felt no different from walking over an orb.

## Decision

1. Two new sampled cues (ElevenLabs Sound Effects v3, three takes each, raw takes in the project files under
   `sfx-candidates/pickItem_N.mp3` and `pickValuable_N.mp3`):
   - `pickItem`: a short leather-pouch grab with a light metallic clink (~0.6 s), gain 0.5.
   - `pickValuable`: coins and jewels clinking into the pouch under a bright magical shimmer (~1.3 s), gain 0.85.
2. **"Valuable" reuses the drop grade** that already decides how loudly a drop announces itself when it lands
   (`dropGrade` in `js/juice.js`, stored as `pk.fx.grade`): grade 1 (notable: an upgrade, a top roll or loot from
   deeper than the depth) and grade 2 (glorious: Seraphic/legendary gems, upgrade + top roll) play `pickValuable`;
   grade 0 and quiet drops play `pickItem`. So the sound you hear on pickup always matches the beam and the landing
   sound you saw and heard on the floor, and the rule is not duplicated.
3. Orbs (life, mana) and magic dust keep the old `pickup` blip; the key keeps `key`.
4. Both keys have synth fallbacks in `audio.js` like every other sample.

## Consequences

- One more distinction the player learns for free: a pouch clink means "routine", a shimmer means "look at this".
- If drop grades change, the pickup sound follows automatically.
- Takes 1 and 2 of each sound stay in the project files in case Chris wants to swap.
