// Dev mode (ADR 0041): the debug menu, the Balancing Lab entry and the F3/F4 perf keys are for us, not for
// players. They appear only in dev mode. ?dev=1 switches it on and this browser remembers it; ?dev=0 switches
// it off again. It is not a secret, only a door players don't walk through by accident: whoever goes looking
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

export const DEV = read();
if (typeof document !== 'undefined') document.documentElement.classList.toggle('dev', DEV);
