from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
bpy.data.collections['Optional cooling illustration'].hide_render=False
scene.camera=bpy.data.objects['Angle']
scene.render.filepath=str(out/'cooling-reference.png')
bpy.ops.render.render(write_still=True)
