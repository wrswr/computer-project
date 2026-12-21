from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
bpy.data.collections['CPU candidate'].hide_render=True
bpy.data.collections['CPU baseline'].hide_render=True
bpy.data.collections['Socket reference'].hide_render=False
cam=bpy.data.objects['Angle']; cam.data.ortho_scale=.075
scene.camera=cam; scene.render.filepath=str(out/'socket-angle.png')
bpy.ops.render.render(write_still=True)
