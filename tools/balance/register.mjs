// Lets Node run the browser game modules in js/ unchanged: browser globals become inert stubs,
// and modules that only draw, sound or read input are swapped for stubs (see hooks.mjs).
import { register } from 'node:module';
import { inert } from './inert.mjs';

for (const k of ['document', 'window', 'navigator', 'requestAnimationFrame', 'AudioContext', 'Image', 'HTMLCanvasElement', 'addEventListener', 'removeEventListener', 'matchMedia', 'getComputedStyle']) {
  if (!(k in globalThis) || k === 'navigator') {
    try { Object.defineProperty(globalThis, k, { value: inert, configurable: true, writable: true }); } catch (e) { /* read-only global */ }
  }
}
// modules that read the page URL (?pet=off, ?dev=1 ...) see an empty query
globalThis.location = { search: '', href: 'http://sim/', hash: '', pathname: '/' };
const store = new Map();
Object.defineProperty(globalThis, 'localStorage', {
  configurable: true,
  value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
});
globalThis.innerWidth = 1280; globalThis.innerHeight = 720;
globalThis.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} }); // a desktop, not a phone (js/view.js)
globalThis.ResizeObserver ??= class { observe() {} unobserve() {} disconnect() {} };
// timers fired by toasts and effects should not keep a simulation alive or run late
globalThis.setTimeout = () => 0;

// three.js marks itself on window; a fresh window keeps it from warning about a second copy
globalThis.window = new Proxy({}, { get: (t, k) => (k in t ? t[k] : k === '__THREE__' ? undefined : inert), set: (t, k, v) => { t[k] = v; return true; } });

register('./hooks.mjs', import.meta.url);
