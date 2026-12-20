# ADR 0048: Fight recorder: real fights saved where Claude can read them

- Status: accepted
- Date: 2026-12-20
- Asked for by: Chris (voice call, while balancing the Ranger)

## Context

The Balancing Lab (ADR 0035) logs exact, seeded fights, but those are set up by hand or played by the bot. Chris
wants to play normally and then say "I just had a fight, look at #527" — so Claude, in a later session, can see
what really happened: hits, casts, damage taken, from whom, how fast the room went down and how hard he had to
work for it. The game runs as a claude.ai artifact; Claude cannot see the browser, but it can read the artifact's
database (`db_query` / `db_get` / `db_list`).

## Decision

- `js/fightrec.js` reuses the Lab's combat log hooks (`combatlog.js`). While recording, `CL.on` stays true during
  normal play and the recorder drains `CL.events` every frame. The Lab still owns the log while a Lab fight runs.
- **On by default in dev mode** (ADR 0041), off for players. `Shift+F6` (was a bare `F6`, which sat next to the trials' F7 and got hit by mistake) or the debug menu row switches it; the choice is
  kept in localStorage (`seraphfall.fightrec`).
- A **fight** starts with the first hit, hurt, avoided hit or enemy attack, and ends after 6 s without any of
  them, on death, or when the depth changes. Fights with fewer than 3 hits/hurts are dropped. Casts from the
  3 s before the fight are kept (marked `pre`), every second a `tick` stores life, mana, distance to the
  nearest foe and the life of foes within 16 units.
- Every saved fight gets a **running number** (`no`) and its start time. The HUD shows
  `● REC · Last combat #527 · 14:32:10` and a toast names the number, so Chris can point at one. The counter
  lives in localStorage and continues after the highest number in the database, so another browser doesn't
  start at 1 again.
- Saved to the artifact database, collection **`fightlogs`**, document id `<no padded to 4>-<UTC start>`, e.g.
  `0527-20261220T143210`. A fight larger than ~200 KB is split into parts (`…-p2`, `fight`, `part`; the first
  part has `parts`). The rule `{path: "fightlogs", read: "admin", write: "admin"}` keeps the logs to Chris
  (owner) and editors: the artifact is public, other visitors neither see nor write them.
- Fallbacks: the last 12 fights in localStorage (`seraphfall.fightlogs`), the debug row *Download the last
  recorded fight* (.json), and `window.__rec` (`last()`, `list()`, `download()`, `status()`, `end()`).
- Document shape: `format`, `version`, `no`, `id`, `at`, `ended`, `depth`, `biome`, `tier`, `omens`,
  `experiment`, `god`, `path`, `hero`, `lvl`, `result` (outcome, time, kills, dealt, taken, healed, dps, dtps,
  avoided/blocked/parried, kpm, actions/apm, `casts`, `skills`, `hurtBy`, `byFoe`), `heroSheet` (the Lab's
  hero sheet with gear), `foes`, `events` (the Lab's combat log events, `t` in seconds from the fight's start).

## How Claude reads a fight

Artifact slug `3658e926-427d-4fcf-aedb-6b14e6d99c9b`:

- latest fights: `db_query(slug, collection: "fightlogs", orderBy: "-no", limit: 5)`
- fight #527: `db_query(slug, collection: "fightlogs", where: {no: 527})` (returns every part)
- by id: `db_get(slug, path: "fightlogs/0527-20261220T143210")`

## Consequences

- The artifact now declares the `db` capability (runtime contract 0.2.111).
- A recording costs one array push per combat event and a database write per fight.
- The database holds 25,000 documents / 100 MB; at a few KB to 200 KB per fight that is thousands of fights.
  Old ones can be deleted with `db_write` when it gets full.
- Regression: `node tools/regress/fight-recorder.mjs` (fake database, two numbered fights, HUD, F6).
