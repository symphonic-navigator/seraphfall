// Seraphfall — main loop, level flow, camera, lighting and screen state machine.
import { clearRecap } from './recap.js';
import { renderPostMortem, clearPostMortem, tickPostMortem, revealing, skipReveal } from './postmortem.js';
import * as THREE from 'three';
import { G } from './state.js';
import { initRunLog, beginLeg, endLeg, dropLeg, tickRunLog, rlDust } from './runlog.js';
import { openCompendium, handleCompendiumInput, initCompendium } from './compendium.js';
import { animateBleed } from './bleed.js';
import { initBackdrop, resizeBackdrop, updateBackdrop, renderFrame, forceShadow } from './backdrop.js';
import { biomeFor, MAX_LEVEL, PATHS, rollLoot, TOWN, LEVEL_CHOICES, LEVELUP, makeWeapon, makeArmor, makeJewel, makeGem, makeLegendaryGem, gemTopTier, bagAdd, DIFFICULTIES, RUN, unlockTier, lootLevel, HERO_ORDER, heroName, LOOT_CAP, archonWinAt } from './data.js';
import { STAIRS, shutStairsUp } from './stairs.js';
import { generate, buildLevel, computeFlow, roomAt, W, H, makeCrate, makeBarrel } from './dungeon.js';
import { forgetSurface, tickTextures } from './textures.js';
import { tickFlow } from './flow.js';
import { updateBranches } from './branches.js';
import { updateBreakables, registerBreakable } from './breakables.js';
import { placeShrines, updateShrines } from './shrines.js';
import { updateTraps } from './trap.js';
import { updateElites, makeElite, dropPlate } from './elites.js';
import { RIGGED_SKINS } from './rigged.js';
import { whenReady, boot, ahead, LOAD_ALL, loadAll, depthPack, townPack, heroPack, savePack, castPack, everything } from './packs.js';
import { updateFire } from './fire.js';
import { initResScale, updateResScale, frameDue, frameLimitLabel, stepFrameLimit, gpuBegin, gpuEnd, cycleResMode, resModeLabel, resInfo } from './resscale.js';
import { initUpscaler, cycleUpscaler, upscalerLabel } from './fsr.js';
import { initLighting, updateLighting, lightingInfo, LIGHT, sightAt } from './lighting.js';
import { portalColors, setPortalSight, makeBiomePortal } from './portal.js';
setPortalSight(sightAt);
const _fp = new THREE.Vector3();
import { initWeather, updateWeather, skyInfo, setTimeOfDay, setWeather, forceStrike, weatherKinds, timeLabel, currentWeather, townTrack } from './weather.js';
import { initWisp, updateWisp, callWisp, wispInfo } from './wisp.js';
import { initBlackbox, noteGraphics, guarded, mark, endFrame } from './blackbox.js';
import { retire, sweepGpu, textureMB, gpuFreed } from './gpufree.js';
import { initGfxGuard, gfxStep } from './gfxguard.js';
import { frameStart, frameDraw, initPerf, updatePerf, setPerfOverlay, perfOverlayOn, toggleShadows } from './perf.js';
import { initParticles, updateParticles, clearParticles, updateTelegraphs, clearTelegraphs, updateFlashes, clearFlashes, spawnParticles, FX } from './gfx.js';
import {
  createPlayer, updatePlayer, spawnEnemiesForLevel, updateEnemies, updateProjs, updatePickups, updateChests,
  updateDoors, spawnChest, spawnBoss, updateBoss, damageEnemy, spawnPickup, claimSpoils, spawnPatrols, updateHunters,
  gainXp, applyLevelChoice, spawnEnemy, bossHooks,
} from './entities.js';
import { walkable } from './dungeon.js';
import { poll, In, CAM_YAW, CONTROLS, CONTROL_NAMES, cycleControlPreset } from './input.js';
import { updateMouse } from './mouse.js';
import { updateKbIntro, kbIntroInv, hideKbIntro } from './kbintro.js';
import { generateTown, buildTown, townArrival, makeTownPortal, themeTownPortal, useFountain, fountainUsed, animateTown, openAltar, openNpc, handleAltarInput } from './town.js';
import { rollModifiers, populateModifiers, applyModifierEnv, updateModifiers, modSummary, modDescriptions, setModifiers, setOmenRelight } from './modifiers.js';
import { applyCameraFeel, updateSplats, PREFS, cycleShakePref } from './juice.js';
import { luckState } from './upgrades.js';
import { latestSlot, newSeed, seedRandom, unseedRandom, tagLevel, saveNow, tickSave, clearSave, suspendSave, loadSave, restorePlayer, restoreDepth, restoreRun, depthRecord, keepWinner, useSlot, liveSlot, leaveSlot, markCheckpoint, checkpointAtGate, forgetStarts, rewindTo, hasCheckpoint, onHeroDeath, SAVE } from './save.js';
import { initSlots, newHero, openTitle, handleTitleInput, handleSlotsInput } from './slots.js';
import { achTick, achWin, crownLine, cheated, initAchievements, handleAchInput, seedFromSaves } from './achievements.js';
import { initLab, openLab, labTick, showRunExperiment } from './labui.js';
import { initTrial, openSetup as openTrialSetup, trialPanel, trialDepthStart, trialTick, trialOutcome, handleTrialInput, trialPending, trialResume, trialStop, applyKit, keepHero } from './trial.js';
import { initCompanions, updateCompanion, removeCompanion, companionState, petHurry, giveToPet, petForget } from './companion.js';
import { setRunExperiment, runExperiment, experimentSummary } from './tuning.js';
import { listLib, getLib, heroSheet } from './lab.js';
import { DEV, initDevToggle } from './dev.js';
import { initRunTools, openRunTools, handleRunTools, runToolsTick, addToolSection } from './runtools.js';
import { buildOf } from './trialmul.js';
import { isArchonTest } from './bosstest.js';
import { updateUniques, clearUniques, restUniques, uniqueToBuild, placeBuiltUnique, fetchUniqueRig } from './uniques.js';
import { initUniqueTools, uniqueDebug } from './uniquetools.js';
import { initHpGraph, hpGraphOn, setHpGraph } from './hpgraph.js';
import { initFightRec, tickFightRec, recOn, setRec, download as downloadFights } from './fightrec.js';
import { initAudio, unlockAudio, setTrack, updateAudio, sfx, toggleMute, AudioState, setAway, VOL, setVol, MUSIC_TRACKS, currentTrack, trackPos, nearSeam, currentSong, songAfter, songAt } from './audio.js';
import { updateBarks, barkTown, barkDepth, VOICE_PREFS, setHeroVoice } from './barks.js';
import { updateMassacre, endMassacre, resetMassacre } from './massacre.js';
import {
  updateHud, updateNums, clearNums, toast, showBanner, setLevelLabel, updateGlyphs, updateMinimap,
  openInventory, handleInventoryInput, show, classSel, renderClassSel, pathOpen, heroOpen, pauseSel, renderPause, renderRunStats,
  renderInventory, setInventoryRenderer, glyph, quickUpgrade,
} from './ui.js';
import { upgradeCount, gemUpgradeCount } from './inventory.js';
import { updateBigmap, toggleBigmap, BIGMAP, MAP_PREFS, setMapOpacity } from './bigmap.js';
import { isUpgrade } from './inventory.js';
import { preloadStory, playStory } from './story.js';
import { stageW, stageH, VIEW, UI_PREFS, stepUiScale, winW, winH, rightHalf, TOUCH } from './view.js';
import { initTouch, updateTouch, stepStick, stickLabel } from './touch.js';
import { startOpening, updateOpening, openingView, dropOpening } from './opening.js';
import { clearArchonFx } from './archonfx.js';
import { clearPyro } from './pyro.js';
import { startCredits, updateCredits, dropCredits } from './credits.js';
import { paradeView } from './parade.js';
import { initOneGame, gameAway } from './onegame.js';
import { sceneView, dropScene, DEATH } from './archonscenes.js';
import { initJudgement, updateJudgement, judgementInfo, judgementRows } from './judgement.js';
import { initNightmare, updateNightmare, nightmareInfo, stepNightmare, nightmareLabel } from './nightmare.js';
import { placeWaypoints, buildWaypoints, updateWaypoints, hideWaypoints } from './waypoints.js';

const $ = (id) => document.getElementById(id);
let renderer, scene, camera;
const camTarget = new THREE.Vector3();
const CAM_DIST_H = 17, CAM_H = 13.5;
const CAM_OFF = new THREE.Vector3(Math.sin(CAM_YAW) * CAM_DIST_H, CAM_H, Math.cos(CAM_YAW) * CAM_DIST_H);
const camOff = new THREE.Vector3();
let viewH = 15;
const HERO_LIGHT_OFF = new THREE.Vector3(CAM_OFF.x, 0, CAM_OFF.z).normalize().multiplyScalar(1.1);

function init() {
  renderer = new THREE.WebGLRenderer({ canvas: $('c'), antialias: false, powerPreference: 'high-performance' });
  initResScale(renderer); // the level's resolution, adaptive when the GPU can't keep up (resscale.js, ADR 0083)
  initUpscaler(); // FSR 1 brings it back to full resolution; antialiasing happens in its small picture (fsr.js, ADR 0113)
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x120d09, 26, 48);
  camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
  G.scene = scene; G.camera = camera; G.renderer = renderer;
  initBackdrop(renderer, scene); // animated sky in the void (scene.background)

  G.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1.2); scene.add(G.hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 1.5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(...(TOUCH.on ? [1024, 1024] : [2048, 2048]));
  Object.assign(sun.shadow.camera, { left: -20, right: 20, top: 20, bottom: -20, near: 1, far: 60 });
  sun.shadow.bias = -0.0008; sun.shadow.normalBias = 0.02;
  scene.add(sun, sun.target); G.sun = sun;
  G.plight = new THREE.PointLight(0xffaa55, 30, 12, 1.5); scene.add(G.plight); // the hero's own warm light
  initLighting(scene); // flickering torches with shadows, line-of-sight darkness (lighting.js)
  initWeather(scene); // the town's day-night cycle and weather (weather.js)
  initJudgement(scene); // Judgement's: the Eye, gold, ash, pointing statues, the verdict (judgement.js, ADR 0141)
  initNightmare(scene); // Nightmare's look: fog, drained colours, eyes, statues (nightmare.js, ADR 0135)
  initWisp(scene); // the guiding wisp that shows the way to the current objective (wisp.js)
  initPerf(); // F3: FPS overlay, F4: shadows on/off (perf.js)
  initHpGraph(); // F8 in dev mode: life graph for balancing (hpgraph.js)
  initRunLog({ heroSheet, isUpgrade, toast, slot: () => SAVE.slot, keepHero, deathFacts: () => ({ upgrades: upgradeCount(), gemUpgrades: gemUpgradeCount() }) }); // whole-run counts for balancing (runlog.js, ADR 0101)
  initFightRec(); // F6: fight recorder for Claude (fightrec.js, ADR 0048)

  // crash and freeze recorder (blackbox.js, ADR 0100)
  initBlackbox({ canvas: renderer.domElement, toast,
    info: () => { const g = renderer.getContext(); return { gpu: { ...renderer.info.memory, programs: renderer.info.programs?.length, buffer: `${g.drawingBufferWidth}x${g.drawingBufferHeight}`, scene: resInfo.scene, resizes: resInfo.changes, up: Math.round(performance.now() / 1000) } }; },
    more: () => ({ textureMB: textureMB(scene), freed: { ...gpuFreed } }) });
  // a lost graphics context: stand still, recover into the pause menu, or reload into the autosave (gfxguard.js, ADR 0112)
  initGfxGuard(renderer.domElement, { save: saveNow, report: noteGraphics, resume: () => { if (G.mode === 'play' && !G.lab) openPause(); } });
  initParticles(scene);
  initAudio();
  initOneGame({ leave: saveNow, silence: (on) => { setAway(on); if (on) window.__intro?.end(); } });
  initTouch({ pause: () => { if (G.mode === 'play' && !G.lab && !G.player?.dead) openPause(); }, resize });
  addEventListener('resize', resize); resize();
  for (const ev of ['pointerdown', 'pointerup', 'click']) addEventListener(ev, () => unlockAudio()); // a finger only counts once it is lifted
  addEventListener('keydown', () => unlockAudio());
  document.querySelectorAll('.hero').forEach((el) => el.addEventListener('click', () => { if (G.mode !== 'class') return; if (!heroOpen(el.dataset.hero)) { sfx('menu'); return; } const h = HERO_ORDER.indexOf(el.dataset.hero); if (classSel.h === h) startRun(classSel.path, classSel.hero); else { classSel.h = h; renderClassSel(); sfx('menu'); } }));
  $('dead').addEventListener('click', () => { if (G.mode === 'dead') deadPress(); });
  $('hcSel').addEventListener('click', () => { if (G.mode === 'class') toggleHardcore(); });
  $('winChoices').addEventListener('click', (ev) => { const o = ev.target.closest('.opt'); if (G.mode === 'win' && o) { winSel.i = +o.dataset.i; winConfirm(); } });
  $('diffSel').addEventListener('click', () => { if (G.mode === 'class') cycleDiff(1); });
  document.querySelectorAll('#pause .opt').forEach((el, i) => el.addEventListener('click', (ev) => {
    pauseSel.i = i; renderPause();
    if (rowSteps(i)) pauseSide(rightHalf(ev, el) ? 1 : -1);
    else pauseConfirm();
  }));
  $('soundHint').addEventListener('click', () => unlockAudio());
  $('muteBtn').addEventListener('click', (ev) => { ev.stopPropagation(); toggleMute(); renderMute(); });
  renderMute();
  // typing d-e-v on the title screen switches dev mode (dev.js, ADR 0041); the title menu shows or hides the Lab
  initDevToggle(() => G.mode === 'title', (on) => { openTitle(); toast(on ? 'Dev mode on: F2 debug menu, Balancing Lab' : 'Dev mode off', 'gold'); });

  setInventoryRenderer(renderInventory);
  initCompendium();
  renderVolumes();
  // title menu and save slots (slots.js): Continue, New hero, Save slots
  initAchievements(() => openTitle()); seedFromSaves();
  initSlots({ resume: continueSlot, fresh: (n) => { useSlot(n); goClassSelect(); }, lab: startLab, trial: () => openTrialSetup(), settings: openSettings });
  // the Balancing Lab (labui.js, ADR 0028) borrows the level and hero plumbing from here
  initCompanions(scene);
  initLab({ scene, teardown: teardownRun, applyLighting, heroHud, setDifficulty: (i) => { setDifficulty(i); diffI = i; }, openTitle, ready: () => (testLoad ? testLoad.rest : new Promise((r) => whenReady(everything(), r))) });
  // a reload mid-run (e.g. a new build was published) drops the hero back where they were (save.js): the
  // slot this tab was playing resumes straight away. A fresh visit shows the title with Continue.
  // Depth Trials (trial.js, ADR 0059): a reload during a trial starts it again from the depth's start
  setOmenRelight(() => applyLighting(G.biome)); // an omen stirred by the key mid-depth (ADR 0082)
  initRunTools({ restart: restartDepth, relight: () => applyLighting(G.biome) }); // F7 in a normal run (ADR 0087)
  initUniqueTools(); // its Unique boss section (ADR 0088)
  addToolSection({ id: 'judgement', title: 'Judgement effects', rows: judgementRows }); // each effect on its own (ADR 0141)
  initTrial({ runTools: openRunTools, begin: beginTrial, teardown: teardownRun, openTitle, leaveRun: () => { saveNow(); leaveSlot(); }, descend: () => zoneTravel(() => goToDepth(G.level + 1, 1), depthPack(G.level + 1, RUN.tier), 'Descending'), omens: (ids) => { setModifiers(ids); applyLighting(G.biome); } });
  const live = liveSlot();
  const wantLab = /[?&]lab\b/.test(location.search); // ?lab opens the Balancing Lab straight away
  bossHooks.opening = startOpening; bossHooks.gate = holdGate;
  const trialLive = !wantLab && trialPending();
  const newest = loadSave(latestSlot() || 1), begin = depthPack(1), cast = castPack();
  const resume = () => { $('loading').remove(); if (wantLab) startLab(); else if (trialLive && trialResume()) { /* the trial runs */ } else if (!(live && resumeRun(live))) { openTitle(); afterIntro(); } };
  // an intro may still cover the screen (window.__intro.finished, a promise): the title waits for its end, a run does not
  const first = () => { const intro = !live && !trialLive && !wantLab && window.__intro?.finished; if (intro) intro.then(resume, resume); else resume(); };
  boot(live ? savePack(loadSave(live)) : trialLive || wantLab ? [] : newest ? savePack(newest) : [...begin, ...cast], () => {
    if (testLoad && (live || trialLive) && !wantLab) testLoad.rest.then(first); else first();
    if (!live && !trialLive && !wantLab) ahead(begin, cast, townPack());
  });
  addEventListener('pagehide', () => saveNow());
  addEventListener('visibilitychange', () => { if (document.hidden) saveNow(); });
  requestAnimationFrame(loop);
}

function resize() {
  // the canvas covers the window (the backdrop fills it), the camera sees the 16:9 stage (ADR 0080)
  const w = stageW(), h = stageH();
  renderer.setSize(winW(), winH(), false);
  const aspect = w / h;
  viewH = aspect < 1 ? 20 : 16;
  camera.left = -viewH * aspect / 2; camera.right = viewH * aspect / 2;
  camera.top = viewH / 2; camera.bottom = -viewH / 2;
  camera.updateProjectionMatrix();
  resizeBackdrop(renderer);
}

// ---------------------------------------------------------------- run / level flow
// the title stands behind the intro's last flash (ADR 0145): it settles into place, and its song waits for the last blow
function afterIntro() {
  const it = window.__intro; if (!it) return;
  if (it.sound) unlockAudio();
  const wait = (it.songAt - performance.now()) / 1000;
  if (!(wait > 0)) return; // skipped, or the game took longer than the film
  songAfter('title', wait, it.rise);
  $('title').classList.add('arrive'); setTimeout(() => $('title').classList.remove('arrive'), 2800);
}
// The depth is rebuilt from its seed, so everything it shows must be there first, as it was then: whoever builds a depth
// or the town waits for its pack (packs.js, ADR 0146).
// the Balancing Lab may show any foe
function startLab() { G.mode = 'loading'; whenReady(everything(), () => openLab(), 'Loading every foe'); }
// Continue / pick a slot on the title: resume that slot's run
function continueSlot(n) {
  unlockAudio();
  G.mode = 'loading';
  show('title', false); show('slots', false);
  const go = () => { if (!resumeRun(n)) openTitle(); };
  if (testLoad) testLoad.rest.then(go); else whenReady(savePack(loadSave(n)), go, 'Back to your run');
}
// pause -> Save and quit to title: the run stays in its slot
function quitToTitle() {
  saveNow(); leaveSlot();
  teardownRun();
  openTitle();
}
// drop the run in play (player, depth, town) so another one can be resumed or started
function teardownRun() {
  dropCredits(); dropOpening(); dropScene(); clearArchonFx(); clearPyro();
  dropLeg();
  disposeZone(G.townStash); disposeZone(G.dungeonStash);
  try { disposeLevel(); } catch (e) { /* nothing built */ }
  G.levelGroup = null; G.built = null; G.map = null; G.boss = null;
  G.townStash = null; G.dungeonStash = null; G.portal = null; G.zone = 'dungeon'; G.channel = null; G.stairWalk = null;
  if (G.player) scene.remove(G.player.model.group);
  G.player = null;
  removeCompanion();
}

// a new hero for the current slot (SAVE.slot): the run in it is over, abandoned or the slot was empty
function goClassSelect() {
  endLeg('abandoned');
  unlockAudio(); setTrack('title'); // also after a death or a victory
  clearSave(); // the run is over or abandoned
  for (const id of ['title', 'slots', 'dead', 'win', 'pause', 'inv']) show(id, false);
  diffI = 0; // every hero starts on Normal; dev mode picks another tier on purpose, never by leftover
  G.mode = 'class'; show('classSel'); renderClassSel(); renderDiffSel(); renderHcSel(); sfx('confirm');
  $('hud').classList.remove('show');
  preloadStory(diffI);
}

// ---------------------------------------------------------------- difficulty tiers
// Normal -> Nightmare -> Judgement, front to back (ADR 0134): every hero starts on Normal, and only the hero who beats
// the Archon ascends into the next tier, with all their gear. Dev mode may start a new hero on any tier.
let diffI = 0;
function renderDiffSel() {
  if (!DEV) diffI = 0;
  const el = $('diffSel'), d = DIFFICULTIES[diffI], name = (t) => `<span style="color:${t.css}">${t.name}</span>`;
  el.classList.add('show'); el.classList.toggle('fixed', !DEV);
  el.style.setProperty('--dc', d.css);
  el.innerHTML = DEV
    ? `${glyph('nav')} Difficulty: ◀ <b>${d.name}</b> ▶<div class="blurb">${d.blurb} Dev mode: players always start on ${DIFFICULTIES[0].name}.</div>`
    : `Difficulty: <b>${d.name}</b><div class="blurb">Every hero starts here. Slay the Archon and ascend with the same hero into ${DIFFICULTIES.slice(1).map(name).join(', then ')}.</div>`;
}
function cycleDiff(dir) {
  if (!DEV) return;
  const n = DIFFICULTIES.length;
  diffI = (diffI + dir + n) % n; renderDiffSel(); sfx('menu');
}
function setDifficulty(i) {
  RUN.tier = i; RUN.diff = DIFFICULTIES[i];
  updateRunBadge();
}
// the HUD badge: the difficulty past Normal, and Hardcore (ADR 0086)
function updateRunBadge() {
  const b = $('diffBadge'), hc = !!(G.run?.hardcore && G.player);
  b.textContent = hc ? (RUN.tier > 0 ? `${RUN.diff.name} · ☠ Hardcore` : '☠ Hardcore') : RUN.diff.name;
  b.style.color = RUN.diff.css;
  b.classList.toggle('show', RUN.tier > 0 || hc);
}

// ---------------------------------------------------------------- Hardcore (ADR 0086)
// A run normally rises again at the start of the depth it fell on (save.js checkpoints). Hardcore is chosen when the
// run begins and can't be changed later: one life, death ends the run and empties its slot. It earns its own
// achievements.
let hcPick = false;
function renderHcSel() {
  const el = $('hcSel');
  el.classList.toggle('on', hcPick);
  el.innerHTML = `${glyph('lockItem')} Hardcore: <b>${hcPick ? 'On' : 'Off'}</b><div class="blurb">${hcPick
    ? 'One life. If your hero falls, the run is over and the slot is emptied. Hardcore runs earn their own achievements.'
    : 'If your hero falls, they rise again at the start of that depth, as they were when they arrived there. In the Archon’s fight they rise right before his gate.'}</div>`;
}
function toggleHardcore() { hcPick = !hcPick; renderHcSel(); sfx('menu'); }

// ---------------------------------------------------------------- death (ADR 0086)
// what the death screen offers: rise again at the depth's checkpoint, or (Hardcore, or no checkpoint) a new hero
let riseDepth = 0;
function showDeath() {
  riseDepth = onHeroDeath();
  if (riseDepth) G.run.deaths = (G.run.deaths || 0) + 1; // the run stats below count this one
  G.mode = 'dead'; renderRunStats('deadStats', !!riseDepth); show('dead'); $('hud').classList.remove('show');
  $('deadTitle').textContent = riseDepth ? 'You have fallen' : G.run?.hardcore ? 'Your legend ends here' : 'You have fallen';
  const atGate = !!riseDepth && checkpointAtGate(); // the point of no return (ADR 0133)
  const hint = riseDepth
    ? `Press ${glyph('confirm')} to rise again ${atGate ? 'right before the Archon’s gate' : `at the start of depth ${riseDepth}`} · ${glyph('back')} title<div class="muted small">Everything won ${atGate ? 'since you last stood there' : 'on this depth since you arrived'} is lost: loot, experience and dust.</div>`
    : `Press ${glyph('confirm')} to begin a new descent · ${glyph('back')} title${G.run?.hardcore ? '<div class="muted small">Hardcore: this run is over.</div>' : ''}`;
  // the facts come one by one; the first press shows them all, only the next one rises
  $('deadHint').innerHTML = `Press ${glyph('confirm')} to show everything · ${glyph('back')} title`;
  renderPostMortem('deadPm', 'deadHits', { upgrades: upgradeCount(), gemUpgrades: gemUpgradeCount() }, () => { $('deadHint').innerHTML = hint; });
}
// The hero stands before the Archon's gate, ready to open it (entities.js updateDoors): the run's checkpoint moves here
function holdGate() {
  if (G.lab || G.trial) return;
  markCheckpoint(false, true);
  if (!saveNow() || G.run.hardcore || G.map.gateTold) return;
  G.map.gateTold = true;
  toast('The point of no return. If the Archon fells you, you rise again right here.', 'gold');
}
function deadPress() { if (revealing()) skipReveal(); else deadConfirm(); }
function deadConfirm() {
  if (!riseDepth) { goClassSelect(); return; }
  const n = SAVE.slot;
  teardownRun();
  G.mode = 'loading';
  whenReady(savePack(loadSave(n)), () => { if (!resumeRun(n, { rise: true })) openTitle(); }, 'Rising again');
}
// the playtest tools (runtools.js, ADR 0087): play depth L again from its start, as the hero was then
function restartDepth(L) {
  if (!DEV || !G.player || G.lab || G.trial) return false;
  if (G.run.hardcore) cheated(); // a second chance a Hardcore run doesn't have
  if (!rewindTo(L)) return false;
  endLeg('restart');
  const n = SAVE.slot;
  teardownRun();
  G.mode = 'loading';
  whenReady(savePack(loadSave(n)), () => { if (!resumeRun(n, { rise: true, restart: true })) openTitle(); }, `Back to depth ${L}`);
  return true;
}
const winSel = { i: 0, opts: [] };
function showWin() {
  const next = DIFFICULTIES[RUN.tier + 1];
  let fresh = false;
  claimSpoils(true); // before the hero is saved for the next difficulty (ADR 0150)
  if (!G.trial) { // the win counts now, whatever happens during the credits
    endLeg('won');
    achWin(); // before clearSave: the hero's gems still count
    fresh = next && unlockTier(RUN.tier + 1);
    // the won run is over; its hero waits in the slot at the start of the next tier, whatever happens now (ADR 0134)
    if (next) keepWinner(ascendedRun()); else clearSave();
  }
  const end = () => { if (!G.trial || !trialOutcome('won')) winScreen(next, fresh); };
  if (!startCredits(end)) end(); // the song plays out over the credits (credits.js, ADR 0124)
}
function winScreen(next, fresh) {
  G.mode = 'win'; renderRunStats('winStats'); show('win'); sfx('victory'); $('hud').classList.remove('show');
  setTrack('heaven');
  $('winText').innerHTML = next
    ? `Seraphfall is no more. Light returns to the halls above.<span class="unlock">${fresh ? 'Unlocked' : 'Waiting for you'}: <b style="color:${next.css}">${next.name}</b>. ${next.blurb}</span>${G.trial ? '' : '<span class="unlock">Only this hero can enter it. Saved: they wait in their slot until you ascend.</span>'}`
    : G.boss?.apotheosis
      ? 'Judgement is passed, and you left no one behind. You rose where the Archon fell.'
      : 'Judgement is passed. You walked through every hell there is, and heaven sings your name.';
  if (G.boss?.thorough && !G.boss.secret) $('winText').innerHTML += '<span class="unlock">Something old still breathes in the depths. The Archon took its last words with it.</span>';
  const crown = G.trial ? '' : crownLine();
  if (crown) $('winText').innerHTML += `<span class="unlock crown${next ? '' : ' won'}">${crown}</span>`;
  winSel.opts = next
    ? [{ label: `Ascend into ${next.name} with this hero`, run: ascend }, { label: 'Begin anew with a new hero', run: anotherHero }]
    : [{ label: 'Begin anew', run: goClassSelect }];
  winSel.i = 0; renderWin();
}
function renderWin() {
  $('winChoices').innerHTML = winSel.opts.map((o, i) => `<div class="opt ${i === winSel.i ? 'sel' : ''}" data-i="${i}">${i === winSel.i ? glyph('confirm') + ' ' : ''}${o.label}</div>`).join('');
}
function winConfirm() { const o = winSel.opts[winSel.i]; if (o) { show('win', false); o.run(); } }
// a new hero while the winner waits in their slot: the next free one, or the slot screen when all are taken
function anotherHero() { leaveSlot(); teardownRun(); newHero(); }
// what the run of an ascended hero starts with: dust, Hardcore, and what this hero has said and met (barks, Uniques), the difficulties cleared to the full (achievements.js)
const ascendedRun = () => ({ uberFree: true, kills: 0, dust: G.run.dust ?? 0, hardcore: !!G.run.hardcore, ...(G.run.full ? { full: G.run.full } : {}), ...(G.run.barks ? { barks: G.run.barks } : {}), ...(G.run.uniques ? { uniques: G.run.uniques } : {}) });
// carry the winning hero, gear, bag and dust into the next tier, from depth 1
function ascend() {
  unlockAudio(); sfx('confirm');
  G.mode = 'loading';
  whenReady(depthPack(1, RUN.tier + 1), ascendNow, 'Ascending');
}
function ascendNow() {
  diffI = RUN.tier + 1; setDifficulty(diffI);
  const p = G.player;
  p.dead = false; p.deadT = 0; p.model.body.rotation.x = 0; p.model.body.position.y = 0;
  p.hp = p.stats.maxHp; p.mana = p.stats.maxMana;
  disposeZone(G.townStash); disposeZone(G.dungeonStash);
  if (G.zone === 'town') { disposeLevel(); G.levelGroup = null; G.built = null; }
  G.townStash = null; G.dungeonStash = null; G.portal = null; G.zone = 'dungeon'; G.channel = null;
  clearRecap(); clearPostMortem(); resetMassacre(); G.run = { ...ascendedRun(), startTime: performance.now() };
  G.deepest = 1; G.fountainUsed = new Set(); G.depths = {};
  $('hud').classList.add('show'); updateRunBadge();
  loadLevel(1); beginLeg('ascend');
  G.mode = 'play'; forgetStarts(); markCheckpoint(true); saveNow();
  setTimeout(() => toast(`${RUN.diff.name}: ${RUN.diff.blurb}`, 'boss'), 2000);
}

// a Depth Trial (trial.js, ADR 0059): a fresh hero with the trial's level and gear, straight onto its depth
function beginTrial(t) {
  unlockAudio(); G.mode = 'loading';
  whenReady([...heroPack(t.path, t.hero), ...depthPack(t.depth, t.tier)], () => beginTrialNow(t), `Loading depth ${t.depth}`);
}
function beginTrialNow(t) {
  for (const id of ['title', 'slots', 'classSel', 'dead', 'win', 'pause', 'inv', 'debug', 'levelup']) show(id, false);
  if (G.player) teardownRun();
  diffI = t.tier; setDifficulty(t.tier);
  const p = createPlayer(t.path, t.hero);
  scene.add(p.model.group);
  applyKit(p, t.ch);
  G.townStash = null; G.dungeonStash = null; G.portal = null; G.zone = 'dungeon'; G.channel = null;
  clearRecap(); clearPostMortem(); resetMassacre(); G.run = { uberFree: true, kills: 0, startTime: performance.now(), dust: t.ch?.carry?.dust || 0 };
  G.deepest = t.depth; G.fountainUsed = new Set(); G.depths = {};
  heroHud(p);
  loadLevel(t.depth, t.seed);
  G.mode = 'play';
}

function startRun(path, hero = null) {
  if (!pathOpen(path)) return; // still in the works (ADR 0057): only dev mode starts it
  trialStop();
  unlockAudio(); sfx('confirm');
  setDifficulty(DEV ? diffI : 0); // the harder tiers are only reached by ascending (ADR 0134)
  show('classSel', false); G.mode = 'loading';
  const film = playStory(RUN.tier), go = () => startNow(path, hero); // the story film covers the loading (ADR 0154)
  whenReady([...heroPack(path, hero), ...depthPack(1, RUN.tier)], () => (film ? film.then(go) : go()), 'Entering depth 1');
}
function startNow(path, hero) {
  if (G.player) scene.remove(G.player.model.group);
  const p = createPlayer(path, hero); // the hero: look and feel only, same rules as the path
  scene.add(p.model.group);
  disposeZone(G.townStash); disposeZone(G.dungeonStash);
  if (G.zone === 'town') { disposeLevel(); G.levelGroup = null; G.built = null; }
  G.townStash = null; G.dungeonStash = null; G.portal = null; G.zone = 'dungeon'; G.channel = null;
  clearRecap(); clearPostMortem(); resetMassacre(); G.run = { uberFree: true, kills: 0, startTime: performance.now(), dust: 0, hardcore: hcPick };
  G.deepest = 1; G.fountainUsed = new Set(); G.depths = {};
  heroHud(p); updateRunBadge();
  loadLevel(1); beginLeg('start');
  G.mode = 'play';
  forgetStarts(); markCheckpoint(true); // depth 1 is the run's first checkpoint (ADR 0086)
  saveNow();
}
function heroHud(p) {
  G.plight.color.set(PATHS[p.path].color).lerp(new THREE.Color(0xffffff), 0.6);
  $('hud').classList.add('show');
  $('pathBadge').textContent = heroName(p); delete $('skSword').dataset.k;
  $('pathBadge').style.background = PATHS[p.path].css;
}

// ---------------------------------------------------------------- resume after a reload (save.js)
// opts.rise: the hero fell and rises again from the slot's checkpoint (ADR 0086): straight into play, no pause
function resumeRun(slot, opts = {}) {
  trialStop();
  useSlot(slot);
  const s = loadSave();
  if (!s) return false;
  if (!pathOpen(s.player?.path)) return false; // a run of a hero still in the works waits for dev mode (ADR 0057)
  if (G.player) teardownRun();
  for (const id of ['title', 'slots', 'classSel', 'dead', 'win']) show(id, false);
  suspendSave(true);
  try {
    diffI = Math.min(s.tier || 0, DIFFICULTIES.length - 1); setDifficulty(diffI);
    const p = createPlayer(s.player.path, s.player.hero ?? null);
    restorePlayer(p, s.player);
    scene.add(p.model.group);
    G.townStash = null; G.dungeonStash = null; G.portal = null; G.zone = 'dungeon'; G.channel = null;
    clearRecap(); clearPostMortem(); resetMassacre(); G.run = { kills: 0, startTime: performance.now(), dust: 0, tune: s.run?.tune };
    G.deepest = s.deepest || s.level; G.fountainUsed = new Set(s.fountain || []);
    G.depths = s.depths && typeof s.depths === 'object' ? s.depths : {};
    heroHud(p);
    loadLevel(s.level, s.seed, { reset: !!s.reset, revisit: !s.ascend, build: s.build });
    const exact = restoreDepth(s);
    restoreRun(s, exact);
    G.deepest = Math.max(G.deepest, s.deepest || 1);
    if (exact) {
      if (Array.isArray(s.mods)) { setModifiers(s.mods, s.modNew); applyLighting(G.biome); }
      if (s.portal) openPortalAt(s.portal.x, s.portal.z);
      if (walkable(s.player.x, s.player.z)) placePlayer(s.player.x, s.player.z);
      else placeAtEntrance();
      G.portalArmed = false;
      if (s.inTown && G.portal) enterTown();
    }
    // fallen to the Archon and back before his gate (ADR 0133): at full strength, or a hero who came there spent would be stuck
    const atGate = exact && !!s.gate;
    if (atGate) { p.hp = p.stats.maxHp; p.mana = p.stats.maxMana; G.map.gateTold = true; }
    beginLeg(s.ascend ? 'ascend' : opts.restart ? 'restart' : opts.rise ? (atGate ? 'gate' : 'rise') : 'resume');
    updateMinimap(0, true); updateHud(); updateRunBadge();
    if (opts.rise) {
      G.mode = 'play'; G.player.iframes = 2;
      setTimeout(() => toast(opts.restart ? `Back at the start of depth ${s.level}.` : atGate ? 'You rise again before the Archon’s gate.' : `You rise again at the start of depth ${s.level}.`, 'gold'), 900);
    } else {
      // resume paused: nothing gets a free hit while the page was reloading
      pauseMenu('pause');
      setTimeout(() => toast(s.ascend ? `${RUN.diff.name}: ${RUN.diff.blurb}` : exact ? 'Run restored. Resume when you are ready.' : 'Run restored. This depth was reshaped by a new build: you start at its entrance.', 'gold'), 700);
    }
    suspendSave(false);
    if (!hasCheckpoint()) markCheckpoint(!!s.ascend); // runs saved before checkpoints: this spot is their first one
    saveNow();
    return true;
  } catch (e) {
    console.warn('[save] could not resume the saved run', e);
    unseedRandom();
    suspendSave(false);
    leaveSlot(); // the run stays in its slot (ADR 0142): a fault of this build must not cost the player the hero
    if (G.player) { scene.remove(G.player.model.group); }
    try { disposeLevel(); disposeGroup(G.levelGroup, G.built); } catch (e2) { /* nothing built yet */ }
    G.player = null; G.map = null; G.levelGroup = null; G.built = null;
    $('hud').classList.remove('show');
    show('pause', false);
    setTimeout(() => toast('This run could not be restored. It is kept in its slot.', 'warn'), 700);
    return false;
  }
}

function disposeGroup(group, built) {
  if (!group) return;
  scene.remove(group); retire(group); // its graphics memory goes back once the next level stands (gpufree.js, ADR 0112)
  if (built) for (const m of built.mats) { for (const k of ['floor', 'wall', 'cap']) { forgetSurface(m[k]); m[k].dispose(); } }
  group.traverse((o) => { if (o.isInstancedMesh) o.dispose(); });
}
function disposeLevel() {
  disposeGroup(G.levelGroup, G.built);
  G.enemies = []; G.projs = []; G.pickups = []; G.chests = []; G.doors = [];
  clearTelegraphs(); clearParticles(); clearFlashes(); clearNums(); clearUniques();
}

// ---------------------------------------------------------------- zones (dungeon <-> town)
// The current zone lives in G. Switching parks it in a stash so the dungeon depth stays exactly
// as the player left it (enemies, loot, cleared rooms, the open town portal).
const ZONE_KEYS = ['map', 'built', 'levelGroup', 'doors', 'enemies', 'projs', 'pickups', 'chests', 'boss', 'bossActive', '_corrK', '_bossCleansed', 'revealed', 'hunt', 'biome', 'flow'];
function stashZone() {
  const z = {}; for (const k of ZONE_KEYS) z[k] = G[k];
  z.pos = G.player.pos.clone();
  scene.remove(G.levelGroup);
  clearTelegraphs(); clearParticles(); clearFlashes(); clearNums();
  G.flow = null;
  return z;
}
function restoreZone(z) {
  for (const k of ZONE_KEYS) G[k] = z[k];
  scene.add(G.levelGroup);
}
// everything that is still part of the game: the scene and the parked zones
function sweepLevel() { sweepGpu([scene, G.dungeonStash?.levelGroup, G.townStash?.levelGroup]); }
function disposeZone(z) { if (z) disposeGroup(z.levelGroup, z.built); }
function applyLighting(b) {
  G.hemi.color.set(b.hemiSky); G.hemi.groundColor.set(b.hemiGround); G.hemi.intensity = b.hemiI;
  G.sun.color.set(b.sun); G.sun.intensity = b.sunI;
  G.plight.intensity = b.plightI;
  G.skyDim = 0;
  applyAtmosphere(b.id === 'heaven' ? (G._corrK ?? 0) : 1);
  applyModifierEnv();
}
function placePlayer(x, z) {
  const p = G.player;
  p.pos.set(x, 0, z); p.dodgeT = 0; p.atkT = 0; p.kbx = p.kbz = 0; p.iframes = 1.0;
  camTarget.copy(p.pos);
  computeFlow(p.pos.x, p.pos.z);
}

function enterTown() {
  endMassacre(); restUniques(); // a Unique boss does not stay wounded (ADR 0088)
  G.dungeonStash = stashZone();
  if (G.townStash) restoreZone(G.townStash);
  else {
    const map = generateTown();
    G.map = map; G.biome = map.biome; G.built = buildTown(map); G.levelGroup = G.built.group; G.doors = [];
    G.enemies = []; G.projs = []; G.pickups = []; G.chests = []; G.boss = null; G.bossActive = false; G.hunt = null;
    G.revealed = new Uint8Array(W * H).fill(1);
    scene.add(G.levelGroup);
  }
  G.townStash = null; G.zone = 'town';
  themeTownPortal(biomeFor(G.level)); // the way back looks like the depth it leads to
  applyLighting(G.biome);
  const a = townArrival(); placePlayer(a.x, a.z);
  G.portalArmed = false;
  setTrack(townTrack());
  setLevelLabel(`Emberhold · portal to depth ${G.level}`);
  showBanner('Emberhold', 'A moment of rest');
  if (!G._townHinted) { G._townHinted = true; setTimeout(() => toast('Rest here, then step back through the portal to return to the depth you left.', 'gold'), 1600); }
  updateMinimap(0, true);
}
function leaveTown() {
  G.townStash = stashZone();
  restoreZone(G.dungeonStash); G.dungeonStash = null; G.zone = 'dungeon';
  applyLighting(G.biome);
  placePlayer(G.portal.x, G.portal.z);
  G.portalArmed = false;
  setTrack(G.biome.music);
  setLevelLabel(levelLabel());
  updateMinimap(0, true);
}
function zoneTravel(fn, need = fn === enterTown ? townPack() : [], why = 'Opening the portal') {
  if (G.mode !== 'play') return;
  G.mode = 'transition'; sfx('stairs'); G.channel = null;
  $('fade').classList.add('on');
  setTimeout(() => whenReady(need, () => { fn(); if (fn === enterTown) barkTown(); $('fade').classList.remove('on'); G.mode = 'play'; saveNow(); }, why), 650);
}
// fast travel between the waypoint pillars of a depth: a short fade, the hero reappears in front of the pillar
function waypointTravel(x, z, arrived) {
  if (G.mode !== 'play') return;
  G.mode = 'transition'; G.channel = null; hideWaypoints();
  $('fade').classList.add('on');
  setTimeout(() => {
    placePlayer(x, z); G.player.face = 0;
    updateMinimap(0, true);
    $('fade').classList.remove('on'); G.mode = 'play';
    arrived?.(); saveNow();
  }, 650);
}
// the town portal of this depth at a spot (also used to put a saved one back)
function openPortalAt(x, z) {
  if (G.portal) G.levelGroup.remove(G.portal.mesh);
  const m = makeTownPortal(G.biome); m.position.set(x, 0, z);
  G.levelGroup.add(m); G.built.decor.push(m);
  G.portal = { x, z, mesh: m, level: G.level };
}
function openPortalHere() {
  const p = G.player;
  openPortalAt(p.pos.x, p.pos.z);
  const c = portalColors(G.biome);
  FX.rise(p.pos.x, p.pos.z, c, 30, 1.2);
  spawnParticles(p.pos.x, 1.2, p.pos.z, 1, c[0], { tex: 'flare', speed: 0, up: 0, life: 0.5, size: 1.2, spread: 0 });
  spawnParticles(p.pos.x, 0.06, p.pos.z, 1, c[0], { tex: 'rune', speed: 0, up: 0, life: 1.0, size: 1.6, spread: 0 });
}
function portalBlocked() {
  const p = G.player;
  if (G.map.isTown) return 'You are already in town';
  if (G.bossActive) return 'The Archon’s power seals this place';
  if (G.enemies.some((e) => e.active && !e.dead && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < TOWN.portalAlertRange)) return 'Too dangerous: enemies are hunting you';
  return null;
}
function updatePortal(dt) {
  const p = G.player;
  G.portalWhy = p.dead ? 'dead' : portalBlocked(); // greys the portal skill slot
  // channel a new portal
  if (In.pressed.portal && !p.dead && !G.channel) {
    const why = portalBlocked();
    if (why) { toast(why, 'warn'); sfx('menu'); }
    else { G.channel = { t: 0, hp: p.hp }; sfx('spell'); }
  }
  if (G.channel) {
    const c = G.channel;
    const moved = Math.hypot(In.move.x, In.move.y) > 0.25 || In.pressed.attack || In.pressed.dodge || In.pressed.spell || In.held.bow;
    if (moved || p.hp < c.hp || p.dead || portalBlocked()) { G.channel = null; toast('Portal interrupted'); }
    else {
      c.t += dt;
      if (Math.random() < 0.6) spawnParticles(p.pos.x + (Math.random() - 0.5) * 1.6, 0.1, p.pos.z + (Math.random() - 0.5) * 1.6, 1, portalColors(G.biome), { tex: 'ember', speed: 0.3, up: 3, grav: -1, life: 0.7, size: 0.08 });
      if (c.t >= TOWN.portalChannel) { openPortalHere(); zoneTravel(enterTown); }
    }
  }
  $('channel').classList.toggle('show', !!G.channel);
  if (G.channel) $('channelFill').style.width = `${Math.min(100, G.channel.t / TOWN.portalChannel * 100)}%`;
  // walk into a portal
  const target = G.map.isTown ? G.built.town.spots.portal : G.portal && G.portal.level === G.level ? [G.portal.x, G.portal.z] : null;
  if (target && !G.channel) {
    const d = Math.hypot(p.pos.x - target[0], p.pos.z - target[1]);
    if (!G.portalArmed) { if (d > 1.6) G.portalArmed = true; }
    else if (d < 0.75 && !p.dead) zoneTravel(G.map.isTown ? leaveTown : enterTown);
  }
}
const NEAR = 1.75;
function townInteract() {
  // returns true when the press was used for an interaction (so the sword doesn't swing)
  const p = G.player, tw = G.built.town;
  let near = null, nd = NEAR;
  for (const o of tw.interact) { const d = Math.hypot(p.pos.x - o.x, p.pos.z - o.z) - (o.r ? o.r - NEAR : 0); if (d < nd) { nd = d; near = o; } }
  const pr = $('prompt');
  if (near) {
    const label = near.id === 'fountain' && fountainUsed() ? 'The fountain lies still' : near.label;
    const html = `${glyph('interact')} ${label}`;
    if (pr.dataset.k !== html) { pr.innerHTML = html; pr.dataset.k = html; }
    pr.classList.add('show');
  } else pr.classList.remove('show');
  // every key that says "use" talks: pad A, F, Enter, J, the attack button, a click on the NPC (mouse.js), ADR 0072
  if (!near || !(In.pressed.attack || In.pressed.interact)) return false;
  if (near.id === 'fountain') useFountain();
  else { pr.classList.remove('show'); if (near.npc) openNpc(near.npc); else openAltar(near.id); }
  return true;
}
const diffTag = () => (RUN.tier ? ` · ${RUN.diff.name}` : '');
const levelLabel = () => `Depth ${G.level} · ${G.map.isBoss ? 'The Archon’s Sanctum' : G.biome.title}${diffTag()}`;

// opts.revisit: the hero has been on this depth before (no first-visit hints);
// opts.reset: the depth was forgotten and rebuilt (no top-end loot there, see LOOT_CAP and ADR 0012)
function loadLevel(L, seed = newSeed(), opts = {}) {
  dropCredits(); dropOpening(); dropScene(); clearArchonFx(); clearPyro(); G._radiant = 0; G._openView = 0; G.skyTurn = 0; // the Archon's opening (opening.js)
  endMassacre(); // a streak that already earned its dust pays out before the depth changes
  if (G.zone === 'town') {
    // leaving the town for a different depth: drop the town (it is rebuilt on the next visit)
    disposeLevel(); G.levelGroup = null; G.built = null;
    G.zone = 'dungeon';
  }
  disposeZone(G.dungeonStash); G.dungeonStash = null; G.townStash = null;
  G.portal = null; G.channel = null; G.stairWalk = null; G.stairsArmed = false;
  disposeLevel();
  G.deepest = Math.max(G.deepest || 1, L);
  G.depthReset = !!opts.reset;
  LOOT_CAP.il = G.depthReset ? lootLevel(L) : 0;
  // the depth is built from a seed, so a saved run can rebuild it exactly (save.js)
  G.levelSeed = seed; seedRandom(seed);
  // what the depth is built with: its shipped tuning or the run's own (ADR 0087); a rebuilt depth keeps what it had
  G.levelBuild = opts.build || buildOf(RUN.tier, L, G.run?.tune);
  if (!opts.build) G.levelBuild.nasty = 1; // the omen pool of this depth knows Nasty Surprise (modifiers.js)
  if (!opts.build) G.levelBuild.d8 = 1; // the Archon's depth rolls omens too (modifiers.js, ADR 0114)
  if (!opts.build) G.levelBuild.dark = 1; // Lights Out is drawn in heaven only (modifiers.js, ADR 0107)
  const uq = uniqueToBuild(G.levelBuild, L, !!opts.build); // its Unique boss, if it has one (ADR 0088)
  if (uq) fetchUniqueRig(uq);
  if (uq) G.levelBuild.uq = uq;
  const map = generate(L, { lair: G.levelBuild.uq });
  map.doorsOpen = false;
  G.map = map; G.level = L; G.biome = biomeFor(L);
  G._bossDark = 0; G.gaze = 0; G.keyHeld = false; G.atGate = false; G.boss = null; G.bossActive = false; G._corrK = 0; G._bossCleansed = false;
  G.revealed = new Uint8Array(W * H);
  rollModifiers(L, map.isBoss);
  // each step gets its own stream: a step that draws a different amount (first-time caches) can't shift the next
  seedRandom(seed + 1);
  const built = buildLevel(map);
  G.built = built; G.levelGroup = built.group; G.doors = built.doors;
  // omen fountains and healing springs (shrines.js, ADR 0085): placed before the foes, on their own stream
  seedRandom(seed + 6); placeShrines(map, built, L);
  scene.add(built.group);
  const b = G.biome;
  G._corrK = 0;
  applyLighting(b);
  // player: at the foot of the stairs up (or the start room's centre on depth 1)
  const st = map.rooms[map.start];
  const p = G.player;
  if (map.stairsUp) p.pos.set(map.stairsUp.arrive.x, 0, map.stairsUp.arrive.z);
  else p.pos.set(Math.floor(st.cx), 0, Math.floor(st.cy));
  p.dodgeT = 0; p.atkT = 0; p.kbx = p.kbz = 0; p.iframes = 1.0;
  camTarget.copy(p.pos);
  if (b.id === 'heaven') st.cleanseT = 99;
  if (!G.trial?.boss) { // the boss test (bosstest.js): nobody but the boss
    seedRandom(seed + 2); spawnEnemiesForLevel();
    seedRandom(seed + 3); spawnPatrols();
    seedRandom(seed + 4); populateModifiers();
  }
  G.hunt = null;
  seedRandom(seed + 5);
  if (map.isBoss && (!G.trial?.boss || isArchonTest(G.trial.boss))) spawnBoss(map.rooms[map.stairs]);
  unseedRandom();
  // waypoint pillars (ADR 0084): placed from the seeded level and its named elites, no randomness of their own
  placeWaypoints(map, G.enemies); buildWaypoints(map, G.levelGroup, built.decor, b);
  tagLevel();
  placeBuiltUnique(); // after tagLevel: its death is kept in the run, not with the depth's foes
  if (G.trial && map.stairsUp) shutStairsUp(map, G.built.stairsUp, b); // a trial is this one depth: no way back up (ADR 0059)
  computeFlow(p.pos.x, p.pos.z);
  setTrack(b.music);
  const name = map.isBoss ? 'The Archon’s Sanctum' : b.title;
  setLevelLabel(levelLabel());
  const omens = modSummary();
  showBanner(name, (L === MAX_LEVEL ? `Depth ${L} — the final trial` : `Depth ${L} of ${MAX_LEVEL}`) + diffTag() + (omens ? `  ·  ${omens}` : ''));
  if (!opts.revisit) {
    barkDepth(L); // the hero's line for a depth he sees for the first time (barks.js, ADR 0108)
    modDescriptions().forEach((m, i) => setTimeout(() => toast(m.text, m.kind === 'boon' ? 'gold' : 'warn'), 3400 + i * 900));
    if (L === 1) setTimeout(() => toast('Find the Uber Elite who carries the key, take it, open the sealed gate.'), 1800);
    if (b.id === 'heaven' && L === 7) setTimeout(() => toast('Heaven lies corrupted. Clear each hall to cleanse it.', 'gold'), 1800);
  }
  sweepLevel();
  updateMinimap(0, true);
  updateHud();
  // fetched while the hero plays, built when he pauses or gets there: himself and his pet, the town, the next depth
  // (this depth first: normally all there, unless the line went dead on the way in)
  ahead(depthPack(L, RUN.tier), heroPack(p.path, p.hero), townPack(), L < MAX_LEVEL ? depthPack(L + 1, RUN.tier) : []);
  trialDepthStart(L, opts); // Depth Trials: the trial's depth starts, or a dev run's snapshot of it
  saveNow();
}

// ---------------------------------------------------------------- stairs between depths (stairs.js, ADR 0012)
// dir +1 = down, -1 = up. With stairs the hero walks the steps while the screen fades; a portal (heaven) just fades.
function takeStairs(dir) {
  if (G.mode !== 'play') return;
  if (dir > 0 && G.trial && trialOutcome('cleared')) return; // a Depth Trial ends at the stairs down
  if (dir < 0 && (G.trial || G.lab)) return; // and has no way back up (the Lab's arena has no stairs at all)
  G.mode = 'transition'; sfx('stairs'); G.channel = null;
  const p = G.player, s = dir > 0 ? G.map.stairsDown : G.map.stairsUp;
  if (s) G.stairWalk = { dir, t: 0, x0: p.pos.x, z0: p.pos.z, x1: s.x, z1: s.z - 2.1 };
  const first = !G.depths[G.level + dir];
  $('fade').classList.add('on');
  setTimeout(() => whenReady(depthPack(G.level + dir, RUN.tier), () => {
    G.stairWalk = null;
    G.player.model.group.position.y = 0;
    goToDepth(G.level + dir, dir);
    $('fade').classList.remove('on');
    G.mode = 'play';
    markCheckpoint(first); // a new depth: its start is where a death sends the run back to (ADR 0086)
    saveNow();
  }, dir > 0 ? 'Descending' : 'Climbing'), s ? STAIRS.walk * 1000 : 650);
}
// the walk down (or up) the steps while the screen fades
function updateStairWalk(dt) {
  const w = G.stairWalk, p = G.player; if (!w || !p) return;
  w.t += dt;
  const k = Math.min(1, w.t / STAIRS.walk), e = k * k * (3 - 2 * k);
  // first line up with the middle of the flight, then walk it
  const x = w.x0 + (w.x1 - w.x0) * Math.min(1, e * 2), z = w.z0 + (w.z1 - w.z0) * e;
  p.pos.x = x; p.pos.z = z;
  p.face = Math.PI; p.walkT = (p.walkT || 0) + dt * 11;
  const m = p.model;
  m.group.position.set(x, w.dir > 0 ? STAIRS.dropTo * e : STAIRS.riseTo * e, z);
  m.group.rotation.y = p.face;
  m.body.position.y = Math.abs(Math.sin(p.walkT)) * 0.08;
}
// Leave the current depth for depth L. The depth left behind is kept as a record (save.js depthRecord) and
// walking back finds it as it was. Going down forgets every depth two or more above the new one: walking back
// there finds it rebuilt, with fresh foes and no top-end loot (Chris, 2026-12-19: no farming the upper depths).
function goToDepth(L, dir) {
  endMassacre(); endLeg(dir > 0 ? 'down' : 'up'); // a streak's dust still belongs to the depth it was earned on
  const here = depthRecord();
  if (here) G.depths[G.level] = here;
  if (dir > 0) for (const k of Object.keys(G.depths)) if (+k <= L - 2) G.depths[k] = { forgotten: true };
  const rec = G.depths[L]; delete G.depths[L];
  const eliteTotal = G.run.eliteTotal;
  if (rec && rec.seed !== undefined) {
    loadLevel(L, rec.seed, { revisit: true, reset: !!rec.reset, build: rec.build });
    const exact = restoreDepth(rec);
    if (exact) {
      if (Array.isArray(rec.mods)) { setModifiers(rec.mods, rec.modNew); applyLighting(G.biome); }
      if (rec.portal) openPortalAt(rec.portal.x, rec.portal.z);
    }
    G.run.eliteTotal = eliteTotal; // its named elites were counted on the first visit
  } else if (rec?.forgotten) {
    loadLevel(L, newSeed(), { revisit: true, reset: true });
    G.run.eliteTotal = eliteTotal;
    setTimeout(() => toast('This depth has shifted since you left it. Its foes have returned, its finest treasures have not.', 'warn'), 1500);
  } else loadLevel(L);
  if (dir < 0) arriveFromBelow();
  beginLeg(dir > 0 ? 'down' : 'up');
  G.stairsArmed = false;
  updateMinimap(0, true); updateHud();
}
// coming up from below: the hero stands at the foot of the way down, and that way stays open
function arriveFromBelow() {
  const map = G.map, r = map.rooms[map.stairs];
  if (!r.cleared) {
    // a rebuilt depth: its guardians never saw the hero come up behind them
    for (let i = G.enemies.length - 1; i >= 0; i--) {
      const e = G.enemies[i];
      if (e.room !== r.id || e.isBoss) continue;
      e.dead = true; G.levelGroup.remove(e.model.group); retire(e.model.group); if (e.bar) G.levelGroup.remove(e.bar); dropPlate(e);
      G.enemies.splice(i, 1);
    }
    r.enemies = []; r.cleared = true; r.visited = true;
  }
  if (!map.doorsOpen) { map.doorsOpen = true; for (const d of G.doors) { d.open = 1; d.group.position.y = -1.6; } }
  const sd = map.stairsDown, sp = G.built.stairsPos;
  if (sd) placePlayer(sd.arrive.x, sd.arrive.z);
  else if (sp) placePlayer(sp.x, sp.z + 1.8);
  G.portalArmed = false;
}
// the depth's entrance: the foot of the stairs up, or the start room's centre
function placeAtEntrance() {
  const up = G.map.stairsUp, st = G.map.rooms[G.map.start];
  if (up) placePlayer(up.arrive.x, up.arrive.z); else placePlayer(Math.floor(st.cx), Math.floor(st.cy));
}
// standing on the entry row of a staircase, inside its width
const onStairs = (p, s) => !!s && Math.abs(p.pos.x - s.x) < 0.95 && p.pos.z < s.z + 0.3 && p.pos.z > s.z - 0.9;
function updateStairs(dt) {
  const map = G.map, p = G.player;
  if (map.isTown || p.dead) return;
  // the hero has to step away from the stairs they arrived by before any stairs take them again
  if (!G.stairsArmed) {
    const near = (s) => s && Math.hypot(p.pos.x - s.x, p.pos.z - s.z) < 1.9;
    const sp = G.built.stairsPos;
    if (!near(map.stairsUp) && !near(map.stairsDown) && !(sp && Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z) < 1.9)) G.stairsArmed = true;
  }
  // down (or the portal into heaven)
  if (!map.isBoss) {
    const sp = G.built.stairsPos, sd = map.stairsDown;
    const d = Math.hypot(p.pos.x - sp.x, p.pos.z - sp.z);
    const sealed = !map.rooms[map.stairs].cleared;
    if (sealed && d < 1.6) {
      if (!G._sealWarned) { G._sealWarned = true; toast('The way is sealed. Defeat the crowned guardians of this hall.', 'warn'); sfx('menu'); }
    } else if (d > 2.5) G._sealWarned = false;
    if (!sealed && G.stairsArmed && (sd ? onStairs(p, sd) : d < 0.9)) takeStairs(1);
    // the grate over the shaft drops into the dark once the guardians are dead
    const grate = G.built.stairsDown?.userData.grate;
    if (grate && grate.visible) {
      if (!sealed) {
        grate.userData.k = (grate.userData.k ?? 0) + dt;
        const k = grate.userData.k;
        grate.position.y = -k * k * 6; grate.rotation.x = k * 0.5;
        if (k > 0.7) grate.visible = false;
        if (!grate.userData.rang) { grate.userData.rang = true; sfx('door'); }
      }
    }
  }
  // up
  if (map.upShut) { // barred in a Depth Trial: say so when the hero walks up to the bars
    const s = map.stairsUp, at = Math.abs(p.pos.x - s.x) < 1.3 && Math.abs(p.pos.z - s.z) < 1.25;
    if (at && !G._upWarned) { toast('The way up is closed in a Depth Trial', 'warn'); sfx('menu'); }
    G._upWarned = at;
  } else if (map.stairsUp && G.stairsArmed && onStairs(p, map.stairsUp)) {
    if (G.bossActive) {
      if (!G._upWarned) { G._upWarned = true; toast('The Archon’s power seals this place', 'warn'); sfx('menu'); }
    } else takeStairs(-1);
  } else G._upWarned = false;
}

// ---------------------------------------------------------------- atmosphere / corruption
const cA = new THREE.Color(), cB = new THREE.Color();
function applyAtmosphere(clean) {
  // the sky itself (and the fog colour) is drawn by backdrop.js from G.biome / G._corrK / G._bossDark
  const b = G.biome;
  if (b.id !== 'heaven') return;
  const c = b.corrupt;
  G.hemi.color.copy(cA.set(c.hemiSky).lerp(cB.set(b.hemiSky), clean));
  G.hemi.groundColor.copy(cA.set(c.hemiGround).lerp(cB.set(b.hemiGround), clean));
}
function updateCorruption(dt) {
  const b = G.biome; if (b.id !== 'heaven') return;
  const map = G.map, mats = G.built.mats, c = b.corrupt;
  // every hall cleared: the waterfalls turn holy (waterfall.js)
  if (G.built.holyWater?.news) { G.built.holyWater.news = false; toast('The waters of heaven run holy', 'gold'); }
  let cleared = 0;
  for (const r of map.rooms) {
    if (r.cleared) cleared++;
    if (r.cleanseT === undefined) { if (r.cleared && (r.boss)) r.cleanseT = 0; else continue; }
    if (r._k >= 1) continue;
    r.cleanseT += dt;
    const k = Math.min(1, r.cleanseT / 1.6); r._k = k;
    const m = mats[r.id];
    m.floor.color.copy(cA.set(c.floor).lerp(cB.set(b.floor), k));
    m.wall.color.copy(cA.set(c.wall).lerp(cB.set(b.wall), k));
    m.cap.color.copy(cA.set(0x6a2a6a).lerp(cB.set(0xf0c850), k));
  }
  const frac = G._radiant ? 1 : cleared / map.rooms.length; // the Archon's radiance outshines what is left of the corruption (opening.js)
  const cm = mats[mats.length - 1];
  G._corrK = (G._corrK ?? 0) + (frac - (G._corrK ?? 0)) * Math.min(1, dt * 2);
  cm.floor.color.copy(cA.set(c.corridor).lerp(cB.set(b.corridor), G._corrK));
  cm.wall.color.copy(cA.set(c.wall).lerp(cB.set(b.wall), G._corrK));
  applyAtmosphere(G._corrK);
  if (G.built.cloudMat) G.built.cloudMat.color.copy(cA.set(0x3a2048).lerp(cB.set(0xffffff), G._corrK));
  // drifting corruption motes in uncleansed rooms near the player
  if (Math.random() < 0.3) {
    const p = G.player;
    const x = p.pos.x + (Math.random() - 0.5) * 16, z = p.pos.z + (Math.random() - 0.5) * 16;
    const tx = Math.floor(x + 0.5), tz = Math.floor(z + 0.5);
    if (tx >= 0 && tz >= 0 && tx < W && tz < H) {
      const rid = map.roomId[tz * W + tx];
      const corrupt = rid >= 0 ? !map.rooms[rid].cleared : G._corrK < 0.99;
      if (corrupt && map.grid[tz * W + tx] === 1) spawnParticles(x, 0.1, z, 1, [0x8a3ab0, 0x2a0a3a], { speed: 0.3, up: 1.2, grav: -0.5, life: 2, size: 0.1 });
    }
  }
}

// ---------------------------------------------------------------- update
let last = performance.now();
let flowT = 0;
function loop(now) {
  requestAnimationFrame(loop);
  if (!frameDue(now)) return; // frame rate limit (resscale.js, ADR 0137)
  frameStart(); // script time per frame (perf.js)
  const rawDt = (now - last) / 1000;
  if (gameAway()) { last = now; endFrame(rawDt); return; } // another window has the controller (onegame.js, ADR 0129)
  let dt = Math.min(0.05, rawDt); last = now;
  updateTouch(dt); // the sticks and buttons on a phone's screen (touch.js, ADR 0136)
  poll(dt);
  updateGlyphs();
  updateAudio(dt);
  if (In.pressed.volUp || In.pressed.volDown) { const v = setVol('music', VOL.music + (In.pressed.volUp ? 0.1 : -0.1)); toast(`Music ${Math.round(v * 100)}%`); renderVolumes(); }
  if (In.pressed.mute) { toast(toggleMute() ? 'Sound off' : 'Sound on'); renderMute(); }
  if (In.pressed.controls) { cycleControlPreset(1); toast(`Controls: ${CONTROL_NAMES[CONTROLS.preset]}`); renderVolumes(); }
  $('soundHint').classList.toggle('show', !AudioState.unlocked && !AudioState.muted && G.mode !== 'loading');

  // graphics lost: the game stands still until the picture is back (gfxguard.js, ADR 0112)
  const may = gfxStep(rawDt, In.pressed.confirm);
  if (may !== 'ok') { if (may === 'draw') guarded('draw', drawFrame, 0, 0); endFrame(rawDt); return; }

  // each part on its own: an exception in one is noted (blackbox.js, ADR 0100) and the others still run
  guarded('mode', stepMode, dt, rawDt);
  guarded('visuals', stepVisuals, dt);
  guarded('draw', drawFrame, dt, rawDt);
  endFrame(rawDt);
}
function stepMode(dt, rawDt) {
  switch (G.mode) {
    case 'title': handleTitleInput(); break;
    case 'slots': handleSlotsInput(); break;
    case 'ach': handleAchInput(); break;
    case 'class':
      if (In.nav.left && classSel.step(-1)) { renderClassSel(); sfx('menu'); }
      if (In.nav.right && classSel.step(1)) { renderClassSel(); sfx('menu'); }
      if (In.nav.up) cycleDiff(-1);
      if (In.nav.down) cycleDiff(1);
      if (In.pressed.lockItem) toggleHardcore();
      if (In.pressed.confirm) startRun(classSel.path, classSel.hero);
      else if (In.pressed.back) { show('classSel', false); if (G.player) teardownRun(); openTitle(); sfx('menu'); }
      break;
    case 'play': if (G.lab) labTick(rawDt); else updatePlay(dt); break;
    case 'opening': updateOpening(rawDt); if (G.mode === 'opening') { updateCorruption(dt); G.time += dt; } break;
    case 'credits': updateCredits(rawDt); break;
    case 'lab': labTick(rawDt); break;
    case 'trial': handleTrialInput(); break;
    case 'tools': handleRunTools(); break;
    case 'inv': handleInventoryInput(); break;
    case 'levelup': handleLevelUp(); break;
    case 'pause': case 'settings':
      if (In.nav.up) { pauseStep(-1); disarmAbandon(); renderPause(); sfx('menu'); }
      if (In.nav.down) { pauseStep(1); disarmAbandon(); renderPause(); sfx('menu'); }
      if ((In.nav.left || In.nav.right) && (rowSteps(pauseSel.i) || pauseSel.i === ROW_SHAKE)) { pauseSide(In.nav.right ? 1 : -1); sfx('menu'); }
      if (In.pressed.confirm) pauseConfirm();
      else if (In.pressed.pause || In.pressed.back) { disarmAbandon(); leavePause(); }
      break;
    case 'debug': handleDebug(dt); break;
    case 'codex': handleCompendiumInput(dt); break;
    case 'altar': handleAltarInput(); break;
    case 'dead':
      if (In.pressed.confirm) deadPress();
      else if (In.pressed.back) { teardownRun(); openTitle(); }
      break;
    case 'win':
      if (In.nav.up || In.nav.down) { winSel.i = (winSel.i + 1) % winSel.opts.length; renderWin(); sfx('menu'); }
      if (In.pressed.confirm) winConfirm();
      break;
  }
}
function stepVisuals(dt) {
  updateJudgement(dt); updateNightmare(dt); // in this order: Judgement tells Nightmare to stay away
  if (G.player && G.map) {
    updateVisuals(dt);
    mark('hud'); updateHud();
  }
  updateBigmap(dt); // full-screen map overlay, D-pad down (ADR 0064)
  if (G.mode !== 'play') { hideWaypoints(); hideKbIntro(); } // the travel list and the first steps only show in play
  updateWeather(dt, G.mode === 'play' && !G.lab && !!G.map); // after updateVisuals: it steers the town's sun
  if (G.zone === 'town' && G.mode === 'play' && dbg.scene === undefined) setTrack(townTrack()); // day and night songs
  updateNums(G.mode === 'play' || G.mode === 'transition' || G.mode === 'opening' ? dt : 0);
  mark('save'); tickSave();
}
function drawFrame(dt, rawDt) {
  frameDraw();
  mark('gpu timers');
  gpuBegin(); // GPU time of the sky and the scene, for the adaptive resolution (resscale.js)
  mark('sky'); updateBackdrop(renderer, camera, camTarget, dt);
  const parade = paradeView(); // the credits' cast instead of the level (parade.js, ADR 0128)
  mark('draw'); renderFrame(renderer, parade?.scene || scene, parade?.camera || camera); // backdrop over the window, the level in the 16:9 stage (backdrop.js, ADR 0080)
  mark('gpu timers'); gpuEnd(); // may wait for the graphics process
  mark('stats'); updateResScale(rawDt);
  updatePerf(rawDt);
  tickRunLog(rawDt); // runlog.js
  achTick(rawDt); // achievements: depth reached, legendary gems (once a second, real runs only)
}

// the speaker button on the title screen; M toggles the same switch anywhere
function renderMute() {
  const b = $('muteBtn'), m = AudioState.muted;
  b.classList.toggle('off', m);
  b.textContent = m ? '🔇' : '🔊';
  b.title = m ? 'Sound is off (Ctrl + M)' : 'Mute all sound (Ctrl + M)';
  b.setAttribute('aria-pressed', String(m));
}
function renderVolumes() {
  const bar = (v) => `<span class="vol"><i style="width:${v * 100}%"></i></span> ${Math.round(v * 100)}%`;
  $('volMusic').innerHTML = `Music ◀ ${bar(VOL.music)} ▶`;
  $('volSfx').innerHTML = `Effects ◀ ${bar(VOL.sfx)} ▶`;
  $('optShake').textContent = `Screen shake ◀ ${PREFS.shake >= 1 ? 'Full' : PREFS.shake > 0 ? 'Half' : 'Off'} ▶`;
  $('optMap').innerHTML = `Map opacity ◀ ${bar(MAP_PREFS.opacity)} ▶`;
  $('optUi').textContent = `Interface size ◀ ${Math.round(UI_PREFS.scale * 100)}% ▶`;
  $('optFrame').textContent = `Frame rate limit ◀ ${frameLimitLabel()} ▶`;
  $('optVoice').textContent = `Hero's voice ◀ ${VOICE_PREFS.on ? 'On' : 'Off'} ▶`;
  $('optStick').textContent = `Joystick size ◀ ${stickLabel()} ▶`;
  $('optControls').textContent = `Controls ◀ ${CONTROL_NAMES[CONTROLS.preset]} ▶`;
}
// Map opacity row (full-screen map, ADR 0064): one step left or right
function stepMapOpacity(d) { setMapOpacity(MAP_PREFS.opacity + d * BIGMAP.opacity.step); }
// row 11 (debug menu) exists only in dev mode (dev.js, ADR 0041); the cursor steps over it otherwise
// rows: 0 Resume, 1 Music, 2 Effects, 3 Screen shake, 4 Map opacity, 5 Interface size (ADR 0080), 6 Controls (ADR 0072),
// 7 Frame rate limit (ADR 0137), 8 Joystick size (phones and tablets only, ADR 0144), 9 Hero's voice (ADR 0148), 10 Compendium, 11 Debug,
// 12 Playtest tools (dev mode too, ADR 0087), 13 Save and quit, 14 Abandon. The title's Settings are the same menu without
// the rows that need a run.
const PAUSE_ROWS = 15, ROW_SHAKE = 3, ROW_STICK = 8, ROW_VOICE = 9, ROW_CODEX = 10, ROW_DEBUG = 11, ROW_TOOLS = 12, ROW_SAVE = 13, ROW_ABANDON = 14;
const rowHidden = (i) => ((i === ROW_DEBUG || i === ROW_TOOLS) && !DEV) || (i === ROW_STICK && !TOUCH.on) || (i >= ROW_DEBUG && G.mode === 'settings');
// rows with ◀ ▶: a click on their left or right half, or left and right on the pad and the keys
const rowSteps = (i) => (i >= 1 && i <= ROW_VOICE && i !== ROW_SHAKE);
function pauseSide(d) {
  const i = pauseSel.i;
  if (i === 1 || i === 2) { const k = i === 1 ? 'music' : 'sfx'; setVol(k, VOL[k] + d * 0.1); }
  else if (i === ROW_SHAKE) cycleShakePref();
  else if (i === 4) stepMapOpacity(d);
  else if (i === 5) stepUiScale(d);
  else if (i === 6) cycleControlPreset(d);
  else if (i === 7) stepFrameLimit(d);
  else if (i === ROW_STICK) stepStick(d);
  else if (i === ROW_VOICE) setHeroVoice(!VOICE_PREFS.on);
  renderVolumes();
}
function pauseStep(d) { do pauseSel.i = (pauseSel.i + d + PAUSE_ROWS) % PAUSE_ROWS; while (rowHidden(pauseSel.i)); }
function disarmAbandon() { const el = document.querySelectorAll('#pause .opt')[ROW_ABANDON]; if (el?.dataset.armed && !G.trial) { delete el.dataset.armed; el.textContent = 'Abandon run'; } }
function pauseConfirm() {
  // in a Depth Trial there is no run to save or abandon: the save row opens the trial's settings, abandon leaves the trial
  if (G.trial && pauseSel.i === ROW_SAVE) { show('pause', false); trialPanel(); sfx('confirm'); return; }
  if (G.trial && pauseSel.i === ROW_ABANDON) { show('pause', false); trialStop(); teardownRun(); openTitle(); return; }
  if (pauseSel.i !== ROW_ABANDON) disarmAbandon();
  if (pauseSel.i === 0) leavePause();
  else if (pauseSel.i === 3) { cycleShakePref(); renderVolumes(); }
  else if (pauseSel.i === 4) { stepMapOpacity(MAP_PREFS.opacity >= BIGMAP.opacity.max - 1e-6 ? -99 : 1); renderVolumes(); }
  else if (pauseSel.i === 5) { stepUiScale(UI_PREFS.scale >= VIEW.ui.max - 1e-6 ? -99 : 1); renderVolumes(); }
  else if (pauseSel.i === 6) { cycleControlPreset(1); renderVolumes(); }
  else if (pauseSel.i === 7) { stepFrameLimit(1, true); renderVolumes(); }
  else if (pauseSel.i === ROW_STICK) { stepStick(1, true); renderVolumes(); }
  else if (pauseSel.i === ROW_VOICE) pauseSide(1);
  else if (pauseSel.i === ROW_CODEX) { show('pause', false); openCompendium(G.mode); return; }
  else if (pauseSel.i === ROW_DEBUG) { show('pause', false); openDebug(); return; }
  else if (pauseSel.i === ROW_TOOLS) { show('pause', false); G.mode = 'play'; if (G.trial) trialPanel(); else openRunTools(); return; }
  else if (pauseSel.i === ROW_SAVE) { show('pause', false); quitToTitle(); }
  else if (pauseSel.i === ROW_ABANDON) {
    // abandoning ends the run for good: ask once more
    const el = document.querySelectorAll('#pause .opt')[ROW_ABANDON];
    if (!el.dataset.armed) { el.dataset.armed = '1'; el.textContent = 'Abandon run? Press again: the hero is lost'; sfx('menu'); return; }
    show('pause', false); goClassSelect();
  }
  else return;
  sfx('confirm');
}

function openPause() { pauseMenu('pause'); sfx('menu'); }
// the settings before a run: the pause menu, opened from the title (ADR 0148)
function openSettings() { show('title', false); pauseMenu('settings'); }
function pauseMenu(mode) {
  const title = mode === 'settings', el = $('pause');
  G.mode = mode; pauseSel.i = 0; el.classList.toggle('fromTitle', title);
  el.dataset.path = G.player?.path || 'bow'; // the help beside it names the skills of the path in play
  $('pauseTitle').textContent = title ? 'Settings' : 'Paused';
  document.querySelector('#pause .opt').textContent = title ? 'Back to title' : 'Resume';
  renderPause(); renderVolumes(); show('pause'); el.firstElementChild.scrollTop = 0;
}
function leavePause() { show('pause', false); if (G.mode === 'settings') openTitle(); else G.mode = 'play'; }
function updatePlay(dt) {
  const p = G.player;
  if (In.pressed.debug) { openDebug(); return; }
  if (In.pressed.pause) { openPause(); return; }
  if (In.pressed.inv && !p.dead) { kbIntroInv(); openInventory(); return; }
  if (In.pressed.quickUpgrade && !p.dead) quickUpgrade(); // D-pad up / U (inventory.js, ADR 0062)
  if (In.pressed.map) { toggleBigmap(); sfx('menu'); }
  updateMouse(dt); // cursor aim, hover target, click-to-move (mouse.js, ADR 0072)
  updateKbIntro(dt); // first steps and the first gem (kbintro.js, ADR 0109, 0148)
  let gdt = dt;
  if (G.hitstop > 0) { G.hitstop -= dt; gdt = dt * 0.15; }
  G.time += gdt;
  tickTextures(G.time);
  tickFlow(G.time); // lava and waterfalls (flow.js)
  const inTown = G.map.isTown;
  if (inTown && townInteract()) In.pressed.attack = false;
  if (!inTown) $('prompt').classList.remove('show');
  // waypoint pillars: standing at an awake one out of combat opens the travel list (waypoints.js, ADR 0084)
  if (!inTown && updateWaypoints(dt, { calm: !inCombat(), travel: waypointTravel })) In.pressed.attack = false;
  updatePortal(gdt);
  if (G.mode !== 'play') return;
  mark('player'); updatePlayer(gdt);
  mark('pet'); updateCompanion(gdt); // the pet follows and fetches gems (companion.js)
  flowT -= gdt;
  if (flowT <= 0) { flowT = 0.25; computeFlow(p.pos.x, p.pos.z); }
  mark('foes'); updateEnemies(gdt);
  if (!inTown) updateHunters(gdt);
  mark('boss'); updateBoss(gdt);
  mark('shots'); updateProjs(gdt);
  mark('pickups'); updatePickups(gdt);
  updateChests(gdt);
  updateBreakables(gdt);
  updateShrines(gdt); // omen fountains + healing springs (ADR 0085): omen timers, touch, prompt
  mark('traps'); updateMassacre(gdt);
  updateTraps(gdt);
  updateDoors(gdt);
  updateBranches(gdt);
  mark('elites'); updateElites(gdt);
  mark('uniques'); updateUniques(gdt); // shockwaves, pools, sinking edges (ADR 0088)
  updateTelegraphs(gdt);
  updateCorruption(gdt);
  mark('omens'); updateModifiers(gdt);
  tickPostMortem(gdt); // what explains a death later (postmortem.js, ADR 0092)
  mark('fightlog'); tickFightRec(gdt); // dev mode: record fights for Claude (fightrec.js)
  mark('barks'); updateBarks(dt); // the hero's rare spoken lines (barks.js, ADR 0108)
  trialTick(); // Depth Trials: foe life multipliers, the trial's counters
  runToolsTick(gdt); // TUNED badge (runtools.js)
  mark('map'); updateMinimap(dt);
  updateWisp(gdt);
  // stairs up and down
  const map = G.map;
  updateStairs(gdt);
  // pending level-up: pause for the choice, but only once the fight is over (ADR 0075)
  updateCombatCalm(gdt);
  if (p.levelUps > 0 && !p.dead && G.mode === 'play' && G.calmT >= LEVELUP.calm) { openLevelUp(); return; }
  // death / victory
  if (p.dead && p.deadT > 1.6 && G.trial) { trialOutcome('died'); return; }
  if (p.dead && p.deadT > 1.6) showDeath(); // a checkpoint to rise from, or the end of a Hardcore run (ADR 0086)
  if (G.boss && G.boss.dead && G.boss.deathT > archonWinAt(G.boss)) {
    showWin();
  }
  if (G.boss && G.boss.dead && G.boss.deathT > DEATH.light[0] && !G._bossCleansed) {
    G._bossCleansed = true;
    const r = map.rooms[map.stairs]; r.cleared = true;
  }
}

function updateVisuals(dt) {
  const p = G.player;
  updateParticles(G.mode === 'play' || G.mode === 'transition' || G.mode === 'opening' ? dt : 0);
  updateStairWalk(dt);
  updateFlashes(dt);
  updateSplats(G.mode === 'play' ? dt : 0);
  // camera follow with slight look-ahead
  camTarget.x += (p.pos.x - camTarget.x) * Math.min(1, dt * 6);
  camTarget.z += (p.pos.z - camTarget.z) * Math.min(1, dt * 6);
  // the Archon's opening moves the camera itself: around, out and back to exactly this view (opening.js, ADR 0120)
  const cut = openingView() ?? sceneView(), zoom = cut ? cut.zoom : 1;
  camOff.copy(CAM_OFF);
  if (cut) { camTarget.set(cut.x, 0, cut.z); camOff.applyAxisAngle(camera.up, cut.yaw).multiplyScalar(1 + cut.back / CAM_OFF.length()); }
  if (camera.zoom !== zoom) { camera.zoom = zoom; camera.updateProjectionMatrix(); }
  camera.position.copy(camTarget).add(camOff);
  const roll = applyCameraFeel(camera, dt);
  camera.lookAt(camera.position.x - camOff.x, camera.position.y - camOff.y, camera.position.z - camOff.z);
  if (roll) camera.rotateZ(roll);
  G.sun.position.set(camTarget.x + 7, 16, camTarget.z + 3);
  G.sun.target.position.copy(camTarget);
  // high above and a little behind the hero (towards the camera), like a lantern held over the shoulder:
  // the hero's own shadow from it falls away from the camera, mostly hidden behind them
  G.plight.position.set(p.pos.x + HERO_LIGHT_OFF.x, 3.4, p.pos.z + HERO_LIGHT_OFF.z);
  updateLighting(dt);
  // decor animation
  const t = performance.now() / 1000;
  updateFire(t);
  const emberP = Math.min(1, dt * 1.6);
  for (const d of G.built.decor) {
    const f = d.userData.flame;
    // embers drift up from fires near the hero (the flames themselves animate in their shader)
    if (f?.userData.shaderFire && Math.random() < emberP) {
      f.getWorldPosition(_fp);
      if (Math.abs(_fp.x - p.pos.x) < 13 && Math.abs(_fp.z - p.pos.z) < 13 && sightAt(_fp.x, _fp.z))
        spawnParticles(_fp.x, _fp.y, _fp.z, 1, f.userData.embers, { tex: 'ember', speed: 0.25, up: 1.6, grav: -0.6, life: 1.1, size: 0.05, spread: 0.15 });
    }
    if (f && !f.userData.shaderFire) { const s = 1 + Math.sin(t * 13 + d.position.x * 3) * 0.12 + Math.sin(t * 7.3 + d.position.z) * 0.08; f.scale.y = (f.userData.sy ??= f.scale.y) * s; }
    if (d.userData.glow) d.userData.glow.material.opacity = 0.5 + Math.sin(t * 3) * 0.3;
    if (d.userData.glow2) d.userData.glow2.material.opacity = 0.5 + Math.sin(t * 3 + 1.2) * 0.3;
    if (d.userData.ring) d.userData.ring.rotation.z = t * 0.8;
    if (d.userData.shaft) animateBleed(d, t);
    if (d.userData.anim) d.userData.anim(t);
  }
  if (G.map.isTown) animateTown(t);
}

// ---------------------------------------------------------------- level-up choice
// Is the hero in a fight? An alerted foe close by, the Archon fight, or a hit taken just now.
function inCombat() {
  const p = G.player;
  if (G.map?.isTown) return false;
  if (G.bossActive) return true;
  if (p.lastHurtT != null && G.time - p.lastHurtT < LEVELUP.calm) return true;
  const r = LEVELUP.range;
  return G.enemies.some((e) => e.active && !e.dead && Math.abs(e.pos.x - p.pos.x) < r && Math.abs(e.pos.z - p.pos.z) < r
    && Math.hypot(e.pos.x - p.pos.x, e.pos.z - p.pos.z) < r);
}
// G.calmT = seconds since the last moment of combat; G.inCombat for the level-up toast
function updateCombatCalm(dt) {
  G.inCombat = inCombat();
  G.calmT = G.inCombat ? 0 : (G.calmT ?? 0) + dt;
}
const lvlSel = { i: 0 };
function renderLevelUp() {
  const p = G.player, ch = LEVEL_CHOICES[p.path];
  $('lvlTitle').textContent = `Level ${p.lvl + 1}`;
  $('lvlCards').innerHTML = ch.map((c, i) => `<div class="lvc ${i === lvlSel.i ? 'sel' : ''}" data-i="${i}"><h3>${c.name}</h3><p>${c.text}</p>${p.picks[c.id] ? `<small>taken ${p.picks[c.id]}×</small>` : ''}</div>`).join('');
}
function openLevelUp() {
  G.mode = 'levelup'; lvlSel.i = 0; lvlSel.t0 = performance.now(); renderLevelUp(); show('levelup'); sfx('victory');
}
function chooseLevel() {
  const p = G.player, c = LEVEL_CHOICES[p.path][lvlSel.i];
  applyLevelChoice(c.id);
  show('levelup', false); G.mode = 'play'; sfx('confirm');
  toast(`${c.name}: ${c.text}`, 'gold');
  showBanner(`Level ${p.lvl}`, `${c.name} — ${c.text}`);
}
function handleLevelUp() {
  const n = LEVEL_CHOICES[G.player.path].length;
  if (In.nav.left || In.nav.up) { lvlSel.i = (lvlSel.i + n - 1) % n; sfx('menu'); renderLevelUp(); }
  if (In.nav.right || In.nav.down) { lvlSel.i = (lvlSel.i + 1) % n; sfx('menu'); renderLevelUp(); }
  // short grace period so a combat button mash can't pick by accident
  if (In.pressed.confirm && performance.now() - lvlSel.t0 > 700) chooseLevel();
}
addEventListener('click', (e) => {
  const c = e.target.closest('#lvlCards .lvc'); if (!c || G.mode !== 'levelup') return;
  if (performance.now() - lvlSel.t0 < 700) return; // clicking in a fight can't pick by accident either
  if (lvlSel.i === +c.dataset.i) chooseLevel(); else { lvlSel.i = +c.dataset.i; renderLevelUp(); }
});

// ---------------------------------------------------------------- debug menu (F2)
const dbg = { i: 0, depth: 1, diff: 0, song: 0, scene: undefined, renderT: 0, exp: 0 };
// experiments for a run (js/tuning.js): 0 = none, then the Balancing Lab's saved experiments
const expChoices = () => ['', ...listLib('experiments')];
function expLabel() {
  const list = expChoices(), n = list[dbg.exp % list.length], on = runExperiment();
  return `Experiment for this run  <span data-step="-1">◀</span> ${n ? `⚗ ${n}` : 'none (as it ships)'} <span data-step="1">▶</span>  <span class="muted">${on ? `now: ${on.name}` : 'now: none'} · Enter applies</span>`;
}
function applyRunExperiment() {
  const n = expChoices()[dbg.exp % expChoices().length];
  const e = n ? { name: n, ...getLib('experiments', n) } : null;
  setRunExperiment(e); showRunExperiment();
  toast(e ? `Experiment “${n}”: ${experimentSummary(e)}` : 'Back to the game as it ships', 'gold');
}
// music player: plays any track from the start; closing the menu brings back the scene's music
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function songClock() {
  const tr = MUSIC_TRACKS[dbg.song], on = dbg.scene !== undefined && currentTrack() === tr.id;
  return on ? `♪ ${mmss(trackPos(tr.id).t)} / ${mmss(trackPos(tr.id).dur)}` : '(Enter plays)';
}
function musicLabel() {
  const tr = MUSIC_TRACKS[dbg.song], on = dbg.scene !== undefined && currentTrack() === tr.id;
  const pos = `  <span id="dbgClock">${songClock()}</span>`;
  const hint = on && AudioState.muted ? '  · sound is muted (M)' : on && VOL.music === 0 ? '  · music volume is 0' : '';
  return `Music player  <span data-step="-1">◀</span> ${dbg.song + 1}/${MUSIC_TRACKS.length} ${tr.name} <span class="muted">(${tr.use})</span> <span data-step="1">▶</span>${pos}${hint}`;
}
function toggleSong() {
  const id = MUSIC_TRACKS[dbg.song].id;
  const listening = dbg.scene !== undefined;
  if (!listening) dbg.scene = currentTrack(); // remember the scene's music once
  if (listening && currentTrack() === id) setTrack(null); else { unlockAudio(); setTrack(id, true); }
}
function stepSong(d) {
  const n = MUSIC_TRACKS.length; dbg.song = (dbg.song + d + n) % n;
  if (dbg.scene !== undefined && currentTrack() !== null) toggleSong(); // already listening: switch right away
}
const DBG_ROWS = [
  { label: musicLabel, run: toggleSong, lr: 'music' },
  { label: () => 'Restore life & mana', run: () => { const p = G.player; p.dead = false; p.deadT = 0; delete p.deathHandled; p.hp = p.stats.maxHp; p.mana = p.stats.maxMana; p.model.body.rotation.x = 0; toast('Life and mana restored'); } },
  { label: () => `God mode: ${G.god ? 'ON' : 'off'}`, run: () => { G.god = !G.god; }, cheat: true },
  { label: () => `Go to depth  ◀ ${dbg.depth} ▶`, run: () => { closeDebug(); G.mode = 'loading'; whenReady(depthPack(dbg.depth, RUN.tier), () => { markCheckpoint(true); loadLevel(dbg.depth); G.mode = 'play'; }); }, lr: true, cheat: true },
  { label: () => 'Gain 500 XP', run: () => { gainXp(500); }, cheat: true },
  { label: () => 'Give gate key', run: () => { G.keyHeld = true; toast('Key added', 'gold'); }, cheat: true },
  { label: () => 'Spawn 6 random items', run: () => window.__dbg.loot(6), cheat: true },
  { label: () => 'Give a legendary gem', run: () => window.__dbg.legendary(Math.min(3, Math.max(1, Math.ceil((G.deepest || 1) / 3)))), cheat: true },
  { label: () => `Bad-luck protection: ${Math.round(window.__dbg.luck().dry)} s dry — fast-forward`, run: () => window.__dbg.luck(200) },
  { label: () => 'Drop showcase: plain, notable and glorious loot', run: () => { closeDebug(); window.__dbg.drops(); } },
  { label: () => 'Call the guiding wisp now', run: () => { closeDebug(); callWisp(); } },
  { label: () => 'Kill all enemies on this depth', run: () => window.__dbg.killRoom(), cheat: true },
  { label: () => 'Give 500 magic dust', run: () => { G.run.dust += 500; rlDust(500, 'debug'); toast('+500 magic dust', 'gold'); }, cheat: true },
  { label: () => 'Open a town portal here', run: () => { closeDebug(); if (!G.map.isTown) { openPortalHere(); zoneTravel(enterTown); } } },
  { label: () => 'Reroll level omens', run: () => { rollModifiers(G.level, G.map.isBoss); applyLighting(G.biome); toast(modSummary() || 'No omens', 'gold'); } },
  { label: () => `Fight recorder for Claude: ${recOn() ? 'ON' : 'off'}  (Shift+F6)`, run: () => setRec(!recOn()) },
  { label: () => 'Download the last recorded fight (.json)', run: () => downloadFights() },
  { label: () => `FPS counter: ${perfOverlayOn() ? 'ON' : 'off'}  (F3)`, run: () => setPerfOverlay(!perfOverlayOn()) },
  { label: () => `Life graph: ${hpGraphOn() ? 'ON' : 'off'}  (F8)`, run: () => setHpGraph(!hpGraphOn()) },
  { label: () => `Shadows: ${G.renderer.shadowMap.enabled ? 'ON' : 'off'}  (F4)`, run: () => toggleShadows() },
  { label: () => `Render resolution: ${resModeLabel()}  (Enter: Auto, 100 %, 85 %, 70 %)`, run: () => cycleResMode() },
  { label: () => `Upscaling: ${upscalerLabel()}  (below 100 % only)`, run: () => cycleUpscaler() },
  { label: () => `Town time  ◀ ${timeLabel()} ▶  (3 h steps)`, run: () => setTimeOfDay(skyInfo().tod + 0.125), lr: 'tod' },
  { label: () => `Town weather  ◀ ${currentWeather()} ▶  (Enter: lightning)`, run: () => forceStrike(), lr: 'weather' },
  { label: () => `Nightmare effects: ${nightmareLabel()}  (Enter: by difficulty, always, off)`, run: () => stepNightmare() },
  ...judgementRows(),
  { label: () => 'Reveal whole map', run: () => { G.revealed.fill(1); updateMinimap(0, true); } },
  { label: () => `Difficulty  ◀ ${DIFFICULTIES[dbg.diff].name} ▶  (reloads depth)`, run: () => { closeDebug(); setDifficulty(dbg.diff); unlockTier(dbg.diff); diffI = dbg.diff; forgetStarts(); markCheckpoint(true); loadLevel(G.level); }, lr: 'diff', cheat: true },
  { label: () => 'Slay all elites (thorough run, opens the top level)', run: () => { window.__dbg.thorough(); toast('Every named elite counts as slain', 'gold'); }, cheat: true },
  { label: () => 'Slay all old ones (with all elites: the secret ending)', run: () => { window.__dbg.oldOnes(); toast('Every old one met so far counts as slain', 'gold'); }, cheat: true },
  { label: () => 'Wound the Archon (to 1 life in this form)', run: () => { if (G.boss && !G.boss.dead) G.boss.hp = 1; }, cheat: true },
  { label: () => 'Monster showcase: every rigged enemy, standing still', run: () => { closeDebug(); G.mode = 'loading'; whenReady(everything(), () => { G.mode = 'play'; window.__dbg.zoo(); }); } },
  { label: () => 'Playtest tools: restart depths, foe damage and life, omens, save the build (F7)', run: () => { closeDebug(); if (!openRunTools()) toast('Only in a normal run', 'warn'); } },
  { label: () => (G.trial ? 'Depth Trial: multipliers, replay, end (F7)' : 'Depth Trials: replay this depth from its start as a trial'), run: () => { closeDebug(); trialPanel(); } },
  { label: () => 'Balancing Lab (saves and leaves this run)', run: () => { closeDebug(); saveNow(); leaveSlot(); teardownRun(); startLab(); } },
  { label: () => 'Experimental builds: edit and compare them in the Lab (saves and leaves this run)', run: () => { closeDebug(); saveNow(); leaveSlot(); teardownRun(); openLab({ experiments: true }); } },
  { label: expLabel, run: applyRunExperiment, lr: 'exp', cheat: true },
  { label: () => 'Close', run: () => closeDebug() },
];
// a cheat row marks the run: it earns no achievements from then on (achievements.js)
function runDbg(i) { const r = DBG_ROWS[i]; if (r.cheat) cheated(); r.run(); }
function renderDebug() {
  $('debugList').innerHTML = DBG_ROWS.map((r, i) => `<div class="opt ${i === dbg.i ? 'sel' : ''}" data-i="${i}">${r.label()}</div>`).join('');
  $('debugList').querySelector('.sel')?.scrollIntoView({ block: 'nearest' }); // the list scrolls when it is taller than the screen
}
function openDebug() {
  if (!DEV) return;
  if (!G.player || !G.map) return;
  dbg.depth = G.level; dbg.diff = RUN.tier; G.mode = 'debug'; show('debug'); renderDebug(); sfx('menu');
}
function closeDebug() {
  G.mode = 'play'; show('debug', false);
  if (dbg.scene !== undefined) { setTrack(dbg.scene); dbg.scene = undefined; }
}
function handleDebug(dt) {
  if (In.pressed.debug || In.pressed.back || In.pressed.pause) { closeDebug(); return; }
  if (In.nav.up) { dbg.i = (dbg.i + DBG_ROWS.length - 1) % DBG_ROWS.length; sfx('menu'); renderDebug(); }
  if (In.nav.down) { dbg.i = (dbg.i + 1) % DBG_ROWS.length; sfx('menu'); renderDebug(); }
  // song clock, updated in place so a click on the menu never lands on a rebuilt row
  if (dbg.scene !== undefined && (dbg.renderT -= dt) <= 0) { dbg.renderT = 0.25; const c = $('dbgClock'); if (c) c.textContent = songClock(); }
  if (DBG_ROWS[dbg.i].lr === 'music') {
    if (In.nav.left) { stepSong(-1); sfx('menu'); renderDebug(); }
    if (In.nav.right) { stepSong(1); sfx('menu'); renderDebug(); }
  } else if (DBG_ROWS[dbg.i].lr === 'exp') {
    const n = expChoices().length;
    if (In.nav.left) { dbg.exp = (dbg.exp + n - 1) % n; sfx('menu'); renderDebug(); }
    if (In.nav.right) { dbg.exp = (dbg.exp + 1) % n; sfx('menu'); renderDebug(); }
  } else if (DBG_ROWS[dbg.i].lr === 'tod') {
    if (In.nav.left || In.nav.right) { setTimeOfDay(skyInfo().tod + (In.nav.right ? 0.125 : -0.125)); sfx('menu'); renderDebug(); }
  } else if (DBG_ROWS[dbg.i].lr === 'weather') {
    const n = weatherKinds.length, i = weatherKinds.indexOf(currentWeather());
    if (In.nav.left || In.nav.right) { setWeather(weatherKinds[(i + (In.nav.right ? 1 : n - 1)) % n], true); sfx('menu'); renderDebug(); }
  } else if (DBG_ROWS[dbg.i].lr === 'diff') {
    const n = DIFFICULTIES.length;
    if (In.nav.left) { dbg.diff = (dbg.diff + n - 1) % n; sfx('menu'); renderDebug(); }
    if (In.nav.right) { dbg.diff = (dbg.diff + 1) % n; sfx('menu'); renderDebug(); }
  } else if (DBG_ROWS[dbg.i].lr) {
    if (In.nav.left) { dbg.depth = dbg.depth > 1 ? dbg.depth - 1 : MAX_LEVEL; sfx('menu'); renderDebug(); }
    if (In.nav.right) { dbg.depth = dbg.depth < MAX_LEVEL ? dbg.depth + 1 : 1; sfx('menu'); renderDebug(); }
  }
  if (In.pressed.confirm) { runDbg(dbg.i); sfx('confirm'); if (G.mode === 'debug') renderDebug(); }
}
addEventListener('click', (e) => {
  const o = e.target.closest('#debugList .opt'); if (!o || G.mode !== 'debug') return;
  const step = e.target.closest('[data-step]');
  if (step && DBG_ROWS[+o.dataset.i].lr === 'music') { dbg.i = +o.dataset.i; stepSong(+step.dataset.step); renderDebug(); return; }
  if (step && DBG_ROWS[+o.dataset.i].lr === 'exp') { dbg.i = +o.dataset.i; const n = expChoices().length; dbg.exp = (dbg.exp + +step.dataset.step + n) % n; renderDebug(); return; }
  dbg.i = +o.dataset.i; runDbg(dbg.i); if (G.mode === 'debug') renderDebug();
});

// ---------------------------------------------------------------- debug hooks (for testing)
window.__dbg = {
  unique: uniqueDebug, // (id) stands one in front of the hero, () removes it (uniquetools.js)
  pet: () => companionState(),
  petHurry: (s) => petHurry(s),
  petForget: () => petForget(),
  petGive: (i = 0) => { const it = G.player.bag[i]; if (it && giveToPet([it])) G.player.bag.splice(i, 1); return companionState(); },
  run: (path, hero = null) => startRun(path, hero), // a fresh run on depth 1 with that path ('sword' | 'bow' | 'magic')
  wisp: (go) => (go ? callWisp() : wispInfo()),
  next: () => goToDepth(G.level + 1, 1),
  // the stairs: walk onto them (`down`/`up`), or teleport next to them with `to`
  down: () => { G.stairsArmed = true; takeStairs(1); },
  up: () => { if (G.level > 1) { G.stairsArmed = true; takeStairs(-1); } },
  toStairs: (which = 'down') => { const s = which === 'up' ? G.map.stairsUp : G.map.stairsDown; if (s) placePlayer(s.arrive.x, s.arrive.z); return s; },
  depths: () => G.depths,
  get G() { return G; },
  key: () => { G.keyHeld = true; },
  god: () => { G.player.stats.maxHp = 99999; G.player.hp = 99999; },
  killRoom: () => { for (const e of [...G.enemies]) if (!e.dead && !e.isBoss) damageEnemy(e, 99999, 'myth'); },
  // one drop of each grade (see juice.js dropGrade, ADR 0081): a plain gem, a notable upgrade weapon, a top-tier gem
  // and a top-roll upgrade (medium beam), a legendary gem (full beam)
  drops: () => {
    const p = G.player.pos, L = lootLevel(G.level);
    const main = G.player.eq.main, up = makeWeapon(main.kind, L, { roll: 1.0 }), best = makeWeapon(main.kind, L, { roll: 1.18 });
    up.dmg = Math.max(up.dmg, Math.round(main.dmg * 1.3)); best.dmg = Math.max(best.dmg, Math.round(main.dmg * 1.3));
    [makeGem(L, 1), up, makeGem(L, gemTopTier(L)), best, makeLegendaryGem(L, Math.max(1, gemTopTier(L)))]
      .forEach((it, i) => setTimeout(() => spawnPickup('item', p.x + 4, p.z - 3 + i * 1.5, it), i * 700));
  },
  loot: (n = 6) => { for (let i = 0; i < n; i++) spawnPickup('item', G.player.pos.x + 1, G.player.pos.z, rollLoot(lootLevel(G.level), G.player.path)); },
  goto: (L, seed) => { loadLevel(L, seed ?? newSeed()); G.mode = 'play'; },
  // all five portal themes in a row behind the hero (portal.js), for a look at them side by side
  portals: () => ['forest', 'roots', 'cellar', 'hell', 'heaven'].map((k, i) => {
    const b = k === 'roots' ? biomeFor(2) : { id: k };
    const m = makeBiomePortal(b); const p = G.player.pos;
    m.position.set(p.x + (i - 2) * 3.2, 0, p.z - 3.5); G.levelGroup.add(m); G.built.decor.push(m);
    return m;
  }),
  town: () => { if (!G.map.isTown) { openPortalHere(); zoneTravel(enterTown); } },
  dust: (n = 500) => { G.run.dust += n; },
  xp: (n = 500) => gainXp(n),
  start: (path = 'sword') => startRun(path),
  tp: (x, z) => { G.player.pos.set(x, 0, z); },
  diff: (i) => { setDifficulty(i); diffI = i; },
  arena: () => { loadLevel(MAX_LEVEL); G.mode = 'play'; const r = G.map.rooms[G.map.stairs]; G.player.pos.set(r.cx - 0.5, 0, r.cy + 2); },
  win: () => showWin(),
  // mark every named elite of the run as slain (opens the top level, makes the Archon fight the thorough one)
  thorough: () => { G.run.eliteTotal = Math.max(1, G.run.eliteTotal || 0); G.run.elites = G.run.eliteTotal; gainXp(0); },
  // mark every Unique boss the run has met on this difficulty as slain (with thorough(): the secret ending, ADR 0106)
  oldOnes: () => { const u = G.run.uniques; for (const L in u?.seen || {}) if (u.seen[L][RUN.tier]) u.dead[`${RUN.tier}:${L}`] = u.seen[L][RUN.tier]; },
  elite: () => makeElite(G.player.pos.x + 2, G.player.pos.z, null, G.level),
  // an awake enemy at an offset from the player (target lock tests)
  foe: (type = 'brute', dx = 4, dz = 0) => { const p = G.player.pos; const room = G.map.rooms[roomAt(p.x, p.z)] || null; const e = spawnEnemy(type, p.x + dx, p.z + dz, room, G.biome.id, G.level); e.active = true; return e; },
  // a wraith next to the player that glides right away (see glide.js)
  wraith: () => { const p = G.player.pos; const room = G.map.rooms[roomAt(p.x, p.z)] || null; const e = spawnEnemy('shade', p.x + 3, p.z, room, G.biome.id, G.level); e.active = true; e.tpCd = 0.5; return e; },
  // the town sky (weather.js): __dbg.weather() reads it, __dbg.weather(0.5, 'storm') sets noon and a storm, __dbg.bolt() strikes
  weather: (tod, kind) => { if (tod != null) setTimeOfDay(tod); if (kind) setWeather(kind, true); return skyInfo(); },
  bolt: () => forceStrike(),
  light: () => lightingInfo(), // torches, shadow casters and tiles in sight (lighting.js)
  LIGHT,
  judgement: judgementInfo, // Judgement's effects right now (judgement.js)
  nightmare: nightmareInfo, // Nightmare's effects right now (nightmare.js)
  sky: (kind = 'wing') => forceShadow(kind), // hell: summon a giant shadow ('chain' | 'wing')
  // a rigged skeleton (rigged.js) next to the player; passive = it stands still for a look
  // any rigged monster next to the player: __dbg.monster('hell', 'warrior'); passive = it stands still
  monster: (biome = G.biome.id, type = 'warrior', passive = false, dx = 2.5, dz = 0) => { const p = G.player.pos; const room = G.map.rooms[roomAt(p.x, p.z)] || null; const e = spawnEnemy(type, p.x + dx, p.z + dz, room, biome, G.level); e.active = !passive; if (passive) e.leash = 0.01; return e; },
  // every rigged monster in a half circle around the player, standing still
  zoo: () => Object.entries(RIGGED_SKINS).flatMap(([b, m]) => Object.keys(m).map((t) => [b, t])).map(([b, t], i, all) => { const a = Math.PI * (0.15 + 0.7 * i / Math.max(1, all.length - 1)); return window.__dbg.monster(b, t, true, Math.cos(a) * 3.2, -Math.sin(a) * 3.2); }),
  skeleton: (passive = false) => { const p = G.player.pos; const room = G.map.rooms[roomAt(p.x, p.z)] || null; const e = spawnEnemy('warrior', p.x + 2.5, p.z, room, 'cellar', G.level); e.active = !passive; if (passive) e.leash = 0.01; return e; },
  // a ring of crates and barrels around the player to smash (breakables.js)
  crates: (n = 6) => {
    const p = G.player.pos;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, x = p.x + Math.sin(a) * 2.2, z = p.z + Math.cos(a) * 2.2, kind = i % 2 ? 'barrel' : 'crate';
      const m = kind === 'crate' ? makeCrate(x - 0.45, z - 0.45) : makeBarrel(x - 0.4, z - 0.4);
      G.levelGroup.add(m); registerBreakable(G.built.breakables ||= [], kind, m, m.position.x, m.position.z);
    }
  },
  // hell's lava features (lava.js): list them, or stand next to number i
  lava: (i) => { const L = (G.map.lava || []).map((f) => ({ kind: f.kind, tiles: f.tiles.size, x: f.light[0], z: f.light[1] })); if (i != null && L[i]) placePlayer(L[i].x + (G.map.lava[i].fall ? 0 : 3), L[i].z + 3); return L; },
  falls: (i) => { const F = G.map.falls || []; if (i != null && F[i]) placePlayer(F[i].x, F[i].z); return F; },
  // heaven: clear every hall at once (turns the waterfalls holy, waterfall.js)
  clearAll: () => { for (const e of [...G.enemies]) if (!e.dead && !e.isBoss) damageEnemy(e, 99999, 'myth'); for (const r of G.map.rooms) { r.cleared = true; r.visited = true; } },
  secrets: () => (G.map.cracks || []).map((c) => ({ x: c.tiles[0][0], z: c.tiles[0][1], broken: c.broken, room: c.room })),
  branches: () => G.map.rooms.filter((r) => r.branch).map((r) => ({ id: r.id, kind: r.branch, x: r.cx, z: r.cy })),
  // a mimic in its disguise at an offset from the hero (mimic.js)
  mimic: (dx = 4, dz = 0) => { const p = G.player.pos; spawnChest({ cx: p.x, cy: p.z, id: -1 }, true); const c = G.chests.at(-1); c.x = p.x + dx; c.z = p.z + dz; c.g.position.set(c.x, 0, c.z); return c; },
  // model showcase: a chest and one of every pickup around the player, none collected until you walk off
  props: () => {
    const p = G.player.pos;
    spawnChest({ cx: p.x, cy: p.z, id: -1 }, false); const c = G.chests.at(-1); c.x = p.x + 1.6; c.z = p.z - 1.0; c.g.position.set(c.x, 0, c.z);
    const L = G.level;
    const items = [makeWeapon('sword', L), makeWeapon('shield', L), makeArmor(L), makeJewel('ring', L, 'magic'), makeJewel('amulet', L, 'sword'), makeGem(L), makeGem(L)];
    const kinds = [['hp'], ['mana'], ['key'], ...items.map((it) => ['item', it])];
    kinds.forEach(([k, it], i) => { const a = -0.6 + i * 0.42; const pk = spawnPickup(k, p.x + Math.cos(a) * 2.3 - 0.4, p.z + Math.sin(a) * 2.3 + 0.6, it); pk.armed = false; pk.x = pk.mesh.position.x; pk.z = pk.mesh.position.z; });
  },
  mods: (...ids) => { setModifiers(ids); applyLighting(G.biome); return G.mods; },
  // upgrade signals: bad-luck state ({ dry seconds, forged count, chance }), set the dry timer, legendary gems
  // jump the music to a few seconds before its loop seam, to hear the crossfade
  seam: (sec = 6) => nearSeam(sec),
  songAt,
  song: () => ({ track: currentTrack(), song: currentSong(), ...trackPos(currentTrack()) }),
  luck: (dry) => { if (dry !== undefined) { G.run.luck ??= { dry: 0, forged: 0 }; G.run.luck.dry = dry; } return luckState(); },
  legendary: (t = 3) => { const it = makeLegendaryGem(G.deepest || 1, t); bagAdd(G.player.bag, it, 999); renderInventory(); return it; },
  renderInventory,
};

// init() waits for what the title's next step needs; everything else loads behind it (packs.js, ADR 0146)
const testLoad = LOAD_ALL ? loadAll() : null;
if (testLoad) testLoad.first.then(init); else init();
