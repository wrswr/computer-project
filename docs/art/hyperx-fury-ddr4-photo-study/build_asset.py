"""Build an isolated photo-textured HyperX DDR4 UDIMM study asset in Blender."""
import bpy, bmesh, json
from pathlib import Path
from mathutils import Vector

ROOT = Path('E:/computerstudy/docs/art/hyperx-fury-ddr4-photo-study')
TEXTURES = ROOT / 'textures'
ROOT.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.cycles.use_denoising = False
scene.render.resolution_x = 800
scene.render.resolution_y = 448
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -1.4
scene.world = bpy.data.worlds.new('Neutral photo-study studio')
scene.world.color = (0.12, 0.12, 0.12)

assembly = bpy.data.collections.new('HyperX Fury DDR4 HX432C16FB4AK2/32 | photo study')
scene.collection.children.link(assembly)

def material(name, color, metallic=0.0, roughness=0.6):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = (*color, 1)
    bsdf.inputs['Metallic'].default_value = metallic
    bsdf.inputs['Roughness'].default_value = roughness
    return m

pcb_mat = material('Matte dark DDR4 PCB edge', (0.018, 0.030, 0.025), 0.0, 0.84)
gold_mat = material('Gold-plated DIMM contacts', (0.58, 0.37, 0.105), 0.72, 0.28)
end_mat = material('Dark heat-spreader side edge', (0.022, 0.025, 0.028), 0.22, 0.42)

def link_mesh(name, mesh, mat):
    obj = bpy.data.objects.new(name, mesh)
    assembly.objects.link(obj)
    if mat:
        obj.data.materials.append(mat)
    return obj

def add_material_box(name, center, size, mat, bevel=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    assembly.objects.link(obj)
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.append(mat)
    if bevel:
        mod = obj.modifiers.new('Small manufactured edge radius', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.use_clamp_overlap = True
        obj.modifiers.new('Weighted edge normals', 'WEIGHTED_NORMAL')
    return obj

# Approximate desktop UDIMM outline. The photo is the actual visual surface.
# The card retains separate physical edge and gold contacts for thickness and
# for the DDR4 keying gap, rather than baking those details into a flat image.
length = 0.13335
height = 0.0420
thickness = 0.00120
notch_center_x = 0.0052
notch_width = 0.0042
notch_depth = 0.0032
x0, x1 = -length/2, length/2
nc0, nc1 = notch_center_x-notch_width/2, notch_center_x+notch_width/2
xz = [(x0, 0), (nc0, 0), (nc0, notch_depth), (nc1, notch_depth),
      (nc1, 0), (x1, 0), (x1, height), (x0, height)]
verts = [(x, y, z) for y in (-thickness/2, thickness/2) for x, z in xz]
n = len(xz)
# The x/z outline is CCW; its first cap at y=-thickness/2 points -Y.
faces = [tuple(range(n)), tuple(range(2*n-1, n-1, -1))]
for i in range(n):
    j = (i+1) % n
    faces.append((i, j, n+j, n+i))
board_mesh = bpy.data.meshes.new('DDR4 UDIMM PCB body with key notch')
board_mesh.from_pydata(verts, [], faces)
board_mesh.update()
board_uv = board_mesh.uv_layers.new(name='PCB UV')
for loop in board_mesh.loops:
    co = board_mesh.vertices[loop.vertex_index].co
    board_uv.data[loop.index].uv = ((co.x-x0)/length, co.z/height)
board = link_mesh('DDR4 UDIMM PCB | notched edge', board_mesh, pcb_mat)
bevel = board.modifiers.new('PCB edge softening', 'BEVEL')
bevel.width = 0.00008
bevel.segments = 2
board.modifiers.new('PCB weighted normals', 'WEIGHTED_NORMAL')

def image_face(side, image_name, y, normal_sign):
    image = bpy.data.images.load(str(TEXTURES / image_name), check_existing=False)
    image.pack()
    mat = bpy.data.materials.new(f'CC BY 4.0 photo texture | {side}')
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tex = nt.nodes.new('ShaderNodeTexImage')
    tex.name = f'Attributed HyperX photo | {side}'
    tex.image = image
    tex.interpolation = 'Linear'
    bsdf.inputs['Roughness'].default_value = 0.66
    nt.links.new(tex.outputs['Color'], bsdf.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], bsdf.inputs['Alpha'])
    mat.surface_render_method = 'DITHERED'
    mat['source_author'] = 'PantheraLeo1359531'
    mat['source_license'] = 'CC BY 4.0'
    mat['source_file'] = image_name

    # Texture has a consistent 1024x292 aspect. The lower contact band was
    # alpha-clipped in prepare_textures.py; geometry below provides the pads.
    panel_width = length
    panel_height = panel_width * 292.0 / 1024.0
    top = height
    bottom = top - panel_height
    v = [(x0, y, bottom), (x1, y, bottom), (x1, y, top), (x0, y, top)]
    if normal_sign < 0:
        fs = [(0, 3, 2, 1)]
    else:
        fs = [(0, 1, 2, 3)]
    mesh = bpy.data.meshes.new(f'{side} photographic heat spreader face')
    mesh.from_pydata(v, [], fs)
    mesh.materials.append(mat)
    uv = mesh.uv_layers.new(name='Photo UV')
    uv_values = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop in mesh.loops:
        uv.data[loop.index].uv = uv_values[loop.vertex_index]
    mesh.update()
    obj = link_mesh(f'Photo-textured heat spreader | {side}', mesh, None)
    obj['attribution'] = 'Photo by PantheraLeo1359531, CC BY 4.0; cropped, downsampled and contact-band alpha clipped.'
    shell = obj.modifiers.new('Thin closed photo face card', 'SOLIDIFY')
    shell.thickness = 0.00002
    shell.offset = 1.0
    shell.use_rim = True

image_face('front', 'hyperx-hx432c16fb4ak2-32-front.png', -thickness/2-0.000003, -1)
image_face('back', 'hyperx-hx432c16fb4ak2-32-back.png', thickness/2+0.000003, 1)

# 288 total illustrative contact pads, split over both faces. The gaps retain
# clearance around the physical notch. Individual pads are combined into one
# mesh per side to keep draw calls low. Pads are not pin-number labels.
def contact_mesh(name, y_center, side_sign):
    vertices, polygons = [], []
    pad_count = 144
    x_start, x_end = -0.0632, 0.0632
    notch_x0 = nc0 - 0.00018
    notch_x1 = nc1 + 0.00018
    pad_w = 0.00068
    pad_h = 0.00370
    depth = 0.000018
    zc = 0.00220
    for i in range(pad_count):
        x = x_start + (x_end-x_start)*i/(pad_count-1)
        if x + pad_w/2 > notch_x0 and x - pad_w/2 < notch_x1:
            continue
        yc = y_center + side_sign*(depth/2+0.000003)
        ylo, yhi = yc-depth/2, yc+depth/2
        xa, xb = x-pad_w/2, x+pad_w/2
        za, zb = zc-pad_h/2, zc+pad_h/2
        start = len(vertices)
        vertices.extend([(xa,ylo,za),(xb,ylo,za),(xb,ylo,zb),(xa,ylo,zb),
                         (xa,yhi,za),(xb,yhi,za),(xb,yhi,zb),(xa,yhi,zb)])
        polygons.extend([(start+0,start+1,start+2,start+3),
                         (start+4,start+7,start+6,start+5),
                         (start+0,start+4,start+5,start+1),
                         (start+1,start+5,start+6,start+2),
                         (start+2,start+6,start+7,start+3),
                         (start+3,start+7,start+4,start+0)])
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], polygons)
    mesh.update()
    uv = mesh.uv_layers.new(name='Contact UV')
    for loop in mesh.loops:
        co = mesh.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = (co.x, co.z)
    return link_mesh(name, mesh, gold_mat), len(polygons)//6

front_contacts, front_count = contact_mesh('DDR4 gold contacts | front face', -thickness/2, -1)
back_contacts, back_count = contact_mesh('DDR4 gold contacts | back face', thickness/2, 1)
assert front_count == back_count
assert front_count < 144, 'The key notch must remove some positions from each contact face.'

def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()

camera_data = bpy.data.cameras.new('DIMM review camera')
camera = bpy.data.objects.new('DIMM review camera', camera_data)
scene.collection.objects.link(camera)
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 0.167
scene.camera = camera

for name, location, power, size, color in [
    ('Key softbox', (-0.07,-0.10,0.15), 2.4, 0.11, (1.0,0.91,0.79)),
    ('Fill softbox', (0.08,-0.09,0.06), 1.5, 0.10, (0.72,0.84,1.0)),
    ('Rim softbox', (0.00,0.09,0.13), 2.0, 0.09, (1.0,1.0,1.0)),
]:
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = power
    data.shape = 'DISK'
    data.size = size
    data.color = color
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    aim(obj, (0,0,height/2))

scene.render.filepath = str(ROOT/'hyperx-front.png')
camera.location = (0,-0.24,height/2)
aim(camera, (0,0,height/2))
bpy.ops.render.render(write_still=True)

scene.render.filepath = str(ROOT/'hyperx-back.png')
camera.location = (0,0.24,height/2)
aim(camera, (0,0,height/2))
bpy.ops.render.render(write_still=True)

scene.render.filepath = str(ROOT/'hyperx-angle.png')
camera.location = (-0.11,-0.18,0.11)
aim(camera, (0,0,height/2))
bpy.ops.render.render(write_still=True)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'hyperx-fury-ddr4-photo-study.blend'))

for obj in list(bpy.context.selected_objects):
    obj.select_set(False)
for obj in assembly.objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = board
bpy.ops.export_scene.gltf(filepath=str(ROOT/'hyperx-fury-ddr4-photo-study.glb'),
                          export_format='GLB', use_selection=True, export_apply=True,
                          export_yup=True, export_extras=True)

deps = bpy.context.evaluated_depsgraph_get()
triangles, nonmanifold, degenerate, mesh_count = 0, 0, 0, 0
for obj in assembly.objects:
    if obj.type != 'MESH':
        continue
    mesh_count += 1
    evaluated = bpy.data.meshes.new_from_object(obj.evaluated_get(deps), depsgraph=deps)
    bm = bmesh.new()
    bm.from_mesh(evaluated)
    triangles += sum(len(face.verts)-2 for face in bm.faces)
    nonmanifold += sum(not edge.is_manifold for edge in bm.edges)
    degenerate += sum(face.calc_area() < 1e-14 for face in bm.faces)
    bm.free()
    bpy.data.meshes.remove(evaluated)
print(json.dumps({
    'meshes': mesh_count,
    'triangles': triangles,
    'nonManifoldEdges': nonmanifold,
    'degenerateFaces': degenerate,
    'dimensionsMeters': [length, thickness, height],
    'frontContactPads': front_count,
    'backContactPads': back_count,
    'textureFaces': 2,
}, indent=2))
