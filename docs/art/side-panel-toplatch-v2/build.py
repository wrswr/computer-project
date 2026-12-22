"""Create a top-latching panel study from the existing glass-side PBR asset."""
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
candidate = bpy.data.collections['sidePanel candidate']
previous = bpy.data.collections['Side previous']

# Remove the four screw-based fixings. The source PBR version remains intact in
# its own folder and as the hidden Previous collection inside this study.
for obj in list(candidate.objects):
    if obj.name.startswith(('Glass isolation washer', 'Knurled captive thumbscrew',
                            'Screw head rim', 'Captive screw recessed sockets')):
        bpy.data.objects.remove(obj, do_unlink=True)

# Recalculate the normals on the existing polished glass edge pieces while
# retaining their established dimensions and material finish.
for obj in candidate.objects:
    if obj.name.startswith('Glass polished cut edges') and obj.type == 'MESH':
        bm = bmesh.new()
        bm.from_mesh(obj.data)
        if bm.faces:
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
        bm.to_mesh(obj.data)
        bm.free()
        obj.data.update()

steel = bpy.data.materials['Satin screw steel PBR']
dark = bpy.data.materials['Graphite polymer PBR']

def finish_mesh(mesh):
    bm = bmesh.new()
    bm.from_mesh(mesh)
    if bm.faces:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces[:])
    bm.to_mesh(mesh)
    bm.free()
    mesh.update()
    uv = mesh.uv_layers.new(name='Finish UV')
    for polygon in mesh.polygons:
        axis = max(range(3), key=lambda item: abs(polygon.normal[item]))
        axes = [item for item in range(3) if item != axis]
        for loop_index in polygon.loop_indices:
            co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uv.data[loop_index].uv = (co[axes[0]] * 12, co[axes[1]] * 12)

def box(name, center, size, material, bevel=0):
    x, y, z = center
    a, b, c = (v / 2 for v in size)
    verts = [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
             (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
    faces = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(material)
    finish_mesh(mesh)
    obj = bpy.data.objects.new(name, mesh)
    candidate.objects.link(obj)
    if bevel:
        mod = obj.modifiers.new('Pressed edge radius', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        obj.modifiers.new('Weighted edge normals', 'WEIGHTED_NORMAL')
    return obj

# Generic lower locating pins and an upper spring-catch cassette. These indicate
# the documented top-latching principle without claiming hidden OEM dimensions.
for x in (-.132, .132):
    box('Lower locating tab', (x,-.225,.0018), (.018,.009,.0012), steel, .00020)

box('Top latch cassette', (0,.224,.0030), (.050,.014,.0020), steel, .00045)
box('Top latch grip inset', (0,.224,.0048), (.020,.0032,.0010), dark)
for x in (-.096, .096):
    box('Top retention finger', (x,.224,.0018), (.012,.009,.0012), steel, .00020)

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
for state, show in (('before', previous), ('after', candidate)):
    previous.hide_render = state != 'before'
    candidate.hide_render = state != 'after'
    for view_name in ('Front view', 'Edge view'):
        scene.camera = bpy.data.objects[view_name]
        scene.render.filepath = str(OUT / f'{state}-{view_name.split()[0].lower()}.png')
        bpy.ops.render.render(write_still=True)

previous.hide_render = True
candidate.hide_render = False
scene.camera = bpy.data.objects['Front view']
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'side-panel-toplatch-v2.blend'))
