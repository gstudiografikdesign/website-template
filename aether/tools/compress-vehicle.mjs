// raw Blender export -> meshopt compressed, quantised GLB in public/models
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, reorder, quantize, meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { statSync, mkdirSync } from 'node:fs';

const [src = 'tools/blender/out/aether01.raw.glb', out = 'public/models/aether01.glb'] = process.argv.slice(2);
await MeshoptEncoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder });
const doc = await io.read(src);
// only these materials read uv coordinates in the shaders
const NEED_UV = /__(carbon|energy|lightHead|lightTail|lightAmbient|screen)(_|$)/;
for (const n of doc.getRoot().listNodes()) {
  if (!n.getMesh() || NEED_UV.test(n.getName())) continue;
  for (const p of n.getMesh().listPrimitives()) p.setAttribute('TEXCOORD_0', null);
}
await doc.transform(
  dedup(),
  prune({ keepAttributes: true, keepLeaves: true }),
  reorder({ encoder: MeshoptEncoder }),
  quantize({ quantizePosition: 14, quantizeNormal: 10, quantizeTexcoord: 12, quantizeColor: 8 }),
  meshopt({ encoder: MeshoptEncoder, level: 'medium' }),
);
mkdirSync('public/models', { recursive: true });
await io.write(out, doc);
let tris = 0;
for (const n of doc.getRoot().listNodes()) for (const p of n.getMesh()?.listPrimitives() ?? []) tris += p.getIndices().getCount() / 3;
console.log(`nodes ${doc.getRoot().listNodes().length}  drawn triangles ${tris}  ${(statSync(src).size / 1e6).toFixed(1)} MB -> ${(statSync(out).size / 1e6).toFixed(2)} MB`);
