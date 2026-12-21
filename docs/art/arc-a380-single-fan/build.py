from pathlib import Path
from math import sin, cos, pi
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
def material(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return m
black = material('Molded graphite', (.025,.03,.038), .12, .46)
silver = material('Brushed aluminum', (.28,.31,.34), .85, .33)
pcb = material('Black solder mask', (.012,.023,.019), .1, .47)
rubber = material('Fan polymer', (.014,.017,.021), .05, .38)
gold = material('Contact plating', (.62,.38,.10), .78, .28)
def finish(o, name, mat, bevel):
    o.name = name
    o.data.materials.append(mat)
    if bevel:
        mod = o.modifiers.new('Edge radius', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        o.modifiers.new('Corner normals', 'WEIGHTED_NORMAL')
    return o
def box(name, loc, size, mat, bevel=.0004):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    o = bpy.context.object
    o.scale = Vector(size)/2
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    return finish(o, name, mat, bevel)
def cylinder(name, x,y,z,r,depth,mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=r, depth=depth, location=(x,y,z))
    return finish(bpy.context.object,name,mat,.00035)
# Coordinates in metres. Front is +Z, PCIe edge is -Y.
box('PCB', (0,0,-.016), (.181,.112,.0016), pcb)
box('Rear plate', (0,0,-.019), (.177,.108,.0015), black)
box('PCIe laminate tongue', (-.025,-.060,-.016), (.072,.013,.0016), pcb)
for i in range(40):
    box('PCIe contact', (-.059+i*.0017,-.061,-.0151), (.0011,.009,.00015), gold, 0)
box('Heatsink core', (0,0,-.001), (.167,.100,.024), silver, .001)
for i in range(42):
    box('Extruded fin', (-.08+i*.0039,0,.001), (.0008,.103,.024), silver, .00015)
# Shroud ring with an angular outer perimeter and circular inlet.
verts=[]; faces=[]; n=64; cx=.033
for layer in range(4):
    for i in range(n):
        a=2*pi*i/n; dx,dy=cos(a),sin(a)
        extent=min((.095-cx)/dx if dx>0 else (-.095-cx)/dx,
                   .062/abs(dy) if abs(dy)>1e-6 else 1)
        r=[.046,.048,extent,extent][layer]
        z=[.017,.020,.018,.010][layer]
        verts.append((cx+r*dx,r*dy,z))
for l in range(3):
    for i in range(n):
        j=(i+1)%n
        faces.append((l*n+i,l*n+j,(l+1)*n+j,(l+1)*n+i))
me=bpy.data.meshes.new('Shroud mesh'); me.from_pydata(verts,[],faces); me.update()
o=bpy.data.objects.new('Angular fan shroud',me); bpy.context.collection.objects.link(o)
finish(o,o.name,black,.0004)
cylinder('Fan motor hub',cx,0,.017,.014,.009,rubber)
for k in range(9):
    v=[]; f=[]
    for t in range(7):
        r=.013+t*.0052
        a=2*pi*k/9 + .55*t/6
        for side in (0,1):
            angle=a+side*(.34-.08*t/6)
            v.append((cx+r*cos(angle),r*sin(angle),.015+side*.003))
    for t in range(6): f.append((2*t,2*t+1,2*t+3,2*t+2))
    m=bpy.data.meshes.new('Blade'); m.from_pydata(v,[],f); m.update()
    ob=bpy.data.objects.new('Swept fan blade',m); bpy.context.collection.objects.link(ob)
    finish(ob,ob.name,rubber,0)
    sol=ob.modifiers.new('Blade thickness','SOLIDIFY'); sol.thickness=.00065
for x,y in [(-.087,-.052),(-.087,.052),(.087,-.052),(.087,.052)]:
    cylinder('Shroud screw',x,y,.019,.0022,.0016,silver)
box('Shroud raised rib',(-.059,0,.019),(.048,.093,.003),black,.0015)
box('Eight pin housing',(-.057,.051,.006),(.024,.015,.014),rubber)
for i in range(4):
    for j in range(2):
        box('Power socket recess',(-.066+i*.0057,.047+j*.006,.0132),(.0038,.004,.001),black,.0003)
box('I O bracket',(-.094,0,-.001),(.0018,.115,.036),silver)
for i in range(4):
    box('Video port recess',(-.0952,-.039+i*.024,.001),(.001,.017,.010),rubber,.001)
# Keep editable source and export geometry with modifiers.
scene.render.engine='CYCLES'
scene.cycles.samples=12
scene.world.color=(.15,.15,.15)
def aim(obj, point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(loc, energy, size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    ob=bpy.context.object; ob.data.energy=energy; ob.data.shape='DISK'; ob.data.size=size
    aim(ob,(0,0,0))
light((.05,-.15,.24),.85,.18)
light((-.16,.09,.16),.55,.13)
light((.08,.14,.08),.30,.10)
bpy.ops.object.camera_add(location=(.16,-.21,.29))
cam=bpy.context.object; aim(cam,(0,0,0)); cam.data.type='ORTHO'; cam.data.ortho_scale=.25
scene.camera=cam
scene.render.resolution_x=800; scene.render.resolution_y=600; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'arc-single-fan.blend'))
meshes=[o for o in scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'arc-single-fan.glb'), export_format='GLB', use_selection=True, export_apply=True)
bpy.ops.object.select_all(action='DESELECT')
scene.render.filepath=str(out/'front.png')
bpy.ops.render.render(write_still=True)
cam.location=(.13,-.17,-.28); aim(cam,(0,0,0))
scene.render.filepath=str(out/'back.png')
bpy.ops.render.render(write_still=True)
