// Procedural low-poly character models (primitives + outlines), Fenyx-ish bright cartoon look.
import * as THREE from 'three';
import { GEO, part, toon, toonC, basicC } from './gfx.js';
import { getModel, loadGear, hasModel } from './assets.js';

// The hero's swappable gear, each piece built around its own grip point: `sword` (blade, axe, wand and
// crossbow share the weapon hand; the working end points along +z), `bow` (limbs along +y, bulging to +z,
// the grip at the origin), `orb` (the cast glow), `tome` (upright, cover facing +x), `quiver` (upright)
// and `shield` (face +z, top +y, held at its back). makeHero() hangs it on the procedural body,
// js/heroes.js on the rigged hero's hand bones. Every piece is a generated model (assets/models/gear_*,
// see tools/models/weapons.json) once those are loaded; the primitives below stand in until then.
// `hero` picks the shield's look (the Valkyrie carries her raven shield).
export function makeHeroGear(hero = null) {
  const sword = new THREE.Group();
  const blade = new THREE.Group(); sword.add(blade);
  blade.add(part(GEO.box, toonC(0xeef3f8, 0x8090a0, 0.25), 0.07, 0.04, 0.85, 0, 0, 0.55));
  blade.add(part(GEO.box, toonC(0xf2c048), 0.3, 0.06, 0.07, 0, 0, 0.12));
  blade.add(part(GEO.cyl, toonC(0x4a2c18), 0.035, 0.2, 0.035, 0, 0, 0.0, false)).rotation.x = Math.PI / 2;
  // bow: hidden until used. The primitive is an arc drawn with its string on x; turned into the bow frame
  const bow = new THREE.Group(); bow.visible = false;
  const arc = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.03, 6, 16, Math.PI), toonC(0x9a6a34));
  arc.quaternion.copy(BOW_FROM_ARC); arc.position.set(0, 0, -0.42); bow.add(arc);
  // mystic glow orb (hidden until cast)
  const orb = new THREE.Mesh(GEO.sphere, basicC(0xc35cff, 0.9, true)); orb.scale.setScalar(0.16); orb.visible = false;
  // axe and wand share the weapon hand with the sword; only one is shown
  const axe = new THREE.Group(); sword.add(axe);
  const haft = part(GEO.cyl, toonC(0x6a4426), 0.04, 0.45, 0.04, 0, 0, 0.42); haft.rotation.x = Math.PI / 2; axe.add(haft);
  axe.add(part(GEO.box, toonC(0xd8dde4, 0x606878, 0.25), 0.05, 0.34, 0.24, 0, 0.12, 0.78));
  const wand = new THREE.Group(); sword.add(wand);
  const rod = part(GEO.cyl, toonC(0x5a3a6a), 0.03, 0.3, 0.03, 0, 0, 0.3); rod.rotation.x = Math.PI / 2; wand.add(rod);
  // the glowing tip stays on the generated wand too: it is where the bolts come from
  const tip = new THREE.Mesh(GEO.sphere, basicC(0xb88aff, 0.95, true)); tip.scale.setScalar(0.08); tip.position.z = 0.62; wand.add(tip);
  // crossbow (the Hunter's alternative to the bow), held in the weapon hand
  const xbow = new THREE.Group(); sword.add(xbow);
  xbow.add(part(GEO.box, toonC(0x6a4426), 0.07, 0.07, 0.62, 0, 0, 0.3));
  const limbs = new THREE.Mesh(new THREE.TorusGeometry(0.26, 0.025, 6, 12, Math.PI), toonC(0x9a9aa4, 0x303038, 0.3));
  limbs.rotation.set(Math.PI / 2, 0, 0); limbs.position.set(0, 0, 0.5); xbow.add(limbs);
  // spellbook
  const tome = new THREE.Group();
  tome.add(part(GEO.box, toonC(0x7a3a2a), 0.08, 0.3, 0.24, 0, 0, 0));
  tome.add(part(GEO.box, toonC(0xf2c048, 0x704a00, 0.3), 0.09, 0.08, 0.08, 0, 0, 0, false));
  // quiver, fletchings up (the Hunter's passive off hand)
  const quiver = new THREE.Group();
  quiver.add(part(GEO.cyl, toonC(0x8a5a30), 0.09, 0.42, 0.09, 0, 0, 0));
  quiver.add(part(GEO.cyl, toonC(0xf2c048, 0x704a00, 0.3), 0.095, 0.04, 0.095, 0, 0.12, 0, false));
  for (let i = 0; i < 3; i++) quiver.add(part(GEO.cone, toonC(0xeae0cc), 0.04, 0.1, 0.02, -0.04 + i * 0.04, 0.27, 0, false));
  // shield (the Blade's passive off hand): a round board with an iron rim and boss
  const shield = new THREE.Group();
  const board = part(GEO.cyl, toonC(0x7a5434), 0.4, 0.05, 0.4, 0, 0, 0.04); board.rotation.x = Math.PI / 2; shield.add(board);
  const boss = part(GEO.sphere, toonC(0xb8bec8, 0x404850, 0.25), 0.1, 0.1, 0.06, 0, 0, 0.08, false); shield.add(boss);
  // swap each primitive for its generated model, now or once the models have loaded
  const parts = { sword: blade, axe, wand, crossbow: xbow, bow, tome, quiver, shield };
  const dress = () => {
    for (const [k, grp] of Object.entries(parts)) {
      if (grp.userData.dressed) continue;
      const name = k === 'shield' ? (hero === 'valkyrie' ? 'gear_shield_valkyrie' : 'gear_shield_warrior') : `gear_${k}`, m = hasModel(name) && getModel(name, 1);
      if (!m) continue;
      for (const c of [...grp.children]) if (c !== tip) c.visible = false;
      if (k === 'wand') { tip.position.z = 0.47; tip.scale.setScalar(0.06); }
      grp.add(m); grp.userData.dressed = true;
    }
  };
  dress(); loadGear().then(dress);
  const setWeapons = (main, off) => {
    blade.visible = main === 'sword'; axe.visible = main === 'axe'; wand.visible = main === 'wand'; xbow.visible = main === 'crossbow';
    tome.visible = off === 'tome'; quiver.visible = off === 'quiver'; shield.visible = off === 'shield';
  };
  return { sword, bow, orb, tome, quiver, shield, setWeapons };
}
// the bow frame (limbs +y, bulging +z) from the primitive arc's (string along x, bulging +y)
const BOW_FROM_ARC = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(
  new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0)));

export function makeHero(path, hero = null) {
  const tunic = { sword: 0xd0383e, bow: 0x2f9a52, magic: 0x3a6ce0 }[path];
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  body.add(part(GEO.capsule, toonC(tunic), 0.27, 0.26, 0.22, 0, 0.72, 0));              // torso
  body.add(part(GEO.cone, toonC(tunic), 0.34, 0.45, 0.3, 0, 0.42, 0));                  // skirt
  body.add(part(GEO.box, toonC(0xf2c048, 0x704a00, 0.25), 0.5, 0.07, 0.32, 0, 0.62, 0, false)); // belt
  body.add(part(GEO.cyl, toonC(0x4a3426), 0.08, 0.28, 0.08, -0.12, 0.14, 0));          // legs
  body.add(part(GEO.cyl, toonC(0x4a3426), 0.08, 0.28, 0.08, 0.12, 0.14, 0));
  body.add(part(GEO.sphere, toonC(0xf2c6a0), 0.22, 0.22, 0.22, 0, 1.22, 0));            // head
  body.add(part(GEO.sphere, toonC(0x3a2418), 0.235, 0.16, 0.24, 0, 1.33, -0.03, false));  // hair
  const cape = part(GEO.box, toonC(0xf2c048), 0.46, 0.75, 0.05, 0, 0.75, -0.22);       // cape
  cape.rotation.x = 0.15; body.add(cape);
  body.add(part(GEO.sphere, toonC(0xd8dde4), 0.12, 0.1, 0.12, -0.3, 0.98, 0));          // pauldrons
  body.add(part(GEO.sphere, toonC(0xd8dde4), 0.12, 0.1, 0.12, 0.3, 0.98, 0));
  const gear = makeHeroGear(hero);
  // sword arm
  const arm = new THREE.Group(); arm.position.set(0.32, 0.86, 0.05); body.add(arm);
  arm.add(gear.sword);
  gear.bow.position.set(-0.3, 0.9, 0.4); body.add(gear.bow);
  gear.orb.position.set(-0.3, 1.0, 0.35); body.add(gear.orb);
  gear.tome.position.set(-0.34, 0.62, 0.05); gear.tome.rotation.set(0, 0.3, 0.15); body.add(gear.tome); // at the left hip
  gear.quiver.position.set(0.14, 0.9, -0.3); gear.quiver.rotation.set(-0.15, 0, -0.45); body.add(gear.quiver); // on the back
  // shield on the left forearm (the Blade's off hand, ADR 0013): the holder's face looks out along -x, turned
  // a little forward; entities.js swings the holder to the front for the Shield Charge (shieldRest)
  const shield = new THREE.Group(); shield.position.set(-0.42, 0.74, 0.08); shield.rotation.y = 0.45; body.add(shield);
  gear.shield.rotation.y = -Math.PI / 2; gear.shield.scale.setScalar(0.8); shield.add(gear.shield);
  gear.setWeapons('sword', 'shield');
  g.scale.setScalar(1.15);
  return { group: g, body, arm, sword: gear.sword, bow: gear.bow, orb: gear.orb, cape, shield, shieldRest: { y: 0.45, z: 0.08 }, setWeapons: gear.setWeapons };
}

// archetype: swarmer | warrior | caster | brute | shade
export function makeEnemyModel(type, biome, color) {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const dark = new THREE.Color(color).multiplyScalar(0.6).getHex();
  const eye = biome === 'heaven' ? 0xff5aff : biome === 'hell' ? 0xffe040 : biome === 'forest' ? 0xd8ff9a : 0xff3a2a;
  const bark = toonC(0x3a2c1e);
  const eyes = (y, z, s = 0.05, dx = 0.09) => {
    const e1 = new THREE.Mesh(GEO.sphereLo, basicC(eye)); e1.scale.setScalar(s); e1.position.set(-dx, y, z);
    const e2 = e1.clone(); e2.position.x = dx; body.add(e1, e2);
  };
  const wings = (y, s) => {
    for (const side of [-1, 1]) {
      const w = part(GEO.box, toonC(biome === 'heaven' ? 0x3a2048 : 0x3a1010), 0.05, 0.5 * s, 0.9 * s, side * 0.3 * s, y, -0.25 * s);
      w.rotation.set(0.3, side * 0.5, side * 0.6); body.add(w);
    }
  };
  let weapon = null;
  if (type === 'swarmer') {
    body.add(part(GEO.sphere, toonC(color), 0.32, 0.24, 0.42, 0, 0.3, 0));
    body.add(part(GEO.sphere, toonC(color), 0.18, 0.16, 0.2, 0, 0.36, 0.36));
    eyes(0.42, 0.5, 0.045, 0.08);
    if (biome === 'hell') { body.add(part(GEO.cone, toonC(0x2a0a0a), 0.05, 0.18, 0.05, -0.08, 0.55, 0.32)); body.add(part(GEO.cone, toonC(0x2a0a0a), 0.05, 0.18, 0.05, 0.08, 0.55, 0.32)); }
    if (biome === 'heaven') wings(0.45, 0.6);
    if (biome === 'forest') { // thorns through the ribs, a twiggy tail (fallback while the rig loads)
      for (let i = 0; i < 3; i++) { const t = part(GEO.cone, toonC(0x3a2c1e), 0.03, 0.22, 0.03, -0.1 + i * 0.1, 0.5, -0.1 + i * 0.08, false); t.rotation.x = -0.4; body.add(t); }
      const tail = part(GEO.cone, toonC(0x4a4436), 0.08, 0.45, 0.08, 0, 0.35, -0.5, false); tail.rotation.x = -1.9; body.add(tail);
    }
    if (biome === 'cellar') { const tail = part(GEO.cyl, toonC(0xd09a8a), 0.03, 0.5, 0.03, 0, 0.25, -0.55, false); tail.rotation.x = 1.3; body.add(tail); }
  } else if (type === 'warrior' || type === 'caster') {
    const slim = type === 'caster';
    body.add(part(GEO.capsule, toonC(color), slim ? 0.22 : 0.27, 0.32, slim ? 0.2 : 0.24, 0, 0.75, 0));
    body.add(part(GEO.cone, toonC(dark), slim ? 0.36 : 0.3, 0.6, slim ? 0.36 : 0.28, 0, 0.35, 0));
    body.add(part(GEO.sphere, toonC(color), 0.2, 0.22, 0.2, 0, 1.28, 0));
    eyes(1.3, 0.17);
    if (biome === 'hell') { body.add(part(GEO.cone, toonC(0x2a0a0a), 0.06, 0.25, 0.06, -0.12, 1.5, 0)); body.add(part(GEO.cone, toonC(0x2a0a0a), 0.06, 0.25, 0.06, 0.12, 1.5, 0)); }
    if (biome === 'forest') {
      if (slim) { // a mushroom cap grows out of its skull
        const cap = part(GEO.sphere, toonC(0xb04a3a, 0x401008, 0.3), 0.36, 0.16, 0.36, 0, 1.46, 0); body.add(cap);
      } else { // bark grown over the shoulders, a branch through the chest
        body.add(part(GEO.box, bark, 0.62, 0.14, 0.3, 0, 1.02, 0));
        const br = part(GEO.cyl, bark, 0.04, 0.7, 0.04, 0.12, 0.8, 0.05); br.rotation.z = 0.9; body.add(br);
      }
    }
    if (biome === 'heaven') {
      wings(0.95, 1.1);
      const halo = new THREE.Mesh(GEO.torus, basicC(0x9a30d0)); halo.scale.setScalar(0.18); halo.rotation.x = Math.PI / 2; halo.position.y = 1.58; body.add(halo);
    }
    weapon = new THREE.Group(); weapon.position.set(0.3, 0.85, 0.1); body.add(weapon);
    if (slim) {
      weapon.add(part(GEO.cyl, toonC(0x5a3a20), 0.035, 1.3, 0.035, 0, 0.1, 0, false));
      const orb = new THREE.Mesh(GEO.sphere, basicC(biome === 'heaven' ? 0xe27aff : biome === 'hell' ? 0xff8a20 : biome === 'forest' ? 0xa8ff5a : 0x9ad0ff)); orb.scale.setScalar(0.13); orb.position.y = 0.8; weapon.add(orb);
    } else {
      weapon.add(part(GEO.box, toonC(biome === 'cellar' ? 0x9a9488 : 0x3a2a2a), 0.06, 0.04, 0.75, 0, 0, 0.4));
      if (biome === 'forest') weapon.add(part(GEO.box, toonC(0x8a8478), 0.05, 0.22, 0.2, 0, 0.08, 0.7)); // a woodsman's hatchet head
    }
  } else if (type === 'brute') {
    body.add(part(GEO.sphere, toonC(color), 0.62, 0.58, 0.5, 0, 0.95, 0));
    body.add(part(GEO.sphere, toonC(dark), 0.5, 0.35, 0.42, 0, 0.45, 0));
    body.add(part(GEO.sphere, toonC(color), 0.22, 0.2, 0.22, 0, 1.55, 0.15));
    eyes(1.6, 0.34, 0.055, 0.09);
    body.add(part(GEO.sphere, toonC(color), 0.24, 0.42, 0.24, -0.7, 0.85, 0.1));
    body.add(part(GEO.sphere, toonC(color), 0.24, 0.42, 0.24, 0.7, 0.85, 0.1));
    body.add(part(GEO.sphere, toonC(dark), 0.22, 0.2, 0.22, -0.72, 0.4, 0.15));
    body.add(part(GEO.sphere, toonC(dark), 0.22, 0.2, 0.22, 0.72, 0.4, 0.15));
    if (biome === 'heaven') wings(1.2, 1.5);
    if (biome === 'forest') { // a crown of antlers
      for (const side of [-1, 1]) {
        const a = part(GEO.cyl, toonC(0xd8ccb0), 0.04, 0.7, 0.04, side * 0.22, 1.95, 0.1); a.rotation.z = -side * 0.6; body.add(a);
        const t1 = part(GEO.cyl, toonC(0xd8ccb0), 0.03, 0.35, 0.03, side * 0.38, 2.1, 0.2); t1.rotation.z = -side * 0.1; t1.rotation.x = 0.5; body.add(t1);
        const t2 = part(GEO.cyl, toonC(0xd8ccb0), 0.03, 0.3, 0.03, side * 0.5, 2.18, 0.0); t2.rotation.z = -side * 1.1; body.add(t2);
      }
    }
    if (biome === 'hell') { body.add(part(GEO.cone, toonC(0x1a0606), 0.1, 0.4, 0.1, -0.2, 1.85, 0.1)); body.add(part(GEO.cone, toonC(0x1a0606), 0.1, 0.4, 0.1, 0.2, 1.85, 0.1)); }
  } else if (type === 'shade') {
    const mat = new THREE.MeshToonMaterial({ color, transparent: true, opacity: 0.78, emissive: color, emissiveIntensity: 0.35 });
    const c = new THREE.Mesh(GEO.cone, mat); c.scale.set(0.42, 1.3, 0.42); c.rotation.x = Math.PI; c.position.y = 0.85; c.castShadow = true; body.add(c);
    const h = new THREE.Mesh(GEO.sphere, mat); h.scale.setScalar(0.26); h.position.y = 1.5; body.add(h);
    eyes(1.52, 0.22, 0.055, 0.1);
    if (biome === 'heaven') wings(1.1, 1.1);
    if (biome === 'forest') { // long hair of hanging moss and twigs
      const hair = new THREE.Mesh(GEO.cone, mat); hair.scale.set(0.3, 0.9, 0.22); hair.rotation.x = Math.PI; hair.position.set(0, 1.25, -0.12); body.add(hair);
    }
  }
  return { group: g, body, weapon };
}

export function makeKeyMesh() {
  const g = new THREE.Group();
  const gold = toonC(0xffd24a, 0xa07000, 0.6);
  const ring = new THREE.Mesh(GEO.torus, gold); ring.scale.setScalar(0.14); ring.position.y = 0.18; g.add(ring);
  g.add(part(GEO.box, gold, 0.05, 0.3, 0.05, 0, -0.05, 0, false));
  g.add(part(GEO.box, gold, 0.1, 0.05, 0.05, 0.05, -0.15, 0, false));
  g.add(part(GEO.box, gold, 0.08, 0.05, 0.05, 0.04, -0.06, 0, false));
  return g;
}

const crownBandMat = toon(0xffd24a, { emissive: 0xa07000, emissiveIntensity: 0.5, side: THREE.DoubleSide });
// A small golden crown marking the guardians of a depth's exit room.
export function makeCrown() {
  const g = new THREE.Group(), m = getModel('prop_crown', 0.42);
  if (m) { m.rotation.y = -Math.PI / 2; g.add(m); return g; } // the ruby looks ahead
  const gold = toonC(0xffd24a, 0xa07000, 0.5);
  g.add(part(new THREE.CylinderGeometry(1, 1, 1, 12, 1, true), crownBandMat, 0.17, 0.09, 0.17, 0, 0.045, 0, false));
  for (let i = 0; i < 5; i++) {
    const a = i / 5 * Math.PI * 2;
    g.add(part(GEO.cone, gold, 0.045, 0.13, 0.045, Math.cos(a) * 0.15, 0.15, Math.sin(a) * 0.15, false));
  }
  const jewel = new THREE.Mesh(GEO.sphereLo, basicC(0xff3a52)); jewel.scale.setScalar(0.035); jewel.position.set(0, 0.05, 0.17); g.add(jewel);
  return g;
}
// crown placement per enemy type: [y, z, scale]
export const CROWN_AT = { swarmer: [0.5, 0.36, 1.3], warrior: [1.44, 0, 1.5], caster: [1.44, 0, 1.45], brute: [1.7, 0.15, 1.7], shade: [1.7, 0, 1.7] };

export function makeBossModel() {
  const g = new THREE.Group();
  const body = new THREE.Group(); g.add(body);
  const robe = toonC(0x2a1236), trim = toonC(0xe0b040, 0x805000, 0.35), skin = toonC(0xd6c8e8);
  body.add(part(GEO.cone, robe, 0.8, 2.0, 0.8, 0, 1.2, 0));
  body.add(part(GEO.capsule, robe, 0.45, 0.6, 0.38, 0, 2.3, 0));
  body.add(part(GEO.box, trim, 1.05, 0.12, 0.7, 0, 2.05, 0, false));
  body.add(part(GEO.sphere, skin, 0.3, 0.34, 0.3, 0, 3.05, 0));
  const eyeM = basicC(0xff40ff);
  for (const dx of [-0.1, 0.1]) { const e = new THREE.Mesh(GEO.sphereLo, eyeM); e.scale.setScalar(0.06); e.position.set(dx, 3.08, 0.27); body.add(e); }
  const halo = new THREE.Mesh(GEO.torus, basicC(0x1a0020)); halo.scale.setScalar(0.5); halo.position.set(0, 3.55, -0.15); halo.rotation.x = 1.2; body.add(halo);
  const haloGlow = new THREE.Mesh(GEO.torus, basicC(0xb040ff, 0.7, true)); haloGlow.scale.setScalar(0.56); haloGlow.position.copy(halo.position); haloGlow.rotation.x = 1.2; body.add(haloGlow);
  const wings = new THREE.Group(); wings.position.set(0, 2.5, -0.35); body.add(wings);
  for (const side of [-1, 1]) {
    const w = new THREE.Group(); w.rotation.y = side * 0.35; wings.add(w);
    for (let i = 0; i < 5; i++) {
      const f = part(GEO.box, i % 2 ? toonC(0x3a1a4a) : toonC(0x52245e), 0.08, 0.35, 1.6 - i * 0.18, 0, 0, 0);
      f.position.set(side * (0.6 + i * 0.3), 0.4 - i * 0.22, -0.2);
      f.rotation.set(0, side * 1.25, side * (0.45 - i * 0.18));
      w.add(f);
    }
  }
  // blade
  const arm = new THREE.Group(); arm.position.set(0.6, 2.3, 0.2); body.add(arm);
  arm.add(part(GEO.box, toonC(0x8a60c0, 0x5020a0, 0.6), 0.12, 0.08, 1.8, 0, 0, 0.9));
  arm.add(part(GEO.box, trim, 0.5, 0.1, 0.12, 0, 0, 0.05, false));
  return { group: g, body, wings, halo: haloGlow, arm };
}
