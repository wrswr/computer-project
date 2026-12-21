from pathlib import Path
import json, struct, math, hashlib
out=Path(__file__).resolve().parent
source=out.parent/'gpu-material-refinement/gpu-matte.glb'
data=source.read_bytes()
n,kind=struct.unpack_from('<II',data,12)
doc=json.loads(data[20:20+n])
off=20+n
binlen,binkind=struct.unpack_from('<II',data,off)
assert binkind==0x004e4942 and off+8+binlen==len(data)
blob=bytearray(data[off+8:])
# Blender world coordinates, mapped into glTF Y-up at serialization.
groups={}
def addface(group, pts):
    verts, norms, inds=groups.setdefault(group,([],[],[]))
    a,b,c=pts[:3]
    u=[b[i]-a[i] for i in range(3)]; v=[c[i]-a[i] for i in range(3)]
    normal=(u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0])
    mag=math.sqrt(sum(t*t for t in normal))
    if not mag: return
    normal=tuple(t/mag for t in normal)
    start=len(verts)
    for x,y,z in pts:
        y = .3431 + (y-.3432)*.57
        verts.append((x,z,-y))
        nx,ny,nz=normal; norms.append((nx,nz,-ny))
    for k in range(1,len(pts)-1): inds.extend((start,start+k,start+k+1))
def box(group,x,y,z,dx,dy,dz):
    p=[(x+sx*dx/2,y+sy*dy/2,z+sz*dz/2) for sz in (0,1) for sy in (-1,1) for sx in (-1,1)]
    for face in ((0,2,3,1),(4,5,7,6),(0,1,5,4),(2,6,7,3),(0,4,6,2),(1,3,7,5)):
        addface(group,[p[i] for i in face])
def trace(a,b,width,z):
    x,y=a; X,Y=b
    length=math.hypot(X-x,Y-y)
    if not length: return
    dx=-(Y-y)*width/(2*length); dy=(X-x)*width/(2*length)
    addface('Masked trace',[(x-dx,y-dy,z),(X-dx,Y-dy,z),(X+dx,Y+dy,z),(x+dx,y+dy,z)])
def ring(x,y,z,r,inner):
    for i in range(12):
        a=math.tau*i/12; b=math.tau*(i+1)/12
        addface('Via copper',[(x+r*math.cos(a),y+r*math.sin(a),z),
            (x+r*math.cos(b),y+r*math.sin(b),z),
            (x+inner*math.cos(b),y+inner*math.sin(b),z),
            (x+inner*math.cos(a),y+inner*math.sin(a),z)])
# A single exposed edge strip between the backplate and PCIe contacts.
# Board top at z=.056171, y=.3432-.3477; x avoids the gold contact edge.
z=.05620
for j in range(10):
    x=-.585+j*.022
    for k in range(3):
        y=.34365+k*.00138
        a=(x+.0008,y); b=(x+.006+k*.0012,y)
        c=(b[0]+.0012,y+.00038); end=(x+.015+k*.0012,y+.00038)
        for p,q in ((a,b),(b,c),(c,end)): trace(p,q,.00026,z)
        ring(x+.0008,y,z+.00002,.00043,.00021)
    # Paired solder terminations with a dark 0201 body between.
    cx=x+.0182; cy=.34515
    for sign in (-1,1):
        box('Solder tin',cx+sign*.00102,cy,z+.000025,.00055,.00105,.00032)
    box('Ceramic body',cx,cy,z+.00012,.0016,.00087,.00042)
colors={
 'Masked trace':([.025,.045,.027,1],.10,.55),
 'Via copper':([.32,.19,.075,1],.72,.38),
 'Solder tin':([.42,.45,.46,1],.80,.31),
 'Ceramic body':([.025,.022,.018,1],.03,.63),
}
def align():
    blob.extend(b'\0'*(-len(blob)%4))
def accessor(values,fmt,typ,component,target):
    align(); start=len(blob)
    flat=values if typ=='SCALAR' else [v for row in values for v in row]
    blob.extend(struct.pack('<'+fmt*len(flat),*flat))
    vi=len(doc['bufferViews'])
    doc['bufferViews'].append({'buffer':0,'byteOffset':start,'byteLength':len(blob)-start,'target':target})
    ac={'bufferView':vi,'componentType':component,'count':len(values),'type':typ}
    if typ=='VEC3':
        ac['min']=[min(v[i] for v in values) for i in range(3)]
        ac['max']=[max(v[i] for v in values) for i in range(3)]
    ai=len(doc['accessors']); doc['accessors'].append(ac); return ai
for name,(pos,norm,indices) in groups.items():
    col,metal,rough=colors[name]
    mi=len(doc['materials'])
    doc['materials'].append({'name':'PCB detail '+name,'doubleSided':True,'pbrMetallicRoughness':{
        'baseColorFactor':col,'metallicFactor':metal,'roughnessFactor':rough}})
    attrs={'POSITION':accessor(pos,'f','VEC3',5126,34962),
           'NORMAL':accessor(norm,'f','VEC3',5126,34962)}
    ix=accessor(indices,'I','SCALAR',5125,34963)
    mesh=len(doc['meshes']); doc['meshes'].append({'name':name,'primitives':[{'attributes':attrs,'indices':ix,'material':mi}]})
    node=len(doc['nodes']); doc['nodes'].append({'name':'PCB edge '+name,'mesh':mesh})
    doc['scenes'][doc.get('scene',0)]['nodes'].append(node)
align()
doc['buffers'][0]['byteLength']=len(blob)
raw=json.dumps(doc,ensure_ascii=False,separators=(',',':')).encode()
raw+=b' '*(-len(raw)%4)
result=struct.pack('<4sIIII',b'glTF',2,20+len(raw)+8+len(blob),len(raw),0x4e4f534a)+raw+struct.pack('<II',len(blob),0x004e4942)+blob
p=out/'gpu-pcb-edge.glb'; p.write_bytes(result)
print(len(result),hashlib.sha256(result).hexdigest())
