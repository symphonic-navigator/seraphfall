// Dev mode (ADR 0041): the debug menu, the Balancing Lab entry and the F3/F4 perf keys are for us, not for
// players. They appear only in dev mode. ?dev=1 switches it on and this browser remembers it; ?dev=0 switches
// it off again. Typing d-e-v on the title screen toggles it too (for builds where the URL can't carry a query,
// e.g. the Claude artifact). It is not a secret, only a door players don't walk through by accident: whoever goes looking
// is welcome to look. URL test switches (?lab, ?fps, ?mods, ?nosave ...) keep working without it, because
// nobody types those by accident either.
const KEY = 'seraphfall.dev';

function read() {
  let stored = false;
  try { stored = localStorage.getItem(KEY) === '1'; } catch (e) { /* storage unavailable */ }
  if (typeof location === 'undefined') return stored;
  const q = new URLSearchParams(location.search).get('dev');
  if (q === null) return stored;
  const on = q !== '0' && q !== 'off' && q !== 'false';
  try { if (on) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  return on;
}

export let DEV = read();
if (typeof document !== 'undefined') document.documentElement.classList.toggle('dev', DEV);

export function setDev(on) {
  DEV = !!on;
  try { if (DEV) localStorage.setItem(KEY, '1'); else localStorage.removeItem(KEY); } catch (e) { /* storage unavailable */ }
  document.documentElement.classList.toggle('dev', DEV);
  return DEV;
}

// typed d-e-v while `when()` holds (main.js: on the title screen) flips dev mode and calls `then(on)`
export function initDevToggle(when, then) {
  let typed = '';
  addEventListener('keydown', (e) => {
    if (e.target?.closest?.('input, textarea, select') || !when()) { typed = ''; return; }
    typed = (typed + (e.key.length === 1 ? e.key.toLowerCase() : '|')).slice(-3);
    if (typed === 'dev') { typed = ''; then(setDev(!DEV)); }
  });
}
