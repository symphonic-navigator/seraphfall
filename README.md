# Seraphfall

*Libera Te Tutemet Ex Inferis*

An isometric real-time action roguelike for the browser. Descend eight procedurally generated depths: forgotten cellars, then the burning deep of hell, and finally a heaven that hell has corrupted. Cleanse it room by room and face the Fallen Archon.

Built with three.js, plain ES modules and no build step. Designed gamepad-first, with a keyboard fallback.

> Early, public learning project. Expect rough edges, primitive placeholder models and frequent balance changes.

## Play locally

```sh
python3 -m http.server 8000
# open http://localhost:8000
```

Any static file server works. Click once (or press a key) to enable sound; browsers do not let a gamepad unlock audio.

## Features

- **8 depths, 3 biomes:** Cellars (1–3), Hell (4–6), Corrupted Heaven (7–8). Cleared halls in heaven are cleansed and turn from violet to gold.
- **Key and gate:** each depth has a Keybearer elite carrying the key to the sealed stairs. Depth 8 is the boss arena.
- **Combat:** 3-hit sword combo, bow (right stick aims, soft auto-aim), Mythic Burst (area spell, mythic damage), heal, dodge roll with i-frames.
- **Paths:** Blade, Hunter or Mystic. Rings and amulets belong to a school. Wearing three of your own path unlocks **Resonance**: a shockwave, a triple shot or splitting bursts.
- **Gems:** Ruby, Sapphire, Emerald, Topaz and Amethyst in three tiers. Sockets: 1 in the sword, 1 in the bow, 3 in the armor. A gem does something different in a weapon than in armor.
- **Living enemies:** 5 archetypes reskinned per biome. They wander, see and hear you and alert their friends. Patrols move between rooms, and hunting packs come for you if you linger.
- **Boss:** The Fallen Archon, with 3 phases of bullet rings, spirals, ground strikes, charges and summons.
- **Roguelike:** permadeath and no XP. You progress through loot only.
- **Painted dungeons:** hand-painted floor and wall textures per biome, mapped in world space so the pattern runs seamlessly across tiles. Add `?tex=a`, `?tex=b` or `?tex=off` to the URL to compare variants or the old flat look.

## Controls

| Action | Gamepad (Xbox layout) | Keyboard |
|---|---|---|
| Move | Left stick | WASD |
| Aim | Right stick | Arrow keys |
| Sword | A | J |
| Bow | X / RT | K |
| Mythic Burst | Y | L |
| Heal | LB | H / Q |
| Dodge | B / LT | Space |
| Inventory | View | I / Tab |
| Pause | Menu | Esc |
| Debug menu | via Pause | F2 |
| Music volume | via Pause | `,` `.` and `M` |

The stick follows the dungeon grid: the camera sits at a 30° yaw, so "up" means along the corridor.

**Inventory:** the d-pad moves between the paper doll and the bag grid, A equips or sockets, X drops the item on the floor, LB/RB switch filters (All, Upgrades, Weapons, Armor, Jewelry, Gems) and B closes.

## Project structure

| Path | Contents |
|---|---|
| `index.html` | UI shell (HUD, menus, inventory, debug) and the import map |
| `js/main.js` | Game loop, camera, level flow, corruption/cleansing, modes, debug menu |
| `js/dungeon.js` | Level generator, flow field and pathfinding, level meshes |
| `js/entities.js` | Player, enemy AI, patrols, hunters, projectiles, loot, chests, boss |
| `js/inventory.js` | Paper-doll inventory with sockets and filters |
| `js/data.js` | All tuning: biomes, enemies, items, gems, paths |
| `js/textures.js` | Biome floor/wall textures, world-space UVs, flat-colour fallback |
| `js/ui.js`, `gfx.js`, `models.js`, `input.js`, `audio.js`, `state.js` | HUD, rendering helpers, primitive models, input, audio, shared state |
| `music/`, `sfx/` | Audio |
| `assets/textures/` | Floor and wall textures per biome (colour + normal map), see its README |
| `assets/props/` | 3D props (GLB) |
| `tools/textures/process.py` | Makes raw texture renders seamless and derives normal maps (`uv run`) |

## Debugging

`F2` opens the debug menu: restore life, god mode, jump to any depth, give key, spawn loot, kill all enemies and reveal the map. In the console, `window.__dbg` (`god()`, `goto(n)`, `loot()`, `killRoom()`, `key()`, `tp(x, z)`) and `window.__G` (game state) are available.

## Credits

- Design and direction: Chris Tidesson (Tidesson Communications)
- Code: written with Claude (Anthropic)
- Music and sound effects: generated with [ElevenLabs](https://elevenlabs.io)
- Textures and 3D props: generated with [Higgsfield](https://higgsfield.ai)
- Engine: [three.js](https://threejs.org) (MIT)

## License

Code: [Apache License 2.0](LICENSE). The audio files in `music/` and `sfx/` were generated with ElevenLabs and are covered by ElevenLabs' terms of service.
