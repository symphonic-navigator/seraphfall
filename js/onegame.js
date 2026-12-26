// Seraphfall — one game at a time (docs/adr/0129-one-game-at-a-time.md).
// A controller speaks to every window that is on the screen, so with the game open twice both heroes fought at once, both
// songs played, and both runs wrote into the same save. Windows of the game find each other over a BroadcastChannel:
//   a new one asks whether a game is already running; one that can be seen keeps the place, a hidden one gives it up
//   whoever doesn't have the place stands still, silent and without saving, and says so
//   a click or a key in its window (never the controller, everybody hears that) takes the place and loads the run again
const NAME = 'seraphfall.onegame';
let bus = null, asked = -1e9, away = false, el = null, host = {};
const me = Math.random().toString(36).slice(2);
export const gameAway = () => away;

function stepAside() {
  if (away) return;
  host.leave?.(); // still saves: from here on this window writes nothing any more
  away = true; host.silence?.(true);
  if (!el) {
    el = document.createElement('div'); el.id = 'elsewhere'; el.className = 'screen'; el.style.cssText = 'background:#0b0708;z-index:91;cursor:pointer';
    el.innerHTML = '<div class="menu"><h2>Open in another window</h2><p style="max-width:34em;margin:.6em auto 1.2em;line-height:1.5">Seraphfall is already running in another window or tab. This one stands still, so that your controller moves only one hero.</p><div class="opt sel">Click here or press Enter to play here</div></div>';
    document.body.appendChild(el);
  }
  el.classList.add('show');
}
function take() { if (!away) return; bus.postMessage({ k: 'mine', me }); host.reload(); }

/** host: leave() (last chance to save), silence(on), reload() */
export function initOneGame(h) {
  host = { reload: () => location.reload(), ...h };
  if (typeof BroadcastChannel === 'undefined') return;
  try { bus = new BroadcastChannel(NAME); } catch (e) { return; } // not allowed here: play on without it
  bus.onmessage = ({ data: d }) => {
    if (!d || d.me === me) return;
    if (d.k === 'mine') stepAside();
    else if (d.k === 'anyone' && !away) {
      if (document.hidden) stepAside();
      else if (performance.now() - asked > 1000 || me < d.me) bus.postMessage({ k: 'taken', me, to: d.me }); // both asked at the same moment: one of them keeps quiet
    }
    else if (d.k === 'taken' && d.to === me) stepAside();
  };
  const ask = () => { if (!away && !document.hidden) { asked = performance.now(); bus.postMessage({ k: 'anyone', me }); } };
  addEventListener('visibilitychange', ask);
  addEventListener('keydown', (e) => { if (away && e.key === 'Enter') take(); }, true);
  addEventListener('mousedown', take, true);
  ask();
}
