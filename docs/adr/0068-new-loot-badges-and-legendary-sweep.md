# 0068: "+N since you last looked" on the inventory tabs, Gems "n/legendary", legendary sweep on pickup

Date: 2026-12-21. Status: accepted (Chris asked for it on a voice call).

## Context

Chris found a Ruby-Amethyst legendary on depth 1 and only noticed it by chance, hours later in town. The tabs
showed how many items they hold, but not what was new, and nothing on screen said "legendary" when it was picked
up. His rule for the whole game applies: never withhold information from the player.

## Decision

- **Badges.** The Upgrades and Gems tabs carry a glowing "+N" for what arrived since the player last had that tab
  open. All never gets one. The Gems tab shows two numbers: violet "+N" for normal gems, gold "+N" for legendaries.
  The pouch's two pages (Gems, Legendary) carry their own badge and count, tracked separately: looking at the Gems
  page does not clear the Legendary page.
- **What counts.** A snapshot per view on the hero (`p.seen`, `js/seen.js`): upgrade ids for the Upgrades tab, gem
  counts per stack key for the Gems tab and each pouch page. The tab (and page) on screen counts as looked at, the
  moment it renders; the inventory reopens on the tab it was closed on, so that counts too. A stack that shrank
  (fused, sacrificed, socketed) lowers its snapshot, so a gem that comes back later is news again.
- **Fresh marks.** What was new when the tab was opened keeps a pulsing outline (`.cell.fresh`) until the
  inventory closes, so the player sees which cells the badge meant (pyramid fields included).
- **Gems count.** The Gems tab reads "10/3": normal gems / legendary gems, always both numbers.
- **Legendary sweep.** Any legendary gem picked up (floor, chest, the companion fetching it, `collectPickup`) flies
  across the screen: in from the right, holds in the middle, out to the left, 3.6 s, with the victory sound
  (`js/legendfx.js`). Several queue up. The normal "Picked up" toast stays, and so does the elite drop toast of ADR 0065.
- **Saves.** `p.seen` is saved. A save from before this ADR loads as "seen everything", so it does not flag the whole
  bag as new.

- **HUD** (Chris, same day): the violet "◆+N" by the hero ring and the inventory hint now counts the gems that
  arrived since the Gems tab was last looked at (it used to count gem upgrades), and a gold "★+N" beside it the new
  legendaries; both reset once the Gems tab is open. The glowing Gems tab and the "N gem upgrades" hint still
  count gem upgrades (ADR 0061).
- **Tier tables** (Chris, same day; first a no-numbers summary on pair fields, then this for colours and pairs alike):
  the hero remembers every gem kind and tier ever held, in the pouch or a socket (`p.seen.ever`). A colour's row
  head and a legendary pair's pyramid field show a table: one row per socket kind the hero has and stat, one column
  per tier seen, even if none is in the pouch now. Stats the path never uses are greyed out.
- **Room** (Chris' screenshots, same day): with jewellery sockets the per-socket comparison under the pouch was cut
  off. In the pouch the bag column moves up beside the filter tabs when the header has room (measured, so a narrow
  window keeps the old layout) and the cells shrink from 50 to 44 px: about 140 px more for the detail panel.

## Consequences

- Gems bought or fused in town also count as new on the Gems tab (they did arrive); the sweep is for pickups only.
- The lift is measured in screen pixels but applied inside the interface-size zoom (ADR 0080), so it is divided by the
  zoom; the pouch title sits level with the filter tabs.
- Check: `node tools/regress/new-loot.mjs`, `node tools/regress/pouch-lift.mjs` (interface sizes 80-130 %).
