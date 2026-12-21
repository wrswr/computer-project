"""Editable ATX modular PSU exterior, in the existing PSU coordinate system."""
from pathlib import Path
from math import pi, sin, cos
import bpy
from mathutils import Vector

out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=bpy.data.collections['psu']
originals=list(src.objects)
for ob in list(bpy.data.objects):
    if ob not in originals: bpy.data.objects.remove(ob,do_unlink=True)
base=bpy.data.collections.new('PSU baseline')
candidate=bpy.data.collections.new('PSU candidate')
rig=bpy.data.collections.new('PSU studio')
for col in (base,candidate,rig): scene.collection.children.link(col)
for ob in originals:
    ob.location.x-=2.1
    src.objects.unlink(ob); base.objects.link(ob)
    if not ob.name.startswith(('ATX PSU folded enclosure','PSU lid','PSU fan recess',
        'PSU fan grille bar','Modular socket housing','Modular socket contacts')):
        dup=ob.copy(); dup.data=ob.data.copy(); candidate.objects.link(dup)
base.hide_render=True; base.hide_viewport=True
def material(name,col,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*col,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
steel=material('Powder coated steel',(.035,.039,.044),.62,.39)
wire=material('Grille enamel steel',(.060,.064,.068),.72,.30)
plastic=material('Connector polymer',(.015,.018,.022),.04,.48)
tin=material('Terminal alloy',(.46,.49,.51),.85,.26)
def mesh(name,verts,faces,mat):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces)
    data.materials.append(mat); data.update()
    ob=bpy.data.objects.new(name,data); candidate.objects.link(ob)
    return ob
def boxes(name,items,mat,bevel=0):
    verts=[]; faces=[]
    f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for (x,y,z),(w,h,d) in items:
        a,b,c=w/2,h/2,d/2; k=len(verts)
        verts.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                      (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        faces.extend(tuple(k+i for i in face) for face in f)
    ob=mesh(name,verts,faces,mat)
    if bevel:
        mod=ob.modifiers.new('Fold edge radius','BEVEL'); mod.width=bevel; mod.segments=2
        ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return ob
# 0.8 mm sheet walls leave the enclosure hollow.
boxes('Folded shell walls',[
    ((0,.0426,0),(.14,.0008,.15)),
    ((-.0696,0,-.027),(.0008,.086,.096)),
    ((-.0696,0,.070),(.0008,.086,.010)),
    ((-.0696,0,.06225),(.0008,.066,.0055)),
    ((-.0696,-.038,.043),(.0008,.010,.044)),
    ((-.0696,.038,.043),(.0008,.010,.044)),
    ((.0696,0,0),(.0008,.086,.15)),
    ((0,0,-.0746),(.1384,.086,.0008)),
    ((0,0,.0746),(.1384,.086,.0008)),
],steel,.00018)
# Fan-side sheet with a circular opening. Radial rays meet the rectangular edge.
verts=[]; faces=[]; n=64
for y in (-.043,-.0422):
    for outer in (False,True):
        for i in range(n):
            a=2*pi*i/n; u,v=cos(a),sin(a)
            r=min(.07/max(abs(u),1e-9),.075/max(abs(v),1e-9)) if outer else .056
            verts.append((r*u,y,r*v))
for i in range(n):
    j=(i+1)%n
    faces.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),
                  (i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
mesh('Fan aperture sheet',verts,faces,steel)
# Round guard rings with tube cross sections.
verts=[]; faces=[]; sides=6; steps=64
for radius in (.017,.025,.033,.041,.049,.056):
    k=len(verts)
    for i in range(steps):
        a=2*pi*i/steps
        for j in range(sides):
            b=2*pi*j/sides; r=radius+.00065*cos(b)
            verts.append((r*cos(a),-.046+.00065*sin(b),r*sin(a)))
    for i in range(steps):
        for j in range(sides):
            faces.append((k+i*sides+j,k+((i+1)%steps)*sides+j,
                k+((i+1)%steps)*sides+(j+1)%sides,k+i*sides+(j+1)%sides))
mesh('Concentric wire fan guard',verts,faces,wire)
# Rear exhaust perforations in the open rear-sheet region.
verts=[]; faces=[]
for row in range(7):
    for col in range(12):
        cy=-.03025+col*.0055; cz=.02375+row*.0055
        k=len(verts)
        for x,outer in ((-.070,True),(-.070,False),(-.0692,False),(-.0692,True)):
            for i in range(8):
                a=pi*i/4; u,v=cos(a),sin(a)
                r=.00275/max(abs(u),abs(v)) if outer else .00165
                verts.append((x,cy+r*u,cz+r*v))
        for s in range(4):
            for i in range(8):
                faces.append((k+s*8+i,k+s*8+(i+1)%8,
                    k+((s+1)%4)*8+(i+1)%8,k+((s+1)%4)*8+i))
mesh('Rear perforated exhaust',verts,faces,steel)
for a in (0,pi/2,pi,3*pi/2):
    ob=boxes('Guard radial support',[((0,-.0455,0),(.113,.0012,.0012))],wire)
    ob.rotation_euler.y=a/2
# Modular sockets open toward +X, with keyed terminal cavities.
verts=[]; faces=[]; contacts=[]
for z in (-.048,-.027,-.006,.015,.036):
    for row in range(2):
        for col in range(4):
            cy=(row-.5)*.0048; cz=z+(col-1.5)*.0048
            a=.0023; b=.00155; cut=.00055 if (row+col)%2 else .00012
            def loop(r,cut):
                return [(-r+cut,-r),(r,-r),(r,r),(-r+cut,r),(-r,r-cut),(-r,-r+cut)]
            k=len(verts); m=6
            for x,shape in ((.071,loop(a,.0001)),(.074,loop(a,.0001)),
                            (.074,loop(b,cut)),(.071,loop(b,cut))):
                verts.extend((x,cy+u,cz+v) for u,v in shape)
            for s in range(4):
                for i in range(m):
                    faces.append((k+s*m+i,k+s*m+(i+1)%m,
                        k+((s+1)%4)*m+(i+1)%m,k+((s+1)%4)*m+i))
            contacts.append(((.0715,cy,cz),(.0005,.0008,.0008)))
mesh('Keyed modular socket cavities',verts,faces,plastic)
boxes('Recessed terminal contacts',contacts,tin)
boxes('Folded side returns', [((x,0,z),(.0012,.079,.0012))
    for x in (-.0685,.0685) for z in (-.0735,.0735)],steel,.0002)
def aim(ob,p=(0,0,0)): ob.rotation_euler=(Vector(p)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
def camera(name,pos,scale):
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
light('Soft key',(.15,-.22,.19),7,.22,(.92,.96,1))
light('Rim',(-.18,-.03,.14),5,.15,(1,.86,.72))
light('Fill',(.18,.14,-.06),3,.18,(.86,.92,1))
camera('Fan',(.20,-.25,.20),.27)
camera('Modular',(.26,-.10,.12),.22)
camera('AC',(-.25,-.10,.14),.22)
scene.camera=bpy.data.objects['Fan']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=700; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.5
bpy.ops.wm.save_as_mainfile(filepath=str(out/'psu-candidate.blend'))
