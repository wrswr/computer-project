from pathlib import Path
import json, struct, math, hashlib
out=Path(__file__).resolve().parent
src=out.parents[2]/'public/models/real-pc-pbr-candidate/motherboard.glb'
data=src.read_bytes()
n,kind=struct.unpack_from('<II',data,12)
doc=json.loads(data[20:20+n]); off=20+n
size,kind=struct.unpack_from('<II',data,off)
assert kind==0x004e4942 and off+8+size==len(data)
buf=bytearray(data[off+8:])
groups={}
# Front face: Blender (x,-height,z) maps to glTF (x,z,height).
def poly(group,points,height):
    pos,idx=groups.setdefault(group,([],[]))
    start=len(pos)
    pos.extend((x,z,height) for x,z in points)
    for i in range(1,len(points)-1): idx.extend((start,start+i,start+i+1))
def line(group,a,b,width,h):
    dx=b[0]-a[0]; dz=b[1]-a[1]; l=math.hypot(dx,dz)
    u=-dz*width/(2*l); v=dx*width/(2*l)
    poly(group,[(a[0]-u,a[1]-v),(b[0]-u,b[1]-v),(b[0]+u,b[1]+v),(a[0]+u,a[1]+v)],h)
def ring(x,z,r,inner,h):
    for i in range(12):
        a=math.tau*i/12; b=math.tau*(i+1)/12
        poly('Via lands',[(x+r*math.cos(a),z+r*math.sin(a)),(x+r*math.cos(b),z+r*math.sin(b)),
            (x+inner*math.cos(b),z+inner*math.sin(b)),(x+inner*math.cos(a),z+inner*math.sin(a))],h)
# Four schematic routed bundles in the open space between socket and DIMMs.
for bank in range(3):
    for j in range(5):
        z=.079+bank*.0062+j*.00082
        x0=.0392+abs(2-j)*.00024
        x1=.0568-abs(2-j)*.00024
        bend=.0445+bank*.0010+j*.00012
        shift=.00105 if bank%2==0 else -.00105
        points=[(x0,z),(bend,z),(bend+abs(shift),z+shift),(x1,z+shift)]
        for a,b in zip(points,points[1:]): line('Mask routing',a,b,.00012,.000825)
        ring(x0,z,.00023,.00012,.00084)
        ring(x1,z+shift,.00023,.00012,.00084)
    # Short silkscreen registration ticks at the ends of each route bank.
    zz=.0783+bank*.0062
    line('Silk ticks',(.0564,zz),(.0573,zz),.00014,.00086)
    line('Silk ticks',(.0573,zz),(.0573,zz+.00045),.00014,.00086)
colors={'Mask routing':([.015,.021,.020,1],.04,.64),
        'Via lands':([.035,.043,.036,1],.10,.61),
        'Silk ticks':([.18,.19,.17,1],0,.77)}
def align(): buf.extend(b'\0'*(-len(buf)%4))
def acc(rows,fmt,typ,component,target):
    align(); start=len(buf)
    flat=rows if typ=='SCALAR' else [v for row in rows for v in row]
    buf.extend(struct.pack('<'+fmt*len(flat),*flat))
    vi=len(doc['bufferViews']); doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(buf)-start,'target':target})
    item={'bufferView':vi,'componentType':component,'count':len(rows),'type':typ}
    if typ=='VEC3':
        item['min']=[min(r[i] for r in rows) for i in range(3)]
        item['max']=[max(r[i] for r in rows) for i in range(3)]
    ai=len(doc['accessors']); doc['accessors'].append(item); return ai
for name,(pos,idx) in groups.items():
    col,metal,rough=colors[name]
    mi=len(doc['materials']); doc['materials'].append({'name':'Study '+name,'doubleSided':True,'pbrMetallicRoughness':{
        'baseColorFactor':col,'metallicFactor':metal,'roughnessFactor':rough}})
    attrs={'POSITION':acc(pos,'f','VEC3',5126,34962),'NORMAL':acc([(0,0,1)]*len(pos),'f','VEC3',5126,34962)}
    ix=acc(idx,'I','SCALAR',5125,34963)
    mesh=len(doc['meshes']); doc['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':ix,'material':mi}]})
    node=len(doc['nodes']); doc['nodes'].append({'name':'DIMM study '+name,'mesh':mesh})
    doc['scenes'][doc.get('scene',0)]['nodes'].append(node)
align(); doc['buffers'][0]['byteLength']=len(buf)
raw=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode(); raw+=b' '*(-len(raw)%4)
result=struct.pack('<4sIIII',b'glTF',2,20+len(raw)+8+len(buf),len(raw),0x4e4f534a)+raw+struct.pack('<II',len(buf),0x004e4942)+buf
(out/'motherboard-study.glb').write_bytes(result)
for name,b in [('source',data),('candidate',result)]: print(name,len(b),hashlib.sha256(b).hexdigest())
