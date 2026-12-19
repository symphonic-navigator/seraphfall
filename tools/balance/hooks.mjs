// Module hooks: modules listed in STUBS are replaced by a module that exports the same names, each
// bound to the inert stand-in. Their logic is presentation only (rendering, sound, input, DOM).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const STUBS = new Set(['audio.js', 'input.js', 'ui.js', 'juice.js', 'models.js', 'assets.js', 'archon.js', 'textures.js', 'bleed.js', 'town.js', 'gfx.js', 'particles.js']);
// values some game code reads from stubbed modules at load or spawn time
const KEEP = {
  'models.js': 'export const CROWN_AT = {};',
  'juice.js': 'export const FEEL = { stopHit: 0, stopFinisher: 0, stopAxe: 1, kickHit: 0, kickFinisher: 0 }; export const PREFS = {};',
  'gfx.js': '',
};
const THREE_URL = new URL('./node_modules/three/build/three.module.js', import.meta.url).href;

export async function resolve(spec, ctx, next) {
  if (spec === 'three') return { url: THREE_URL, shortCircuit: true };
  if (spec.startsWith('three/addons/')) return { url: 'stub:addon', shortCircuit: true };
  return next(spec, ctx);
}

function exportNames(src) {
  const names = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z_$][\w$]*)/g)) names.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) {
    const n = part.trim().split(/\s+as\s+/).pop(); if (n) names.add(n);
  }
  // destructured exports: export const { a, b } = ...
  for (const m of src.matchAll(/export\s+const\s*\{([^}]*)\}/g)) for (const part of m[1].split(',')) { const n = part.trim().split(':').pop().trim(); if (n) names.add(n); }
  return names;
}

export async function load(url, ctx, next) {
  if (url === 'stub:addon') {
    return { format: 'module', shortCircuit: true, source: "import { inert } from '" + new URL('./inert.mjs', import.meta.url).href + "'; export const GLTFLoader = inert;" };
  }
  const file = url.startsWith('file:') ? url.split('/').pop() : '';
  if (url.includes('/js/') && STUBS.has(file)) {
    const src = readFileSync(fileURLToPath(url), 'utf8');
    const keep = KEEP[file] || '';
    const kept = exportNames(keep);
    const lines = [...exportNames(src)].filter((n) => !kept.has(n)).map((n) => `export const ${n} = inert;`);
    return {
      format: 'module', shortCircuit: true,
      source: `import { inert } from '${new URL('./inert.mjs', import.meta.url).href}';\n${keep}\n${lines.join('\n')}\n`,
    };
  }
  return next(url, ctx);
}
