from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
cam=bpy.data.objects['Fan view']
cam.location=(.20,.39,.17)
cam.rotation_euler=(Vector((0,-.008,0))-cam.location).to_track_quat('-Z','Y').to_euler()
scene.camera=cam
bpy.data.collections['GPU baseline'].hide_render=True
bpy.data.collections['GPU candidate'].hide_render=False
scene.render.filepath=str(out/('back-after.png' if (out/'gpu-pbr.blend').exists() else 'back-before.png'))
import sys
if '--' in sys.argv: scene.render.filepath=str(out/('back-'+sys.argv[-1]+'.png'))
bpy.ops.render.render(write_still=True)
