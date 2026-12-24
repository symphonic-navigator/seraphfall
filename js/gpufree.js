// Seraphfall — giving graphics memory back (ADR 0112).
// three.js frees nothing by itself: taking a foe or a whole depth out of the scene leaves its buffers and textures on
// the graphics card until somebody calls dispose(). So everything that leaves the game goes through here:
//   dropRig(obj)   a single foe is gone: frees its bones' texture at once (nobody else uses it)
//   retire(obj)    a level (or foe) is gone: remembers its geometry and textures as candidates
//   sweepGpu(live) after the next level stands: frees the candidates that nothing in `live` uses any more
// Much is shared (props, rigs, tiles), which is why the sweep compares first. Freeing something that is needed again
// later is safe: three.js uploads it again when it is next drawn.

const old = { geo: new Set(), tex: new Set() };
export const gpuFreed = { rigs: 0, geo: 0, tex: 0, sweeps: 0 };

const isTex = (t) => t?.isTexture && !t.isRenderTargetTexture;
function texturesOf(m, into) {
  for (const k in m) if (isTex(m[k])) into.add(m[k]);
  if (m.uniforms) for (const k in m.uniforms) { const v = m.uniforms[k]?.value; if (isTex(v)) into.add(v); }
}
function collect(root, into) {
  root?.traverse((o) => {
    if (o.geometry) into.geo.add(o.geometry);
    for (const m of [o.material, o.userData.mat]) if (m) for (const x of Array.isArray(m) ? m : [m]) texturesOf(x, into.tex);
  });
}

export function dropRig(root) {
  root?.traverse((o) => { if (o.isSkinnedMesh && o.skeleton?.boneTexture) { o.skeleton.dispose(); gpuFreed.rigs++; } });
}
export function retire(root) { dropRig(root); collect(root, old); }

export function sweepGpu(live) {
  const use = { geo: new Set(), tex: new Set() };
  for (const r of live) collect(r, use);
  if (live[0]?.background?.isTexture) use.tex.add(live[0].background);
  for (const k of ['geo', 'tex']) { for (const x of old[k]) if (!use[k].has(x)) { x.dispose(); gpuFreed[k]++; } old[k].clear(); }
  gpuFreed.sweeps++;
}

/** Rough graphics memory of the textures in use, in MB (for crash reports; walks the whole scene, so not per frame). */
export function textureMB(root) {
  const use = { geo: new Set(), tex: new Set() }; collect(root, use);
  let b = 0; for (const t of use.tex) { const i = t.image; if (i?.width) b += i.width * i.height * 4 * (t.generateMipmaps ? 4 / 3 : 1); }
  return Math.round(b / 1048576);
}
