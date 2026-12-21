from pathlib import Path
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parent
root = out.parents[2]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 8
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 640
scene.render.resolution_y = 440
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.world.color = (0.18, 0.18, 0.18)
groups = []
for name, file in [
    ('standard', 'public/models/real-pc-v42-staging/gpu.glb'),
    ('pbr', 'public/models/real-pc-gpu-v2-candidate/gpu.glb'),
]:
    bpy.ops.object.select_all(action='DESELECT')
    bpy.ops.import_scene.gltf(filepath=str(root / file))
    objects = list(bpy.context.selected_objects)
    collection = bpy.data.collections.new(name)
    scene.collection.children.link(collection)
    for obj in objects:
        for col in list(obj.users_collection):
            col.objects.unlink(obj)
        collection.objects.link(obj)
    groups.append(collection)
bpy.context.view_layer.update()
points = [obj.matrix_world @ Vector(corner) for col in groups for obj in col.objects
          if obj.type == 'MESH' for corner in obj.bound_box]
lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
center = (lo + hi) / 2
span = (hi - lo).length

def aim(obj, point):
    obj.rotation_euler = (point - obj.location).to_track_quat('-Z', 'Y').to_euler()

bpy.ops.object.camera_add(location=center + Vector((0.4, 0.78, -0.55)) * span)
camera = bpy.context.object
camera.data.type = 'ORTHO'
camera.data.ortho_scale = span * 1.15
camera.data.clip_end = span * 20
aim(camera, center)
scene.camera = camera
for offset, power, size in [((0.2, 0.8, -1.1), 130, 0.7),
                            ((-0.8, 0.3, -0.4), 70, 0.8),
                            ((0.2, -0.9, -0.5), 110, 0.6)]:
    bpy.ops.object.light_add(type='AREA', location=center + Vector(offset) * span)
    light = bpy.context.object
    light.data.energy = power * span * span
    light.data.shape = 'DISK'
    light.data.size = size * span
    aim(light, center)
for index, name in enumerate(('standard', 'pbr')):
    for i, col in enumerate(groups):
        col.hide_render = i != index
    scene.render.filepath = str(out / (name + '.png'))
    bpy.ops.render.render(write_still=True)
