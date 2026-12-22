"""MSI PRO B660M-A DDR4 study. Original approximate geometry; dimensions in mm.
Blender 5.x: blender -b -t 2 --python-exit-code 1 -P build.py
"""
from pathlib import Path
from math import pi, sin, cos, sqrt
import random
import bpy
from mathutils import Vector

out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.unit_settings.system='METRIC'
root=bpy.data.collections.new('B660M-A editable parts')
scene.collection.children.link(root)
def collection(name, parent=root):
    c=bpy.data.collections.new(name); parent.children.link(c); return c
pcbcol=collection('01 PCB')
socketcol=collection('02 LGA1700 socket')
vrmcol=collection('03 VRM cooling')
dimmcol=collection('04 DDR4 sockets')
pciecol=collection('05 PCIe sockets')
m2col=collection('06 M2 sockets and shield')
iocol=collection('07 Rear IO')
headercol=collection('08 Headers and power')
detailcol=collection('09 Board components')
rig=collection('Studio',scene.collection)
tools=collection('PCB cutting tools',scene.collection)

def material(name,c,m,r):
    a=bpy.data.materials.new(name); a.diffuse_color=(*c,1); a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    return a
mask=material('Black solder mask',(.006,.008,.010),.06,.61)
mask.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.20
edge=material('FR4 edge',(.12,.10,.055),.04,.56)
copper=material('Mask covered tracks',(.012,.016,.019),.12,.62)
gold=material('Contact plating',(.63,.39,.12),.82,.30)
steel=material('Brushed steel',(.43,.45,.46),.84,.31)
alu=material('Graphite anodised aluminium',(.023,.026,.030),.76,.40)
rib=material('Heatsink machined ridges',(.051,.057,.064),.70,.34)
black=material('Moulded black polymer',(.009,.011,.014),.02,.55)
black.node_tree.nodes.get('Principled BSDF').inputs['Specular IOR Level'].default_value=.25
inner=material('Connector recess',(.005,.007,.009),.03,.56)
chip=material('IC encapsulation',(.024,.026,.029),.05,.52)
cer=material('Ceramic passives',(.24,.18,.105),.06,.49)
tin=material('Solder alloy',(.39,.41,.42),.78,.34)
ink=material('Solder mask legend',(.46,.49,.49),.06,.53)
blue=material('USB blue insert',(.025,.12,.28),.02,.49)
audio=[material('Audio '+n,c,.05,.43) for n,c in
       [('line in',(.05,.20,.31)),('line out',(.08,.28,.12)),('mic',(.42,.11,.20))]]

# Mesh coordinates are authored in millimetres.
def make(name,verts,faces,mat,col,bevel=0):
    data=bpy.data.meshes.new(name)
    data.from_pydata([tuple(v*.001 for v in p) for p in verts],[],faces)
    data.materials.append(mat); data.update()
    ob=bpy.data.objects.new(name,data); col.objects.link(ob)
    if bevel:
        b=ob.modifiers.new('Edge radius','BEVEL'); b.width=bevel*.001; b.segments=2
        ob.modifiers.new('Face normals','WEIGHTED_NORMAL')
    return ob

F=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def boxes(name,items,mat,col,bevel=0):
    v=[]; f=[]
    for (x,y,z),(w,h,d) in items:
        a,b,c=w/2,h/2,d/2; k=len(v)
        v.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                  (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        f.extend(tuple(k+i for i in q) for q in F)
    return make(name,v,f,mat,col,bevel)
def box(name,x,y,z,w,h,d,mat,col,bevel=0):
    return boxes(name,[((x,y,z),(w,h,d))],mat,col,bevel)
def prism(name,poly,z0,z1,mat,col,bevel=0):
    if sum(poly[i-1][0]*p[1]-p[0]*poly[i-1][1] for i,p in enumerate(poly))<0: poly=list(reversed(poly))
    n=len(poly); v=[(x,y,z) for z in (z0,z1) for x,y in poly]
    f=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    f += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return make(name,v,f,mat,col,bevel)
def chamfer(x,y,w,h,c=1):
    a,b=w/2,h/2
    return [(x-a+c,y-b),(x+a-c,y-b),(x+a,y-b+c),(x+a,y+b-c),
            (x+a-c,y+b),(x-a+c,y+b),(x-a,y+b-c),(x-a,y-b+c)]
def cylinders(name,items,mat,col,n=24):
    v=[]; f=[]
    for x,y,z,r,h in items:
        k=len(v)
        v.extend((x+r*cos(2*pi*i/n),y+r*sin(2*pi*i/n),zz) for zz in (z-h/2,z+h/2) for i in range(n))
        f += [tuple(k+i for i in reversed(range(n))),tuple(k+n+i for i in range(n))]
        f += [(k+i,k+(i+1)%n,k+(i+1)%n+n,k+i+n) for i in range(n)]
    return make(name,v,f,mat,col)
def lines(name,segments,z,mat,col):
    v=[]; f=[]
    for x,y,xx,yy,w in segments:
        dx,dy=xx-x,yy-y; d=sqrt(dx*dx+dy*dy)
        if d<.0001: continue
        a,b=-dy/d*w/2,dx/d*w/2; k=len(v)
        v += [(x+a,y+b,z),(x-a,y-b,z),(xx-a,yy-b,z),(xx+a,yy+b,z)]
        f.append((k,k+1,k+2,k+3))
    return make(name,v,f,mat,col)
def ringframe(name,x,y,w,h,b,z0,z1,mat,col):
    return boxes(name,[((x-w/2+b/2,y,(z0+z1)/2),(b,h,z1-z0)),
        ((x+w/2-b/2,y,(z0+z1)/2),(b,h,z1-z0)),
        ((x,y-h/2+b/2,(z0+z1)/2),(w-2*b,b,z1-z0)),
        ((x,y+h/2-b/2,(z0+z1)/2),(w-2*b,b,z1-z0))],mat,col,.25)
def label(body,x,y,z,size,col=detailcol,angle=0):
    data=bpy.data.curves.new('Legend','FONT'); data.body=body; data.size=size*.001
    data.materials.append(ink)
    ob=bpy.data.objects.new('Legend '+body,data); col.objects.link(ob)
    ob.location=(x*.001,y*.001,z*.001); ob.rotation_euler[2]=angle
    bpy.context.view_layer.update()
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    mesh=ev.to_mesh()
    copy=mesh.copy(); ev.to_mesh_clear()
    replacement=bpy.data.objects.new('Legend '+body,copy); col.objects.link(replacement)
    replacement.location=ob.location; replacement.rotation_euler=ob.rotation_euler
    bpy.data.objects.remove(ob,do_unlink=True)

# PCB, through mounting holes and plating.
board=prism('Micro ATX PCB',chamfer(0,0,243.84,243.84,1.8),-.8,.8,mask,pcbcol)
holes=[(-112,112),(0,112),(112,112),(-112,0),(47,-35),(112,-35),
       (-112,-111),(0,-111),(112,-111)]
cutter=cylinders('Mount drill tools',[(x,y,0,1.65,5) for x,y in holes],edge,tools,32)
cutter.hide_render=True; cutter.hide_set(True)
mod=board.modifiers.new('Through mounting holes','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=cutter
bev=board.modifiers.new('Board edge radius','BEVEL'); bev.width=.00008; bev.segments=2
board.modifiers.new('Board normals','WEIGHTED_NORMAL')
def annuli(name,items,mat,col,n=32):
    v=[]; f=[]
    for x,y,z,ro,ri in items:
        k=len(v)
        for r in (ro,ri):
            v.extend((x+r*cos(2*pi*i/n),y+r*sin(2*pi*i/n),z) for i in range(n))
        f += [(k+i,k+(i+1)%n,k+n+(i+1)%n,k+n+i) for i in range(n)]
    return make(name,v,f,mat,col)
annuli('Mounting pad rings',[(x,y,.815,2.9,1.68) for x,y in holes]+
       [(x,y,-.815,2.9,1.68) for x,y in holes],steel,pcbcol)
# Footprints used to keep free SMD details clear of major parts.
reserved=[(x,y,6,6) for x,y in holes]
def reserve(x,y,w,h): reserved.append((x,y,w,h))
reserve(0,45,51,59)
reserve(-89,63,64,115); reserve(-25,109,82,25)
reserve(78,37,42,145); reserve(112,36,20,64)
reserve(-31,-13,90,22); reserve(-25,-42,100,11)
reserve(-62,-77,32,9); reserve(-25,-103,100,11); reserve(-12,-77,76,15)
reserve(77,-78,46,49); reserve(-113,29,23,174)
reserve(112,-67,20,55); reserve(-66,115,34,16)

# LGA1700 rectangular socket, metal ILM and lever.
box('LGA1700 polymer base',0,45,1.9,42,53,2.2,black,socketcol,.65)
box('Contact field floor',0,45,3.0,35,44,.4,inner,socketcol)
ringframe('Steel load plate',0,45,41,51,2.8,3.2,5.3,steel,socketcol)
v=[]; f=[]
for i in range(34):
    for j in range(42):
        if 12<=i<=21 and 15<=j<=26: continue
        x=(i-16.5)*.95; y=45+(j-20.5)*.95; k=len(v)
        v += [(x-.23,y-.24,3.14),(x+.23,y-.24,3.14),(x+.18,y+.18,3.4),(x-.18,y+.18,3.4)]
        f.append((k,k+1,k+2,k+3))
make('Illustrative LGA spring contacts',v,f,gold,socketcol)
boxes('ILM hinge and lever', [((0,70,4.4),(31,2.4,2.2)),((22,45,4.6),(1.5,45,1.4)),((22,22,4.5),(4,3,1.6))],steel,socketcol,.4)
cylinders('ILM fasteners',[(x,y,5.4,1.7,.8) for x in (-19,19) for y in (21,69)],steel,socketcol)
# Faceted VRM blocks and their diagonal machined grooves.
def heatsink(name,x,y,w,h,z0,z1,col):
    prism(name,chamfer(x,y,w,h,2.2),z0,z1,alu,col,.65)
    seg=[]
    for i in range(9):
        xx=x-w/2+3+i*(w-6)/9
        seg.append((xx,y-h/2+2,min(xx+h*.32,x+w/2-2),y+h/2-2,.45))
    lines(name+' milled grooves',seg,z1+.025,inner,col)
heatsink('Left VRM heatsink',-88,64,25,83,4.4,20,vrmcol)
heatsink('Upper VRM heatsink',-26,109,77,19,4.4,18,vrmcol)
boxes('VRM left exposed fin stack',[((-74.5+i*.85,64,11.5),(.38,76,12.5)) for i in range(4)],rib,vrmcol,.10)
boxes('VRM upper exposed fin stack',[((-26,98.4-i*.8,10.5),(70,.36,11.5)) for i in range(3)],rib,vrmcol,.10)
heatsink('B660 chipset heatsink',77,-78,32,32,2.4,12,vrmcol)
label('PRO SERIES',66,-81,12.1,2.0,vrmcol)
# Exposed capacitors along the socket edge.
caps=[(-71,y,3.1,1.65,4.6) for y in range(29,100,6)]
caps += [(x,86,3.1,1.65,4.6) for x in range(-55,16,6)]
cylinders('VRM capacitor cans',caps,steel,vrmcol)
boxes('Capacitor top vents',[((x,y,z+h/2+.02),(r*1.1,.25,.04)) for x,y,z,r,h in caps],inner,vrmcol)
boxes('VRM power chokes',[((x,79,2.3),(4.1,4.1,3)) for x in range(-56,18,6)],chip,vrmcol,.35)

# DDR4 sockets with open channels, key and latches.
for n,x in enumerate((61,70,79,88),1):
    y=37
    box(f'DIMM {n} base',x,y,1.6,6.8,132,1.6,black,dimmcol,.25)
    boxes(f'DIMM {n} rails',[((x+s*2.45,y,4.3),(1.9,128,5.4)) for s in (-1,1)],black,dimmcol,.3)
    box(f'DIMM {n} key',x,y-5,4.1,3.1,1.8,5.0,black,dimmcol,.2)
    boxes(f'DIMM {n} latches',[((x,y+s*65,4.5),(6.8,4.2,6.5)) for s in (-1,1)],black,dimmcol,.5)
    boxes(f'DIMM {n} contacts',[((x+s*1.42,y-61+i*.80,3.0),(.18,.34,2.0))
          for s in (-1,1) for i in range(154) if abs((-61+i*.8)+5)>1.4],gold,dimmcol)
    label(f'DIMMB{n}' if n>2 else f'DIMMA{n}',x-2,-41,1.0,1.3,dimmcol)

def pcie(name,x,y,length,col,reinforced=False):
    box(name+' base',x,y,1.55,length,8.5,1.5,black,col,.35)
    boxes(name+' rails',[((x,y+s*3.1,4.1),(length,2.0,5.0)) for s in (-1,1)],black,col,.3)
    box(name+' key',x-length/2+11,y,4.0,1.8,4.2,4.7,black,col,.2)
    boxes(name+' contacts',[((x-length/2+2+i*.95,y+s*1.75,3.0),(.36,.22,2.0))
          for s in (-1,1) for i in range(int((length-4)/.95)) if abs((2+i*.95)-11)>1.3],gold,col)
    box(name+' latch',x+length/2+2.2,y,4.0,5,8.2,5.4,black,col,.6)
    if reinforced:
        boxes(name+' steel armour',[((x,y+s*4.12,4.5),(length-2,.28,4.3)) for s in (-1,1)],steel,col,.12)
pcie('PCI_E1',-25,-42,89,pciecol,True)
pcie('PCI_E2',-62,-77,23,pciecol)
pcie('PCI_E3',-25,-103,89,pciecol)
for name,sx,y in [('M2_1',4,-13),('M2_2',28,-77)]:
    # Sockets open towards the left-hand retention points.
    box(name+' socket',sx,y,2.6,5.5,23,3.5,black,m2col,.35)
    boxes(name+' contact teeth',[((sx-3,y-9.5+i*.5,3.0),(.9,.24,1.0)) for i in range(39) if i!=8],gold,m2col)
    cylinders(name+' standoffs',[(sx-80,y,2.0,2.1,2.4),(sx-60,y,2.0,1.6,2.4)],gold,m2col)
heatsink('M2_1 removable shield',-32,-13,76,18,4.5,9.0,m2col)
cylinders('M2 shield screws',[(-66,-13,9.25,1.45,.6),(1,-13,9.25,1.45,.6)],steel,m2col)
box('M2 shield thermal pad',-32,-13,4.3,65,13,.8,black,m2col)

# Power and front-panel headers.
def header(name,x,y,nx,ny,step,col=headercol):
    w,h=(nx-1)*step+1.8,(ny-1)*step+1.8
    box(name+' base',x,y,1.8,w,h,2,black,col,.2)
    boxes(name+' pins',[((x+(i-(nx-1)/2)*step,y+(j-(ny-1)/2)*step,3.8),(.64,.64,3.2))
           for i in range(nx) for j in range(ny)],gold,col)
def power(name,x,y,nx,ny):
    step=4.2; w=nx*step+1.3; h=ny*step+1.3
    box(name+' base',x,y,2.0,w,h,2.4,black,headercol,.4)
    ringframe(name+' housing',x,y,w,h,.85,3.0,10.0,black,headercol)
    boxes(name+' cavity walls',[((x+(i-nx/2)*step,y,6.3),(.55,h-1.6,6.5)) for i in range(1,nx)]+
          [((x,y+(j-ny/2)*step,6.3),(w-1.6,.55,6.5)) for j in range(1,ny)],black,headercol)
    boxes(name+' terminals',[((x+(i-(nx-1)/2)*step,y+(j-(ny-1)/2)*step,5.2),(.8,.8,3.1))
          for i in range(nx) for j in range(ny)],steel,headercol)
    box(name+' latch',x,y+h/2+.45,7,w*.36,1.3,4,black,headercol,.2)
power('ATX_PWR1',111,37,2,12)
power('CPU_PWR1',-72,115,4,2)
power('CPU_PWR2',-54,115,2,2)
for name,x,y,nx,ny in [('CPU_FAN1',42,116,4,1),('PUMP_FAN1',54,116,4,1),
 ('SYS_FAN1',69,116,4,1),('SYS_FAN2',-100,-20,4,1),('SYS_FAN3',-6,-117,4,1),
 ('JFP1',61,-117,5,2),('JFP2',46,-117,2,2),('JAUD2',-100,-117,5,2),
 ('JUSB1',5,-117,5,2),('JUSB2',22,-117,5,2),('JRGB1',-87,-117,4,1),
 ('JARGB_V2_1',90,-117,3,1),('JTPM1',-54,-12,7,2)]:
    header(name,x,y,nx,ny,2.0)
box('JUSB4 Type-C header',114,-13,3.5,8,14,5,steel,headercol,.5)
box('Type-C cavity',118.1,-13,3.8,.3,10,2.5,inner,headercol)
box('JUSB3 19-pin header',113,-48,5,12,21,8,black,headercol,.6)
boxes('JUSB3 contact wells',[((113+(i-1)*3.2,-55+j*1.6,9.02),(1.3,.8,.1))
      for i in range(3) for j in range(10)],gold,headercol)
for i,(x,y) in enumerate([(113,-69),(113,-82),(93,-117),(106,-117)]):
    box(f'SATA{i+1} housing',x,y,4.8,12,10,8,black,headercol,.5)
    box(f'SATA{i+1} recess',x,y-5.03,5.3,8,.15,3.5,inner,headercol)
    box(f'SATA{i+1} L tongue',x+1,y-5.15,5.1,5,.12,.7,gold,headercol)
cylinders('CR2032 battery holder',[(-88,-54,2.2,11.7,2.8)],black,detailcol)
cylinders('CR2032 cell',[(-88,-54,3.8,10,1.3)],steel,detailcol)
label('+',-90,-54,4.5,3,detailcol)

# Rear I/O, non-WiFi version. Ports face -X.
def io_shell(name,y,z,w,h,insert=None):
    t=.48; cx=-115.5; depth=13
    boxes(name+' shield',[((cx,y-w/2+t/2,z),(depth,t,h)),
        ((cx,y+w/2-t/2,z),(depth,t,h)),((cx,y,z-h/2+t/2),(depth,w-2*t,t)),
        ((cx,y,z+h/2-t/2),(depth,w-2*t,t)),((-109.4,y,z),(.8,w-2*t,h-2*t))],steel,iocol,.12)
    if insert:
        box(name+' tongue',-117.5,y,z-.65,7,w-2.6,1,insert,iocol,.18)
        boxes(name+' contacts',[((-118,y+(i-1.5)*1.65,z-.08),(5,.4,.1)) for i in range(4)],gold,iocol)
io_shell('PS2',111,6,14,10,black)
for y in (92,75): io_shell('DisplayPort',y,4.6,16,7,black)
for y in (92,75): io_shell('HDMI',y,12,15,7,black)
for z in (5,11.6): io_shell('USB Gen2',55,z,12.5,6.2,black)
for z in (5,11.6): io_shell('USB Gen1',37,z,12.5,6.2,blue)
io_shell('LAN',16,12,16,15)
for z in (4.8,11.4): io_shell('USB 2',-3,z,12.5,6.2,black)
for y,ma in zip((-35,-49,-63),audio):
    box('Audio jack housing',-115,y,6.5,14,12,12,black,iocol,.5)
    box('Audio surround',-122.1,y,6.5,.3,8,8,ma,iocol,1)
    box('Audio opening',-122.3,y,6.5,.2,4.7,4.7,inner,iocol,1)
# Low-contrast routing and small passives in unoccupied board areas.
rng=random.Random(650)
def free(x,y,w,h):
    if abs(x)+w/2>120 or abs(y)+h/2>120: return False
    return not any(abs(x-a)<(w+c)/2 and abs(y-b)<(h+d)/2 for a,b,c,d in reserved)
tracks=[]
# Illustrative parallel fan-outs with 45 degree bends, under the components.
# They deliberately do not represent electrical nets.
for i in range(44):
    y=17+i*.82
    tracks += [(23,y,32,y,.13),(32,y,40,y+8,.13),(40,y+8,58,y+8,.13)]
for i in range(35):
    x=-18+i*1.08
    tracks += [(x,10,x,-3,.13),(x,-3,x-8,-11,.13),(x-8,-11,x-8,-26,.13)]
for i in range(24):
    y=22+i*1.15
    tracks += [(-29,y,-39,y,.13),(-39,y,-48,y-9,.13),(-48,y-9,-68,y-9,.13)]
lines('Front mask routing',tracks,.821,copper,detailcol)
lines('Rear mask routing',[(x,y,xx,yy,w*.8) for x,y,xx,yy,w in tracks],-.821,copper,pcbcol)
caps=[]; ends=[]; smallchips=[]
for ix in range(68):
    for iy in range(68):
        x=-118+ix*3.5+rng.uniform(-.55,.55); y=-118+iy*3.5+rng.uniform(-.55,.55)
        if not free(x,y,2.1,2.1) or rng.random()>.36: continue
        if rng.random()<.11:
            smallchips.append(((x,y,1.55),(1.8,1.8,1.5)))
        else:
            w,h=rng.choice(((.65,1.15),(.52,.95),(.75,1.4)))
            caps.append(((x,y,1.13),(w*.88,h*.58,.55)))
            ends.extend([((x,y+s*h*.40,1.06),(w,h*.20,.40)) for s in (-1,1)])
boxes('SMD ceramic bodies',caps,cer,detailcol)
boxes('SMD solder ends',ends,tin,detailcol)
boxes('Small controller packages',smallchips,chip,detailcol,.12)
# Prominent controller packages and rear solder lands.
box('Super IO controller',2,-82,1.7,10,10,1.8,chip,detailcol,.35)
box('Audio codec',-97,-106,1.5,6,6,1.4,chip,detailcol,.25)
cylinders('Audio capacitors',[(-106,y,3,2.1,4.4) for y in (-88,-95,-102,-109)],steel,detailcol)
rear=[]
# Solder tails follow the visible socket and connector footprints. These are
# illustrative lands, not a netlist or an exact manufacturer's pad map.
for x in (61,70,79,88):
    for side in (-1,1):
        for i in range(72):
            rear.append(((x+side*2.25,-26+i*1.75,-.86),(.62,.80,.10)))
for y,length,x0 in [(-42,89,-25),(-77,23,-62),(-103,89,-25)]:
    for side in (-1,1):
        for i in range(int((length-3)/1.25)):
            rear.append(((x0-length/2+2+i*1.25,y+side*2.7,-.86),(.55,.75,.10)))
for i in range(35):
    for j in range(35):
        if 13<=i<=21 and 13<=j<=21: continue
        rear.append((((i-17)*.95-1,(j-17)*.95+45,-.86),(.38,.38,.10)))
for i in range(2):
    for j in range(24):
        rear.append(((108+i*4.2,37+(j-11.5)*2.1,-.86),(.75,.75,.10)))
for y in (-13,-77):
    for i in range(39):
        rear.append((((4 if y==-13 else -5),y-9.5+i*.5,-.86),(.7,.22,.10)))
boxes('Rear solder pads',rear,tin,pcbcol)
for body,x,y,size in [('PRO B660M-A DDR4',34,-53,2.1),('PCI_E1',-71,-57,1.4),
 ('PCI_E2',-78,-75,1.3),('PCI_E3',-71,-99,1.4),('M2_1',-77,-37,1.4),
 ('M2_2',-51,-90,1.4),('ATX_PWR1',99,68,1.4),('CPU_PWR1',-87,102,1.3),
 ('JFP1',53,-110,1.3),('LGA1700',-9,8,1.2)]:
    label(body,x,y,.86,size)

# Product studio.
def aim(ob,point=(0,0,0)):
    ob.rotation_euler=(Vector(point)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
light('Large softbox',(.12,-.24,.38),20,.32,(.94,.97,1))
light('Edge strip',(-.27,.13,.27),13,.23,(1,.90,.77))
light('Fill',(.22,.20,.20),8,.26,(.83,.91,1))
light('Rear softbox',(0,0,-.35),18,.35,(.94,.97,1))
camdata=bpy.data.cameras.new('Product camera'); camdata.type='ORTHO'
cam=bpy.data.objects.new('Product camera',camdata); rig.objects.link(cam); scene.camera=cam
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=16
scene.cycles.use_denoising=True
scene.render.resolution_x=1000; scene.render.resolution_y=850; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.2
cam.location=(.23,-.31,.43); camdata.ortho_scale=.37; aim(cam)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'pro-b660m-a-ddr4.blend'))
# Export selected editable parts, applying modifiers without modifying the source.
bpy.ops.object.select_all(action='DESELECT')
for ob in root.all_objects:
    ob.select_set(True)
bpy.context.view_layer.objects.active=board
bpy.ops.export_scene.gltf(filepath=str(out/'pro-b660m-a-ddr4.glb'),export_format='GLB',
    use_selection=True,export_apply=True,export_yup=True)
bpy.ops.object.select_all(action='DESELECT')
for name,pos,scale,rot in [
 ('angle',(.23,-.31,.43),.37,None),
 ('front',(0,0,.6),.32,(0,0,0)),
 ('back',(0,0,-.6),.32,(pi,0,0)),
 ('back-angle',(.22,-.28,-.43),.37,None),
 ('io',(-.40,.10,.16),.34,None)]:
    cam.location=pos; camdata.ortho_scale=scale
    if rot is None: aim(cam)
    else: cam.rotation_euler=rot
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
