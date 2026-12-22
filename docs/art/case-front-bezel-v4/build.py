"""Add a substantial folded intake bezel and recessed fan guide rings to V3."""
from math import cos, sin, tau
from pathlib import Path
import bpy
import bmesh

OUT = Path(__file__).resolve().parent
SOURCE = OUT.parent / 'case-fan-detail-v3' / 'case-fan-detail-v3.blend'
RUNTIME = OUT.parents[2] / 'public' / 'models' / 'real-pc-case-front-bezel-v4'
RUNTIME.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
scene = bpy.context.scene
baseline = bpy.data.collections['Case fan detail candidate']
baseline.name = 'Case front bezel V3 baseline'
candidate = bpy.data.collections.new('Case front bezel V4 candidate')
scene.collection.children.link(candidate)

# Duplicate the complete current V3 so the old case candidate remains intact
# and can serve as the before state for the requested art comparison.
for obj in list(baseline.objects):
    duplicate = obj.copy()
    if obj.type == 'MESH':
        duplicate.data = obj.data.copy()
    candidate.objects.link(duplicate)

def material(name, color, metallic, roughness):
    result = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1.0)
    result.use_nodes = True
    shader = next(node for node in result.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1.0)
    shader.inputs['Metallic'].default_value = metallic
    shader.inputs['Roughness'].default_value = roughness
    return result

stamped_steel = material('Graphite folded intake steel · original', (0.075, 0.091, 0.105), 0.68, 0.34)
edge_aluminium = material('Machined intake edge · original', (0.24, 0.28, 0.30), 0.82, 0.25)
guide_dark = bpy.data.materials['Graphite polymer']

def finish(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()

def box(name, center, size, mat, bevel):
    x, y, z = center
    a, b, c = (value / 2 for value in size)
    verts = [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
             (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    bevel_mod = obj.modifiers.new('Folded sheet edge radius', 'BEVEL')
    bevel_mod.width = bevel
    bevel_mod.segments = 3
    obj.modifiers.new('Weighted edge normals', 'WEIGHTED_NORMAL')
    return obj

def annulus_x(name, cy, cz, outer, inner, x0, x1, mat, sides=40):
    verts, faces = [], []
    for x, radius in ((x0, outer), (x0, inner), (x1, outer), (x1, inner)):
        for i in range(sides):
            angle = tau * i / sides
            verts.append((x, cy + radius*cos(angle), cz + radius*sin(angle)))
    for i in range(sides):
        j = (i + 1) % sides
        faces.extend(((i,j,sides+j,sides+i),
                      (2*sides+i,3*sides+i,3*sides+j,2*sides+j),
                      (sides+i,sides+j,3*sides+j,3*sides+i)))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

# The source front sheet occupies x≈0.212, y=±0.226, z=±0.114. Keep the new
# outermost face at x=0.212 and stay within the same case envelope. Four broad
# folded bars create a real frame around the existing perforation field.
front_x = 0.2108
bar_depth = 0.0024
for y in (-0.219, 0.219):
    box('Continuous folded intake bezel · upper/lower', (front_x, y, 0),
        (bar_depth, 0.014, 0.228), stamped_steel, 0.0013)
for z in (-0.108, 0.108):
    box('Continuous folded intake bezel · left/right', (front_x, 0, z),
        (bar_depth, 0.424, 0.014), stamped_steel, 0.0013)

# A narrow bright return catches the studio key light and separates the broad
# powder-coated bezel from the hex mesh. It is a finish edge, not a new panel.
for y in (-0.210, 0.210):
    box('Rolled satin intake return · upper/lower', (0.2101, y, 0),
        (0.0010, 0.0015, 0.197), edge_aluminium, 0.00035)
for z in (-0.098, 0.098):
    box('Rolled satin intake return · left/right', (0.2101, 0, z),
        (0.0010, 0.398, 0.0015), edge_aluminium, 0.00035)

# Recessed inner rings sit behind the hex sheet and in front of the three fan
# frames. They make the mesh/fan depth legible while preserving each fan's
# existing centre and mount spacing. This is an original generic duct detail.
for index, cy in enumerate((-0.125, 0.0, 0.125), start=1):
    annulus_x(f'Recessed fan intake guide {index}', cy, 0, 0.0565, 0.0525,
              0.1988, 0.2012, guide_dark)

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 1000
scene.render.resolution_y = 760
scene.render.resolution_percentage = 100
scene.camera = bpy.data.objects['Angle']
baseline.hide_render = True
candidate.hide_render = False
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'case-front-bezel-v4.blend'))
