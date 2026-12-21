from pathlib import Path
import json,struct
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
out=Path(__file__).resolve().parent
src=out.parents[2]/'public/models/real-pc-pbr-candidate/motherboard.glb'
raw=src.read_bytes(); n=struct.unpack_from('<I',raw,12)[0]; doc=json.loads(raw[20:20+n]); size=struct.unpack_from('<I',raw,20+n)[0]; binary=raw[28+n:28+n+size]
def accessor(index):
    a=doc['accessors'][index]; v=doc['bufferViews'][a['bufferView']]
    dt=np.dtype({5126:'<f4',5123:'<u2',5125:'<u4',5121:'u1'}[a['componentType']])
    cols={'SCALAR':1,'VEC2':2,'VEC3':3}[a['type']]
    return np.ndarray((a['count'],cols),dtype=dt,buffer=binary,offset=v.get('byteOffset',0)+a.get('byteOffset',0),strides=(v.get('byteStride',dt.itemsize*cols),dt.itemsize))
# Five pixels per mm; origin at upper left of the board.
W,H=1221,1526
def pixel(x,y): return ((x*1000+122)*5,(152.5-y*1000)*5)
mask=Image.new('L',(W,H)); pen=ImageDraw.Draw(mask)
for m in doc['meshes']:
    if m['name'] in {'Copper foil','Dark FR4 laminate edge','Satin black solder mask','Trace under mask'}: continue
    for p in m['primitives']:
        pos=accessor(p['attributes']['POSITION']); ids=accessor(p['indices']).reshape(-1,3)
        xy=np.column_stack(((pos[:,0]*1000+122)*5,(152.5-pos[:,1]*1000)*5))
        front=pos[ids,2].max(axis=1)>.00085
        for tri in xy[ids[front]]: pen.polygon([tuple(q) for q in tri],fill=255)
mask=mask.filter(ImageFilter.MaxFilter(7))
# Crop for visual placement, with mm grid.
crop=(int((24+122)*5),int((152.5+38)*5),int((58+122)*5),int((152.5+82)*5))
im=mask.crop(crop).convert('RGB').resize((510,660))
d=ImageDraw.Draw(im)
for x in range(25,59,5):
    px=(x-24)*15; d.line((px,0,px,660),fill=(55,95,95),width=1); d.text((px+2,2),str(x),fill='white')
for y in range(-80,-37,5):
    py=(-38-y)*15; d.line((0,py,510,py),fill=(55,95,95),width=1); d.text((2,py+2),str(y),fill='white')
im.save(out/'placement-map.png')
arr=np.asarray(mask)>0
integral=np.pad(arr.astype(np.int32).cumsum(0).cumsum(1),((1,0),(1,0)))
def clear(x,y,w,h):
    l=int((x-w/2+122)*5); r=int((x+w/2+122)*5)+1
    t=int((152.5-y-h/2)*5); b=int((152.5-y+h/2)*5)+1
    return integral[b,r]-integral[t,r]-integral[b,l]+integral[t,l]==0
for title,w,h,tx,ty in [('QFN',7,7,38,-56),('header',7,4,49,-71)]:
    pts=[(abs(x-tx)+abs(y-ty),x,y) for x in range(28,56) for y in range(-79,-39) if clear(x,y,w,h)]
    print(title, sorted(pts)[:8])
np.savez_compressed(out/'placement-mask.npz',mask=arr)
