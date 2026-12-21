// Snapshot the dedicated model sources and assets. Run only after integration tests.
import { readdir, readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../..');
const manifest=path.join(root,'docs/evidence/atx-parts-blender-v4.1/freeze-manifest.json');
async function walk(dir) {
  const entries=await readdir(path.join(root,dir),{withFileTypes:true});
  const files=[];
  for (const e of entries) {
    const file=dir+'/'+e.name;
    if(e.isDirectory()) files.push(...await walk(file));
    else if(e.isFile()) files.push(file);
  }
  return files;
}
const files=[...await walk('src/scene/realPc'),...await walk('public/models/real-pc')].sort();
const entries=[];
for (const file of files) {
  const data=await readFile(path.join(root,file));
  entries.push({file,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});
}
if(process.argv.includes('--verify')) {
  const saved=JSON.parse(await readFile(manifest,'utf8'));
  if(JSON.stringify(saved.files)!==JSON.stringify(entries)) throw Error('Frozen model files changed');
  console.log('Freeze manifest verified:',entries.length,'files');
} else {
  const stamp=process.argv[2];
  if(!stamp || !Number.isFinite(Date.parse(stamp))) throw Error('Supply an explicit UTC freeze timestamp');
  const report={revision:'ATX Blender V4.1 / motherboard V3',frozenAtUtc:stamp,
    scope:['src/scene/realPc','public/models/real-pc'],files:entries};
  await writeFile(manifest,JSON.stringify(report,null,2)+'\n');
  console.log('Frozen',entries.length,'files at',stamp);
}
