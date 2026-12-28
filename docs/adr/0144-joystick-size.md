# 0144: Joystick size on phones and tablets

Date: 2026-12-28. Status: accepted.

## Context

The walking stick of the touch controls (ADR 0136) has one size, 108 pixels across. Thumbs differ, and for some players
that is too small.

## Decision

*Pause → Joystick size* offers Normal, +20 %, +35 % and +50 %. The row exists only on touch devices. Drawing and thumb
travel grow together, so what the player sees is what the thumb feels. While the row is selected, the stick shows beside the
menu in its size. The choice is remembered in this browser (`seraphfall.stick`).

## Consequences

- The pause menu has 14 rows; the row numbers after *Frame rate limit* moved by one (`js/main.js`).
- Test: `tools/regress/touch.mjs`.
