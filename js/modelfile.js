// The model files, fetched once each and counted byte by byte (ADR 0146). Every loader (assets.js, rigged.js, heroes.js,
// companion.js, archon.js) asks modelBytes() for its GLB, so packs.js can fetch a file long before anybody turns it into
// a model, and the loading bar knows how much is really there.
// Models ship as base64 JSON, because the claude.ai artifact sandbox serves no .glb (assets.js).
const files = new Map(); // name -> { got, size, sure, bytes: Promise }
export const NEWS = { t: 0 }; // when the last byte came in (performance.now)

// what a file weighs until the server says so (it doesn't when it compresses): heroes, figures with a skeleton, props
const guess = (n) => (n.startsWith('hero_') ? 2.25e6 : /^(archon_|boss_|prop_|gear_|shrine_|waypoint_|pillar_|town_|chest_|torch_|brazier_)|^(armor|ring|amulet|gem|key|potion)/.test(n) ? 0.42e6 : 1.65e6);

async function pull(f, url) {
  f.got = 0;
  const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const len = +r.headers.get('content-length');
  if (len && !r.headers.get('content-encoding')) { f.size = len; f.sure = true; }
  const reader = r.body?.getReader?.(), parts = []; // no stream to read from: the whole text at once
  while (reader) { const { done, value } = await reader.read(); if (done) break; parts.push(value); f.got += value.length; NEWS.t = performance.now(); }
  const text = reader ? await new Blob(parts).text() : await r.text(), bin = atob(JSON.parse(text).data), out = new Uint8Array(bin.length);
  for (let i = 0; i < out.length; i++) out[i] = bin.charCodeAt(i);
  f.got ||= text.length;
  f.size = f.got; f.sure = true;
  return out.buffer;
}
/** The GLB of a model as an ArrayBuffer. A file that does not arrive is asked for a second time. */
export function modelBytes(n, base = 'assets/models/') {
  let f = files.get(n);
  if (!f) {
    f = { got: 0, size: guess(n), sure: false }; files.set(n, f);
    const url = `${base}${n}.json`;
    f.bytes = pull(f, url).catch(() => new Promise((r) => setTimeout(r, 1000)).then(() => pull(f, url)));
    f.bytes.catch(() => files.delete(n)); // whoever needs it later may try again
  }
  return f.bytes;
}
/** The model is built: its file may go. */
export function dropBytes(n) { const f = files.get(n); if (f) f.bytes = null, files.delete(n); }

/** How much of these files is here, 0..1; built(n) says whether the model is finished already. */
export function shareOf(names, built) {
  let have = 0, all = 0;
  for (const n of names) {
    const f = files.get(n), size = f?.size || guess(n); all += size;
    have += built(n) ? size : f ? size * 0.95 * Math.min(f.sure ? 1 : 0.95, f.got / size) : 0; // the last bit: turning it into a model
  }
  return all ? have / all : 1;
}
