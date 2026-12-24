# ADR 0091: Direct pick of legendary gems

- Status: accepted
- Date: 2026-12-22
- Context: gem pouch pages (ADR 0050), tier strip beside the pyramid (ADR 0089)

## Context

Chris (2026-12-22): on the Legendary page you have to choose the category first although the cursor can walk to the
gems themselves; picking a gem directly should work too. Every field the cursor touched became the selected pair, and
the strip stands to the right of the pyramid. Walking from Ruby-Emerald to the strip crossed three other pairs, so the
strip showed the last one crossed. Only A on the field first led to the gem you wanted.

## Decision

1. **A (or a second click, or a right click) on a pair with one tier sockets that gem right away.** Cancelling or
   socketing brings the cursor back to the pair.
2. **With several tiers** A enters the strip, now on the strongest one (it used to be the weakest). So does walking in.
3. **Walking over an empty pair doesn't change the strip** while it shows a pair with gems, so the gems can be
   reached on foot. A or a click still selects an empty pair (to lock its tiers in advance).
4. **Walking out of the strip** leads back to the pair the gems belong to, not to the nearest field.

## Consequences

- Another *owned* pair on the way still takes over the strip; A on the pair is the way that always works.
- Check: `node tools/regress/gem-pouch.mjs`.
