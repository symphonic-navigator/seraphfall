# 0038: Shield Charge as the Blade's centrepiece, buff bars, the Hunter's Fury

- Status: accepted (2026-12-19, Chris, voice call)

## Context

Chris wants the Blade's Shield Charge (Y tapped, ADR 0013/0020) to be the Warrior's centrepiece: it should feel brachial, reward good play by chaining, and pull the Warrior into the pack rather than out of it. He also wanted the perfect-block bonus (Riposte, ADR 0020) to be visible, and the Hunter to get a matching reward for good play: rolling out of a red warning.

## Decision

All tuning in `PLAYER.chargeX` and `PLAYER.fury` (js/data.js); the code is in js/entities.js.

- **Knockback (Titan Quest feel).** Foes the rush meets are flung aside harder (`charge.kb` 11 -> 14). Where the rush ends the shield **slams** the ground: every foe within 2.4 m takes 50 % weapon damage and small foes are **hurled** away (`slam.kb` 22; named elites, keybearers and crowned guardians 9; brutes and the Archon stand firm, as for all knockback). A hurled foe flies on time-based drag (`updateKnock`, frame-rate independent unlike plain knockback). Hitting a **wall** deals 70 % weapon damage and stuns 0.7 s; hitting **another foe** deals 45 % to both and passes 60 % of the speed on, so one foe can bowl over the next.
- **Chaining.** Each kill by the charge (rush, slam or a hurled impact) takes 1.5 s off its 6 s cooldown, each red wind-up it breaks 2 s (`refund`). "Red" means a wind-up with a warning on the ground: a slam circle or a pounce, rush or leap mark (`redWindup`). The cut shows as a small blue "-1.5s" over the hero.
- **Momentum.** Right after the rush the Blade has 2.5 s of +25 % weapon damage and takes 25 % less damage (`after`), so staying in the pack pays.
- **Buff bars.** Timed buffs show as bars under the hero ring that shrink as they run out, no numbers (`updateBuffBars`, `BUFF_LOOK` in js/ui.js; up to two at once): **Riposte** (gold; stays full while the shield is up, then runs its `parryWin` second), **Momentum** (amber), **Fury** (red).
- **The Hunter's Fury.** When a dodge roll carries the Hunter out of a live red warning before it fires, they are furious for 1.2 s: +40 % weapon damage (`checkFury`). Warnings that vanish because the foe died or was interrupted don't count; a ghost's landing mark is flagged `safe` and never counts. `inTelegraph` / `telegraphCovers` / `telegraphsAt` in js/gfx.js test circles, lines and cones.
- **Amendment (2026-12-20, Chris):** rolling out is enough; the roll need not start inside. A warning counts if the hero stood in it (with a hero-radius margin) up to `fury.grace` 0.4 s before the roll, stands in it as the roll starts, or it appears under the hero during the roll; the hero must be clear of it (half-radius margin) by the end of the roll plus `fury.after` 0.2 s, while it is still live (`noteRed`, `checkFury`).
- Combat log events: `refund` (why, foe, cut) and `fury`; hits carry skills `slam` and `impact`.

## Consequences

The Blade gets a reason to charge *into* a pack and keep swinging, and good charges come back fast. It also makes the Blade stronger while the game is already too easy (memory: difficulty goes up separately); the numbers are first guesses for Chris to feel out, all in data.js. The balance sim (tools/balance) doesn't model the slam, hurl, refunds, Momentum or Fury yet; the Balancing Lab plays the real code and does.
