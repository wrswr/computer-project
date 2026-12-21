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
baseline=bpy.data.collections['GPU baseline']
candidate=bpy.data.collections['GPU candidate']
for label in ('before','after'):
    baseline.hide_render=label!='before'
    candidate.hide_render=label!='after'
    scene.render.filepath=str(out/('back-'+label+'.png'))
    bpy.ops.render.render(write_still=True)
