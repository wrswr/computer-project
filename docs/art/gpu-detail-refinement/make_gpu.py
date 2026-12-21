"""Create an isolated GPU detail candidate from the refined editable source."""
from pathlib import Path
from math import sin, cos, pi
import bpy
import bmesh
from mathutils import Vector

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
source = bpy.data.collections['gpu']
originals = list(source.objects)
for obj in list(bpy.data.objects):
    if obj not in originals:
        bpy.data.objects.remove(obj, do_unlink=True)
for obj in originals:
    obj.location.x -= 4 * .42
baseline = bpy.data.collections.new('GPU baseline')
candidate = bpy.data.collections.new('GPU candidate')
rig = bpy.data.collections.new('GPU studio')
for col in (baseline, candidate, rig):
    scene.collection.children.link(col)
for obj in originals:
    source.objects.unlink(obj)
    baseline.objects.link(obj)
    if not obj.name.startswith(('GPU fan', 'Fan inlet lip', 'Exposed heatsink fin',
                                'PCIe gold fingers', '8 pin power housing', 'Power terminal cavities')):
        duplicate = obj.copy()
        candidate.objects.link(duplicate)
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

blade = material('Fan molded graphite', (.026,.032,.038), .04, .42)
hub = material('Fan hub polymer', (.014,.018,.022), .04, .53)
al = material('Stacked satin aluminum', (.28,.31,.33), .84, .32)
cu = material('Heat pipe copper', (.48,.23,.09), .82, .28)
gold = material('PCIe plated contact', (.68,.43,.16), .87, .25)
nylon = material('Power header nylon', (.019,.023,.027), .03, .47)
tin = material('Power terminal tin', (.50,.53,.55), .88, .26)
dark = material('Recess black', (.005,.007,.009), .02, .68)

def mesh(name, verts, faces, mat, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    bm = bmesh.new()
    bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(data)
    bm.free()
    data.update()
    if smooth:
        for p in data.polygons: p.use_smooth = True
    obj = bpy.data.objects.new(name, data)
    candidate.objects.link(obj)
    return obj

F = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def box_data(c, s):
    x,y,z=c; a,b,d=(v/2 for v in s)
    return [(x-a,y-b,z-d),(x+a,y-b,z-d),(x+a,y+b,z-d),(x-a,y+b,z-d),
            (x-a,y-b,z+d),(x+a,y-b,z+d),(x+a,y+b,z+d),(x-a,y+b,z+d)]
def boxes(name, items, mat):
    verts=[]; faces=[]
    for center, size in items:
        k=len(verts); verts.extend(box_data(center,size))
        faces.extend(tuple(k+i for i in f) for f in F)
    return mesh(name,verts,faces,mat)

def ring(name, x, y, z, outer, inner, depth, mat, count=40):
    verts=[(x+r*cos(2*pi*i/count), yy, z+r*sin(2*pi*i/count))
           for yy,r in ((y-depth/2,inner),(y-depth/2,outer),(y+depth/2,outer),(y+depth/2,inner))
           for i in range(count)]
    faces=[(b*count+i,b*count+(i+1)%count,((b+1)%4)*count+(i+1)%count,((b+1)%4)*count+i)
           for b in range(4) for i in range(count)]
    return mesh(name,verts,faces,mat)

def disk(name, x,y,z,r,depth,mat,n=32):
    verts=[(x+r*cos(2*pi*i/n),yy,z+r*sin(2*pi*i/n)) for yy in (y-depth/2,y+depth/2) for i in range(n)]
    faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    faces += [(i,i+n,(i+1)%n+n,(i+1)%n) for i in range(n)]
    return mesh(name,verts,faces,mat)

# Fans face -Y. Each blade is a closed, swept and twisted airfoil.
for fan_x in (-.047,.047):
    ring('Fan inlet rim',fan_x,-.025,0,.040,.0375,.002,al)
    ring('Fan inner shroud',fan_x,-.021,0,.0375,.0365,.006,hub)
    disk('Motor housing',fan_x,-.0205,0,.0092,.006,hub)
    disk('Motor cap',fan_x,-.024,0,.0068,.0012,blade)
    ring('Cap machined seam',fan_x,-.0247,0,.0068,.0062,.0003,hub,32)
    verts=[]; faces=[]
    for blade_i in range(7):
        start=len(verts); radial=7; chord=5
        for surface in (-1,1):
            for i in range(radial):
                t=i/(radial-1)
                for j in range(chord):
                    u=j/(chord-1)
                    r=(.0083+(.035-.0083)*t)*(1-.025*t**5*abs(2*u-1)**2)
                    a=2*pi*blade_i/7 + .52*t**1.45 + (u-.5)*(.72-.22*t)
                    yy=-.0208 + (u-.5)*(.0038-.0013*t) - .0007*sin(pi*u) + surface*.00030
                    verts.append((fan_x+r*cos(a),yy,r*sin(a)))
        layer=radial*chord
        for i in range(radial-1):
            for j in range(chord-1):
                a=start+i*chord+j
                faces.extend(((a,a+1,a+1+chord,a+chord),
                              (a+layer+chord,a+layer+chord+1,a+layer+1,a+layer)))
        perimeter=list(range(chord)) + [i*chord+chord-1 for i in range(1,radial)]
        perimeter += [(radial-1)*chord+j for j in range(chord-2,-1,-1)]
        perimeter += [i*chord for i in range(radial-2,0,-1)]
        for a,b in zip(perimeter,perimeter[1:]+perimeter[:1]):
            faces.append((start+a,start+b,start+b+layer,start+a+layer))
    mesh('Swept pitched fan blades',verts,faces,blade,True)
    sv=[]; sf=[]
    for a in (0,2*pi/3,4*pi/3):
        # Radial supports connect the motor to the stationary inner shroud.
        k=len(sv)
        for y in (-.0181,-.0169):
            for r,t in ((.008,-.0012),(.037,-.0012),(.037,.0012),(.008,.0012)):
                sv.append((fan_x+r*cos(a)-t*sin(a),y,r*sin(a)+t*cos(a)))
        sf.extend(tuple(k+i for i in f) for f in F)
    mesh('Stationary motor supports',sv,sf,hub)

# Stacked fins have stepped ends and a relief above the cold plate.
verts=[]; faces=[]
for i in range(75):
    x=-.092+i*.00245
    top=-.0043 if -.029 < x < .003 else -.0015
    outline=[(-.0165,-.0485),(-.0130,-.0485),(-.0130,-.0455),(top,-.0455),
             (top,-.0405),(top,.0405),(top,.0455),(-.0130,.0455),(-.0130,.0485),(-.0165,.0485)]
    k=len(verts); n=len(outline)
    verts.extend((xx,y,z) for xx in (x-.00018,x+.00018) for y,z in outline)
    faces += [tuple(k+j for j in reversed(range(n))),tuple(k+n+j for j in range(n))]
    faces += [(k+j,k+(j+1)%n,k+(j+1)%n+n,k+j+n) for j in range(n)]
mesh('Stamped aluminum fin stack',verts,faces,al)

def pipe(name, points, radius, mat):
    curve=bpy.data.curves.new(name,'CURVE'); curve.dimensions='3D'
    curve.resolution_u=8; curve.bevel_depth=radius; curve.bevel_resolution=2; curve.use_fill_caps=True
    s=curve.splines.new('BEZIER'); s.bezier_points.add(len(points)-1)
    for p,co in zip(s.bezier_points,points):
        p.co=co; p.handle_left_type=p.handle_right_type='AUTO'
    curve.materials.append(mat)
    ob=bpy.data.objects.new(name,curve); candidate.objects.link(ob)
for z,end in ((-.020,-.087),(.020,-.087),(-.033,.083),(.033,.083)):
    pipe('Copper heat pipe', [(-.013,-.004,z*.52),(-.013,-.006,z),
         (end*.65,-.006,z),(end,-.006,z)], .0016, cu)

# Preserve the original keyed substrate and replace only its plated fingers.
items=[]
for side in (-1,1):
    for i in range(80):
        x=-.052+i*.00105
        if -.0435<x<-.0407: continue
        length=.0049 if i in (0,1,78,79) else .0055
        items.append(((x,.008+side*.00084,-.0603+length/2),(.00065,.00010,length)))
boxes('Two-sided PCIe contact fingers',items,gold)

# Header opens toward +Y to meet the existing harness end.
boxes('Power header base',[((.066,.0096,.048),(.020,.002,.012))],nylon)
pitch=.0042
def key_loop(cx,cz,w,h,cut):
    a,b=w/2,h/2
    return [(cx-a+cut,cz-b),(cx+a,cz-b),(cx+a,cz+b),(cx-a+cut,cz+b),
            (cx-a,cz+b-cut),(cx-a,cz-b+cut)]
verts=[]; faces=[]
for row in range(2):
    for col in range(4):
        x=.066+(col-1.5)*pitch; z=.048+(row-.5)*pitch
        outer=key_loop(x,z,.00412,.00412,.00015)
        inner=key_loop(x,z,.0028,.0028,.00070 if (row+col)%3 else .00008)
        k=len(verts); n=len(outer)
        for y,loop in ((.0104,outer),(.0200,outer),(.0200,inner),(.0104,inner)):
            verts.extend((xx,y,zz) for xx,zz in loop)
        faces += [(k+b*n+i,k+b*n+(i+1)%n,k+((b+1)%4)*n+(i+1)%n,k+((b+1)%4)*n+i)
                  for b in range(4) for i in range(n)]
mesh('Keyed power header cavities',verts,faces,nylon)
boxes('Power terminal posts',[((.066+(c-1.5)*pitch,.0154,.048+(r-.5)*pitch),
     (.0007,.006,.0007)) for r in range(2) for c in range(4)],tin)
boxes('Header latch rail',[((.066,.0158,.0534),(.009,.008,.0011)),
     ((.066,.0193,.0540),(.006,.0015,.0012))],nylon)

def aim(obj, point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,point,power,size,color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size; data.color=color
    obj=bpy.data.objects.new(name,data); rig.objects.link(obj); obj.location=pos; aim(obj,point)
def camera(name,pos,point,scale):
    data=bpy.data.cameras.new(name); data.type='ORTHO'; data.ortho_scale=scale
    obj=bpy.data.objects.new(name,data); rig.objects.link(obj); obj.location=pos; aim(obj,point)

light('Key softbox',(.01,-.30,.19),(0,0,0),12,.20,(.90,.95,1))
light('Rim softbox',(-.18,-.03,.12),(0,0,0),8,.14,(1,.88,.75))
light('Fill softbox',(.19,.12,.04),(0,0,0),6,.18,(.84,.91,1))
camera('Fan view',(.20,-.39,.17),(0,-.008,0),.25)
camera('Edge view',(-.03,.14,-.16),(-.010,.008,-.057),.115)
camera('Power view',(.16,.14,.13),(.066,.013,.048),.062)
camera('Fin view',(.14,-.11,-.055),(0,-.009,-.020),.11)
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=16
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=840; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.4
scene.render.image_settings.file_format='PNG'; scene.camera=bpy.data.objects['Fan view']
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'gpu-detail-candidate.blend'))
