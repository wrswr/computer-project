"""Render current and proposed full-PC product shots from the same camera."""
from pathlib import Path
import bpy

out = Path(__file__).resolve().parent
scene = bpy.context.scene
current = bpy.data.collections['CURRENT · V4.2 standard assembled PC']
improved = bpy.data.collections['IMPROVED · V4.2 parts + case/side candidates']
current_lights = bpy.data.collections['Current workshop lighting approximation']
photo_lights = bpy.data.collections['Improved product photography softboxes']
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 12
# Keep the offline preview usable on this memory-constrained host. The requested
# image is a discussion plate, so avoid the high-memory OIDN denoise buffer.
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 1024
scene.render.resolution_y = 800
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.camera = bpy.data.objects['Full ATX product camera']
world_shader = scene.world.node_tree.nodes['Background']
for state, show, lights, world_strength in (
    ('current', current, current_lights, 0.32),
    ('improved', improved, photo_lights, 0.44),
):
    current.hide_render = show is not current
    improved.hide_render = show is not improved
    current_lights.hide_render = lights is not current_lights
    photo_lights.hide_render = lights is not photo_lights
    world_shader.inputs['Strength'].default_value = world_strength
    scene.render.filepath = str(out / f'{state}-assembled-pc.png')
    bpy.ops.render.render(write_still=True)
