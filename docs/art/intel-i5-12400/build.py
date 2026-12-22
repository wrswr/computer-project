"""Original illustrative LGA1700 package, dimensions in mm."""
import bpy, math
from pathlib import Path
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.unit_settings.system='METRIC'
def mat(name,c,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*c,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
pcb=mat('Green organic substrate',(.018,.085,.049),.12,.46)
edge=mat('Laminate edge',(.10,.14,.065),.1,.5)
nickel=mat('Nickel plated copper lid',(.53,.55,.56),.88,.29)
gold=mat('Gold plated lands',(.65,.40,.12),.82,.3)
dark=mat('Package components',(.025,.029,.031),.1,.5)
ink=mat('Laser marking',(.09,.10,.10),.45,.48)
nodes=nickel.node_tree.nodes; links=nickel.node_tree.links
noise=nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value=420
noise.inputs['Detail'].default_value=2
bump=nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.13
bump.inputs['Distance'].default_value=.000008
links.new(noise.outputs['Fac'],bump.inputs['Height'])
links.new(bump.outputs['Normal'],nodes.get('Principled BSDF').inputs['Normal'])
parts=bpy.data.collections.new('LGA1700 package'); scene.collection.children.link(parts)
def mesh(name,v,f,m):
    data=bpy.data.meshes.new(name); data.from_pydata([tuple(a*.001 for a in p) for p in v],[],f)
    data.materials.append(m); data.update()
    ob=bpy.data.objects.new(name,data); parts.objects.link(ob); return ob
def bevel(ob,r):
    b=ob.modifiers.new('Machined edge','BEVEL'); b.width=r*.001; b.segments=3
    ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
def plate(name,poly,z0,z1,m,r=0):
    n=len(poly); v=[(x,y,z) for z in (z0,z1) for x,y in poly]
    f=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    f += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    ob=mesh(name,v,f,m)
    if r: bevel(ob,r)
    return ob
def rect(w,h,c):
    x=w/2;y=h/2
    return [(-x+c,-y),(x-c,-y),(x,-y+c),(x,y-c),(x-c,y),(-x+c,y),(-x,y-c),(-x,-y+c)]
def keyed(w,h):
    x=w/2; y=h/2; c=.7
    return [(-x+c,-y),(x-c,-y),(x,-y+c),(x,-7),(x-1.2,-7),
            (x-1.2,-4),(x,-4),(x,y-c),(x-c,y),(-x+c,y),
            (-x,y-c),(-x,-4),(-x+1.2,-4),(-x+1.2,-7),(-x,-7),(-x,-y+c)]
plate('Substrate core',keyed(45,37.5),-.75,.55,edge,.12)
plate('Top solder mask',keyed(44.9,37.4),.55,.67,pcb,.04)
plate('Bottom solder mask',keyed(44.9,37.4),-.83,-.75,pcb)
# Shallow opposing edge notches are illustrative, cut into lid silhouette.
lid=[(-17,-11.5),(-15.5,-13),(15.5,-13),(17,-11.5),(17,-5),
     (16.2,-4),(16.2,4),(17,5),(17,11.5),(15.5,13),(-15.5,13),
     (-17,11.5),(-17,5),(-16.2,4),(-16.2,-4),(-17,-5)]
plate('IHS lower shoulder',rect(35,27,1.8),.72,1.25,nickel,.22)
plate('Nickel IHS',lid,1.18,3.35,nickel,.38)
# Land array and underside package components are illustrative, not a pinout.
def batch(name,items,m):
    v=[];f=[]; faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for x,y,z,w,h,d in items:
        k=len(v); a=w/2;b=h/2;c=d/2
        v += [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
              (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
        f += [tuple(k+i for i in face) for face in faces]
    return mesh(name,v,f,m)
lands=[]
for i in range(54):
    for j in range(44):
        x=(i-26.5)*.79; y=(j-21.5)*.79
        if abs(x)<8.5 and abs(y)<6.5: continue
        if (abs(x)>20 and abs(y)>13): continue
        lands.append((x,y,-.87,.47,.47,.08))
batch('Illustrative LGA contact lands',lands,gold)
batch('Underside SMD array',[(i*1.8,j*1.7,-.99,1.1,.65,.32)
      for i in range(-4,5) for j in range(-3,4)],dark)
def mark(s,x,y,size):
    c=bpy.data.curves.new('Laser mark','FONT'); c.body=s; c.size=size*.001
    c.materials.append(ink); o=bpy.data.objects.new(s,c); parts.objects.link(o)
    o.location=(x*.001,y*.001,.00337)
mark('INTEL® CORE™ i5',-13,4,2.5)
mark('i5-12400',-13,0,2.2)
mark('LGA1700  /  STUDY',-13,-4,1.3)
# Export marking as geometry as well as the editable source text.
for o in list(parts.objects):
    if o.type=='FONT':
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.convert(target='MESH')
# Camera and lights remain outside the exported collection.
def aim(o): o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
for name,pos,power,size in [('Key',(.04,-.05,.075),2,.07),('Rim',(-.05,.03,.05),1.5,.05),('Fill',(.03,.05,.04),.7,.05),('Underside',(.02,-.03,-.065),2,.07)]:
    d=bpy.data.lights.new(name,'AREA'); d.energy=power*.025; d.size=size
    o=bpy.data.objects.new(name,d); scene.collection.objects.link(o); o.location=pos; aim(o)
d=bpy.data.cameras.new('Camera'); cam=bpy.data.objects.new('Camera',d)
scene.collection.objects.link(cam); scene.camera=cam; d.type='ORTHO'; d.ortho_scale=.071
d.clip_start=.001; d.clip_end=10
scene.render.engine='CYCLES'; scene.cycles.samples=16; scene.cycles.use_denoising=True
scene.render.resolution_x=900; scene.render.resolution_y=720; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
cam.location=(.04,-.055,.09); aim(cam)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'intel-i5-12400.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in parts.objects: o.select_set(True)
bpy.context.view_layer.objects.active=next(iter(parts.objects))
bpy.ops.export_scene.gltf(filepath=str(out/'intel-i5-12400.glb'),export_format='GLB',
                         use_selection=True,export_apply=True,export_yup=True)
for name,pos in [('angle',(.04,-.055,.09)),('top',(0,0,.12)),('underside',(0,0,-.12))]:
    cam.location=pos
    if name=='top': cam.rotation_euler=(0,0,0)
    elif name=='underside': cam.rotation_euler=(math.pi,0,0)
    else: aim(cam)
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
