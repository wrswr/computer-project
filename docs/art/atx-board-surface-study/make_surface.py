from pathlib import Path
import struct,json,io,math,hashlib
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
out=Path(__file__).resolve().parent
src=out.parents[2]/'public/models/real-pc-pbr-candidate/motherboard.glb'
raw=src.read_bytes(); n=struct.unpack_from('<I',raw,12)[0]; doc=json.loads(raw[20:20+n])
blen,bkind=struct.unpack_from('<II',raw,20+n); binary=raw[28+n:28+n+blen]
N=1024
def read_accessor(index):
    a=doc['accessors'][index]; v=doc['bufferViews'][a['bufferView']]
    comp={5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']]
    cols={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
    dtype=np.dtype(comp); stride=v.get('byteStride',dtype.itemsize*cols)
    return np.ndarray((a['count'],cols),dtype=dtype,buffer=binary,
        offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(stride,dtype.itemsize))
# Rasterize front-side component silhouettes into the board's planar UV space.
blocked=Image.new('L',(N,N)); draw=ImageDraw.Draw(blocked)
exclude={'Copper foil','Dark FR4 laminate edge','Satin black solder mask','Trace under mask'}
for mesh in doc['meshes']:
    if mesh['name'] in exclude: continue
    for p in mesh['primitives']:
        xyz=read_accessor(p['attributes']['POSITION'])
        ids=read_accessor(p['indices']).reshape(-1,3)
        xy=np.column_stack(((xyz[:,0]+.122045)/.24409*(N-1),(.152545-xyz[:,1])/.30509*(N-1)))
        front=xyz[ids,2].max(axis=1)>.00085
        for tri in xy[ids[front]]:
            draw.polygon([tuple(q) for q in tri],fill=255)
blocked=blocked.filter(ImageFilter.MaxFilter(7))
def image_named(name):
    im=next(i for i in doc['images'] if i['name']==name)
    v=doc['bufferViews'][im['bufferView']]; off=v.get('byteOffset',0)
    return Image.open(io.BytesIO(binary[off:off+v['byteLength']])).copy()
base=image_named('mask-color').convert('RGB')
rough=image_named('mask-rough').convert('L')
rng=np.random.default_rng(732)
# Broad, very low amplitude variation in solder mask, plus the existing grain.
coarse=Image.fromarray(np.uint8(rng.integers(100,157,(32,32)))).resize((N,N),Image.Resampling.BICUBIC)
variation=(np.asarray(coarse).astype(float)-128)/14
arr=np.asarray(base).astype(float)+variation[:,:,None]
base=Image.fromarray(np.uint8(np.clip(arr,0,255)))
rv=np.asarray(coarse.resize(rough.size,Image.Resampling.BICUBIC)).astype(float)-128
rarr=np.asarray(rough).astype(float)+rv/7
rough=Image.fromarray(np.uint8(np.clip(rarr,0,255)))
occupied=np.asarray(blocked)>0
art=Image.new('L',(N,N)); ink=ImageDraw.Draw(art)
# Bundles of short 45-degree routes in board-specific functional zones.
zones=[(.64,.16,.74,.43,0,20),(.25,.52,.70,.61,0,20),
       (.20,.66,.73,.82,0,27),(.72,.61,.91,.88,1,15),
       (.15,.86,.86,.96,0,22),(.20,.05,.70,.18,0,15)]
accepted=0
for x0,y0,x1,y1,axis,attempts in zones:
    for _ in range(attempts):
        cx=int(rng.integers(int(x0*N),int(x1*N)))
        cy=int(rng.integers(int(y0*N),int(y1*N)))
        count=int(rng.integers(2,6)); length=int(rng.integers(22,103))
        bend=int(rng.integers(4,11)); sign=int(rng.choice([-1,1]))
        paths=[]
        for k in range(count):
            offset=(k-(count-1)/2)*3
            points=[(-length/2+k*1.1,offset),(-length/8,offset),
                    (-length/8+bend,offset+sign*bend),(length/2-k*1.7,offset+sign*bend)]
            paths.append([(round(cx+(v if axis else u)),round(cy+(u if axis else v))) for u,v in points])
        stamp=Image.new('L',(N,N)); pen=ImageDraw.Draw(stamp)
        for pts in paths:
            pen.line(pts,fill=255,width=1)
            for x,y in (pts[0],pts[-1]): pen.ellipse((x-1,y-1,x+1,y+1),outline=255)
        mask=np.asarray(stamp)>0
        ys,xs=np.nonzero(mask)
        if not len(xs) or xs.min()<4 or ys.min()<4 or xs.max()>=N-4 or ys.max()>=N-4: continue
        if np.any(occupied[ys,xs]): continue
        art=Image.fromarray(np.maximum(np.asarray(art),np.asarray(stamp)))
        occupied |= np.asarray(stamp.filter(ImageFilter.MaxFilter(5)))>0
        accepted+=1
# Restrained masked copper, not bright exposed metal.
alpha=np.asarray(art).astype(float)/255
a=np.asarray(base).astype(float)
tint=np.array([37,43,40],dtype=float)
a=a*(1-alpha[:,:,None]*.45)+tint*alpha[:,:,None]*.45
base=Image.fromarray(np.uint8(np.clip(a,0,255)))
ra=np.asarray(art.resize(rough.size,Image.Resampling.LANCZOS)).astype(float)/255
r=np.asarray(rough).astype(float)-ra*5
rough=Image.fromarray(np.uint8(np.clip(r,0,255)))
base.save(out/'mask-color.png',optimize=True); rough.save(out/'mask-rough.png',optimize=True)
replacements={}
for im in doc['images']:
    if im['name'] not in ('mask-color','mask-rough'): continue
    image=base if im['name']=='mask-color' else rough
    stream=io.BytesIO(); image.save(stream,format='PNG',optimize=True)
    replacements[im['bufferView']]=stream.getvalue()
packed=bytearray()
for i,v in enumerate(doc['bufferViews']):
    start=v.get('byteOffset',0)
    payload=replacements.get(i,binary[start:start+v['byteLength']])
    packed.extend(b'\0'*(-len(packed)%4))
    v['byteOffset']=len(packed); v['byteLength']=len(payload); packed.extend(payload)
packed.extend(b'\0'*(-len(packed)%4)); doc['buffers'][0]['byteLength']=len(packed)
js=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode(); js+=b' '*(-len(js)%4)
result=struct.pack('<4sIIII',b'glTF',2,20+len(js)+8+len(packed),len(js),0x4e4f534a)+js+struct.pack('<II',len(packed),0x004e4942)+packed
(out/'motherboard-surface.glb').write_bytes(result)
print('bundles',accepted,'bytes',len(result),'sha256',hashlib.sha256(result).hexdigest())
