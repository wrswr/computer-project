"""Tower cooler detail candidate in the original base-centred coordinates."""
from pathlib import Path
from math import sin, cos, pi
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=bpy.data.collections['cooler']; originals=list(src.objects)
for ob in list(bpy.data.objects):
    if ob not in originals: bpy.data.objects.remove(ob,do_unlink=True)
base=bpy.data.collections.new('Cooler baseline')
candidate=bpy.data.collections.new('Cooler candidate')
rig=bpy.data.collections.new('Cooler studio')
for col in (base,candidate,rig): scene.collection.children.link(col)
for ob in originals:
    ob.location.x-=1.26
    src.objects.unlink(ob); base.objects.link(ob)
    if not ob.name.startswith(('Aluminum cooling fin','Tower fan swept blade')):
        dup=ob.copy(); dup.data=ob.data.copy(); candidate.objects.link(dup)
base.hide_render=True; base.hide_viewport=True
def material(name,col,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*col,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
al=material('Stamped aluminum fins',(.42,.45,.47),.86,.32)
cu=material('Copper heat pipe',(.50,.25,.11),.82,.29)
poly=material('Graphite fan polymer',(.025,.029,.033),.04,.47)
steel=material('Spring steel',(.43,.45,.47),.88,.26)
nickel=material('Nickel cold plate',(.55,.56,.57),.90,.26)
for ob in candidate.objects:
    if ob.name.startswith('Six millimetre heat pipe'):
        ob.data.materials.clear(); ob.data.materials.append(cu)
        # Bring the lower pipe legs into the cold plate footprint.
        for spline in ob.data.splines:
            for point in spline.bezier_points:
                t=max(0,min(1,point.co.z/.035))
                point.co.y*=.36+.64*t
    if ob.name.startswith('Spring fan clip'):
        ob.data.materials.clear(); ob.data.materials.append(steel)
    if ob.name.startswith('Nickel plated copper base'):
        ob.data.materials.clear(); ob.data.materials.append(nickel)
def mesh(name,verts,faces,mat,smooth=False):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces)
    me.materials.append(mat); me.update()
    for p in me.polygons: p.use_smooth=smooth
    ob=bpy.data.objects.new(name,me); candidate.objects.link(ob)
    return ob
# Pressed fin outline with relieved corners and folded side tabs.
outline=[(-.0225,-.059),(-.019,-.0625),(.018,-.0625),(.0225,-.058),
         (.0225,-.044),(.0208,-.041),(.0208,-.027),(.0225,-.024),
         (.0225,.024),(.0208,.027),(.0208,.041),(.0225,.044),
         (.0225,.058),(.018,.0625),(-.019,.0625),(-.0225,.059)]
verts=[]; faces=[]
for i in range(44):
    z=.0358+i*(.1217/43); k=len(verts); n=len(outline)
    verts.extend((x,y,zz) for zz in (z,z+.00035) for x,y in outline)
    faces.extend([tuple(k+j for j in reversed(range(n))),tuple(k+n+j for j in range(n))])
    faces.extend((k+j,k+(j+1)%n,k+(j+1)%n+n,k+j+n) for j in range(n))
mesh('Stamped and relieved fin stack',verts,faces,al)
# Twisted blades, facing the same direction as the source fan.
verts=[]; faces=[]
for blade in range(7):
    k=len(verts); radial=7; chord=5; layer=radial*chord
    for side in (-1,1):
        for i in range(radial):
            t=i/(radial-1); r=.0115+.042*t
            for j in range(chord):
                u=j/(chord-1); a=2*pi*blade/7+.60*t**1.4+(u-.5)*(.72-.2*t)
                x=.035+(u-.5)*(.004-.001*t)-.0007*sin(pi*u)+side*.0003
                verts.append((x,r*cos(a),.0955+r*sin(a)))
    for i in range(radial-1):
        for j in range(chord-1):
            a=k+i*chord+j
            faces.extend([(a,a+1,a+1+chord,a+chord),
                          (a+layer+chord,a+layer+chord+1,a+layer+1,a+layer)])
    edge=list(range(chord))+[i*chord+chord-1 for i in range(1,radial)]
    edge += [(radial-1)*chord+j for j in range(chord-2,-1,-1)]
    edge += [i*chord for i in range(radial-2,0,-1)]
    faces.extend((k+a,k+b,k+b+layer,k+a+layer) for a,b in zip(edge,edge[1:]+edge[:1]))
mesh('Pitched swept fan blades',verts,faces,poly,True)
def pin(name,center,radius,depth,mat,axis='Z'):
    verts=[]; faces=[]; n=12
    for d in (-depth/2,depth/2):
        for i in range(n):
            a=2*pi*i/n; u,v=radius*cos(a),radius*sin(a)
            p=(u,v,d) if axis=='Z' else (d,u,v)
            verts.append(tuple(center[j]+p[j] for j in range(3)))
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh(name,verts,faces,mat)
for side in (-1,1):
    y=side*.021
    verts=[(x,yy,z) for z in (.0055,.0075)
           for x,yy in ((-.003,y-.014),(.003,y-.014),(.003,y+.014),(-.003,y+.014))]
    mesh('Mounting bridge extension',verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),
        (1,2,6,5),(2,3,7,6),(3,0,4,7)],steel)
for y in (-.056,.056):
    for z in (.039,.151):
        pin('Fan corner screw seat',(.0475,y,z),.0025,.001,poly,'X')
        pin('Fan screw head',(.0481,y,z),.0015,.0005,steel,'X')
for ob in candidate.objects:
    if ob.name.startswith('Nickel plated copper base'):
        mod=ob.modifiers.new('Cold plate edge radius','BEVEL'); mod.width=.0003; mod.segments=2
        ob.modifiers.new('Face normals','WEIGHTED_NORMAL')
def aim(ob,p): ob.rotation_euler=(Vector(p)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob,(0,0,.08))
def camera(name,pos,p,scale):
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob,p)
light('Key',(.19,-.20,.30),12,.22,(.92,.96,1))
light('Rim',(-.18,.04,.23),8,.16,(1,.85,.68))
light('Fill',(.08,.20,.12),5,.19,(.86,.93,1))
camera('Angle',(.26,-.26,.25),(0,0,.08),.29)
camera('Fin',(-.20,-.17,.19),(0,0,.10),.20)
camera('Base',(.12,-.16,-.12),(0,0,.025),.13)
scene.camera=bpy.data.objects['Angle']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=700; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.5
bpy.ops.wm.save_as_mainfile(filepath=str(out/'cooler-candidate.blend'))
