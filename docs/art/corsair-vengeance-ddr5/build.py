"""Original, approximate Vengeance DDR5 teaching model. Run with Blender -b -t 2."""
from pathlib import Path
from math import pi
import bpy
from mathutils import Vector, Matrix

out = Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
parts = bpy.data.collections.new('Editable DIMMs')
scene.collection.children.link(parts)

def material(name, color, metal, rough):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return m

pcb = material('Dark solder mask', (.018,.032,.024), .12, .48)
gold = material('Gold plated edge', (.64,.40,.12), .86, .28)
shell = material('Black anodized aluminum', (.012,.015,.017), .65, .36)
inset = material('Brushed graphite inset', (.065,.073,.080), .78, .33)
pattern = material('Stamped triangle relief', (.025,.030,.034), .60, .41)
grain = material('Brushed grain', (.13,.14,.15), .72, .41)
ink = material('Light gray print', (.67,.69,.68), .14, .43)
yellow = material('Yellow print accent', (.55,.47,.035), .18, .43)
chip = material('Molded DRAM package', (.018,.020,.022), .02, .55)
ceramic = material('Ceramic passives', (.27,.22,.15), .12, .50)

def mesh(name, verts, faces, mat, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    ob = bpy.data.objects.new(name, data)
    parts.objects.link(ob)
    if bevel:
        b = ob.modifiers.new('Edge radius', 'BEVEL')
        b.width = bevel
        b.segments = 2
        ob.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return ob

def prism(name, x0, x1, yz, mat, bevel=0):
    n = len(yz)
    verts = [(x,y,z) for x in (x0,x1) for y,z in yz]
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name, verts, faces, mat, bevel)

def rect(name, x0, x1, y0, y1, z0, z1, mat, bevel=0):
    return prism(name,x0,x1,[(y0,z0),(y1,z0),(y1,z1),(y0,z1)],mat,bevel)

def print_text(body, x, y, z, size, side, mat):
    data = bpy.data.curves.new('Printed lettering', 'FONT')
    data.body = body
    data.size = size
    data.align_x = 'CENTER'
    data.materials.append(mat)
    ob = bpy.data.objects.new(('DIMM 1 ' if x < 0 else 'DIMM 2 ')+'Print '+body, data)
    parts.objects.link(ob)
    ob.location = (x,y,z)
    # Text local X follows the length, local Y points up the board.
    ob.rotation_euler = Matrix(((0,0,side),(side,0,0),(0,1,0))).to_euler()

for stick, cx in enumerate((-.0095,.0095), 1):
    prefix = f'DIMM {stick} '
    # A keyed PCB profile with a true edge notch and end retention cutouts.
    outline = [(-.066675,0),(.0048,0),(.0048,.0052),(.0072,.0052),
               (.0072,0),(.066675,0),(.066675,.008),(.0645,.008),
               (.0645,.012),(.066675,.012),(.066675,.026),
               (-.066675,.026),(-.066675,.012),(-.0645,.012),
               (-.0645,.008),(-.066675,.008)]
    prism(prefix+'keyed PCB',cx-.00065,cx+.00065,outline,pcb,.00007)
    # Batched flat contact pads on both faces, clear of the key.
    verts, faces = [], []
    for side in (-1,1):
        x = cx+side*.00072
        for i in range(144):
            y = -.0608+i*.00085
            if .0044 < y < .0076: continue
            k = len(verts)
            verts += [(x,y-.00026,.00018),(x,y+.00026,.00018),
                      (x,y+.00026,.0032),(x,y-.00026,.0032)]
            faces.append(tuple(k+j for j in ((0,1,2,3) if side>0 else (3,2,1,0))))
    mesh(prefix+'edge contacts',verts,faces,gold)
    # Packages and capacitors remain separate from the removable spreaders.
    for side in (-1,1):
        for j in range(8):
            y = -.0525+j*.015
            a,b = sorted((cx+side*.00069,cx+side*.00118))
            rect(prefix+'DRAM',a,b,y-.006,y+.006,.009,.019,chip,.00013)
        for j in range(12):
            y = -.055+j*.0095
            a,b = sorted((cx+side*.00069,cx+side*.00098))
            rect(prefix+'decoupler',a,b,y-.0006,y+.0006,.0056,.0063,ceramic,.00006)
        a,b = sorted((cx+side*.00069,cx+side*.00115))
        rect(prefix+'PMIC',a,b,-.002,.002,.020,.024,chip,.00012)
        # Sloped shoulders and shallow stamped lower field.
        profile = [(-.065,.0058),(.065,.0058),(.0665,.028),
                   (.063,.0335),(.048,.035),(-.048,.035),
                   (-.064,.032),(-.0665,.028)]
        a,b = sorted((cx+side*.00165,cx+side*.00345))
        prism(prefix+'aluminum spreader',a,b,profile,shell,.00038)
        # Raised triangular stamp field, batched to avoid many draw calls.
        verts, faces = [], []
        for row in range(4):
            z = .008+row*.0031
            for col in range(34):
                y = -.060+col*.0036+(row%2)*.0018
                if abs(y)<.029 and z>.012: continue
                x = cx+side*.00348
                k = len(verts)
                verts += [(x,y-.00095,z+.0009),(x,y+.00095,z+.0009),(x,y,z-.00065)]
                faces.append((k,k+1,k+2) if side>0 else (k+2,k+1,k))
        mesh(prefix+'stamped triangles',verts,faces,pattern)
        a,b = sorted((cx+side*.00346,cx+side*.00369))
        prism(prefix+'brushed trapezoid',a,b,[(-.025,.017),(.025,.017),
              (.031,.031),(-.031,.031)],inset,.00012)
        verts, faces = [], []
        for j in range(17):
            z = .0176+j*.00075
            x = cx+side*.00371
            w = .024+(z-.017)*.4
            k=len(verts)
            verts += [(x,-w,z),(x,w,z),(x,w,z+.000025),(x,-w,z+.000025)]
            faces.append((k,k+1,k+2,k+3) if side>0 else (k+3,k+2,k+1,k))
        mesh(prefix+'brushing lines',verts,faces,grain)
        print_text('VENGEANCE',cx+side*.00375,0,.021,.0056,side,ink)
        rect(prefix+'accent',*sorted((cx+side*.00376,cx+side*.00380)),
             -.002,.002,.0203,.02055,yellow)
    rect(prefix+'top bridge',cx-.0032,cx+.0032,-.061,.061,.032,.0345,shell,.00035)

def aim(ob, point):
    ob.rotation_euler=(Vector(point)-ob.location).to_track_quat('-Z','Y').to_euler()

rig = bpy.data.collections.new('Studio')
scene.collection.children.link(rig)
def light(name, pos, power, size):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.size=size
    ob=bpy.data.objects.new(name,data)
    rig.objects.link(ob)
    ob.location=pos
    aim(ob,(0,0,.015))
light('Key',(.12,-.10,.16),7,.13)
light('Fill',(-.10,-.05,.09),4,.10)
light('Rim',(.02,.12,.12),5,.10)
camdata=bpy.data.cameras.new('Product camera')
cam=bpy.data.objects.new('Product camera',camdata)
rig.objects.link(cam)
camdata.type='ORTHO'
camdata.ortho_scale=.195
cam.location=(.15,-.15,.12)
aim(cam,(0,0,.015))
scene.camera=cam
scene.render.engine='CYCLES'
scene.cycles.samples=16
scene.render.resolution_x=900
scene.render.resolution_y=650
scene.render.resolution_percentage=100
scene.world.color=(.12,.12,.12)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'vengeance-ddr5.blend'))

# Flatten evaluated meshes by material for the runtime GLB. Apply the same
# basis and 6.35 scene scaling as the existing V4.2 DIMM export.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for ob in list(parts.objects):
    ev=ob.evaluated_get(deps)
    data=ev.to_mesh()
    if not data: continue
    transform=basis @ ev.matrix_world
    remap={}
    for poly in data.polygons:
        name=data.materials[poly.material_index].name
        stick='DIMM 1' if ob.name.startswith('DIMM 1') else 'DIMM 2'
        verts,faces=batches.setdefault((stick,name),([],[]))
        local=remap.setdefault(name,{})
        face=[]
        for i in poly.vertices:
            if i not in local:
                local[i]=len(verts)
                verts.append(tuple(transform @ data.vertices[i].co))
            face.append(local[i])
        faces.append(face)
    ev.to_mesh_clear()
export=bpy.data.collections.new('Runtime export')
scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
for (stick,name),(verts,faces) in batches.items():
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(bpy.data.materials[name])
    data.update()
    ob=bpy.data.objects.new(stick+' / '+name,data)
    export.objects.link(ob)
    ob.select_set(True)
bpy.context.view_layer.objects.active=ob
bpy.ops.export_scene.gltf(filepath=str(out/'vengeance-ddr5.glb'),export_format='GLB',use_selection=True,export_yup=True)
# Keep the export copies out of the render.
export.hide_render=True
parts.hide_render=False
for name,pos in [('angle',(.15,-.15,.12)),('edge',(.12,-.14,.055))]:
    cam.location=pos
    aim(cam,(0,0,.015))
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
