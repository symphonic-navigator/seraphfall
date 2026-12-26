// Items of Nightmare need character level 3, those of Judgement level 5 (ADR 0131): a hero below that cannot put them on,
// they are no upgrade and "Upgrade all" leaves them; what is worn stays worn; gems are free. The best find per slot (two
// rings) is locked until then: no sacrifice, no drop, not with the pet; unlocking by hand holds.   node tools/regress/level-need.mjs
import { openGame } from '../curve/page.mjs';

const game = await openGame();
let bad = 0;
const ok = (name, pass) => { console.log(`${pass ? 'ok  ' : 'FAIL'} ${name}`); if (!pass) bad++; };
await game.page.goto(game.page.url().replace(/\?.*/, '?nosave&dev=1'));
await game.page.waitForFunction(() => window.__trial && window.__G?.mode === 'title', null, { timeout: 90000 });
await game.page.evaluate(() => window.__trial.start({ path: 'bow', hero: 'archer', tier: 1, depth: 1, set: 'planned' }));
await game.page.waitForFunction(() => window.__G.mode === 'play' && window.__G.level === 1 && window.__G.trial, null, { timeout: 60000 });
const r = await game.page.evaluate(async () => {
  const G = window.__G, I = await import('./js/inventory.js'), D = await import('./js/data.js'), E = await import('./js/entities.js'), p = G.player, out = {};
  const bow = D.makeWeapon('bow', 9), jud = D.makeWeapon('bow', 17), low = D.makeWeapon('bow', 8), gem = D.makeGem('sapphire', 5);
  out.need = [low, bow, jud, gem].map(D.levelNeeded);
  for (const it of [low, bow, jud]) it.dmg = p.eq.main.dmg * 2; // clear upgrades, whatever the roll
  const at = (lvl) => { p.lvl = lvl; p.bag.length = 0; p.bag.push(bow, jud); return { gain: [low, bow, jud].map((it) => I.compareItem(it).gain > 0), line: I.deltaLine(bow).text, plan: I.planUpgrades().gear.map((x) => x.it === bow ? 'nightmare' : 'judgement') }; };
  out.l2 = at(2); out.l3 = at(3); out.l5 = at(5);
  out.worn = (p.lvl = 1, p.eq.main.il); // the set's own bow
  p.bag.length = 0; p.bag.push(bow); p.lvl = 2; const had = p.eq.main;
  I.openInventory(); I.quickUpgrade(); out.kept = p.eq.main === had; p.lvl = 3; I.quickUpgrade(); out.changed = p.eq.main === bow;
  // kept for later: the best per slot, two rings, nothing that is no upgrade; the lock moves on and goes with the level
  const mk = (il, dmg) => Object.assign(D.makeWeapon('bow', il), { dmg }), b1 = mk(9, 500), b2 = mk(10, 600), bad = mk(9, 1);
  const rings = [90, 80, 70].map((power) => Object.assign(D.makeJewel('ring', 9), { school: 'bow', power }));
  const sword = D.makeWeapon('sword', 9), lk = () => p.bag.filter((x) => x.locked).map((x) => x === b1 ? 'b1' : x === b2 ? 'b2' : x === b3 ? 'b3' : rings.includes(x) ? 'r' + rings.indexOf(x) : '?').join();
  let b3 = null; p.lvl = 2; p.bag.length = 0; p.bag.push(b1, bad, sword, ...rings); I.onInventoryChanged(); out.first = lk();
  p.bag.push(b2); I.onInventoryChanged(); out.better = lk();
  out.errand = I.errandItems().includes(b2) || I.errandItems().includes(rings[0]); out.junk = I.errandItems().includes(bad) && I.errandItems().includes(b1);
  I.toggleLock(b2); I.onInventoryChanged(); out.free = !b2.locked; I.toggleLock(b2); I.onInventoryChanged(); out.own = b2.locked && !b2.lvLock; I.toggleLock(b2); delete b2.lvFree; I.onInventoryChanged(); out.again = lk();
  const back = JSON.parse(JSON.stringify(b2)); out.saved = back.locked && back.lvLock;
  E.applyLevelChoice('life'); out.lvl = p.lvl; out.done = lk(); out.plan = I.planUpgrades().gear.length;
  return out;
});
ok(`kept for later: the best bow and two rings (${r.first}), then the better bow (${r.better})`, r.first === 'b1,r0,r1' && r.better === 'r0,r1,b2');
ok('the pet leaves them and takes the rest', !r.errand && r.junk);
ok('unlocking by hand holds, a lock by hand is the player\'s own', r.free && r.own && r.again === 'r0,r1,b2');
ok('the mark is part of the item, so of the save', r.saved);
ok(`level ${r.lvl} frees them for Upgrade all (${r.plan} pieces)`, r.lvl === 3 && r.done === '' && r.plan === 3);
ok(`levels asked for: item level 8 / 9 / 17 / a gem ${r.need}`, r.need.join() === '1,3,5,1');
ok(`level 2: ${JSON.stringify(r.l2)}`, r.l2.gain.join() === 'true,false,false' && r.l2.line.startsWith('at level 3: +') && !r.l2.plan.length);
ok(`level 3: ${JSON.stringify(r.l3)}`, r.l3.gain.join() === 'true,true,false' && r.l3.plan.join() === 'nightmare');
ok(`level 5: ${JSON.stringify(r.l5)}`, r.l5.gain.join() === 'true,true,true' && r.l5.plan.length === 1);
ok('Upgrade all leaves it at level 2 and puts it on at level 3', r.kept && r.changed);
ok(`no page errors (${game.errors.length})`, !game.errors.length);
await game.close();
console.log(bad ? `${bad} checks FAILED` : 'all checks passed'); process.exit(bad ? 1 : 0);
