"""Build an original metal/glass finish refinement from the V2 editable panel."""
from pathlib import Path
import bpy

OUT = Path(__file__).resolve().parent
SOURCE = OUT.parent / 'side-panel-toplatch-v2' / 'side-panel-toplatch-v2.blend'
RUNTIME = OUT.parents[2] / 'public' / 'models' / 'real-pc-side-panel-metal-glass-v3'
RUNTIME.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))

candidate = bpy.data.collections['sidePanel candidate']
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2

def pbr(name, color, metallic, roughness):
    material = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.diffuse_color = (*color, 1.0)
    material.use_nodes = True
    principled = next(node for node in material.node_tree.nodes if node.type == 'BSDF_PRINCIPLED')
    principled.inputs['Base Color'].default_value = (*color, 1.0)
    principled.inputs['Metallic'].default_value = metallic
    principled.inputs['Roughness'].default_value = roughness
    return material

anodized = pbr('Satin charcoal anodized aluminium · original', (0.105, 0.125, 0.142), 0.78, 0.29)
gasket = pbr('Low sheen EPDM glazing gasket · original', (0.018, 0.024, 0.027), 0.0, 0.68)

def rail(name, center, size, material, bevel):
    bpy.ops.mesh.primitive_cube_add(size=1, location=center)
    obj = bpy.context.object
    obj.name = name
    obj.dimensions = size
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    obj.data.materials.clear()
    obj.data.materials.append(material)
    mod = obj.modifiers.new('Small pressed edge radius', 'BEVEL')
    mod.width = bevel
    mod.segments = 2
    obj.modifiers.new('Weighted corner normals', 'WEIGHTED_NORMAL')
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    candidate.objects.link(obj)
    return obj

# The existing Blender panel spans x ±0.207 and y ±0.232. New layers stay
# inside this footprint and under the existing top-latch depth. Local +Z is
# the original glass/front-face direction; the export keeps the V2 transform.
for x in (-0.197, 0.197):
    rail('Pressed aluminium side reveal', (x, 0.0, 0.00148), (0.0024, 0.420, 0.00032), anodized, 0.00022)
    rail('Continuous glazing gasket', (x + (0.0017 if x < 0 else -0.0017), 0.0, 0.00128), (0.0016, 0.411, 0.00018), gasket, 0.00012)
for y in (-0.221, 0.221):
    rail('Pressed aluminium end reveal', (0.0, y, 0.00148), (0.386, 0.0024, 0.00032), anodized, 0.00022)
    rail('Continuous glazing gasket', (0.0, y + (0.0017 if y < 0 else -0.0017), 0.00128), (0.377, 0.0016, 0.00018), gasket, 0.00012)

bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'side-panel-metal-glass-v3.blend'))
