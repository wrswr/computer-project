"""Render the saved board using Cycles CPU. Pass -- --test for a quick front review."""
import sys
from pathlib import Path
import bpy

root = Path(__file__).resolve().parents[4]
out = root / 'docs/evidence/atx-motherboard-blender'
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 8
scene.render.film_transparent = False
scene.view_settings.exposure = -2.5
views = [('01-front', 'Front orthographic', 1400, 1680, False),
         ('02-oblique', 'Oblique 45 degrees', 1600, 1200, False),
         ('03-cpu-dimm', 'CPU and DIMM macro', 1600, 1050, True),
         ('04-pcie', 'PCIe macro', 1600, 1050, True),
         ('05-power', 'ATX power macro', 1600, 1050, True)]
test = '--test' in sys.argv
if test:
    scene.cycles.samples = 8
    scene.render.resolution_percentage = 35
else:
    scene.render.resolution_percentage = 100
for name, camera, width, height, hide_labels in views[:1] if test else views:
    scene.camera = bpy.data.objects[camera]
    bpy.data.collections['10 Silkscreen'].hide_render = hide_labels
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.filepath = str(out / ('front-test.png' if test else name+'.png'))
    bpy.ops.render.render(write_still=True)
