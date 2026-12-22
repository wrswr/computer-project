"""Read GLB container header and its JSON chunk using Python stdlib."""
import json,struct,hashlib
from pathlib import Path
p=Path(__file__).with_name('corsair-mp400-photo-study.glb')
b=p.read_bytes()
magic,version,total=struct.unpack_from('<4sII',b,0)
length,kind=struct.unpack_from('<I4s',b,12)
doc=json.loads(b[20:20+length].decode('utf-8').rstrip('\x00 '))
print(json.dumps({'magic':magic.decode(),'version':version,'declaredBytes':total,'actualBytes':len(b),
                  'meshes':len(doc.get('meshes',[])),'materials':len(doc.get('materials',[])),
                  'images':len(doc.get('images',[])),'textures':len(doc.get('textures',[])),
                  'imageMimes':[im.get('mimeType') for im in doc.get('images',[])],
                  'sha256':hashlib.sha256(b).hexdigest()},indent=2))
