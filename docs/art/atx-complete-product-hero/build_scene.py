"""Assemble the existing V4.2 assets in Blender using their runtime placements."""
from pathlib import Path
import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent
ROOT = OUT.parents[2]
PUBLIC = ROOT / 'public' / 'models'
V42 = PUBLIC / 'real-pc-v42-staging'

# Three.js scene vectors are Y-up. Blender's imported glTF assets use Z-up.
def to_blender(v):
    return Vector((v[0], -v[2], v[1]))

def board_point(x, y, z):
    return (x * 6.35 - 0.5, y * 6.35 + 0.05, z * 6.35 - 0.46)

def installed_positions():
    side_offset = (0, 0, 0.009525)
    back_offset = (0, 0, -0.003175)
    return {
        'case': (0, 0, 0),
        'sidePanel': (0, 0, 0.775 + side_offset[2]),
        'backPanel': (0, 0, -0.775 + back_offset[2]),
        'motherboard': (-0.5, 0.05, -0.46),
        'cpu': board_point(0.006, 0.062, 0.0094),
        'cooler': tuple(a + b for a, b in zip(board_point(0.006, 0.062, 0.0109), (0, 0, 0.0009525))),
        'memory': tuple(a + b for a, b in zip(board_point(0.083, 0.063, 0.0063), (0, 0, -0.010795))),
        'storage': board_point(-0.019, -0.007, 0.0037),
        'gpu': (-0.62, -0.1925, -0.047),
        'psu': (-0.14 * 6.35, -0.184 * 6.35, 0.01 * 6.35),
        'powerCabling': (0, 0, 0),
    }

def load_part(path, parent, scale=1.0):
    before = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(path))
    imported = list(set(bpy.context.scene.objects) - before)
    root = bpy.data.objects.new(path.stem + ' assembly root', None)
    parent.objects.link(root)
    root.scale = (scale, scale, scale)
    for obj in imported:
        world = obj.matrix_world.copy()
        for linked_collection in list(obj.users_collection):
            linked_collection.objects.unlink(obj)
        parent.objects.link(obj)
        obj.parent = root
        obj.matrix_world = world
    return root

def build_assembly(name, use_visual_candidates):
    collection = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(collection)
    positions = installed_positions()
    paths = {part: V42 / f'{part}.glb' for part in positions}
    if use_visual_candidates:
        paths['case'] = PUBLIC / 'real-pc-case-front-bezel-v4' / 'case.glb'
        paths['sidePanel'] = PUBLIC / 'real-pc-side-panel-metal-glass-v3' / 'sidePanel.glb'
    for part, path in paths.items():
        root = load_part(path, collection, 6.35 if part == 'motherboard' else 1.0)
        root.name = f'{name} / {part}'
        root.location = to_blender(positions[part])
        root.location.z += 1.495
        root['runtimePartId'] = part
        if part == 'powerCabling':
            # The React renderer clears all GLTF morph weights and selects the
            # final installed stage at progress=1. glTF import defaults every
            # shape key to 1, which creates an exploded cable bundle in Blender.
            for mesh in root.children_recursive:
                if mesh.type == 'MESH' and mesh.data.shape_keys:
                    keys = mesh.data.shape_keys.key_blocks
                    for key in list(keys)[1:]:
                        key.value = 0.0
                    if len(keys) > 1:
                        keys[-1].value = 1.0
    return collection

scene = bpy.context.scene
for obj in list(bpy.context.scene.objects):
    bpy.data.objects.remove(obj, do_unlink=True)
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 1600
scene.render.resolution_y = 1250
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 40
scene.cycles.use_denoising = True
scene.render.film_transparent = False
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.view_settings.exposure = 0
scene.view_settings.gamma = 1

# A continuous ground and neutral dark studio background anchor the complete PC.
world = bpy.data.worlds.new('ATX product studio world') if bpy.data.worlds.get('ATX product studio world') is None else bpy.data.worlds['ATX product studio world']
scene.world = world
world.use_nodes = True
world.node_tree.nodes['Background'].inputs['Color'].default_value = (0.105, 0.125, 0.15, 1)
world.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.32
floor_mat = bpy.data.materials.new('Dark satin studio floor')
floor_mat.diffuse_color = (0.055, 0.067, 0.082, 1)
floor_mat.use_nodes = True
floor_bsdf = floor_mat.node_tree.nodes.get('Principled BSDF')
floor_bsdf.inputs['Base Color'].default_value = (0.055, 0.067, 0.082, 1)
floor_bsdf.inputs['Roughness'].default_value = 0.47
bpy.ops.mesh.primitive_plane_add(size=100, location=(0, 0, -0.035))
floor = bpy.context.object
floor.name = 'Ground · studio sweep'
floor.data.materials.append(floor_mat)

# Same camera for current and improved renders. Three-quarter front + glass view.
camera_data = bpy.data.cameras.new('Full ATX product camera')
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 5.65
camera = bpy.data.objects.new('Full ATX product camera', camera_data)
scene.collection.objects.link(camera)
camera.location = (4.5, -6.1, 3.6)
target = Vector((0, 0, 1.48))
camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
scene.camera = camera

def add_softbox(collection, name, position, target_point, power, color, size, shape='DISK', size_y=None):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy = power
    data.color = color
    data.shape = shape
    data.size = size
    if shape == 'RECTANGLE':
        data.size_y = size_y or size
    obj = bpy.data.objects.new(name, data)
    collection.objects.link(obj)
    obj.location = position
    obj.rotation_euler = (Vector(target_point) - obj.location).to_track_quat('-Z', 'Y').to_euler()
    return obj

current_lights = bpy.data.collections.new('Current workshop lighting approximation')
scene.collection.children.link(current_lights)
add_softbox(current_lights, 'Current warm key', (4.8, -4.4, 4.8), (0, 0, 1.5), 780, (1.0, 0.91, 0.80), 1.35)
add_softbox(current_lights, 'Current front fill', (3.0, -4.8, 1.9), (0, 0, 1.35), 500, (0.83, 0.91, 1.0), 1.15)
add_softbox(current_lights, 'Current rear rim', (-3.5, 1.0, 3.2), (0, 0, 1.5), 620, (0.82, 0.90, 1.0), 1.6)

photo_lights = bpy.data.collections.new('Improved product photography softboxes')
scene.collection.children.link(photo_lights)
add_softbox(photo_lights, 'Large warm key softbox', (3.3, -4.2, 5.6), (0, 0, 1.45), 1250, (1.0, 0.83, 0.67), 3.6, 'RECTANGLE', 2.4)
add_softbox(photo_lights, 'Cool front glass fill', (4.3, -3.2, 2.8), (0, 0, 1.45), 720, (0.72, 0.86, 1.0), 2.8, 'RECTANGLE', 3.0)
add_softbox(photo_lights, 'Rear edge strip', (-3.4, 1.6, 4.0), (0, 0, 1.55), 1350, (0.66, 0.81, 1.0), 3.2, 'RECTANGLE', 1.25)
add_softbox(photo_lights, 'Top chassis strip', (0.2, 2.4, 5.9), (0, 0, 1.35), 850, (1.0, 0.91, 0.76), 3.4, 'RECTANGLE', 1.1)

build_assembly('CURRENT · V4.2 standard assembled PC', False)
build_assembly('IMPROVED · V4.2 parts + case/side candidates', True)

# A product-photo variant of the imported glass keeps the improvement scoped to
# this discussion render. Runtime GLB materials and assembly behavior stay intact.
improved_collection = bpy.data.collections['IMPROVED · V4.2 parts + case/side candidates']
side_root = next(obj for obj in improved_collection.objects if obj.get('runtimePartId') == 'sidePanel')
for obj in side_root.children_recursive:
    if obj.type != 'MESH':
        continue
    slots = obj.material_slots
    for slot in slots:
        if slot.material and 'Smoked tempered glass' in slot.material.name:
            glass = slot.material.copy()
            glass.name = 'Hero render only · clearer smoked glass'
            shader = next((node for node in glass.node_tree.nodes if node.type == 'BSDF_PRINCIPLED'), None)
            if shader:
                shader.inputs['Base Color'].default_value = (0.42, 0.55, 0.60, 1)
                shader.inputs['Alpha'].default_value = 0.06
                shader.inputs['Roughness'].default_value = 0.04
                shader.inputs['Metallic'].default_value = 0.0
                shader.inputs['IOR'].default_value = 1.45
                if 'Transmission Weight' in shader.inputs:
                    shader.inputs['Transmission Weight'].default_value = 0.8
            slot.material = glass

# Move the broad key opposite the camera-side reflection and add a restrained
# interior bounce so the hardware remains legible behind the glass.
photo_lights.objects['Large warm key softbox'].location = (-3.4, -3.4, 5.2)
photo_lights.objects['Large warm key softbox'].rotation_euler = (Vector((0, 0, 1.45)) - photo_lights.objects['Large warm key softbox'].location).to_track_quat('-Z', 'Y').to_euler()
photo_lights.objects['Cool front glass fill'].location = (-4.1, -2.3, 2.8)
photo_lights.objects['Cool front glass fill'].rotation_euler = (Vector((0, 0, 1.45)) - photo_lights.objects['Cool front glass fill'].location).to_track_quat('-Z', 'Y').to_euler()
add_softbox(photo_lights, 'Soft internal hardware bounce', (-0.8, -0.05, 1.7), (-0.55, 0.40, 1.75), 85, (0.68, 0.82, 1.0), 0.95)

bpy.data.collections['Current workshop lighting approximation'].hide_render = True
bpy.data.collections['Improved product photography softboxes'].hide_render = False
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'atx-complete-product-hero.blend'))
