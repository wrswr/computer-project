"""Offline, isolated ATX VRM and power-header study. Run inside Blender.

Load docs/art/atx-vrm-refinement/source-board.blend as the input file.
All outputs are written beside this script. No game files are modified.
"""
from pathlib import Path
from math import pi, sin, cos
import bpy
from mathutils import Vector, Matrix

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
bpy.context.preferences.filepaths.save_version = 0
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 20
scene.cycles.use_denoising = False
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 880
scene.render.resolution_y = 680
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -1.4
scene.render.image_settings.file_format = 'PNG'

studio = bpy.data.collections.get('12 Studio')
if studio:
    studio.hide_render = True
rig = bpy.data.collections.new('Candidate studio')
scene.collection.children.link(rig)

def aim(obj, point):
    obj.rotation_euler = (Vector(point) - obj.location).to_track_quat('-Z', 'Y').to_euler()

def light(name, position, target, energy, size, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size, data.color = energy, 'DISK', size, color
    obj = bpy.data.objects.new(name, data)
    rig.objects.link(obj)
    obj.location = position
    aim(obj, target)

def camera(name, position, target, scale):
    data = bpy.data.cameras.new(name)
    data.type, data.ortho_scale = 'ORTHO', scale
    obj = bpy.data.objects.new(name, data)
    rig.objects.link(obj)
    obj.location = position
    aim(obj, target)
    return obj

light('Broad neutral key', (-.19, .16, .24), (-.03, .075, 0), 8, .18, (.92, .96, 1))
light('Warm edge', (.14, .20, .14), (0, .09, 0), 4, .12, (1, .88, .75))
light('Soft fill', (.14, -.07, .22), (0, .06, 0), 5, .18, (.83, .91, 1))
views = [
    ('vrm', camera('VRM close view', (-.15, .015, .25), (-.034, .082, .004), .165)),
    ('connectors', camera('Power close view', (.19, .01, .20), (.105, .055, .003), .074)),
    ('eps', camera('EPS close view', (-.005, .20, .18), (-.056, .143, .004), .065)),
]

def render_views(prefix):
    for name, cam in views:
        scene.camera = cam
        scene.render.filepath = str(OUT / f'{prefix}-{name}.png')
        bpy.ops.render.render(write_still=True)

vrm = bpy.data.collections['05 VRM and heatsinks']
power = bpy.data.collections['07 Power connectors']
baseline = bpy.data.collections.new('Baseline VRM and power - comparison only')
scene.collection.children.link(baseline)
for obj in list(vrm.objects):
    if not obj.name.startswith(('Rear IO armor', 'IO armor')):
        baseline.objects.link(obj)
        vrm.objects.unlink(obj)
for obj in list(power.objects):
    baseline.objects.link(obj)
    power.objects.unlink(obj)
baseline.hide_render = True
baseline.hide_viewport = True

def material(name, rgb, metal, rough):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    p = mat.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return mat

anodized = material('VRM anodized graphite', (.065, .074, .082), .78, .31)
cutmetal = material('VRM machined edge', (.22, .24, .25), .83, .29)
ferrite = material('VRM ferrite compound', (.066, .074, .078), .12, .62)
stage = material('VRM molded power stage', (.018, .021, .024), .06, .48)
nylon = material('Power glass-filled nylon', (.023, .028, .032), .02, .47)
recess = material('Power recess', (.007, .008, .009), .03, .68)
tin = material('Power tinned contacts', (.53, .55, .56), .88, .26)
gold = bpy.data.materials['ENIG contact gold']

def mesh(name, verts, faces, mat, col, radius=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    obj = bpy.data.objects.new(name, data)
    col.objects.link(obj)
    if radius:
        bevel = obj.modifiers.new('Edge radius', 'BEVEL')
        bevel.width, bevel.segments = radius, 2
        bevel.harden_normals = True
        normal = obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
        normal.keep_sharp = True
    return obj

FACES = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]

def box(name, center, size, mat, col, radius=0):
    x,y,z = center
    a,b,c = (v/2 for v in size)
    verts = [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
             (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
    return mesh(name, verts, FACES, mat, col, radius)

def prism(name, outline, low, high, mat, col, radius=0):
    n = len(outline)
    verts = [(x,y,z) for z in (low, high) for x,y in outline]
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name, verts, faces, mat, col, radius)

def round_part(name, x, y, z, radius, height, mat, col, sides=24):
    outline = [(x+radius*cos(2*pi*i/sides), y+radius*sin(2*pi*i/sides)) for i in range(sides)]
    return prism(name, outline, z-height/2, z+height/2, mat, col, min(.00012, height*.15))

def clipped(cx, cy, w, h, cut):
    a,b = w/2,h/2
    return [(cx-a+cut,cy-b),(cx+a,cy-b),(cx+a,cy+b),
            (cx-a+cut,cy+b),(cx-a,cy+b-cut),(cx-a,cy-b+cut)]

# Two stepped extrusions, held above the power stages by a contact pad.
for name, x, y, w, h in [('Left',-.088,.073,.032,.112), ('Top',-.018,.130,.105,.019)]:
    box(name+' thermal pad', (x,y,.00465), (w*.82,h*.92,.0007), stage, vrm, .00015)
    box(name+' aluminum base', (x,y,.0074), (w,h,.0048), anodized, vrm, .0009)
    count = 8 if name == 'Left' else 6
    for i in range(count):
        if name == 'Left':
            yy = y-h/2+(i+.5)*h/count
            outline = clipped(x,yy,w*.94,h/count*.83,.0012)
        else:
            xx = x-w/2+(i+.5)*w/count
            outline = clipped(xx,y,w/count*.82,h*.94,.0011)
        prism(name+' machined fin', outline, .0097, .0152, anodized, vrm, .00055)
    for sign in (-1, 1):
        sx = x if name == 'Left' else x+sign*w*.42
        sy = y+sign*h*.43 if name == 'Left' else y
        round_part(name+' mounting collar', sx,sy,.0153,.0015,.00055,cutmetal,vrm)
        box(name+' screw recess', (sx,sy,.01560), (.0015,.00030,.00008),recess,vrm)
        box(name+' screw recess cross', (sx,sy,.01561), (.00030,.0015,.00008),recess,vrm)

# Illustrative stage/choke placement; no electrical phase assignment is implied.
positions = [(-.0755,.022+i*.0088) for i in range(12)] + [(-.045+i*.016,.125) for i in range(4)]
for i,(x,y) in enumerate(positions):
    box('Power stage package', (x,y,.0025), (.0051,.0055,.0026),stage,vrm,.00032)
    for sign in (-1,1):
        box('Power stage solder terminal', (x+sign*.00255,y,.0013), (.00065,.0043,.0005),tin,vrm,.0001)
    if i < 12:
        yy = y
        box('Ferrite choke', (-.063,yy,.0029), (.0062,.0063,.0041),ferrite,vrm,.00055)
        box('Choke top face', (-.063,yy,.00496), (.0048,.0048,.00016),anodized,vrm,.00012)
        for s in (-1,1):
            box('Choke terminal', (-.063+s*.0031,yy,.00135), (.0008,.0045,.00055),tin,vrm)
        round_part('Capacitor sleeve',-.053,yy,.0037,.00215,.0058,stage,vrm)
        round_part('Capacitor vent cap',-.053,yy,.0067,.0019,.00035,tin,vrm)
        box('Cap vent score',(-.053,yy,.00689),(.0025,.00023,.00006),recess,vrm)
    else:
        box('Upper rail choke', (x,.114,.0029), (.0062,.0062,.0041),ferrite,vrm,.00055)

# Keyed hollow sockets, with separate bottom, contact springs and latch ramp.
def socket(name, cx, cy, columns, rows, angle):
    pitch = .0042
    def xy(x,y):
        return (cx+x*cos(angle)-y*sin(angle), cy+x*sin(angle)+y*cos(angle))
    def obox(label, x,y,z, sx,sy,sz, mat, bevel=0):
        px,py=xy(x,y)
        dims=(sx,sy,sz) if abs(cos(angle))>.5 else (sy,sx,sz)
        return box(name+' '+label,(px,py,z),dims,mat,power,bevel)
    width, height = columns*pitch+.0018, rows*pitch+.0018
    obox('base',0,0,.00165,width,height,.0017,nylon,.00025)
    for row in range(rows):
        for col in range(columns):
            x,y=(col-(columns-1)/2)*pitch,(row-(rows-1)/2)*pitch
            px,py=xy(x,y)
            keyed = (row+col*2)%4 in (1,2)
            # Paired teaching key profiles, not a pinout or a manufacturer key map.
            outer = clipped(px,py,.00412,.00412,.00020)
            inner = clipped(px,py,.00285,.00285,.00083 if keyed else .00010)
            n=len(outer)
            outer_lip = [(px+(xx-px)*.96,py+(yy-py)*.96) for xx,yy in outer]
            inner_lip = [(px+(xx-px)*1.07,py+(yy-py)*1.07) for xx,yy in inner]
            profile = ((.00245,outer),(.00737,outer),(.0075,outer_lip),
                       (.0075,inner_lip),(.00737,inner),(.00245,inner))
            verts=[(xx,yy,z) for z,loop in profile for xx,yy in loop]
            faces=[(j+b*n,(j+1)%n+b*n,(j+1)%n+((b+1)%len(profile))*n,j+((b+1)%len(profile))*n)
                   for b in range(len(profile)) for j in range(n)]
            mesh(name+' keyed cavity',verts,faces,nylon,power)
            obox('contact floor',x,y,.00265,.0025,.0025,.0002,recess)
            for sign in (-1,1):
                obox('spring contact',x+sign*.00075,y,.00465,.00035,.00135,.0030,tin)
            obox('solder land',x,y,.00091,.0021,.0021,.00012,gold)
    obox('latch rail',0,height/2+.00035,.0058,width*.46,.00075,.0020,nylon,.00016)
    obox('latch ramp',0,height/2+.00065,.0067,width*.26,.0009,.00065,nylon,.00015)

socket('ATX24',.113,.055,12,2,pi/2)
socket('EPS8',-.050,.145,4,2,0)
socket('EPS4',-.066,.145,2,2,0)

scene.camera = views[0][1]
scene.render.filepath = str(OUT / 'after-vrm.png')
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'atx-vrm-candidate.blend'))
