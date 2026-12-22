from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.device='CPU'
scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED'
scene.render.threads=2
scene.render.resolution_x=1024
scene.render.resolution_y=800
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.camera=bpy.data.objects['Full ATX product camera']
bpy.data.collections['CURRENT · V4.2 standard assembled PC'].hide_render=True
bpy.data.collections['IMPROVED · V4.2 parts + case/side candidates'].hide_render=False
bpy.data.collections['Current workshop lighting approximation'].hide_render=True
bpy.data.collections['Improved product photography softboxes'].hide_render=False
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=0.44
scene.render.filepath=str(out/'improved-assembled-pc.png')
bpy.ops.render.render(write_still=True)
