# ADR 0102: Swift stride, faster walking out of danger

- Status: accepted
- Date: 2026-12-24

## Context

Chris, while playing: walking around when nothing happens is sometimes tedious. His idea: when the hero is not in danger
(the town portal could be opened), raise the speed by 50 % and show it, like the teleporting enemies but subtler.

## Decision

1. **The feet, not the clock.** Only the hero's walking speed goes up (`STRIDE.boost`). A faster game clock would also
   burn the 60 s fountain omens, regeneration and cooldowns. The pet's speed follows the hero's.
2. **Danger is the portal's rule plus a quiet moment.** `G.inCombat` (an alerted foe within 16 m, the Archon fight, a hit
   in the last 1.5 s). In town the portal can't be opened, but it is safe, so the stride holds there.
3. **It never carries the hero into a pack.** It also ends for sleeping foes in plain view within 13 m, and 4 m before a
   room never entered, since foes wake on the threshold. That holds for empty rooms too, so slowing down reveals nothing.
4. **Eased, with a quiet time.** 0.7 s up, 0.18 s down. After danger, 1.2 s of calm must pass before the pace rises
   again, so a foe at the edge of the range can't make it flicker. Attacks and spells hold it down for 0.35 s.
5. **The look** reuses the pooled afterimages of the ghost glide (ADR 0026) in pale blue at about half the opacity.
6. **The Balancing Lab ignores it**, so its fights stay comparable.
7. **The run log records it** (ADR 0101): `stride.from` (when the leg first knew it), `t` (seconds at full stride) and
   `saved` (seconds of walking saved). Legs without the field were played without it.

## Amendment, 2026-12-24: 75 % and a speed limit

Chris liked it and asked for 75 %, plus an absolute limit at what three topazes could reach in theory that day.

- Without bonuses a hero walks 5.94 m/s. Move speed comes from topazes in body armor, 3.5 % per tier of power. The most is
  three Empyrean ones, awakened on Judgement: power 8, +28 % each, +84 %. With the 50 % stride of that day this is
  5.94 x 1.84 x 1.5 = 16.4 m/s, now `STRIDE.cap`, a plain number.
- `walkSpeed()` applies it to everything that adds up: gems, Quicksilver, the after-kill dash, the stride. Attacking,
  blocking and slows then reduce the result. Rolls and the Shield Charge are bursts, not walking, and are not limited.
- With the 75 % stride (10.4 m/s without gems) the limit is reached at 58 % move speed from topazes, so not on Normal
  (three Seraphic topazes: 42 %, 14.8 m/s), or at 31 % under Quicksilver. Outside the stride it is out of reach.
- The Compendium states the limit, where it starts to matter and the hero's own speed.

## Consequences

- Minutes per depth before and after 2026-12-24 compare only after adding `stride.saved`.
- New states that hold the hero back (a root, a slow) belong in the `busy` argument of `updateStride` (`js/entities.js`).
