// Keeps only the base colour texture: the game renders GLBs with toon materials, which use none of the PBR maps.
// Uses the @gltf-transform packages that ship with the globally installed gltf-transform CLI.
const base = require('path').join(require('child_process').execSync('npm root -g').toString().trim(), '@gltf-transform/cli/node_modules/@gltf-transform');
const { NodeIO } = require(`${base}/core`);
const { ALL_EXTENSIONS } = require(`${base}/extensions`);
(async () => {
  const [, , src, dst] = process.argv;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const doc = await io.read(src);
  for (const m of doc.getRoot().listMaterials()) { m.setMetallicRoughnessTexture(null); m.setOcclusionTexture(null); m.setNormalTexture(null); }
  await io.write(dst, doc);
})();
