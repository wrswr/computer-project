"""Editable AM5-style teaching package; source and candidate share the package origin."""
from pathlib import Path
import bpy
from math import pi

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
source = bpy.data.collections['cpu']
originals = list(source.objects)
for obj in list(bpy.data.objects):
    if obj not in originals:
        bpy.data.objects.remove(obj, do_unlink=True)
baseline = bpy.data.collections.new('CPU baseline')
candidate = bpy.data.collections.new('CPU candidate')
rig = bpy.data.collections.new('CPU studio')
for col in (baseline, candidate, rig):
    scene.collection.children.link(col)
for obj in originals:
    source.objects.unlink(obj)
    baseline.objects.link(obj)
baseline.hide_render = True
baseline.hide_viewport = True

def material(name, color, metal, rough):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*color, 1)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return mat

pcb = material('Organic substrate deep green', (.023,.060,.042), .05, .49)
edge = material('Laminate cut edge', (.14,.12,.071), .10, .58)
nickel = material('Brushed nickel IHS', (.55,.57,.59), .91, .30)
seal = material('Package seal', (.035,.032,.029), .08, .57)
gold = material('LGA plated lands', (.65,.43,.17), .85, .27)
ceramic = material('SMD ceramic', (.22,.17,.10), .04, .53)
tin = material('Solder termination', (.45,.48,.49), .80, .31)

def prism(name, outline, bottom, top, mat, bevel=0):
    n = len(outline)
    verts = [(x,y,z) for z in (bottom,top) for x,y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    if bevel:
        mod = obj.modifiers.new('Machined edge radius', 'BEVEL')
        mod.width = bevel
        mod.segments = 3
        obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
    return obj

# 40 mm square package, side key reliefs cut into its outline.
a = .020
outline = [(-a,-a),(a-.0008,-a),(a,-a+.0008),(a,-.002),
           (a-.00065,-.002),(a-.00065,.002),(a,.002),(a,a),
           (-a,a),(-a,.002),(-a+.00065,.002),(-a+.00065,-.002),(-a,-.002)]
prism('Organic package substrate', outline, -.0006, .0006, pcb, .00010)
prism('Exposed laminate edge', outline, -.00050, -.00037, edge, .000025)
# AM5-style IHS with reliefs around the perimeter.
ihs = [(-.017,-.015),(-.011,-.015),(-.011,-.012),(-.006,-.012),
       (-.006,-.0175),(.006,-.0175),(.006,-.012),(.011,-.012),
       (.011,-.015),(.017,-.015),(.017,-.008),(.013,-.008),
       (.013,-.003),(.017,-.003),(.017,.003),(.013,.003),
       (.013,.008),(.017,.008),(.017,.015),(.011,.015),(.011,.012),
       (.006,.012),(.006,.0175),(-.006,.0175),(-.006,.012),
       (-.011,.012),(-.011,.015),(-.017,.015),(-.017,.008),
       (-.013,.008),(-.013,.003),(-.017,.003),(-.017,-.003),
       (-.013,-.003),(-.013,-.008),(-.017,-.008)]
prism('IHS seal perimeter', ihs, .0006, .0008, seal, .00008)
prism('Machined nickel heat spreader', ihs, .0008, .0039, nickel, .00042)

def batch_boxes(name, items, mat):
    verts=[]; faces=[]
    f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for (x,y,z),(w,h,d) in items:
        k=len(verts); a=w/2; b=h/2; c=d/2
        verts.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                      (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        faces.extend(tuple(k+i for i in face) for face in f)
    mesh=bpy.data.meshes.new(name); mesh.from_pydata(verts,[],faces)
    mesh.materials.append(mat); mesh.update()
    obj=bpy.data.objects.new(name,mesh); candidate.objects.link(obj)

lands=[]
for row in range(39):
    for col in range(39):
        if 14 <= row <= 24 and 14 <= col <= 24: continue
        if (row == 0 and col < 2) or (col == 0 and row in (18,19,20)): continue
        lands.append((((col-19)*.00089,(row-19)*.00089,-.00065),(.00052,.00052,.00009)))
# LGA lands are flat plated pads. Downward-facing quads keep the underside light.
verts=[]; faces=[]
for (x,y,z),(w,h,d) in lands:
    k=len(verts); z-=d/2
    verts.extend([(x-w/2,y-h/2,z),(x-w/2,y+h/2,z),
                  (x+w/2,y+h/2,z),(x+w/2,y-h/2,z)])
    faces.append((k,k+1,k+2,k+3))
mesh=bpy.data.meshes.new('Flat LGA contact lands')
mesh.from_pydata(verts,[],faces); mesh.materials.append(gold); mesh.update()
obj=bpy.data.objects.new('Flat LGA contact lands',mesh); candidate.objects.link(obj)
caps=[]; ends=[]
for side in (-1,1):
    for i in range(12):
        x=side*.0151; y=-.0066+i*.0012
        caps.append(((x,y,.00083),(.00085,.00048,.00038)))
        for dx in (-.00045,.00045):
            ends.append(((x+dx,y,.00079),(.00020,.00052,.00029)))
batch_boxes('Package ceramic capacitors', caps, ceramic)
batch_boxes('Capacitor solder ends', ends, tin)
# Pin-one orientation mark on substrate corner.
prism('Pin one orientation mark',[(-.019,-.019),(-.0175,-.019),(-.019,-.0175)],.00060,.00064,gold)

from mathutils import Vector
def aim(obj, point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name, pos, power, size, color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power
    data.shape='DISK'; data.size=size; data.color=color
    obj=bpy.data.objects.new(name,data); rig.objects.link(obj); obj.location=pos; aim(obj,(0,0,0))
def camera(name,pos,scale):
    data=bpy.data.cameras.new(name); data.type='ORTHO'; data.ortho_scale=scale
    obj=bpy.data.objects.new(name,data); rig.objects.link(obj); obj.location=pos; aim(obj,(0,0,0))
light('Soft key',(.025,-.065,.10),.9,.065,(.92,.96,1))
light('Rim',(-.06,.03,.065),.6,.045,(1,.85,.68))
light('Bottom fill',(.045,.04,-.07),.7,.055,(.85,.93,1))
camera('Top',(.001,-.001,.13),.060)
camera('Angle',(.065,-.075,.10),.068)
camera('Underside',(.025,-.035,-.11),.065)
scene.camera=bpy.data.objects['Angle']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=800; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.render.image_settings.file_format='PNG'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'cpu-detail-candidate.blend'))
