from pathlib import Path
import bpy
from mathutils import Vector
out = Path(__file__).resolve().parent
root = out.parents[2]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for m in list(bpy.data.materials):
    bpy.data.materials.remove(m)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.device = 'CPU'
s.cycles.samples = 8
s.cycles.use_denoising = True
s.render.threads_mode = 'FIXED'
s.render.threads = 2
s.render.resolution_x, s.render.resolution_y = 640, 440
s.render.resolution_percentage = 100
s.render.image_settings.file_format = 'PNG'
s.view_settings.view_transform = 'AgX'
s.view_settings.exposure = -1.5
s.world.color = (0.18, 0.18, 0.18)
camera = None
for name, file in [('before','public/models/real-pc-gpu-v2-candidate/gpu.glb'),
                   ('after','docs/art/gpu-material-refinement/gpu-matte.glb')]:
    existing = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root / file))
    objects = list(set(bpy.data.objects) - existing)
    bpy.context.view_layer.update()
    if camera is None:
        points = [o.matrix_world @ Vector(c) for o in objects if o.type == 'MESH' for c in o.bound_box]
        lo = Vector(tuple(min(p[i] for p in points) for i in range(3)))
        hi = Vector(tuple(max(p[i] for p in points) for i in range(3)))
        center, span = (lo+hi)/2, (hi-lo).length
        def aim(o):
            o.rotation_euler = (center-o.location).to_track_quat('-Z','Y').to_euler()
        bpy.ops.object.camera_add(location=center+Vector((0.4,0.78,-0.55))*span)
        camera = bpy.context.object
        camera.data.type = 'ORTHO'
        camera.data.ortho_scale = span*1.15
        camera.data.clip_end = span*20
        aim(camera)
        s.camera = camera
        for offset, power, size in [((0.2,0.8,-1.1),130,0.7),((-0.8,0.3,-0.4),70,0.8),((0.2,-0.9,-0.5),110,0.6)]:
            bpy.ops.object.light_add(type='AREA', location=center+Vector(offset)*span)
            light = bpy.context.object
            light.data.energy, light.data.size = power*span*span, size*span
            light.data.shape = 'DISK'
            aim(light)
    s.render.filepath = str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    for o in objects:
        bpy.data.objects.remove(o, do_unlink=True)
    for m in list(bpy.data.materials):
        bpy.data.materials.remove(m)
