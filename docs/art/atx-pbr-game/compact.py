from pathlib import Path
import json, struct, io
from PIL import Image

out=Path(__file__).resolve().parent
src=out.parent/'atx-pbr-pilot'
raw=(src/'board-pbr.glb').read_bytes()
length,kind=struct.unpack_from('<II',raw,12)
doc=json.loads(raw[20:20+length])
pos=20+length
blen,bkind=struct.unpack_from('<II',raw,pos)
binary=raw[pos+8:pos+8+blen]
replacement={}
for image in doc['images']:
    name=image['name']
    view=doc['bufferViews'][image['bufferView']]
    start=view.get('byteOffset',0)
    im=Image.open(io.BytesIO(binary[start:start+view['byteLength']]))
    size=1024 if name=='mask-color' else 512
    im=im.resize((size,size),Image.Resampling.LANCZOS)
    if name!='mask-color':
        im=im.convert('L').point(lambda x: round(x/4)*4 if x<254 else 255)
    im.save(out/(name+'.png'),optimize=True)
    buf=io.BytesIO(); im.save(buf,format='PNG',optimize=True)
    replacement[image['bufferView']]=buf.getvalue()
packed=bytearray()
for index,view in enumerate(doc['bufferViews']):
    start=view.get('byteOffset',0)
    data=replacement.get(index,binary[start:start+view['byteLength']])
    packed.extend(b'\0'*(-len(packed)%4))
    view['byteOffset']=len(packed); view['byteLength']=len(data)
    packed.extend(data)
packed.extend(b'\0'*(-len(packed)%4))
doc['buffers'][0]['byteLength']=len(packed)
encoded=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode()
encoded+=b' '*(-len(encoded)%4)
result=struct.pack('<4sII',b'glTF',2,12+8+len(encoded)+8+len(packed))
result+=struct.pack('<II',len(encoded),0x4E4F534A)+encoded
result+=struct.pack('<II',len(packed),0x004E4942)+packed
(out/'board-pbr-game.glb').write_bytes(result)
