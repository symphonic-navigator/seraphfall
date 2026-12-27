# 0137: A frame rate limit

Date: 2026-12-27. Status: accepted (Chris asked for it after the first test on a phone).

## Context

On a Galaxy S25 Ultra the game runs at 94 to 120 frames per second. That is more than the game needs, and it costs battery
and heat. ADR 0136 spoke of 60 fps on touch devices, but that was only the target the adaptive resolution aims for:
nothing held the frame rate down.

## Decision

*Pause → Frame rate limit*: **30**, **60** or **Unlimited**, remembered in this browser (`seraphfall.frameLimit`). Phones and
tablets start at 60, computers at Unlimited. Unlimited means the refresh rate of the screen, which a web page cannot exceed.

`frameDue(now)` in `js/resscale.js` leaves out calls of `requestAnimationFrame` until the next frame is due, before anything
else in the loop runs, so a frame left out costs nothing. It allows a tenth of a frame of slack and counts on from frames
that came on time, or a 60.2 Hz screen would drop a frame every few seconds.

The adaptive resolution knows the limit: at 30 fps it does not mistake the longer frames for a slow GPU.

## Consequences

- A limit that does not divide the refresh rate (60 on a 90 Hz screen) holds on average; the frames are then unevenly spaced.
- Code that needs a call per screen refresh must not live in `loop()`.
- The pause menu has 13 rows now; the row numbers sit beside `PAUSE_ROWS` in `js/main.js`.
