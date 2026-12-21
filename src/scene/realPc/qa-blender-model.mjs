// Validate the exact GLBs loaded by RealPcModel without a GPU.
import assert from 'node:assert/strict';
import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Box3 } from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const base='public/models/real-pc/';
const files=[
  base+'blender-motherboard/pc-world-am5-atx-v3.glb',
  ...['cpu','memory','storage','cooler','gpu','psu','case','sidePanel','backPanel','powerCabling']
    .map(id=>base+'blender-parts/v4.1/'+id+'.glb'),
];
const results=[];
for (const file of files) {
  const bytes=await readFile(path.join(root,file));
  const buffer=bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.byteLength);
  const gltf=await new Promise((resolve,reject)=>new GLTFLoader().parse(buffer,'',resolve,reject));
  gltf.scene.updateMatrixWorld(true);
  const bounds=new Box3().setFromObject(gltf.scene);
  assert(!bounds.isEmpty(),file+' empty bounds');
  let triangles=0, meshes=0;
  gltf.scene.traverse(o=>{
    if (!o.isMesh) return;
    meshes++;
    const position=o.geometry.getAttribute('position');
    assert(position && [...position.array].every(Number.isFinite),file+' invalid positions');
    triangles+=(o.geometry.index?.count ?? position.count)/3;
    assert(o.material,file+' missing material');
  });
  assert(meshes>0 && triangles>0,file+' no triangles');
  results.push({file,bytes:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex'),
    meshes,triangles,boundsMin:bounds.min.toArray(),boundsMax:bounds.max.toArray()});
}
const out=path.join(root,'docs/evidence/atx-parts-blender-v4.1/model-qa.json');
await writeFile(out,JSON.stringify({pass:true,assets:results},null,2)+'\n');
console.log('Validated',results.length,'GLBs;',results.reduce((n,r)=>n+r.triangles,0),'triangles');
