# ADR 0136: Touch controls for phones and tablets

- Status: accepted, waiting for a play test on a real phone
- Date: 2026-12-26

## Context

People open a shared link on their phone first, and there the game could only be looked at. Chris (2026-12-26) wants to
play it on his phone: a phone's GPU is not slower than the integrated one the game is tuned on, its screen shows fewer
pixels, and if it is too slow after all, the graphics go down. The controls have to keep the gamepad's semantics (one
hand walks, the other aims and acts), and the game is played sideways.

## Decision

1. **Touch speaks gamepad.** `js/touch.js` turns fingers into the left stick, the aim and the button names, `poll()` in
   `js/input.js` merges them like a pad. No rule of the game knows about touch.
   - Left 42 % of the screen: a walking stick appears under the thumb and follows it.
   - The shoot button and the rest of the right side: hold to attack with the aim assist, slide to aim.
   - The skill bar's own slots, with their cooldowns, become round buttons around the right thumb. Sliding off a fighting
     skill aims it, a held Multishot repeats, the lock is switched by a tap.
2. **One layout, scaled as one piece.** The menus are made for a stage about 1280 x 720 large. On a phone the body gets a
   stage 560 units high and a CSS `transform` scales it to the glass, so every menu, the HUD and everything placed by
   script stays consistent without a second layout. Only what a thumb has to hit is sized in real pixels
   (`calc(N px * var(--k))`). The 16:9 playfield stays (ADR 0080): on a long phone the thumbs rest in the margins.
3. **Hints are buttons.** Where the menus name a key, touch shows a drawn sign, and tapping it or its words does it.
4. **Sideways.** Upright, the game pauses and asks to turn the phone. Some apps are locked upright, so a second button
   turns the whole game by 90 degrees instead. Full screen, where the browser allows it, holds the landscape.
5. **Leaner by default.** Device pixel ratio at most 1.5, adaptive resolution down to 50 % aiming at 60 fps (a target, not a limit: ADR 0137), smaller
   shadow maps, model textures at 512 pixels at most (a quarter of the graphics memory).
6. **A phone in the pocket is quiet.** Leaving the page pauses the game and stops the music. iPhones ignore the volume of
   audio elements, so there the songs run through Web Audio gains, or fades and mute would do nothing.

A connected gamepad still works: the phone then shows the pad's skill bar. `?touch` and `?touch=off` force it either way.

## Consequences

- Use `winW()` / `winH()` (`js/view.js`) instead of `innerWidth` / `innerHeight`, and `rightHalf()` for the two sides of a
  slider row, or the turned picture breaks.
- A new skill slot needs an entry in `BTN` (`js/touch.js`) and a place in the touch styles; a new glyph name needs a sign
  in `GLYPHS.touch` (`js/ui.js`); a new screen with "back" belongs into `BACK`.
- First real phone (Chris' Galaxy S25 Ultra, 2026-12-27): never below 94 fps in fights, 120 without foes. *Menu → Frame rate
  display* shows it.
