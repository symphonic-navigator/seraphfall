# Seraphfall

*Libera Te Tutemet Ex Inferis*

An isometric real-time action roguelike for the browser. Descend eight procedurally generated depths: a moonless forest and the root hollows beneath it, forgotten cellars, then the burning deep of hell, and finally a heaven that hell has corrupted. Cleanse it room by room and face the Fallen Archon.

Built with three.js, plain ES modules and no build step. Designed gamepad-first, with a keyboard fallback.

> Early, public learning project. Expect rough edges, primitive placeholder models and frequent balance changes.

## Play locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Any static file server works. Click once (or press a key) to enable sound; browsers do not let a gamepad unlock audio.

## Features

- **8 depths, 4 biomes:** Forest (1–2), Cellars (3–4), Hell (5–6), Corrupted Heaven (7–8). The second depth of every biome is a **transition depth** into the next one, and there about 30 % of the foes already come from the biome ahead. Depth 1 (*The Moonless Wood*) is a night forest: rounded clearings and winding trails instead of rooms and corridors, giant trunks and mossy root walls, moonlight falling through the canopy, ground mist, fireflies and glowing mushrooms; trunks between you and the camera are cut away so they never hide the fight. Depth 2 (*The Root Hollows*) lies beneath it: caves of earth and huge tangled roots, glowing mushrooms, old bones, and the masonry of the cellars breaking through (flagstones, wall stubs, lanterns still burning) (`js/forest.js`, `docs/adr/0011`). Forest foes: **Briar Wolf**, **Hollow Woodsman**, **Sporecaller**, **Antlered Horror**, **Pale Dryad**. At depth 4 (*The Smouldering Cellars*) hellfire breaks through the floor in scorched, burning breaches, and at depth 6 (*The Threshold of Light*) shafts of heavenly light fall into hell, with golden fissures and fallen feathers (`js/bleed.js`). Heaven (depths 7–8, *The Shattered Heavens*) is no dungeon: its halls are round **floating marble islands** with rock masses hanging beneath them, joined by **bridges of light** over a sea of clouds. You can't fall off (the edges are invisible walls). Around and below the paths, the golden rings of the celestial machinery turn slowly, broken columns drift on floating rocks, and **rifts** tear the sky where the void breaks through (`js/heaven.js`, `docs/adr/0012`). Cleared halls in heaven are cleansed and turn from violet to gold; bridges, rings and clouds follow, the rifts narrow and the cracks in a hall's floor seal.
- **Animated skies below the dungeon:** where the level has no floor you look into a living backdrop with parallax depth (`js/backdrop.js`). In the forest you look down into the black wood, canopy crowns rimmed by moonlight with mist and fireflies between them; beneath it into earth and root tangles with rising spores. The cellars float in a night sky with twinkling stars, the Milky Way, shooting stars and drifting wisps of cloud. Hell is an abyss of glowing ash and rising sparks above lava veins that pulse far below, and now and then the huge shadow of a chain or a fallen angel's wing drifts through. Heaven looks down onto three drifting decks of cloud lit by a distant radiance, torn by black, violet-rimmed tears of the void while heaven is corrupted, sunlit gold-white once it is cleansed. The town has a calm night sky. Depths 1–7 are 128 × 128 tile maps with 19–26 rooms and extra loops; the boss depth stays compact (10 rooms).
- **Threat:** the foes fight two depths above where you stand (`THREAT_SHIFT` in data.js): depth 1 throws at a fresh level-1 hero what depth 3 used to, with brutes, more halls full and hunting packs from the start, and every depth climbs from there. Their life, damage, roster, numbers, patrols, hunting packs and elite affixes read the threat; the biome, loot levels and gem tiers still follow the depth. The Archon was raised to match (`BOSS.hp`, `BOSS.dmg`).
- **Key, gate and guardians:** each depth has a Keybearer elite carrying the key to the sealed gate of the exit hall. Inside, the stairs (or portal) stay sealed until every **crowned guardian** in that hall is dead. Depth 8 is the boss arena.
- **The guiding wisp:** about every 30 seconds a small pale light slips out from behind your shoulder and drifts ahead along the corridors towards what you should do next: the Keybearer, then the key it dropped, then the sealed gate, then the stairs. It follows the real way through the halls (never through walls), waits if you fall behind, circles the goal if it gets there and fades. It carries its own light into the darkness, stays away while enemies hunt you and comes sooner when the goal changes (`js/wisp.js`, tuning in `WISP`, `?wisp=off` to disable, see `docs/adr/0008`).
- **Combat:** 3-hit melee combo, bow (soft auto-aim, hold LT to lock a target and kite), Mythic Burst (area spell, mythic damage), heal, dodge roll with i-frames.
- **Game feel:** hits freeze the action for a few frames (hit-stop; longer on the combo finisher, the axe and kills), the camera shakes with a smooth trauma curve and kicks along heavy blows, struck enemies squash, flash and get knocked back, and sparks fly away from the blow. Kills burst: gibs thrown along the killing blow, hot sparks, a flash, a heavy sound and a splat on the floor that fades after a few seconds. Damage numbers of killing blows pop in gold. Arrows, bolts and spells landing get a whisker of hit-stop and a nudge along their flight. Big hits (a quarter of a foe's life or more) add a shock ring, shards and a deeper squash. Getting hurt shakes, freezes and shoves the camera away from the source in proportion to the share of your life the hit took, so chip damage stays calm and a brute's slam lands like one. Screen shake can be set to Full, Half or Off in the pause menu. Tuning lives in `FEEL` (`js/juice.js`).
- **Death recap:** the "You have fallen" screen says who killed you and with what ("Slain by Grimwald the Unbowed (Skeleton, Mighty), Strike for 42"), how much damage you took in the last seconds and from whom, and lists the last hits with a small life bar each, so every death can be learned from (`js/recap.js`, presentation only).
- **Animated fire:** torches, lanterns, braziers, the town campfire and the hellfire fissures burn with real animated flames instead of cones: a few camera-facing tongues per fire, torn and bent by scrolling noise, white-hot at the core and deep red at the edges, with a soft glow behind them and embers drifting up near the hero. They stand at different spots inside the fire, so the fire has depth as the camera moves, and they hide in the darkness like everything else (`js/fire.js`, tuning in `FIRE` and `FIRE_PALETTES`, see `docs/adr/0012`).
- **Textured particles:** every effect is drawn from one painted sprite atlas (soft glow, spark streak, smoke puff, shaded chunk, droplet, ember, star, rune, flare), with no image files. Sparks and droplets stretch along their flight, smoke billows and slows, embers flicker. Kills throw shaded chunks, ichor and a breath of smoke; spell bursts and enemy bolts explode with a flare, sparks, embers and a rune on the floor; heal, level-up and the town portal raise light from a glowing sigil (`js/particles.js`, short-hands in `FX`, see `docs/adr/0011`).
- **Ghosts glide, they don't teleport:** wraiths and Blinking elites first flicker in place for a moment (with a whispered shimmer and a faint ring on the floor where they will land), then streak there as a translucent blur that leaves a veil of fading afterimages. They pass through other enemies but never through walls, and they can't shoot right on arrival. Tuning lives in `GLIDE` (`js/glide.js`).
- **Drops announce themselves:** loot is tossed into the air and lands with a clink. How loudly a drop calls depends on its grade (`dropGrade` in `js/juice.js`, presentation only, no balance values): a plain drop gets a thin beam; a **notable** one (an upgrade over what you wear, a top roll, or bonus loot from a deeper item level) a bright beam, a pulsing ring on the ground and a chime; a **glorious** one (a Seraphic or legendary gem, or an upgrade that is also a top roll) a pillar of light to the sky, sparkles, a bell and a choir.
- **Weapons:** the main hand takes a **sword** or an **axe** (Blade), a **bow** or a **crossbow** (Hunter) or a **wand** (Mystic); the off hand a **bow** (Blade), a **quiver** (Hunter) or a **spellbook** (Mystic). The axe hits about 30 % harder per blow (higher alpha strike), the sword keeps about 7 % more damage per second. The wand fires arcane bolts and sets the Mystic's spell power, so a Mystic grows by finding better wands. The spellbook adds spell damage, casts **Arcane Nova** (a knock-back ring around you) and has two sockets whose gems empower spells.
- **The Hunter's kit:** the **bow** or the **crossbow** in the weapon hand (crossbow vs bow is axe vs sword: heavier bolts, higher alpha strike, about 7 % less damage per second) and a passive **quiver** in the off hand (+% bow damage, two sockets whose gems work like gems in the bow). **A** shoots (hold to keep shooting), **X** fires a **Multishot** fan of three weaker arrows (five with Resonance, 8 mana), **Y** sets a **snare trap** at your feet (18 mana; at most two lie out, a third removes the oldest): once armed it snaps shut on the first foe that steps in and holds it 2.8 s, named elites, keybearers and crowned guardians only 1.1 s; the Archon ignores it. No sword, no Burst. Path bonus: +30 % bow and crossbow damage, +25 % attack speed, piercing arrows, +20 life and a dodge roll 50 % faster (half again the distance) on a 15 % longer base cooldown that **Fleetfoot** level-ups cut back. Tuning: `PLAYER.hunter`, `PLAYER.multishot`, `TRAP` (data.js), `js/trap.js`. Hunters from an older save get their bow moved to the weapon hand, a fresh quiver, and their old blade in the bag.
- **Heal cooldown by path:** the Blade waits 12 s between heals, the Hunter 7 s, the Mystic 3 s (mana cost as before).
- **Cooldowns on every skill slot (WoW style):** each slot of the skill bar shows its cooldown as a dark sector that sweeps away clockwise, with the remaining seconds on top for cooldowns of 2 s and more (gold under 3 s) and a short flash when it is ready again. Slots turn **blue** when you lack the mana, **grey** when they can't be used right now (the town portal near hunting enemies, in town or in the Archon's sanctum), and the portal slot fills blue while you channel. The sweep learns each cooldown's length when it starts, so it covers every path (swing timers, wand bolts, arrows, Multishot, snare trap, Arcane Nova, Burst, heal, dodge roll) without extra tuning: `cdSlot()` in `js/ui.js`.
- **Character levels:** enemies give XP (more for tougher kinds, elites and deeper depths). You start at level 1, reach level 2 during depth 1, level 3 around depth 3 and level 4 late in depth 5. Each level-up restores life and mana and offers one choice: more life, more damage of your path, or more capacity (armor for the Blade, a 15 % shorter dodge roll cooldown for the Hunter (*Fleetfoot*), mana for the Mystic).
- **Heroes:** the hero screen shows six heroes, a he and a she for each path: **The Warrior** and **The Valkyrie** (Blade), **The Archer** and **The Ranger** (Hunter), **The Mage** and **The Witch** (Mystic). The two heroes of a path play exactly alike; the hero is look and feel only (`HEROES` in `js/data.js`, portraits in `assets/heroes/`, see `docs/adr/0003`).
- **Paths:** Blade (+30 % sword damage, +30 life), Hunter or Mystic (+30 % spell damage, more mana). Rings and amulets belong to a school. Wearing three of your own path unlocks **Resonance**: a shockwave, a triple shot or splitting bursts.
- **Upgrade signals:** a drop that beats what you wear gets a small green arrow hopping above it and its own chime when it lands; the arrow follows your gear live, so it vanishes once you equip something better. Items near you carry a label with their name and a green or red delta against your gear (`+4 damage per second`, `-3 armor`, `fills an empty socket`), and the pickup toast repeats it. **Bad-luck protection:** if no real class upgrade (gear at least 5 % better than yours) has dropped for about 100 s of dungeon time, item drops start getting re-forged into one, guaranteed after about 210 s (`LUCK` in `js/data.js`, see `docs/adr/0002`).
- **Gems:** Ruby, Sapphire, Emerald, Topaz and Amethyst in three tiers (Chipped, Flawless, Perfect), plus a fourth, **Seraphic**, that only the Altar of Chance grants. Sockets: 1 in each weapon, 2 in the spellbook, 3 in the armor. A gem does something different in a weapon, in armor and in a spellbook. Socketed gems show their tier (I–IV) on the paper doll.
- **Side chambers:** every depth branches off its main route into optional chambers (3 at depth 1, up to 6 in heaven). Each is guarded by a **named elite** and pays out a chest once cleared.
- **Named elites:** tougher, larger enemies with a name and epithet per biome ("Grimwald the Unbowed", "Azkhar the Flayer", "Seraphiel of the Hollow Choir") and 1–3 affixes: Swift, Mighty, Stoneskin, Spellwarded, Regenerating, Searing (burning aura), Blinking (glides in next to you), Volatile (bursts into a ring of bolts on death) and Packleader (brings a pack). Their name plate shows the affixes; they drop 1–2 items rolled one depth deeper. A few also roam the main halls from depth 2 on (purple on the minimap).
- **Secret rooms:** now and then a wall is crumbling: look for cracks and trickling dust. Break it with the sword (3 hits, the combo finisher counts double), arrows or one Mythic Burst to find a hidden chamber with a chest, an extra item and magic dust. In heaven, a secret chamber is a sanctuary the corruption never reached.
- **Living enemies:** 5 archetypes reskinned per biome, tuned tougher, harder-hitting and faster than in early builds. They wander, see and hear you and alert their friends. Patrols move between rooms, and hunting packs come for you if you linger.
- **Breakable crates and barrels:** the crates and barrels in the cellar rooms shatter on the first hit (sword, axe, arrows, bolts, Mythic Burst or Arcane Nova). The planks and staves tumble across the floor and fade, and now and then (12 %) a crate holds a swirl of magic dust that drifts to you.
- **What you see is what you hit:** arrows, wand bolts, bursts and spells hit any enemy or crate they overlap on screen, whatever the height (the slanted camera used to let shots fly visibly "through" a target), and they are swept so fast shots can't skip past a target between frames.
- **End boss: The Fallen Archon**, a horror finale with its own theme. It floats in a serene porcelain mask, ash-grey wings full of eyes that follow you, and a halo of fingers. Form one has 3 phases: rings of black tears, feather rain, glides, spirals, offerings that summon thralls, fans of light lances, a cross of judgement and the **Hymn** (a cone you must leave). At 65 % **the Choir Within** wakes: the music drops out, the mask cracks, the rib doors in its chest open on a cavity of faces and a heartbeat takes over. From then on **the Gaze** builds while you stand in its line of sight; break it behind a pillar or it strikes. When the Archon falls it does not die: in **the Seraphfall** it tears off its own wings, drops to the floor and crawls on too many limbs. The sanctum goes dark except for pools of light, it vanishes in the dark, lunges in chains, and hands reach out of the floor and hold you in place. Kill it and the mask closes again, and it thanks you.
- **Thoroughness and level 4:** the Archon is tuned for a level-3 hero. Level 4 is the reward for leaving no named elite alive: the HUD counts them (`☠ Elites: 5 of 7`, side chambers and roaming elites of the whole run), and until every one so far has fallen your XP keeps piling up but level 4 is held back. A thorough hero meets a stronger Archon (more life and damage), who drops one extra **relic**: a top-rolled weapon of your own kind at the item level of depth 2 of the next tier. Win **Judgement** thoroughly and the Archon whispers something else, then you rise in the **Apotheosis** with a halo and wings of light. Tuning: `THOROUGH` and `ARCHON_LAST_WORDS` (data.js, still a placeholder).
- **Difficulty tiers:** beating the Archon unlocks **Nightmare**, beating it on Nightmare unlocks **Judgement** (kept in this browser). On the win screen your hero can **ascend** into the next tier with all gear, levels and dust and starts again at depth 1, or you begin anew and pick the tier on the path screen (d-pad up/down). Harder tiers bring tougher, faster and more numerous enemies, a stronger Archon and loot rolled at a higher item level (one depth-set higher per tier, so depth 1 of Nightmare already beats depth 8 of Normal). Seraphic gems drop in the dungeon there (Nightmare 12 %, Judgement 25 % of Perfect drops from depth 5 on) and **awaken**: one tier stronger on Nightmare, two on Judgement. On Normal they lie dormant. Tuning lives in `DIFFICULTIES` and `BOSS`.
- **Town (Emberhold):** open a town portal anywhere it is safe. Stand still for 3 seconds; taking damage, moving or attacking breaks it, and it won't open while enemies are hunting you nearby. The depth stays exactly as you left it, and the portal stays open until you go deeper.
  - **Fountain of Renewal:** refills life and mana, once per depth.
  - **Altar of Sacrifice:** give up unwanted items for magic dust (✦). Gems are worth the most.
  - **Altar of Chance:** offer dust for a random gem. Three offerings with better odds the more you give. It never grants more than one tier above what the dungeon drops at your deepest depth (Forest and cellars: Chipped, depths 3–6: Flawless, Heaven: Perfect), and that top tier is rare (1.5 % / 5 %). Sometimes the altar fuses two colours into one **legendary gem** (3 % / 8 % / 16 % by offering): both colours work, each at 1/√2 ≈ 71 % strength, so a legendary is worth about 1.41 gems of its tier.
- **Rigged monsters:** all twenty enemies are generated, hand-painted 3D models with a skeleton and five clips each (idle, walk, an attack that lands exactly when the blow or spell leaves, a flinch when struck and a death fall). Forest: **Hollow Woodsman**, **Sporecaller**, **Antlered Horror**, **Pale Dryad**, **Briar Wolf**. Cellar: **Skeleton**, **Bone Mage**, **Ghoul Brute**, **Wraith**, **Cellar Rat**. Hell: **Demon**, **Imp Pyromancer**, **Pit Fiend**, **Shadow**, **Hellhound**. Heaven: **Corrupted Seraph**, **Heretic Oracle**, **Defiled Colossus**, **Void Angel**, **Fallen Cherub**. Warriors swing an overhead chop; casters draw the spell hand back and hurl it forward; brutes raise both fists and slam them down; ghosts float with trailing legs and keep their hover bob, and their glide leaves frozen afterimages of the current pose. Rats, hounds and briar wolves use a separate four-legged rig (paws planted by their own IK, trot, lunging bite). Slain rigged enemies don't burst: they topple over, lie a few seconds and sink into the floor. They cast shadows from the nearest torches like everything else (`js/rigged.js`, pipeline in `tools/models/README.md`, see `docs/adr/0006`).
- **3D props:** generated models for the chests (one per biome: wooden, rusted iron, marble and gold), whose lids swing open on their hinges when you touch them to show solid, thumb-thick plank walls, a boarded floor and iron corner brackets inside, the cellar wall torches, the hell and heaven braziers, and every pickup: swords, bows, armour, rings, amulets, gems (tinted per type), the key and life/mana potions. If a model fails to load, the old primitive shape stands in.
- **Omens (level modifiers):** every depth rolls random omens, shown under the depth name and in the arrival banner (hover a chip for details). Depth 1 gets one, deeper depths one or two curses, often with a blessing on top. The boss arena has none, and omens never follow you into town.
  - Curses: **Volatile Dead** (corpses explode, chain reactions included), **Lights Out** (darkness, only your own light), **Frenzy** (faster, more aggressive enemies), **Ironhide** (tougher enemies, more loot), **The Horde** (extra swarmer packs), **Brood** (warriors and brutes split into swarmers), **Crumbling Vaults / Ember Rain / Wrath from Above** (falling debris while you fight, it hurts enemies too), **Bloodless** (no life orbs, more mana orbs).
  - Mixed: **Glass Cannon** (deal and take 50% more damage).
  - Blessings: **Bloodthirst** (kills heal), **Arcane Tide** (triple mana regen, cheaper spells), **Quicksilver** (faster movement and dodge), **Treasure Hoard** (2.5x item drops).
  - Add `?mods=volatile,darkness` to the URL to force omens on every depth, or `?mods=off` to disable them.
- **Roguelike:** permadeath. You progress through loot and four character levels.
- **Torchlight and darkness:** the dungeons are dark now. Wall torches and braziers are real, flickering lights, the two nearest of them cast shadows, and your hero carries a warm lantern light of their own that throws shadows too. Opened chests are dark inside. Only what you can see is lit: the room you stand in and whatever your line of sight reaches through doorways and corridors. Rooms you have seen before sink into a dim, cold memory, and the rest lies in darkness until you get there. Enemies out of sight are hidden. Add `?fow=off` to the URL to turn the darkness off or `?torches=off` for no torch lights; tuning lives in `LIGHT` (`js/lighting.js`, see `docs/adr/0007`).
- **Hero ring HUD:** four arcs follow the hero on screen: life on the right and mana on the left (filling from the bottom up), XP below, bag fill above (items out of 16). Warnings: the bag arc turns yellow at 14/16 and blinks red when the bag is full; below a third of life the life arc pulses red (the screen-edge vignette uses the same threshold). The bars with exact numbers stay in the top-left corner; the skill slots with their cooldown sweeps are unchanged. Tuning lives in `RING` in `js/ui.js`.
- **Autosave and resume:** the run saves itself every 2 seconds, on every new depth, on every trip to town and when the page is hidden or closed (`localStorage`, key `seraphfall.run`). Reload the page (for example when a new build is published) and you land in the pause menu exactly where you were: same hero, gear, bag, level, XP and dust, same depth with its explored map, cleared rooms, slain and wounded enemies, chests, loot on the floor, opened gate, smashed crates, broken secret walls and town portal, in town if you were in town. Depths are built from a seed so they can be rebuilt; if a new build generates a different depth from that seed, you keep everything you carry and start the depth afresh at its entrance. The Archon fight itself starts over. Death, victory and *Abandon run* delete the save. Add `?nosave` to the URL to play without it (`js/save.js`, see `docs/adr/0008`).
- **Painted dungeons:** hand-painted floor and wall textures per biome, mapped in world space so the pattern runs seamlessly across tiles. Add `?tex=a`, `?tex=b` or `?tex=off` to the URL to compare variants or the old flat look.

## Controls

| Action | Gamepad (Xbox layout) | Keyboard |
|---|---|---|
| Move | Left stick | WASD |
| Aim (optional) | Right stick | Arrow keys |
| Sword / axe (Mystic: wand bolts, hold) | A | J |
| Bow (Mystic: Arcane Nova) | X / RT | K |
| Mythic Burst | Y | L |
| Heal | LB | H / Q |
| Dodge | B | Space |
| Target lock (hold) | LT | F |
| Switch locked target | Right stick flick left / right | Arrow left / right |
| Town portal | RB | T |
| Inventory | View | I / Tab |
| Pause | Menu | Esc |
| Compendium (every rule of the game) | via Pause | via Pause |
| Debug menu | via Pause | F2 |
| FPS counter (frame times, draw calls, shadow lights) | via debug menu | F3 (or `?fps`) |
| Shadows on/off (for comparing performance) | via debug menu | F4 |
| Music volume | via Pause | `,` `.` |
| Mute all sound (remembered in this browser) | speaker button on the title screen | `M` |

The stick follows the dungeon grid: the camera sits at a 30° yaw, so "up" means along the corridor.

**Target lock (kiting):** hold LT to lock onto an enemy. The lock takes the enemy you hit last (within 8 s), else the nearest one in front of you; a red bracket ring and a chevron mark it. While you hold it, the hero keeps facing that enemy, the left stick moves freely (also backwards) and every attack and skill goes to it, so you can run from an elite and still shoot back. Flick the right stick left or right to switch to the next enemy on that side. If the target dies, the lock jumps to the next one. Without the lock, a light aim assist picks the nearest enemy roughly in your movement direction. Tuning lives in `LOCK` (`js/lock.js`), see `docs/adr/0007`.

**Town:** walk up to the fountain or an altar and press A (keyboard J). At the Altar of Sacrifice, A marks items, X sacrifices everything marked and the first row marks everything that isn't an upgrade (only the best upgrade per slot type counts, so a weaker second upgrade gets marked too).

**Compendium:** *Pause → Compendium* opens a rule book with short chapters: controls per path, paths and heroes, levels and thoroughness, Resonance, gear and sockets, gems, loot and upgrade arrows, omens, elites and affixes, the dungeon, town and difficulty tiers. Up/down picks a chapter, LB/RB (Q/E) or the right stick scroll, B closes. The entries are written from the tuning tables (`PLAYER`, `TRAP`, `GEMS`, `MODIFIERS`, `AFFIXES`, `TOWN`, `DIFFICULTIES`, ...) each time the book opens, so numbers stay current; entries mark your own path, your Resonance and this depth's omens (`js/compendium.js`).

**Inventory:** the d-pad moves between the paper doll and the bag grid, A equips or sockets, X drops the item on the floor, LB/RB switch filters (All, Upgrades, Weapons, Armor, Jewelry, Gems) and B closes. The whole bag always stays visible: a filter only greys out the items outside its category, and greyed items cannot be selected. In the bag only the single best upgrade per slot type (main hand, off hand, armor, ring, amulet, gem) carries the green upgrade arrow and shows under Upgrades: with two better armors at 16 and 17, only the 17 is marked.

## Project structure

| Path | Contents |
|---|---|
| `index.html` | UI shell (HUD, menus, inventory, debug) and the import map |
| `js/main.js` | Game loop, camera, level flow, corruption/cleansing, modes, debug menu |
| `js/dungeon.js` | Level generator, flow field and pathfinding, level meshes |
| `js/fire.js` | Animated shader fire for torches, braziers, campfire and hellfire fissures (`makeFire`) |
| `js/trap.js` | The Hunter's snare trap: placing, arming, snapping shut and holding a foe |
| `js/breakables.js` | Breakable crates and barrels: hits, shatter pieces, the occasional magic dust (`BREAK` tuning) |
| `js/screenhit.js` | Hit test for the player's shots as seen on screen (height ignored, swept) |
| `js/branches.js` | Side chambers and secret rooms (post-pass on the generated map), crumbling walls |
| `js/elites.js` | Named elites: names, affixes, name plates, behaviour, loot |
| `js/entities.js` | Player, enemy AI, patrols, hunters, projectiles, loot, chests, boss |
| `js/archon.js` | The Fallen Archon's model (mask, wings of eyes, finger halo, rib doors, crawl limbs) and its animation |
| `js/compendium.js` | The in-game rule book (pause menu): chapters built from the tuning tables |
| `js/inventory.js` | Paper-doll inventory with sockets and filters |
| `js/modifiers.js` | Omens: the random per-depth modifiers, their hooks and HUD chips |
| `js/town.js` | Town hub: layout and props, fountain, Altar of Sacrifice and Altar of Chance |
| `js/data.js` | All tuning (difficulty tiers in `DIFFICULTIES`): biomes, enemies, XP and level-up choices, weapons, items, gems, paths |
| `js/upgrades.js` | Upgrade signals: hopping upgrade arrow and sound, ground labels with gear deltas, pickup toasts, bad-luck protection (`rollDrop`) |
| `js/lock.js` | Target lock for gamepad kiting: picks the last-hit enemy, keeps the hero facing it, target switching, the lock marker |
| `js/glide.js` | Ghost glide: the flicker tell, the translucent dash and its afterimage veil (wraiths, Blinking elites) |
| `js/juice.js` | Game feel: hit-stop, screen shake and camera kicks, enemy squash, kill bursts and floor splats, drop grades and their beams |
| `js/recap.js` | Death recap: logs the last hits the player took (who, with what, how much) and renders them on the death screen |
| `js/bleed.js` | Biome bleed: hellfire in depth 2, heavenly light in depth 6 |
| `js/heaven.js` | Heaven as floating islands: island slabs and rock masses, light bridges, celestial rings, clouds, void rifts |
| `js/perf.js` | Performance overlay: FPS, frame times, draw calls, triangles, shadow lights; shadows on/off |
| `js/lighting.js` | Torch light pool with shadows, the hero's light, line-of-sight darkness (visibility map + global shader patch) |
| `js/particles.js` | Textured particles: procedurally painted sprite atlas, three instanced billboard layers (solid, soft, additive), composed effects `FX` |
| `js/wisp.js` | The guiding wisp: current objective, grid path to it, the light that leads the way |
| `js/backdrop.js` | Animated biome skies in the void below the level (procedural shader, parallax, hell's giant shadows) |
| `js/forest.js` | Forest depths: organic rooms and trails, trunks with cutaway, moonlight, fireflies, mushrooms, root hollows |
| `js/textures.js` | Biome floor/wall textures, world-space UVs, flat-colour fallback |
| `js/save.js` | Autosave and resume: seeded depth generation, the save format and its versions, replaying a saved depth onto its rebuild |
| `js/ui.js`, `gfx.js`, `models.js`, `input.js`, `audio.js`, `state.js` | HUD, rendering helpers, primitive models, input, audio, shared state |
| `music/`, `sfx/` | Audio |
| `assets/textures/` | Floor and wall textures per biome (colour + normal map), see its README |
| `assets/props/` | Source of the cellar chest (GLB) |
| `assets/models/` | Game-ready props: `<name>.glb` plus `<name>.json` (the same GLB as base64, which the claude.ai artifact sandbox can load) |
| `js/assets.js` | Loads the models, turns them into outlined toon meshes, hands out clones |
| `js/rigged.js` | Rigged enemies: loads skinned models, picks the clip from the enemy's AI state, corpses that sink away |
| `tools/models/` | `split_chest.py` (Blender: cut a chest into base + hinged lid), `hollow_chest.py` (Blender: carve the halves hollow so the walls have real plank thickness, add inner iron fittings), `pack.sh` (shrink a GLB and write both files), `rig.sh` + `rig_humanoid.py` + `anims_humanoid.py` (Blender/Rigify: rig and animate a generated humanoid), `rig_q.sh` + `rig_quadruped.py` + `anims_quadruped.py` (plain armature + IK paws for four-legged animals), `quad_check.py` (per-clip edge-stretch and floor check for any rigged .blend), `rigs/` (one landmark file per monster); see `tools/models/README.md` |
| `tools/textures/process.py` | Makes raw texture renders seamless and derives normal maps (`uv run`) |
| `tools/balance/` | Headless balance simulator: plays thousands of runs with the real game code and writes a report (`pnpm all`), see its README and `docs/adr/0005` |

## Balance simulation

`tools/balance/` runs the game's own modules in Node without rendering and plays thousands of runs per path and
skill level: time to kill per enemy and depth, level-ups against the XP curve, upgrade and gem drops, dust and
the Altar of Chance, death risk per depth, and how long the Archon takes to burn down. The latest report lives
in `tools/balance/reports/`.

```sh
cd tools/balance && pnpm install && pnpm all   # writes out/report.md
```

## Debugging

`F2` opens the debug menu: a music player (◀ ▶ picks one of the seven tracks, Enter plays it from the start or stops it, a clock shows the position; closing the menu brings back the scene's music), restore life, god mode, gain 500 XP, jump to any depth, give key, spawn loot, give 500 magic dust, open a town portal, kill all enemies, reroll the depth's omens, reveal the map, drop a loot showcase (one plain, one notable and one glorious drop), give a legendary gem, fast-forward the bad-luck timer, switch the difficulty tier, count every elite as slain, wound the Archon to 1 life and a monster showcase (every rigged enemy around you, standing still). In the console, `window.__dbg` (`god()`, `goto(n)`, `xp(n)`, `loot()`, `killRoom()`, `key()`, `tp(x, z)`, `town()`, `dust(n)`, `mods('volatile', 'darkness')`, `elite()` (named elite next to you), `skeleton()` (a rigged skeleton that attacks; `skeleton(true)` stands still for a look), `monster('hell', 'caster')` (any rigged monster by biome and archetype; a third argument `true` makes it stand still), `zoo()` (every rigged monster around you), `wraith()` (a wraith that glides right away), `sky('chain')` / `sky('wing')` (a giant shadow drifts through hell), `secrets()` and `branches()` (where they are), `drops()` for the loot showcase, `legendary(t)` for a legendary gem of tier t, `luck()` / `luck(seconds)` to read or set the bad-luck timer, `crates(n)` for a ring of breakable crates and barrels, `props()` for a chest and one of every pickup around you, `arena()` to stand at the Archon's door, `diff(i)` to set the tier, `thorough()` to count every elite as slain, `win()` for the win screen), `window.__save` (`now()`, `load()`, `clear()`) and `window.__G` (game state) are available.

## Credits

- Design and direction: Chris Tidesson (Tidesson Communications)
- Code: written with Claude (Anthropic)
- Music and sound effects: generated with [ElevenLabs](https://elevenlabs.io) (forest, cellar, town, boss and Seraphfall themes: ElevenLabs Music v2.5; the Archon's voice line: ElevenLabs v4 TTS; kill, heavy-hit, drop, upgrade, ghost-glide and snare-trap sounds: ElevenLabs Sound Effects v3)
- Textures and 3D props: generated with [Higgsfield](https://higgsfield.ai) (props: Nano Banana concept art, then Tripo image-to-3D; the rigged monsters: Seedream concepts, Tripo H3.1, rigged and animated in Blender with Rigify)
- Engine: [three.js](https://threejs.org) (MIT)

## License

Code: [Apache License 2.0](LICENSE). The audio files in `music/` and `sfx/` were generated with ElevenLabs and are covered by ElevenLabs' terms of service.
