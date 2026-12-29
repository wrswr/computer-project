"""Use the V3 export pipeline, keeping the previous runtime file intact."""
from pathlib import Path
import bpy
folder = Path(__file__).resolve().parent
if Path(bpy.data.filepath).resolve() != folder / 'wired.blend':
    raise RuntimeError('Open the V5 wired.blend before exporting')
script = (folder.parent/'atx-studio-v3/export.py').read_text(encoding='utf-8-sig')
assert script.count("'wired.glb'") == 1
exec(compile(script.replace("'wired.glb'", "'wired-v5.glb'"), 'v3-export', 'exec'))

# Resolve invalid active UV indices emitted by Blender on joined meshes.
import json, struct
blob=p.read_bytes()
length=struct.unpack_from('<I',blob,12)[0]
doc=json.loads(blob[20:20+length])
for i,material in enumerate(doc['materials']):
    attrs=[pr['attributes'] for mesh in doc['meshes'] for pr in mesh['primitives'] if pr.get('material')==i]
    for section in (material,material.get('pbrMetallicRoughness',{})):
        for key,info in list(section.items()):
            if not key.endswith('Texture') or not isinstance(info,dict):continue
            if all('TEXCOORD_0' in a for a in attrs):
                if info.get('texCoord',0)<0:info['texCoord']=0
            else:
                del section[key]
data=json.dumps(doc,separators=(',',':')).encode()
data+=b' '*(-len(data)%4)
tail=blob[20+length:]
p.write_bytes(struct.pack('<4sIII4s',b'glTF',2,20+len(data)+len(tail),len(data),b'JSON')+data+tail)
