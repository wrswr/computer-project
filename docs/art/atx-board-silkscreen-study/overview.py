from pathlib import Path
import bpy, math
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=8
s.cycles.use_denoising=True; s.render.threads_mode='FIXED'; s.render.threads=2
s.render.resolution_x=720; s.render.resolution_y=820; s.render.resolution_percentage=100
s.view_settings.view_transform='AgX'; s.view_settings.exposure=-1.5
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-pbr-candidate/motherboard.glb')
bpy.ops.object.camera_add(location=(0,-.65,0))
cam=bpy.context.object; cam.rotation_euler=(math.pi/2,0,0); cam.data.type='ORTHO'; cam.data.ortho_scale=.34; s.camera=cam
for loc,power,size in [((-.15,-.30,.17),9,.22),((.18,-.25,.03),5,.2),((0,-.24,-.22),4,.16)]:
    bpy.ops.object.light_add(type='AREA',location=loc); l=bpy.context.object; l.data.energy=power; l.data.size=size
    l.rotation_euler=(-l.location).to_track_quat('-Z','Y').to_euler()
s.render.filepath=str(out/'overview.png'); bpy.ops.render.render(write_still=True)
