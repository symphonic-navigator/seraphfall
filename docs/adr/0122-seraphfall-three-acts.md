# 0122: Seraphfall in three acts, and the song follows the fight

Status: accepted (2026-12-25)

## Context

Chris beat Seraphfall, the Archon's second form, in 18 to 30 s with the planned hero of depth 8 and found it too short: "I would
like to hear the song too". `music/bossdark.mp3` is 90 s long: quiet to 0:24, building up to 0:46, then a breath of near
silence (0:46.75) and the drop at 0:50.01 (144 beats a minute, 16 bars, to 1:16.7). Nobody ever got there. The music
also went on where the last try had left it.

## Decision

- Life 0.6 to 1.2 of the first form (twice; 1.5 until the first play test), damage of this form 10 % less (`BOSS.unboundHp`, `unboundDmg`).
- Three acts by its life (`js/seraphfall.js`, `ACTS`), and the song belongs to them, so every hero hears the best part whatever the gear:
  1. **It crawls** (to 70 %): the attacks as before, four cold pools of light.
  2. **It hunts** (to 40 %): the pools die one by one. It strikes out of the dark twice in a row, aims where the hero is
     running, and only its red eyes show where it is.
  3. **It sings**: the breath (3.3 s, black, nothing hurts it), then the drop. Red light pulses with the beat, attacks come as
     verses of 8 beats (feathers, rings, crosses, leaps) that land on the beat, with a ring of tears on every bar. Marks and tears are pale here,
     red ones vanished on the red floor. The song loops its 16 full bars until it falls.
- A blow that would kill it earlier only ends the act: the last act always starts with 40 % of its life.
- `songPart` in `js/audio.js` lets a fight own a section of its track; `songAt` is the clock of the beats. Without sound, and
  in the Lab, the fight counts for itself.

## Numbers

`node tools/curve/seraphfall.mjs`, planned hero, 16 fights. The bot deals more damage than Chris: the old form took it 14 s, Chris about 24.

| | Before (8 fights) | Three acts, average bot | Novice bot |
|---|---|---|---|
| Won | 8 of 8 | 16 of 16 | 15 of 16 |
| Fight | 13.8 s | 38.0 s | 36.1 s |
| Life lost per second | 8.4 % | 5.9 % | 7.6 % |

By act (average bot): 6.2, 6.4 and 5.0 % of life per second, the last with its silence. For Chris that should mean about a
minute. That was wrong: Chris hits it far less than the bot.

First play test (2026-12-25, planned hero, three fights, life still 1.5): one won in 97 s with 3 % of his life left, two lost
(one in act 1, one in act 3 after the whole Archon). He took 4 to 5 % of life per second. He dealt 111 damage a second, against
280 to the first form: it is often far away or in the dark. So the life goes down by a fifth, for about 75 s.

Test: `node tools/regress/seraphfall.mjs` (about 6 minutes).
