from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
s=bpy.context.scene
s.render.threads_mode='FIXED'; s.render.threads=2
def mat(name,c,m,r):
    a=bpy.data.materials.new(name); a.diffuse_color=(*c,1); a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    return a
metal=mat('Graphite coated aluminum',(.028,.031,.036),.65,.39)
edge=mat('Machined edge',(.12,.13,.14),.8,.32)
black=mat('Connector polymer',(.009,.011,.013),.02,.47)
gold=mat('Plated contacts',(.58,.36,.12),.8,.28)
label=mat('Label stock',(.018,.020,.023),.05,.57)
ink=mat('Print ink',(.65,.67,.68),.05,.6)
accent=mat('EVO label accent',(.48,.19,.035),.05,.55)
def box(name,loc,dim,ma,b):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o=bpy.context.object; o.name=name; o.scale=Vector(dim)/2
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    o.data.materials.append(ma)
    if b:
        mod=o.modifiers.new('Machined radius','BEVEL'); mod.width=b; mod.segments=3
        o.modifiers.new('Normals','WEIGHTED_NORMAL')
    return o
box('Lower shell',(0,0,-.0021),(.100,.06985,.0026),metal,.0008)
box('Seam',(0,0,-.00065),(.099,.069,.0004),black,.00015)
box('Upper shell',(0,0,.0016),(.100,.06985,.0040),metal,.001)
box('Label inset',(-.001,0,.00366),(.083,.054,.00015),label,.0004)
def txt(body,loc,size):
    bpy.ops.object.text_add(location=loc)
    o=bpy.context.object; o.data.body=body; o.data.size=size; o.data.materials.append(ink)
    bpy.ops.object.convert(target='MESH')
txt('SAMSUNG',(-.037,.017,.0038),.0055)
txt('870 EVO',(-.037,.003,.0038),.009)
txt('SATA SSD   /   1TB',(-.037,-.011,.0038),.0034)
box('Printed accent rule',(.019,.018,.00379),(.024,.00065,.00008),accent,0)
for i in range(35):
    box('Label code bar',(-.036+i*.0015,-.021,.00378),(.00045 if i%3 else .0009,.003,.00008),black,0)
# Connector face at +X, separate keyed L tongues for data and power.
box('Connector recess',(.0497,0,0),(.001,.047,.0047),black,.0002)
for y,count in [(-.016,7),(.001,15)]:
    length=(count-1)*.00127
    box('SATA tongue',(.0501,y+length/2,0),(.0012,length+.002,.0011),black,.0002)
    box('Key lip',(.0501,y-.001,0),(.0012,.0015,.0024),black,.00015)
    for i in range(count):
        box('SATA contact',(.05075,y+i*.00127,.0006),(.00065,.0007,.00015),gold,.00006)
for x in (-.037,.037):
    for y in (-.029,.029):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=.0018,depth=.00035,location=(x,y,-.0035))
        o=bpy.context.object; o.name='Base screw'; o.data.materials.append(edge)
        box('Screw slot',(x,y,-.0037),(.0022,.0004,.00012),black,.00005)
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def light(loc,power,size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    o=bpy.context.object; o.data.energy=power; o.data.size=size; aim(o,(0,0,0))
light((.08,-.1,.17),.5,.12); light((-.1,.06,.12),.35,.10); light((.03,.1,-.12),.4,.1)
bpy.ops.object.camera_add(location=(.13,-.16,.20))
cam=bpy.context.object; aim(cam,(0,0,0)); cam.data.type='ORTHO'; cam.data.ortho_scale=.17; s.camera=cam
s.render.engine='CYCLES'; s.cycles.samples=16; s.world.color=(.15,.15,.15)
s.render.resolution_x=800; s.render.resolution_y=600; s.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=str(out/'870-evo.blend'))
meshes=[o for o in s.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.context.view_layer.objects.active=meshes[0]
# Bake bevels before batching by material for the runtime export. The saved
# .blend above retains individually editable objects and modifiers.
bpy.ops.object.convert(target='MESH')
by_material={}
for o in list(s.objects):
    if o.type=='MESH' and o.data.materials:
        by_material.setdefault(o.data.materials[0].name,[]).append(o)
for name, objects in by_material.items():
    bpy.ops.object.select_all(action='DESELECT')
    for o in objects: o.select_set(True)
    bpy.context.view_layer.objects.active=objects[0]
    if len(objects)>1: bpy.ops.object.join()
    objects[0].name=name
bpy.ops.object.select_all(action='DESELECT')
for o in s.objects:
    if o.type=='MESH': o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'870-evo.glb'),export_format='GLB',use_selection=True,export_apply=True)
bpy.ops.object.select_all(action='DESELECT')
for name,loc in [('front',(.13,-.16,.20)),('connector',(.22,-.09,.08)),('bottom',(.12,-.14,-.2))]:
    cam.location=loc; aim(cam,(0,0,0)); s.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
