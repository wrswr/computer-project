from pathlib import Path
import bpy
from math import sin, cos, pi
from mathutils import Vector
out=Path(__file__).resolve().parent
base=(out.parent/'arc-a380-single-fan'/'build.py').read_text()
exec(base[base.index('bpy.context.preferences'):base.index('# Coordinates')])
out=Path(__file__).resolve().parent
trim=material('Graphite brushed ribs',(.065,.07,.078),.45,.38)
def surface(name, verts, faces, mat, smooth=False):
    m=bpy.data.meshes.new(name); m.from_pydata(verts,[],faces); m.update()
    o=bpy.data.objects.new(name,m); bpy.context.collection.objects.link(o)
    finish(o,name,mat,0)
    if smooth:
        for p in m.polygons: p.use_smooth=True
    return o
box('Exposed PCB', (0,0,-.015),(.181,.112,.0016),pcb)
box('PCIe tongue',(-.025,-.06,-.015),(.072,.013,.0016),pcb)
for i in range(40):
    box('Gold finger',(-.059+i*.0017,-.061,-.0141),(.0011,.009,.00015),gold,0)
# Rear PCB solder pads and surface mount parts, without a backplate.
from random import Random
rng=Random(47)
for gx,gy,cols,rows in [(-.075,-.038,5,4),(-.022,-.035,6,5),(.043,-.04,4,5),(-.072,.025,7,2),(.026,.024,7,3)]:
    for row in range(rows):
        for col in range(cols):
            x=gx+col*.004; y=gy+row*.004
            box('Rear solder pad',(x,y,-.0160),(.0018,.0011,.0003),silver,0)
            if rng.random()<.55:
                box('Rear SMD',(x+.002,y,-.0165),(.0016,.0010,.0008),rubber,.00015)
for x in (-.078,-.05,-.022,.006,.034,.062):
    cylinder('Mount screw',x,.047,-.0167,.0018,.001,silver)
box('Heatsink base',(0,0,-.010),(.166,.102,.007),silver)
for i in range(45):
    box('Aluminum fin',(-.081+i*.0037,0,-.001),(.0008,.102,.019),silver,.00012)
# A continuous sculpted shroud with offset circular opening and diagonal ribs.
cx=.008; n=96; verts=[]; faces=[]
for layer in range(5):
    for i in range(n):
        a=2*pi*i/n; dx=cos(a); dy=sin(a)
        edge=min((.095-cx)/dx if dx>0 else (-.095-cx)/dx,
                 .062/abs(dy) if abs(dy)>1e-8 else 1)
        r=[.047,.049,edge-.0012,edge,edge][layer]
        z=[.014,.017,.017,.015,.007][layer]
        verts.append((cx+r*dx,r*dy,z))
for l in range(4):
    for i in range(n):
        j=(i+1)%n
        faces.append((l*n+i,l*n+j,(l+1)*n+j,(l+1)*n+i))
surface('Molded diagonal shroud',verts,faces,black)
# Diagonal molded grooves follow the face outside the circular intake.
verts=[]; faces=[]
for line in range(-100,101):
    intercept=line*.0012
    for step in range(120):
        y=-.059+step*.00098
        x=intercept+y*1.05
        if abs(x)>.091 or (x-cx)**2+y*y < .050**2: continue
        i=len(verts)
        verts.extend([(x-.00010,y,.01712),(x+.00010,y,.01712),
                      (x+.00105,y+.00098,.01712),(x+.00085,y+.00098,.01712)])
        faces.append((i,i+1,i+2,i+3))
surface('Diagonal brushed molding',verts,faces,trim)
verts=[]; faces=[]
for intercept in (-.12,-.085,-.045,.045,.085,.12):
    for step in range(118):
        y=-.059+step*.001
        x=intercept+y*1.05
        if abs(x)>.088 or (x-cx)**2+y*y < .052**2: continue
        i=len(verts)
        verts.extend([(x-.0012,y,.01735),(x+.0012,y,.01735),
                      (x+.00225,y+.001,.01735),(x-.00015,y+.001,.01735)])
        faces.append((i,i+1,i+2,i+3))
surface('Diagonal recessed band accents',verts,faces,rubber)
for k in range(9):
    verts=[]; faces=[]
    for t in range(17):
        u=t/16; r=.012+u*.033
        for s in range(5):
            q=s/4
            a=2*pi*k/9 + .73*u + q*(.49-.12*u)
            verts.append((cx+r*cos(a),r*sin(a),.013+.0035*q+.0015*sin(pi*u)*sin(pi*q)))
    for t in range(16):
        for s in range(4):
            i=t*5+s; faces.append((i,i+1,i+6,i+5))
    blade=surface('Curved pitched blade',verts,faces,rubber,True)
    mod=blade.modifiers.new('Blade wall','SOLIDIFY'); mod.thickness=.00055
cylinder('Motor hub',cx,0,.016,.013,.008,rubber)
cylinder('Hub cap',cx,0,.0203,.0105,.001,trim)
bpy.ops.object.text_add(location=(cx-.008,-.001,.0211))
text=bpy.context.object
text.data.body='PC WORLD'; text.data.size=.0028
bpy.ops.object.convert(target='MESH')
bpy.context.object.data.materials.append(silver)
for x,y in [(-.088,.052),(-.088,-.052),(.088,.052),(.088,-.052)]:
    cylinder('Recess screw',x,y,.017,.0018,.001,silver)
box('8 pin socket',(-.056,.052,.005),(.023,.014,.014),rubber)
# Bracket built from strips around four actual openings, facing -X.
for z in (-.017,.016):
    box('Bracket rail',(-.095,0,z),(.0018,.12,.003),silver,.0003)
for j in range(5):
    box('Bracket divider',(-.095,-.056+j*.028,0),(.0018,.006,.032),silver,.0003)
box('HDMI inner tongue',(-.095,-.042,0),(.001,.015,.003),rubber)
for y in (-.014,.014,.042):
    box('DP inner tongue',(-.095,y,0),(.001,.016,.003),rubber)
box('Bracket mounting tab',(-.097,.058,-.001),(.008,.008,.034),silver)
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.engine='CYCLES'; scene.cycles.samples=20
scene.world.color=(.15,.15,.15)
def aim(obj,point):
    obj.rotation_euler=(Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(loc,energy,size):
    bpy.ops.object.light_add(type='AREA',location=loc)
    ob=bpy.context.object; ob.data.energy=energy; ob.data.shape='DISK'; ob.data.size=size
    aim(ob,(0,0,0))
light((.05,-.15,.24),.85,.18)
light((-.16,.09,.16),.55,.13)
light((.08,.14,.08),.30,.10)
light((-.05,.07,-.20),.7,.14)
bpy.ops.object.camera_add(location=(.16,-.21,.29))
cam=bpy.context.object; aim(cam,(0,0,0)); cam.data.type='ORTHO'; cam.data.ortho_scale=.25
scene.camera=cam; scene.render.resolution_x=800; scene.render.resolution_y=600
scene.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=str(out/'arc-v2.blend'))
meshes=[o for o in scene.objects if o.type=='MESH']
bpy.ops.object.select_all(action='DESELECT')
for o in meshes: o.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(out/'arc-v2.glb'),export_format='GLB',use_selection=True,export_apply=True)
bpy.ops.object.select_all(action='DESELECT')
for name,loc in [('front',(.16,-.21,.29)),('back',(.13,-.17,-.28)),('angle',(-.24,-.12,.13))]:
    cam.location=loc; aim(cam,(0,0,0))
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
