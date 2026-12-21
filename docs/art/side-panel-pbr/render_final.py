from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
bpy.data.collections['Side previous'].hide_render=True
bpy.data.collections['sidePanel candidate'].hide_render=False
scene.camera=bpy.data.objects['Front view']
scene.render.filepath=str(out/'after-front.png')
bpy.ops.render.render(write_still=True)
cam=bpy.data.objects['Edge view']; target=Vector((.19,.215,.001))
cam.location=target+Vector((.13,-.10,.14))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.ortho_scale=.095; scene.camera=cam
scene.render.filepath=str(out/'after-edge.png')
bpy.ops.render.render(write_still=True)
