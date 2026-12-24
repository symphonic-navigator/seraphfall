# 0099: What the companion takes to town is sacrificed at once

Date: 2026-12-23. Status: accepted (Chris asked for it). Changes the errand of ADR 0054.

## Context

The companion only carried spare gear to town, where it waited at the Altar of Sacrifice to be offered or taken back.
Chris never did anything with it but sacrifice it, and could not see from the depths how much dust was waiting, so he
could not tell when a trip to town would pay off.

## Decision

- **The errand sacrifices.** The items become magic dust at the altar's price (`dustValue`), so `✦` on the HUD is
  always the full amount the hero can spend.
- **The dust arrives with the button press**, not when the pet gets there or comes back. Nothing is in transit, so no
  save, reload or death can lose items or pay twice. The pet is still gone for `COMPANION.errand.time`.
- **The inventory names the price first:** "Wolf: sacrifice 5 for ✦ 84". The toasts on leaving and coming back name
  the total.
- **What never goes:** upgrades, locked items and gems of any kind (legendaries included), as before. New: gear that
  still holds a gem stays in the bag, because nobody would see that gem vanish. The altar itself takes such gear as
  before.
- **No take back.** The town stash (`player.stash`) and its 🐾 rows at the altar are gone. A save that still has one is
  turned into dust when it is loaded (`restoreRun`), once; gems left in those pieces go to the pouch.
- **The rest stays in town:** fusing, refining and gambling still need the trip, which stays a pacing beat.

## Consequences

- Sacrificing no longer needs a town trip; a wrong press can't be undone, so the lock is what protects a piece.
- `tools/regress/pet-offering.mjs` covers price, exceptions and old saves.
