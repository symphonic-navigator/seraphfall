// Seraphfall — when the browser takes the graphics away (ADR 0112).
// A lost WebGL context leaves a grey screen while the game used to run on unseen, until the hero was dead. Now:
//   lost     the game stands still from the very next frame and a panel says why
//   probing  the context is back: the scene is drawn again, the game still stands still, for GFX.settle seconds
//   ok       it held: back into the pause menu, so nobody lands in the middle of a fight unprepared
//   broken   it was lost GFX.tries times in a row or never came back: save and reload the page into the autosave.
//            Once; if that didn't help either, the panel stays and offers the reload as a button.
export const GFX = { settle: 1.2, tries: 3, within: 12, giveUp: 8, reloadEvery: 180 };
const KEY = 'seraphfall.gfxReload';

let state = 'ok', losses = [], t = 0, el = null, host = {};
const now = () => performance.now() / 1000;
export const gfxState = () => state;

function panel(title, text, button = false) {
  if (!el) {
    el = document.createElement('div'); el.id = 'gfxLost'; el.className = 'screen'; el.style.cssText = 'background:#0b0708;z-index:90';
    el.innerHTML = '<div class="menu"><h2></h2><p style="max-width:34em;margin:.6em auto 1.2em;line-height:1.5"></p><div class="opt sel">Reload the game</div></div>';
    el.querySelector('.opt').addEventListener('click', () => reload());
    document.body.appendChild(el);
  }
  el.querySelector('h2').textContent = title; el.querySelector('p').textContent = text;
  el.querySelector('.opt').style.display = button ? '' : 'none';
  el.classList.add('show');
}
function reload() { host.save?.(); host.reload(); }

function giveUp() {
  if (state === 'broken') return;
  state = 'broken';
  host.report?.({ outcome: 'broken', losses: losses.length });
  let last = 0; try { last = +sessionStorage.getItem(KEY) || 0; } catch (e) { /* storage unavailable */ }
  if (Date.now() - last > GFX.reloadEvery * 1000) {
    try { sessionStorage.setItem(KEY, String(Date.now())); } catch (e) { panelStuck(); return; } // can't count: never reload in a circle
    panel('Graphics lost', 'The browser could not bring the picture back. Your run is saved, the game reloads now.');
    host.save?.(); setTimeout(() => host.reload(), 900);
  } else panelStuck();
}
function panelStuck() { panel('Graphics lost', 'The browser keeps losing the graphics card, most likely because its memory is full. Your run is saved. Close other tabs or restart the browser, then reload the game.', true); }

/** host: save(), resume() (into the pause menu), report(extra), reload() */
export function initGfxGuard(canvas, h) {
  host = { reload: () => location.reload(), ...h };
  canvas.addEventListener('webglcontextlost', () => {
    if (state === 'broken') return;
    const n = now(); losses = losses.filter((x) => n - x < GFX.within); losses.push(n);
    state = 'lost'; t = 0;
    if (losses.length >= GFX.tries) { giveUp(); return; }
    panel('Graphics lost', 'The browser dropped the picture. The game is paused and waits until it is back.');
  });
  canvas.addEventListener('webglcontextrestored', () => { if (state === 'lost') { state = 'probing'; t = 0; } });
}

/** Once per frame, before anything else. Returns what the frame may do: 'ok' all, 'draw' only draw, 'none' nothing. */
export function gfxStep(rawDt, confirm = false) {
  if (state === 'ok') return 'ok';
  if (state === 'broken') { if (confirm && el?.querySelector('.opt').style.display === '') reload(); return 'none'; }
  t += Math.min(rawDt, 0.25); // a hidden tab is no reason to give up
  if (state === 'lost') { if (t > GFX.giveUp) giveUp(); return 'none'; }
  if (t < GFX.settle) return 'draw';
  state = 'ok'; el.classList.remove('show');
  host.report?.({ outcome: 'recovered', losses: losses.length });
  host.resume?.();
  return 'ok';
}
