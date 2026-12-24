# 0065: Named elites and Uber Elites can drop legendary gems

- Status: accepted (2026-12-20, Chris decided the numbers); lower chances once the Unique bosses are in the run, see
  [ADR 0090](0090-legendaries-from-unique-bosses.md)

## Context

Legendary gems (two colours in one stone, ADR 0021/0050) came only from Corvin's gamble, so the only way to
one was to grind dust in town. Killing the hardest foes of a depth never paid out the rarest loot. Chris wanted
a small legendary drop chance in the dungeon; the first suggestion was too low for him.

## Decision

On death, a named elite drops a legendary gem on top of its normal loot with a chance of

| Knob | Value | Who |
|---|---:|---|
| `ELITES.legendary` | 0.02 | named elites (side chambers, roaming), ~50 a run |
| `ELITES.uber.legendary` | 0.09 | Uber Elites (keybearer + crowned stairs guardian), 16 a run |

That is about 50 × 2 % + 16 × 9 % ≈ 2.4 legendaries per difficulty tier on average, besides the gamble: rare,
but most runs see one or more. (Chris first set named elites to 3 % and lowered it to 2 % the same evening.)

- The tier follows the gamble's rule (`legendaryTierFor`): Perfect on Normal and Nightmare, Seraphic on
  Judgement. The colour pair is random (`makeLegendaryGem`), as with Corvin.
- No legendary on a depth that was reset (`LOOT_CAP.il`, ADR 0012): farming forgotten depths pays less.
- No roll in Balancing Lab fights (`G.lab`), so seeded Lab results stay the same. Depth Trials roll normally.
- The drop is a glorious drop (pillar of light, `dropGrade`), plus a gold "Legendary!" toast and the victory
  chime; the fight recorder logs it as an event.
- Both chances live in `ELITES`, so they are Lab tuning knobs (group Elites) and experiments can scale them.

## Consequences

Legendaries are no longer a town-only reward, and Uber Elites feel more like mini-bosses. If they turn out too
common or too rare, only the two knobs change. Corvin's legendary odds stay as they are for now.
