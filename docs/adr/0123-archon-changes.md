# ADR 0123: The Archon's two changes are staged, and his fight gets its own effects

Date: 2026-12-25 · Status: accepted

## Context

After the staged opening (ADR 0120) the rest of the fight looked plain beside it. The change into Seraphfall was a pause
of four seconds, the way back was a mask that closed, and the patterns shared the small square sparks and flat rings that
every other foe uses. Chris asked for the whole arc in one build: a quotation on black, a change in and a change back, and
effects worthy of the end boss.

## Decision

**The quotation (js/watchers.js).** The screen goes fully black. A few cold stars, two of them too close together: they
wake over six seconds, are eyes, blink once, open wide and shut with the last heartbeat.

**Two scenes inside the fight (js/archonscenes.js).** They run in mode `play`, not `opening`, because the boss keeps his
own clock. While one runs `heroHeld()` is true: the hero stands, takes no damage and no input, and `sceneView()` moves the
camera with the same five numbers as the opening. `dropScene()` is the only way out and puts back light, colours and HUD.

- *The change* (9.4 s, `CHANGE`): three flames of heaven. The first chars the robe, the second takes the wings, which fall
  burning, the third is the glare behind which the second body, the dark and the hands appear. The song starts there.
- *The way back* (`DEATH`, 14 s, 16 s with the Apotheosis): Seraphfall falls, a quiet flame, the Archon stands there once
  more without his mask, its shards fly home, he says his last words and turns to gold. `ARCHON_FADE` in data.js is the
  moment he dissolves; the win screen follows from `archonWinAt(b)`.
  Changed 2026-12-26: Chris found the way from "Thank you" into the credits hectic. It was 9 s to the dissolve and 1.2 s more
  to the win. Now he looks at us before he speaks, stands there in silence for almost five seconds after it, and the gold
  drifts over the empty place for 6.5 s while the camera slowly leaves. The credits take 4 s to go dark (`LEAD`). The song
  is not touched; the credits still read their time from it.
- Each plays in full once per browser, afterwards one press skips it (his end: one press to the dissolve, the next to the credits). In the Lab and with `?opening=off` both run in the
  old 4.2 seconds without camera or hold, so no measured fight changes.

**One small library of effects (js/archonfx.js).** Shader fire in a few palettes, so that colour says who is speaking:
gold = heaven (judgement, the changes), violet = the choir (form 1), red = Seraphfall, pale fire in its last act, where
red would vanish on the red floor (ADR 0122). Column, floor ring, beam, song cone,
torn tear, feather strike, rupture. The marks on the floor, all hit shapes, times and damage are untouched.

## Consequences

- A dying flame is eaten by its own noise (`e` in the shaders). A plain fade looks like coloured glass.
- Effects share their geometry. Only the material belongs to one effect and is disposed with it (`userData.own`,
  `userData.ownGeo` for the few that bring their own shape), so a long fight leaves nothing on the card (ADR 0112).
- `warmArchonFx` draws each kind once, unseen, as depth 8 loads, so no shader compiles in the middle of a fight.
- `goDark` adds lights and makes three.js compile every material again. It happens behind the third flame's glare.
- The last words stand as text at the bottom. They follow the rule of ADR 0119: only opacity and background position move.
- Test: `tools/regress/archon-changes.mjs`.
