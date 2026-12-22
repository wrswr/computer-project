"""Build a selectable four-interface comparison GLB from approved local assets."""
import bpy
import math
import os
from mathutils import Vector

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", ".."))
OUT = os.path.dirname(os.path.abspath(__file__))
TARGET = os.path.join(ROOT, "public", "models", "power-connector-study", "power-connectors.glb")
SOURCES = [
    ("atx24", os.path.join(ROOT, "docs", "art", "board-power", "realtime-candidate", "atx24.glb"), (-0.034, 0.0, 0.032)),
    ("eps8", os.path.join(ROOT, "docs", "art", "board-power", "realtime-candidate", "eps8.glb"), (0.035, 0.0, 0.032)),
    ("pcie6plus2", os.path.join(ROOT, "docs", "art", "gpu-power", "realtime-candidate", "gpu-pcie-6plus2.glb"), (-0.017, 0.0, -0.033)),
    ("12v2x6", os.path.join(ROOT, "docs", "art", "gpu-power", "realtime-candidate", "gpu-12v-2x6.glb"), (0.024, 0.0, -0.033)),
]

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
scene.unit_settings.scale_length = 1.0
scene.render.engine = 'BLENDER_EEVEE'
scene.render.resolution_x = 1200
scene.render.resolution_y = 900
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.film_transparent = False
scene.world = bpy.data.worlds.new("PowerConnectorReviewWorld")
scene.world.color = (0.035, 0.05, 0.065)
scene.view_settings.view_transform = 'AgX'

# Import each existing local low-poly pair and move it as one semantic selectable group.
for slug, path, offset in SOURCES:
    if not os.path.isfile(path):
        raise FileNotFoundError(path)
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    imported = set(bpy.data.objects) - before
    if not imported:
        raise RuntimeError(f"No nodes imported from {path}")
    roots = [obj for obj in imported if obj.parent not in imported]
    if not roots:
        raise RuntimeError(f"No root nodes found in {path}")
    for obj in imported:
        obj.name = f"power-{slug}-{obj.name.replace('.', '-') }"
        if obj.type == 'MESH':
            obj.data.name = f"power-{slug}-mesh-{obj.data.name.replace('.', '-') }"
    for root in roots:
        root.location += Vector(offset)
        root.name = f"power-{slug}-selection-root"

# Studio render only. Lights and camera are not part of the exported interface model.
camera_data = bpy.data.cameras.new("ReviewCamera")
camera = bpy.data.objects.new("ReviewCamera", camera_data)
scene.collection.objects.link(camera)
camera.location = (0.015, -0.19, 0.11)
target = Vector((0.0, 0.006, 0.0))
camera.rotation_euler = (target - camera.location).to_track_quat('-Z', 'Y').to_euler()
camera_data.type = 'ORTHO'
camera_data.ortho_scale = 0.145
scene.camera = camera

for name, location, power, size in [
    ("Key", (-0.1, -0.12, 0.16), 10, 0.12),
    ("Fill", (0.12, -0.08, 0.07), 5, 0.1),
    ("Rim", (0.04, 0.1, 0.13), 8, 0.09),
]:
    light_data = bpy.data.lights.new(name, 'AREA')
    light_data.energy = power
    light_data.shape = 'DISK'
    light_data.size = size
    light = bpy.data.objects.new(name, light_data)
    scene.collection.objects.link(light)
    light.location = location
    light.rotation_euler = (Vector((0, 0, 0)) - light.location).to_track_quat('-Z', 'Y').to_euler()

# Add minimal title/callouts to the preview render only, excluded from GLB export.
render_col = bpy.data.collections.new("RENDER_ONLY_LABELS")
scene.collection.children.link(render_col)
for label, x, z in [
    ("ATX 24-PIN", -0.052, 0.060),
    ("CPU / EPS 4+4", 0.013, 0.060),
    ("PCIe 6+2", -0.052, -0.058),
    ("12V-2x6", 0.013, -0.058),
]:
    data = bpy.data.curves.new(f"Label-{label}", 'FONT')
    data.body = label
    data.size = 0.004
    data.extrude = 0
    obj = bpy.data.objects.new(f"Label-{label}", data)
    render_col.objects.link(obj)
    obj.location = (x, -0.012, z)
    obj.rotation_euler = (math.radians(90), 0, 0)
    mat = bpy.data.materials.new(f"M_Label-{label}")
    mat.diffuse_color = (0.55, 0.88, 0.8, 1)
    data.materials.append(mat)

os.makedirs(os.path.dirname(TARGET), exist_ok=True)
os.makedirs(OUT, exist_ok=True)
scene.render.filepath = os.path.join(OUT, "power-connectors.png")
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, "power-connectors-study.blend"))

# Export only imported meshes and their node hierarchy. Keep materials and original mating geometry.
export_objects = [obj for obj in bpy.data.objects if obj.type in {'MESH', 'EMPTY'} and any(obj.name.startswith(f"power-{slug}-") for slug, _, _ in SOURCES)]
bpy.ops.object.select_all(action='DESELECT')
for obj in export_objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = next(obj for obj in export_objects if obj.type == 'MESH')
bpy.ops.export_scene.gltf(filepath=TARGET, export_format='GLB', use_selection=True, export_apply=False,
                          export_yup=True, export_animations=False, export_materials='EXPORT')
print(f"POWER_CONNECTOR_EXPORT={TARGET}")
print(f"POWER_CONNECTOR_EXPORT_OBJECTS={len(export_objects)}")
print(f"POWER_CONNECTOR_TRIANGLES={sum(len(obj.data.polygons) for obj in export_objects if obj.type == 'MESH')}")
