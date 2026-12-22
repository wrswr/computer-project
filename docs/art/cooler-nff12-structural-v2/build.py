"""Add focused-flow stators and the documented 50-fin count to the cooler study."""
from pathlib import Path
from math import cos, pi, sin
import bpy
import bmesh

OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 900
scene.render.resolution_y = 700
scene.render.resolution_percentage = 100
scene.cycles.samples = 20
scene.cycles.use_denoising = True

baseline = bpy.data.collections['Cooler baseline']
candidate = bpy.data.collections['Cooler candidate']
camera = bpy.data.objects['Angle']
baseline.hide_render = True
candidate.hide_render = False
scene.camera = camera

def render(path):
    scene.render.filepath = str(OUT / path)
    bpy.ops.render.render(write_still=True)

if not (OUT / 'before-angle.png').exists():
    render('before-angle.png')

def mat(name, color, metal, rough):
    material = bpy.data.materials.get(name)
    if material is None:
        material = bpy.data.materials.new(name)
        material.use_nodes = True
    shader = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    shader.inputs['Base Color'].default_value = (*color, 1)
    shader.inputs['Metallic'].default_value = metal
    shader.inputs['Roughness'].default_value = rough
    return material

def finish_mesh(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    uv = mesh.uv_layers.new(name='Surface')
    for polygon in mesh.polygons:
        normal = polygon.normal
        axis = max(range(3), key=lambda item: abs(normal[item]))
        axes = [item for item in range(3) if item != axis]
        for loop_index in polygon.loop_indices:
            co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uv.data[loop_index].uv = (co[axes[0]] * 12, co[axes[1]] * 12)

# The NH-U12S uses 50 fins. Rebuild the existing pressed stack at the same
# outer outline and z limits so the package envelope and mounting coordinates stay fixed.
old_stack = bpy.data.objects.get('Stamped and relieved fin stack')
if old_stack:
    bpy.data.objects.remove(old_stack, do_unlink=True)
aluminum = bpy.data.materials['Stamped aluminum fins']
outline = [(-.0225,-.059),(-.019,-.0625),(.018,-.0625),(.0225,-.058),
           (.0225,-.044),(.0208,-.041),(.0208,-.027),(.0225,-.024),
           (.0225,.024),(.0208,.027),(.0208,.041),(.0225,.044),
           (.0225,.058),(.018,.0625),(-.019,.0625),(-.0225,.059)]
vertices, faces = [], []
fin_count = 50
z_start, z_end, fin_thickness = .0358, .1575, .00035
for index in range(fin_count):
    z = z_start + index * (z_end - z_start) / (fin_count - 1)
    base = len(vertices)
    count = len(outline)
    vertices.extend((x, y, zz) for zz in (z, z + fin_thickness) for x, y in outline)
    faces.extend([tuple(base + j for j in reversed(range(count))),
                  tuple(base + count + j for j in range(count))])
    faces.extend((base + j, base + (j + 1) % count,
                  base + (j + 1) % count + count, base + j + count) for j in range(count))
mesh = bpy.data.meshes.new('Fifty stamped fin sheets')
mesh.from_pydata(vertices, [], faces)
mesh.materials.append(aluminum)
finish_mesh(mesh)
fin_stack = bpy.data.objects.new('Stamped and relieved fin stack', mesh)
candidate.objects.link(fin_stack)

# Eleven subtly non-uniform, notched stator guides sit on the fan's downstream
# side, behind its existing seven-blade rotor. They do not extend beyond the fan frame.
stator_material = mat('NF-F12 study | focused-flow stator', (.033, .038, .043), .06, .46)
stator_vertices, stator_faces = [], []
center_z = .0955
radial_steps = [0.0, .22, .48, .68, .76, .80, .87, 1.0]
half_widths = [.0017, .0021, .0026, .0027, .0015, .0026, .0028, .0030]
for blade in range(11):
    # Small varying angle offsets are a study approximation, not a measured CAD layout.
    base_angle = 2 * pi * blade / 11 + .018 * sin(blade * 1.7)
    outer_angle = base_angle + .19
    outer_axis = max(abs(cos(outer_angle)), abs(sin(outer_angle)))
    outer_cross = min(abs(cos(outer_angle)), abs(sin(outer_angle)))
    end_radius = (.054 - half_widths[-1] * outer_cross) / outer_axis
    def edge(side):
        points = []
        for t, half_width in zip(radial_steps, half_widths):
            radius = .018 + (end_radius - .018) * t
            angle = base_angle + .19 * t + .025 * sin(pi * t)
            y = radius * cos(angle) - side * half_width * sin(angle)
            z = center_z + radius * sin(angle) + side * half_width * cos(angle)
            points.append((y, z))
        return points
    polygon = edge(-1) + list(reversed(edge(1)))
    count = len(polygon)
    base = len(stator_vertices)
    for x in (.0260, .0273):
        stator_vertices.extend((x, y, z) for y, z in polygon)
    # Reversed front cap, back cap, then closed sidewalls. Recalc below settles normals.
    stator_faces.append(tuple(reversed(range(base + count, base + count * 2))))
    stator_faces.append(tuple(range(base, base + count)))
    stator_faces.extend((base + j, base + (j + 1) % count,
                         base + count + (j + 1) % count, base + count + j)
                        for j in range(count))

stator_mesh = bpy.data.meshes.new('Eleven notched stator vanes')
stator_mesh.from_pydata(stator_vertices, [], stator_faces)
stator_mesh.materials.append(stator_material)
finish_mesh(stator_mesh)
stators = bpy.data.objects.new('Eleven focused-flow stator vanes', stator_mesh)
candidate.objects.link(stators)

scene.camera = camera
candidate.hide_render = False
baseline.hide_render = True
render('after-angle.png')
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'cooler-nff12-structural-v2.blend'))
