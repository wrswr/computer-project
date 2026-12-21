from pathlib import Path
import struct,json
p=Path('E:/computerstudy/public/models/real-pc-pbr-candidate/motherboard.glb')
b=p.read_bytes(); n=struct.unpack_from('<I',b,12)[0]; d=json.loads(b[20:20+n]); raw=b[28+n:]
def read(i,count=6):
 a=d['accessors'][i]; v=d['bufferViews'][a['bufferView']]; fmt={'VEC3':'3f','VEC2':'2f'}[a['type']]
 step=v.get('byteStride',struct.calcsize('<'+fmt)); start=v.get('byteOffset',0)+a.get('byteOffset',0)
 return [struct.unpack_from('<'+fmt,raw,start+k*step) for k in range(min(count,a['count']))]
for m in d['meshes']:
 if m.get('name') not in ('Satin black solder mask','Trace under mask'): continue
 p=m['primitives'][0]; at=p['attributes']
 print(m['name'], list(zip(read(at['POSITION']),read(at['TEXCOORD_0']))))
