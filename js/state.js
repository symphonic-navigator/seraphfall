// Shared mutable game state. Modules import G and read/write it directly.
export const G = {
  mode: 'loading',      // loading | title | slots | class | play | inv | pause | codex | dead | win | transition
  time: 0,
  level: 1,
  biome: null,
  map: null,            // { W, H, grid, roomId, rooms, ... } from dungeon.js
  levelGroup: null,
  scene: null, camera: null, renderer: null,
  sun: null, hemi: null, plight: null,
  player: null,
  enemies: [],
  projs: [],
  pickups: [],
  chests: [],
  telegraphs: [],
  doors: [],
  boss: null,
  keyHeld: false,
  shake: 0,
  hitstop: 0,
  run: { kills: 0, startTime: 0, gold: 0 },
  flow: null,           // BFS distance field toward the player
  revealed: null,       // minimap fog of war
};
if (typeof window !== 'undefined') window.__G = G;
