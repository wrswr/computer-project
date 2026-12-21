"""M.2 2280 teaching SSD, in the original storage package basis."""
from pathlib import Path
from math import sin, cos, pi
import bpy
from mathutils import Vector

out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=bpy.data.collections['storage']
originals=list(src.objects)
for ob in list(bpy.data.objects):
    if ob not in originals: bpy.data.objects.remove(ob,do_unlink=True)
base=bpy.data.collections.new('SSD baseline')
candidate=bpy.data.collections.new('SSD candidate')
rig=bpy.data.collections.new('SSD studio')
optional=bpy.data.collections.new('Optional cooling illustration')
for col in (base,candidate,rig,optional): scene.collection.children.link(col)
for ob in originals:
    ob.location.x-=.84
    src.objects.unlink(ob); base.objects.link(ob)
    if not ob.name.startswith(('M.2 2280 PCB','M.2 edge fingers','M.2 retention rim')):
        dup=ob.copy(); dup.data=ob.data.copy(); candidate.objects.link(dup)
        if ob.name.startswith(('NVMe controller','NAND package','M.2 retention screw')):
            bevel=dup.modifiers.new('Package edge chamfer','BEVEL')
            bevel.width=.00012; bevel.segments=2
            dup.modifiers.new('Face normals','WEIGHTED_NORMAL')
base.hide_render=True; base.hide_viewport=True

def material(name,color,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
pcb=material('Dark green solder mask',(.018,.059,.038),.14,.43)
edge=material('Fiberglass laminate',(.22,.16,.07),.03,.57)
gold=material('Gold plated contacts',(.69,.43,.15),.86,.27)
trace=material('Masked copper fanout',(.045,.105,.058),.30,.38)
steel=material('Brushed aluminum cooling plate',(.40,.43,.45),.86,.32)
pad=material('Thermal pad',(.30,.42,.44),.03,.65)
epoxy=material('Molded black epoxy',(.022,.025,.028),.05,.54)
for ob in candidate.objects:
    if ob.name.startswith(('NVMe controller','NAND package')):
        ob.data.materials.clear(); ob.data.materials.append(epoxy)
    if ob.name.startswith('M.2 passives'):
        ob.data.materials.clear()
        ob.data.materials.append(material('Ceramic SMD',(.24,.18,.11),.08,.48))
def solid(name,outline,lo,hi,mat,col):
    n=len(outline); me=bpy.data.meshes.new(name)
    me.from_pydata([(x,y,z) for z in (lo,hi) for x,y in outline],[],
        [tuple(reversed(range(n))),tuple(range(n,2*n))]+
        [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])
    me.materials.append(mat); me.update()
    ob=bpy.data.objects.new(name,me); col.objects.link(ob)
    return ob
# Key M notch opens into the connector edge. The end recess is a half circle.
outline=[(-.04,-.011),(.0395,-.011),(.04,-.0105),(.04,-.0015)]
outline += [(.04-.0015*sin(pi*i/16),-.0015*cos(pi*i/16)) for i in range(1,17)]
outline += [(.04,.0105),(.0395,.011),(-.04,.011),(-.04,-.0065),
            (-.0374,-.0065),(-.0374,-.0083),(-.04,-.0083)]
board=solid('2280 keyed PCB',outline,-.0004,.0004,pcb,candidate)
board.data.materials.append(edge)
for face in list(board.data.polygons)[2:]: face.material_index=1
bevel=board.modifiers.new('Cut edge radius','BEVEL'); bevel.width=.000045; bevel.segments=2
board.modifiers.new('Face normals','WEIGHTED_NORMAL')
# Flat pads on both faces, with the key opening kept clear.
verts=[]; faces=[]
for side in (-1,1):
    for i in range(75):
        y=-.0093+i*.00025
        if -.00865<y<-.00615: continue
        k=len(verts); z=side*.000415
        verts.extend([(-.0397,y-.00008,z),(-.0367,y-.00008,z),
                      (-.0367,y+.00008,z),(-.0397,y+.00008,z)])
        faces.append(tuple(k+j for j in ((0,1,2,3) if side>0 else (3,2,1,0))))
me=bpy.data.meshes.new('Plated edge contacts'); me.from_pydata(verts,[],faces)
me.materials.append(gold); me.update()
ob=bpy.data.objects.new('M-key contacts',me); candidate.objects.link(ob)
# Low relief routed fanout, kept clear of the package footprints.
verts=[]; faces=[]
for i in range(24):
    y=-.0095+i*.0008
    points=[(-.0365,y),(-.032,y),(-.028,y*.65)]
    for (x1,y1),(x2,y2) in zip(points,points[1:]):
        k=len(verts); w=.000035
        verts.extend([(x1,y1-w,.000415),(x2,y2-w,.000415),
                      (x2,y2+w,.000415),(x1,y1+w,.000415)])
        faces.append((k,k+1,k+2,k+3))
me=bpy.data.meshes.new('Solder mask fanout'); me.from_pydata(verts,[],faces)
me.materials.append(trace); me.update()
ob=bpy.data.objects.new('Copper fanout',me); candidate.objects.link(ob)
# A separate illustration, excluded from the runtime SSD.
rect=lambda x,y: [(-x,-y),(x,-y),(x,y),(-x,y)]
solid('Thermal interface pad',rect(.031,.009),.0022,.0027,pad,optional)
solid('Optional heatsink plate',rect(.039,.011),.0027,.0042,steel,optional)
optional.hide_render=True; optional.hide_viewport=True

def aim(ob): ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
def camera(name,pos,scale):
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
light('Soft key',(.02,-.07,.10),1.8,.07,(.91,.95,1))
light('Rim',(-.06,.03,.065),1.2,.05,(1,.87,.72))
light('Fill',(.05,.05,.04),.6,.06,(.85,.93,1))
camera('Angle',(.055,-.075,.095),.10)
camera('Top',(0,-.001,.15),.095)
camera('Connector',(-.055,-.028,.075),.045)
scene.camera=bpy.data.objects['Angle']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.view_settings.exposure=-2.0
bpy.ops.wm.save_as_mainfile(filepath=str(out/'nvme-candidate.blend'))
