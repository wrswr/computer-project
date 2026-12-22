"""Add three generic 120 mm fan mounting and 3-pin lead details to the case candidate."""
from math import cos, pi, sin, tau
from pathlib import Path
import bpy
import bmesh
from mathutils import Vector

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
source = bpy.data.collections['Case candidate']
source.name = 'Case fan baseline'
candidate = bpy.data.collections.new('Case fan detail candidate')
scene.collection.children.link(candidate)

# Duplicate the complete current case candidate so the prior intake mesh and all
# existing part positions remain intact in both comparison states.
for obj in list(source.objects):
    duplicate = obj.copy()
    if obj.type == 'MESH':
        duplicate.data = obj.data.copy()
    candidate.objects.link(duplicate)

rubber = bpy.data.materials['Rubber isolation pads']
polymer = bpy.data.materials['Graphite polymer']
metal = bpy.data.materials['Satin anodized aluminum']
cable_material = bpy.data.materials.new('Fan cable black elastomer')
cable_material.diffuse_color = (0.012, 0.014, 0.016, 1)
cable_material.use_nodes = True
cable_bsdf = cable_material.node_tree.nodes.get('Principled BSDF')
cable_bsdf.inputs['Base Color'].default_value = (0.012, 0.014, 0.016, 1)
cable_bsdf.inputs['Roughness'].default_value = .82

def finish(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def annulus_x(name, cy, cz, outer, inner, x0, x1, material, sides=16):
    verts, faces = [], []
    for x, radius in ((x0,outer),(x0,inner),(x1,outer),(x1,inner)):
        for i in range(sides):
            angle = tau * i / sides
            verts.append((x, cy + radius*cos(angle), cz + radius*sin(angle)))
    for i in range(sides):
        j = (i+1) % sides
        faces.extend(((i,j,sides+j,sides+i),
                      (2*sides+i,3*sides+i,3*sides+j,2*sides+j),
                      (sides+i,sides+j,3*sides+j,3*sides+i)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

def box(name, center, size, material):
    x,y,z = center
    a,b,c = (v/2 for v in size)
    verts = [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
             (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

def ribbon(name, points, width=.0024, thickness=.00035):
    points = [Vector(point) for point in points]
    verts, faces = [], []
    for i, point in enumerate(points):
        direction = (points[min(i+1,len(points)-1)] - points[max(i-1,0)]).normalized()
        lateral = direction.cross(Vector((1,0,0)))
        if lateral.length < .01:
            lateral = direction.cross(Vector((0,1,0)))
        lateral.normalize()
        normal = direction.cross(lateral).normalized()
        for side, depth in ((1,1),(-1,1),(-1,-1),(1,-1)):
            verts.append(tuple(point + lateral*(side*width/2) + normal*(depth*thickness/2)))
    for i in range(len(points)-1):
        for j in range(4):
            faces.append((i*4+j, i*4+(j+1)%4, (i+1)*4+(j+1)%4, (i+1)*4+j))
    faces.extend([(3,2,1,0), tuple(range((len(points)-1)*4,len(points)*4))])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(cable_material)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

def dark_socket(name, x, y, z):
    verts, faces = [], []
    sides = 8
    radius = .00058
    for zz in (z, z + .00022):
        for i in range(sides):
            a = tau*i/sides
            verts.append((x + radius*cos(a), y + radius*sin(a), zz))
    faces.extend((i,(i+1)%sides,(i+1)%sides+sides,i+sides) for i in range(sides))
    faces.append(tuple(range(sides,2*sides)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(polymer)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)

fan_centers = (-.125, 0, .125)
for fan_index, cy in enumerate(fan_centers, start=1):
    # 105 mm teaching mount spacing for each 120 mm case fan.
    for y_sign in (-1,1):
        for z_sign in (-1,1):
            mount_y = cy + y_sign*.0525
            mount_z = z_sign*.0525
            annulus_x(f'Fan {fan_index} elastomer isolator', mount_y, mount_z,
                      .0045, .00245, .19615, .19720, rubber, 16)
            # Thin satin annulus stands in for a recessed fastener head without
            # inventing a screw standard or pin layout.
            annulus_x(f'Fan {fan_index} mount fastener rim', mount_y, mount_z,
                      .00225, .00072, .19705, .19855, metal, 12)

    # Short visible flat lead and 3-position housing. The vendor sheet lists a
    # 500 mm ribbon cable, but the in-case visual lead is intentionally shortened.
    route = [(.1808,cy,.014),(.1795,cy+.007,.020),(.1760,cy+.014,.027),
             (.1710,cy+.022,.034),(.1650,cy+.030,.040)]
    ribbon(f'Fan {fan_index} black ribbon lead', route)
    plug_center = (.1650,cy+.030,.046)
    box(f'Fan {fan_index} 3-pin connector housing', plug_center,
        (.0090,.0065,.0120), polymer)
    end_z = plug_center[2] + .006
    for pin in (-.0021,0,.0021):
        dark_socket(f'Fan {fan_index} connector cavity', plug_center[0]+pin,
                    plug_center[1], end_z+.00015)

# Render current and updated case with the same camera pair. A removable front
# intake sheet is hidden only for the detail camera so the fan mounting can be read.
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.resolution_percentage = 100

camera = bpy.data.cameras.new('Fan close-up')
camera.type = 'ORTHO'
camera.ortho_scale = .17
camera_obj = bpy.data.objects.new('Fan close-up', camera)
scene.collection.objects.link(camera_obj)
camera_obj.location = (.62, .006, .004)
target = Vector((.185, 0, 0))
camera_obj.rotation_euler = (target-Vector(camera_obj.location)).to_track_quat('-Z','Y').to_euler()

grilles = [obj for collection in (source,candidate) for obj in collection.objects
           if obj.name.startswith('Punched front intake sheet') or obj.name.startswith('Staggered hex perforated intake sheet')]
for obj in grilles:
    obj.hide_render = True

for state in ('before','after'):
    source.hide_render = state != 'before'
    candidate.hide_render = state != 'after'
    scene.camera = camera_obj
    scene.render.filepath = str(OUT / f'{state}-fan-close.png')
    bpy.ops.render.render(write_still=True)
    scene.camera = bpy.data.objects['Angle']
    for obj in grilles:
        obj.hide_render = False
    scene.render.filepath = str(OUT / f'{state}-case-angle.png')
    bpy.ops.render.render(write_still=True)
    for obj in grilles:
        obj.hide_render = True

for obj in grilles:
    obj.hide_render = False
source.hide_render = True
candidate.hide_render = False
bpy.context.scene.camera = bpy.data.objects['Angle']
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'case-fan-detail-v3.blend'))
