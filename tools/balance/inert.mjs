// A universal stand-in: every property, call and `new` returns itself, numbers read as 0.
const fn = function () {};
export const inert = new Proxy(fn, {
  get(t, k) {
    if (k === Symbol.toPrimitive) return () => 0;
    if (k === Symbol.iterator) return function* () {};
    if (k === 'then' || typeof k === 'symbol') return undefined;
    if (k === 'length') return 0;
    return inert;
  },
  set: () => true,
  has: () => true,
  apply: () => inert,
  construct: () => inert,
});
