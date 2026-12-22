"""Render same-camera V3/V4 art plates. These are discussion images, not QA."""
from pathlib import Path
import bpy

out = Path(__file__).resolve().parent
scene = bpy.context.scene
baseline = bpy.data.collections['Case front bezel V3 baseline']
candidate = bpy.data.collections['Case front bezel V4 candidate']
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 1000
scene.render.resolution_y = 760
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
for view in ('Angle', 'Front'):
    scene.camera = bpy.data.objects[view]
    for state, show in (('before', baseline), ('after', candidate)):
        baseline.hide_render = show is not baseline
        candidate.hide_render = show is not candidate
        scene.render.filepath = str(out / f'{state}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
