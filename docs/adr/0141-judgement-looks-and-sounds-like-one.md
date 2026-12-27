# ADR 0141: Judgement looks and sounds like one

- Status: accepted (which effects stay is decided by playing)
- Date: 2026-12-28

## Context

Nightmare has a look of its own (ADR 0135), Judgement had none. Chris (2026-12-27) wanted effects in place of
Nightmare's and took all six ideas offered, to throw out later what does not fit; the white heat should stay subtle.
The thought behind them: Nightmare is darkness, Judgement is too much light. Heaven is as evil as hell, and it keeps
the books.

## Decision

`js/judgement.js` holds all of it, with one table (`JUDGEMENT`). Looks and sounds only: no rule of the game changes.

1. **The Eye.** A pool of cold light with iris and pupil, in the shape of an eye, and the beam it comes down in. Every
   22-48 s it searches two to four places near the hero, and finds them three times out of four. In real combat
   (`clash`, ADR 0135) and while the verdict is read it stays on them. It is drawn by multiplying the finished picture,
   not as a lamp: no shadow pass, no shader variants, and it brings out whatever stands in it.
2. **White heat.** In combat the corners glow golden white, rising over 5 s. At most 39 %, and the middle of the picture
   is never touched.
3. **Black, gold and white.** Outside a fight 86 % of the colour turns into a ramp from black over bronze and gold to
   white, by brightness; in a fight 43 %. Clear red and bright strong colours are spared, as on Nightmare.
4. **Ash and feathers** sink down and lie on the floor for a while: one instanced draw, moved in the vertex shader.
5. **Kneeling penitents** (three to six per depth) turn at the waist in plain sight and point at the hero.
6. **The verdict.** Every 95-170 s, never in a fight: choir or trombones, then a voice names a deed (slain, chests,
   things broken, own deaths, foes with names, hours) with the run's true number, and passes a remark. The line also
   stands on the screen, so it works without sound.

**Numbers are spliced.** 198 clips ("one".."ninety-nine", "and one".."and ninety-nine"), hundreds and thousands cover
1 to 9999. They lie with the phrases, choir, trombones and the Eye's sound in one file, `sfx/judgement.mp3`, with an
index at its end, because the artifact holds at most 512 files. Clips are decoded when they are needed.
`tools/voice/judge_pack.py` makes the file from the takes.

**A switch each.** The debug menu and the playtest tools (F7) switch every effect on its own, kept in the browser;
`?judgement=on|off` shows or hides all of it. While it runs, Nightmare's look stays away (`G.judged`).

It rests in town, in the Lab and in the Archon's fight. The statues use dice of their own, so a seed still describes
the same depth. `G.run.chests` and `G.run.broken` are new counters for the verdict.

## Consequences

- Throwing an effect out: remove its row from `JUDGEMENT_FX` and its update call; none depends on another, except that
  the Eye looks at the hero while the verdict is read.
- Three more files in the artifact (501 of 512).
- A run begun before this version counts its chests and broken things from now on.
- Checked by `tools/regress/judgement.mjs`. How the voice and the sounds feel in play is for ears to judge.
