"""Replace only the fixed front intake perforation with a staggered angular mesh."""
from math import cos, pi, sin, sqrt
import os
from pathlib import Path
import bpy
import bmesh

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.resolution_percentage = 100

candidate = bpy.data.collections['Case candidate']
old = bpy.data.objects.get('Punched front intake sheet')
if old is None or old.name not in candidate.objects:
    raise RuntimeError('Expected Punched front intake sheet in Case candidate')
steel = old.data.materials[0]
bpy.data.objects.remove(old, do_unlink=True)

# Preserve the project panel envelope: y=-0.226..0.226, z=-0.1125..0.1125,
# front/back x=.212/.2113. The staggered hex mesh is a visual teaching study,
# not a dimensioned replica of any manufacturer's filter.
y_min, y_max = -.226, .226
z_min, z_max = -.1125, .1125
x_front, x_back = .212, .2113
outer_radius = .0056
inner_radius = .00365
y_pitch = sqrt(3) * outer_radius
z_pitch = 1.5 * outer_radius
angles = [pi / 6 + i * pi / 3 for i in range(6)]
verts, faces = [], []
rows = 0
row = 0
z = z_min + outer_radius
while z <= z_max - outer_radius + 1e-8:
    offset = (row % 2) * y_pitch / 2
    y = y_min + sqrt(3) * outer_radius / 2 + offset
    while y <= y_max - sqrt(3) * outer_radius / 2 + 1e-8:
        base = len(verts)
        outer = [(y + outer_radius * cos(a), z + outer_radius * sin(a)) for a in angles]
        inner = [(y + inner_radius * cos(a), z + inner_radius * sin(a)) for a in angles]
        for x, ring in ((x_front, outer), (x_front, inner), (x_back, outer), (x_back, inner)):
            verts.extend((x, yy, zz) for yy, zz in ring)
        # Front and rear annular faces plus six real perforation walls.
        for i in range(6):
            j = (i + 1) % 6
            faces.append((base + i, base + j, base + 6 + j, base + 6 + i))
            faces.append((base + 12 + i, base + 18 + i, base + 18 + j, base + 12 + j))
            faces.append((base + 6 + i, base + 6 + j, base + 18 + j, base + 18 + i))
        y += y_pitch
    z += z_pitch
    row += 1

mesh = bpy.data.meshes.new('Staggered hex perforated intake sheet')
mesh.from_pydata(verts, [], faces)
mesh.materials.append(steel)
bm = bmesh.new()
bm.from_mesh(mesh)
if bm.verts:
    bmesh.ops.remove_doubles(bm, verts=bm.verts[:], dist=1e-5)
if bm.faces:
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
bm.to_mesh(mesh)
bm.free()
mesh.update()
uv = mesh.uv_layers.new(name='Surface finish')
for polygon in mesh.polygons:
    axis = max(range(3), key=lambda item: abs(polygon.normal[item]))
    axes = [item for item in range(3) if item != axis]
    for loop_index in polygon.loop_indices:
        co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
        uv.data[loop_index].uv = (co[axes[0]] * 12, co[axes[1]] * 12)
new = bpy.data.objects.new('Staggered hex perforated intake sheet', mesh)
candidate.objects.link(new)

scene.camera = bpy.data.objects['Angle']
if os.environ.get('PCWORLD_SKIP_RENDER') != '1':
    for name in ('Angle', 'Front', 'Tray'):
        scene.camera = bpy.data.objects[name]
        scene.render.filepath = str(OUT / f'after-{name.lower()}.png')
        bpy.ops.render.render(write_still=True)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'case-intake-mesh-v2.blend'))
