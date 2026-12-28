#!/usr/bin/env node
// Packs the game's fonts into js/fonts.js (ADR 0147): one plain script that hands them to the page as bytes, so no page of
// ours asks another server for them, and the published game needs one file instead of five (its host allows 512).
//   node tools/fonts/pack.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const here = (f) => fileURLToPath(new URL(f, import.meta.url));
const FONTS = [ // family, weights, file
  ['Cinzel', '400 900', 'cinzel-latin-wght-normal.woff2'],
  ['Alegreya Sans', '400', 'alegreya-sans-latin-400-normal.woff2'],
  ['Alegreya Sans', '700', 'alegreya-sans-latin-700-normal.woff2'],
  ['Alegreya Sans', '800', 'alegreya-sans-latin-800-normal.woff2'],
  ['IM Fell English', '400', 'im-fell-english.woff2'],
];
const rows = FONTS.map(([n, w, f]) => `  [${JSON.stringify(n)}, ${JSON.stringify(w)}, '${readFileSync(here(f)).toString('base64')}'],`);
writeFileSync(here('../../js/fonts.js'), `// Written by tools/fonts/pack.mjs (ADR 0147), don't edit. A plain script in the head: the fonts are there before the first text.
// Cinzel: Copyright 2020 The Cinzel Project Authors (https://github.com/NDISCOVER/Cinzel).
// Alegreya Sans: Copyright 2013 The Alegreya Sans Project Authors (https://github.com/huertatipografica/Alegreya-Sans).
// IM Fell English: Copyright 2007 Igino Marini (www.iginomarini.com), Reserved Font Name IM FELL English Roman.
// All under the SIL Open Font License, Version 1.1: https://openfontlicense.org
for (const [name, weight, data] of [
${rows.join('\n')}
]) {
  try {
    const face = new FontFace(name, Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { weight });
    document.fonts.add(face); face.load().catch(() => {});
  } catch (e) { /* an old browser: the fallback fonts do */ }
}
`);
