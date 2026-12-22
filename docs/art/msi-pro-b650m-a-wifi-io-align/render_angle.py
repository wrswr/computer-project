import bpy
from mathutils import Vector
from pathlib import Path
p=Path('E:/computerstudy/docs/art/msi-pro-b650m-a-wifi-io-align')
bpy.ops.wm.open_mainfile(filepath=str(p/'b650m-io-aligned.blend'))
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=12;s.cycles.use_denoising=True;s.view_settings.exposure=1.0
cam=s.camera;cam.location=(-.4,.1,.16);cam.data.type='ORTHO';cam.data.ortho_scale=.34;cam.rotation_euler=(Vector((0,0,0))-cam.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(p/'io-after-angle.png');bpy.ops.render.render(write_still=True)
