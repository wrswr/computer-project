"""Add a real-form AC inlet and switch detail to the PSU PBR teaching candidate."""
from pathlib import Path
import bpy
import bmesh

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.resolution_percentage = 100
scene.cycles.samples = 24
scene.cycles.use_denoising = True

candidate = bpy.data.collections['PSU candidate']
base = bpy.data.collections['PSU baseline']
camera = bpy.data.objects['AC']
scene.camera = camera
base.hide_render = True
candidate.hide_render = False

def render(path):
    scene.render.filepath = str(OUT / path)
    bpy.ops.render.render(write_still=True)

# Capture the v1 PBR candidate with the same camera and lighting used below.
if not (OUT / 'before-rear.png').exists():
    render('before-rear.png')

def material(name, color, metallic, roughness):
    item = bpy.data.materials.get(name)
    if item is None:
        item = bpy.data.materials.new(name)
        item.use_nodes = True
    bsdf = next(node for node in item.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return item

shell = material('RM850x study | dark polymer', (.018, .022, .026), .08, .46)
recess = material('RM850x study | connector well', (.004, .006, .008), .02, .62)
contact = material('RM850x study | recessed contact', (.38, .40, .39), .72, .30)
fastener = material('RM850x study | zinc fastener', (.24, .27, .29), .76, .28)

def rounded_loop(yc, zc, width, height, radius, segments=4):
    # Counter-clockwise when viewed from +X, yielding stable outward normals.
    points = []
    corners = [
        (yc + width / 2 - radius, zc + height / 2 - radius, 0),
        (yc - width / 2 + radius, zc + height / 2 - radius, 90),
        (yc - width / 2 + radius, zc - height / 2 + radius, 180),
        (yc + width / 2 - radius, zc - height / 2 + radius, 270),
    ]
    import math
    for cy, cz, start in corners:
        for step in range(segments + 1):
            angle = math.radians(start + step * 90 / segments)
            points.append((cy + radius * math.cos(angle), cz + radius * math.sin(angle)))
    return points

def finish_mesh(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    uv = mesh.uv_layers.new(name='Surface')
    for poly in mesh.polygons:
        axis = max(range(3), key=lambda idx: abs(poly.normal[idx]))
        axes = [idx for idx in range(3) if idx != axis]
        for loop_index in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uv.data[loop_index].uv = (co[axes[0]] * 12, co[axes[1]] * 12)

def plate(name, yc, zc, width, height, radius, x_back, x_front, mat):
    loop = rounded_loop(yc, zc, width, height, radius)
    count = len(loop)
    verts = [(x_back, y, z) for y, z in loop] + [(x_front, y, z) for y, z in loop]
    # Loop is CCW in YZ. The visible front faces toward -X, so reverse it.
    faces = [tuple(reversed(range(count))), tuple(range(count, count * 2))]
    faces.extend((i, (i + 1) % count, (i + 1) % count + count, i + count) for i in range(count))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    for poly in mesh.polygons:
        poly.use_smooth = False
    return obj

def ring_frame(name, yc, zc, outer_width, outer_height, inner_width, inner_height,
               radius, x_back, x_front, mat):
    outer = rounded_loop(yc, zc, outer_width, outer_height, radius)
    inner = rounded_loop(yc, zc, inner_width, inner_height,
                         min(radius * inner_width / outer_width, inner_width / 3))
    count = len(outer)
    verts = ([(x_back, y, z) for y, z in outer] +
             [(x_front, y, z) for y, z in outer] +
             [(x_front, y, z) for y, z in inner] +
             [(x_back, y, z) for y, z in inner])
    faces = []
    for i in range(count):
        j = (i + 1) % count
        # Front annulus, outer wall, inner wall, and rear annulus.
        faces.append((count + i, count + j, count * 2 + j, count * 2 + i))
        faces.append((i, j, count + j, count + i))
        faces.append((count * 2 + i, count * 2 + j, count * 3 + j, count * 3 + i))
        faces.append((count * 3 + i, count * 3 + j, j, i))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

def cylinder_x(name, yc, zc, radius, x_back, x_front, mat, sides=16):
    import math
    ring = [(yc + radius * math.cos(2 * math.pi * i / sides),
             zc + radius * math.sin(2 * math.pi * i / sides)) for i in range(sides)]
    verts = [(x_back, y, z) for y, z in ring] + [(x_front, y, z) for y, z in ring]
    faces = [tuple(reversed(range(sides))), tuple(range(sides, sides * 2))]
    faces.extend((i, (i + 1) % sides, (i + 1) % sides + sides, i + sides) for i in range(sides))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

def box(name, center, dimensions, mat):
    cx, cy, cz = center
    dx, dy, dz = (value / 2 for value in dimensions)
    verts = [(cx + sx * dx, cy + sy * dy, cz + sz * dz)
             for sx, sy, sz in ((-1,-1,-1),(-1,-1,1),(-1,1,-1),(-1,1,1),
                                (1,-1,-1),(1,-1,1),(1,1,-1),(1,1,1))]
    faces = [(0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4),
             (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(mat)
    finish_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    return obj

# Replace only the duplicated v1 candidate inlet and rocker. The baseline remains intact.
for name in ('AC inlet recess.001', 'AC inlet surround.001', 'Rocker switch.001'):
    obj = bpy.data.objects.get(name)
    if obj:
        bpy.data.objects.remove(obj, do_unlink=True)

# Panel surface is at X=-70 mm. A raised bezel, inset well and three recessed
# contact mouths make the IEC C14 inlet legible from the original rear camera.
ring_frame('IEC C14 inlet | rolled bezel', 0, -.030, .028, .038, .022, .031,
           .0022, -.0701, -.0717, fastener)
plate('IEC C14 inlet | deep well', 0, -.030, .0215, .0305, .0018, -.06830, -.06850, recess)

# Three generic female contact recesses in the familiar protective-earth /
# line-neutral arrangement. The model intentionally does not expose wire order.
slots = [
    ('PE', .0048, -.030, .0038, .0028),
    ('L', -.0044, -.0361, .0028, .0047),
    ('N', -.0044, -.0239, .0028, .0047),
]
for key, cy, cz, width, height in slots:
    ring_frame(f'C14 contact mouth {key}', cy, cz, width, height,
               width * .56, height * .56, .00055, -.07105, -.07155, shell)
    plate(f'C14 recessed contact {key}', cy, cz, width * .34, height * .24,
          .0002, -.06960, -.06985, contact)

# Four small bezel screws with visible slots, kept separate from the connector cavities.
for index, (cy, cz) in enumerate(((-.0115, -.0145), (-.0115, -.0455),
                                  (.0115, -.0145), (.0115, -.0455)), 1):
    cylinder_x(f'C14 bezel screw {index}', cy, cz, .00105, -.0704, -.0710, fastener, 12)

# The IEC switch is a separate inset rocker with neutral I/O marks.
ring_frame('IEC rocker | recessed housing', 0, .012, .022, .022, .016, .016,
           .0020, -.0701, -.0715, shell)
plate('IEC rocker | toggle face', 0, .012, .0138, .0140, .0015, -.07145, -.07222, recess)

scene.camera = camera
candidate.hide_render = False
base.hide_render = True
render('after-rear.png')

# Store this as a separate, editable candidate without touching the v1 blend.
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'psu-rm850x-exterior-v2.blend'))
