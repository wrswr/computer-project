from pathlib import Path
import json,struct,math,hashlib
import numpy as np
out=Path(__file__).resolve().parent
src=out.parents[2]/'public/models/real-pc-pbr-candidate/motherboard.glb'
data=src.read_bytes(); n=struct.unpack_from('<I',data,12)[0]; doc=json.loads(data[20:20+n])
size,kind=struct.unpack_from('<II',data,20+n); buf=bytearray(data[28+n:28+n+size])
groups={}
# All authored dimensions below are in millimetres, front is glTF +Z.
def face(mat,points):
    pos,norm,idx=groups.setdefault(mat,([],[],[]))
    a,b,c=points[:3]; u=np.subtract(b,a); v=np.subtract(c,a); normal=np.cross(u,v)
    normal=normal/np.linalg.norm(normal); start=len(pos)
    pos.extend(tuple(t*.001 for t in p) for p in points); norm.extend([tuple(normal)]*len(points))
    for i in range(1,len(points)-1): idx.extend((start,start+i,start+i+1))
def outline(x,y,w,h,c):
    l=x-w/2;r=x+w/2;b=y-h/2;t=y+h/2
    c=min(c,w*.24,h*.24)
    return [(l+c,b),(r-c,b),(r,b+c),(r,t-c),(r-c,t),(l+c,t),(l,t-c),(l,b+c)]
def prism(mat,x,y,w,h,z0,z1,bevel=.05,corner=.08):
    bevel=min(bevel,(z1-z0)*.35,w*.15,h*.15)
    a=outline(x,y,w,h,corner); b=outline(x,y,w-2*bevel,h-2*bevel,max(.005,corner-bevel*.4))
    rings=[[(u,v,z0) for u,v in a],[(u,v,z1-bevel) for u,v in a],[(u,v,z1) for u,v in b]]
    face(mat,list(reversed(rings[0]))); face(mat,rings[2])
    for lo,hi in zip(rings,rings[1:]):
        for i in range(8): face(mat,[lo[i],lo[(i+1)%8],hi[(i+1)%8],hi[i]])
def mark(x,y,r,z,mat):
    face(mat,[(x+r*math.cos(math.tau*i/16),y+r*math.sin(math.tau*i/16),z) for i in range(16)])
def line(mat,a,b,w,z):
    x,y=a; X,Y=b; d=math.hypot(X-x,Y-y); u=-(Y-y)*w/(2*d); v=(X-x)*w/(2*d)
    face(mat,[(x-u,y-v,z),(X-u,Y-v,z),(X+u,Y+v,z),(x+u,y+v,z)])
# QFN controller, 32 perimeter pads at 0.5 mm pitch.
x,y=38,-56
for k in range(8):
    t=(k-3.5)*.5
    for s in (-1,1):
        prism('Tinned leads',x+s*2.72,y+t,.66,.24,.82,.98,.025,.035)
        prism('Tinned leads',x+t,y+s*2.72,.24,.66,.82,.98,.025,.035)
prism('Molded IC',x,y,5,5,.92,1.85,.12,.22)
mark(x-1.75,y+1.75,.19,1.857,'Laser mark')
# Small passives around the controller, positioned within the cleared area.
mask=np.load(out/'placement-mask.npz')['mask']
occupied=mask.copy()
def reserve(cx,cy,w,h):
    l=int((cx-w/2+122)*5); r=int((cx+w/2+122)*5)+1
    t=int((152.5-cy-h/2)*5); b=int((152.5-cy+h/2)*5)+1
    if l<0 or t<0 or r>=occupied.shape[1] or b>=occupied.shape[0] or occupied[t:b,l:r].any(): return False
    occupied[t:b,l:r]=True; return True
# Reserve the controller and connector footprints, with clearance.
reserve(38,-56,7.2,7.2); reserve(49,-71,7.6,4.8)
locations=[(31.8,-53),(31.8,-55),(31.8,-57),(31.8,-59),
           (35,-50.8),(37.5,-50.8),(40,-50.8),(42.5,-50.8),
           (44.5,-54),(44.5,-56),(44.5,-58),(44.5,-60),
           (35,-61.3),(37.5,-61.3),(49,-66),(51.5,-66),(54,-66),
           (43,-70),(43,-72.2),(43,-74.4)]
placed=0
for j,(cx,cy) in enumerate(locations):
    if not reserve(cx,cy,2.7,1.45): continue
    for sign in (-1,1): prism('Tinned leads',cx+sign*.77,cy,.52,.89,.82,1.16,.045,.06)
    prism('Ceramic tan' if j%3 else 'Resistor body',cx,cy,1.12,.77,.88,1.37,.06,.08)
    placed+=1
# Four-position shrouded service header with recessed contacts and a polarized latch.
x,y=49,-71
prism('Header nylon',x,y,6.7,3.35,.83,1.26,.08,.22)
# Open top cavity formed by walls, not a solid block.
for sign in (-1,1):
    prism('Header nylon',x,y+sign*1.42,6.55,.46,1.19,3.45,.07,.11)
    prism('Header nylon',x+sign*3.10,y,.48,2.65,1.19,3.45,.07,.11)
prism('Header nylon',x,y+1.73,1.7,.38,2.35,3.22,.07,.09)
for i in range(4):
    cx=x+(i-1.5)*1.25
    prism('Tinned leads',cx,y,.36,.45,1.20,2.65,.045,.055)
    prism('Tinned leads',cx,y-1.83,.42,.55,.82,1.04,.025,.04)
# Corner-only silkscreen and pin-one indication.
for cx,cy,w,h in [(38,-56,7.0,7.0),(49,-71,7.4,4.6)]:
    for sx in (-1,1):
        for sy in (-1,1):
            px=cx+sx*w/2; py=cy+sy*h/2
            line('Silk ink',(px,py),(px-sx*.65,py),.16,.86)
            line('Silk ink',(px,py),(px,py-sy*.65),.16,.86)
mark(44.9,-73.2,.25,.86,'Silk ink')
colors={
'Molded IC':([.018,.021,.023,1],.05,.69),'Laser mark':([.11,.12,.12,1],.05,.68),
'Tinned leads':([.39,.42,.43,1],.83,.32),'Ceramic tan':([.25,.16,.083,1],.05,.64),
'Resistor body':([.027,.03,.032,1],.06,.66),'Header nylon':([.016,.019,.022,1],.02,.73),
'Silk ink':([.32,.33,.28,1],0,.78)}
def align(): buf.extend(b'\0'*(-len(buf)%4))
def acc(rows,fmt,typ,component,target):
    align(); start=len(buf)
    flat=rows if typ=='SCALAR' else [v for row in rows for v in row]
    buf.extend(struct.pack('<'+fmt*len(flat),*flat))
    vi=len(doc['bufferViews']); doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(buf)-start,'target':target})
    a={'bufferView':vi,'componentType':component,'count':len(rows),'type':typ}
    if typ=='VEC3':
        a['min']=[min(r[i] for r in rows) for i in range(3)]; a['max']=[max(r[i] for r in rows) for i in range(3)]
    ai=len(doc['accessors']); doc['accessors'].append(a); return ai
for name,(pos,norm,idx) in groups.items():
    col,metal,rough=colors[name]; mi=len(doc['materials'])
    doc['materials'].append({'name':'Study '+name,'pbrMetallicRoughness':{'baseColorFactor':col,'metallicFactor':metal,'roughnessFactor':rough}})
    attrs={'POSITION':acc(pos,'f','VEC3',5126,34962),'NORMAL':acc(norm,'f','VEC3',5126,34962)}
    ix=acc(idx,'I','SCALAR',5125,34963); mi2=len(doc['meshes'])
    doc['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':ix,'material':mi}]})
    ni=len(doc['nodes']); doc['nodes'].append({'name':'Controller study '+name,'mesh':mi2})
    doc['scenes'][doc.get('scene',0)]['nodes'].append(ni)
align(); doc['buffers'][0]['byteLength']=len(buf)
js=json.dumps(doc,separators=(',',':'),ensure_ascii=False).encode(); js+=b' '*(-len(js)%4)
result=struct.pack('<4sIIII',b'glTF',2,20+len(js)+8+len(buf),len(js),0x4e4f534a)+js+struct.pack('<II',len(buf),0x004e4942)+buf
(out/'motherboard-components.glb').write_bytes(result)
print('passives',placed,'bytes',len(result),'sha256',hashlib.sha256(result).hexdigest())
