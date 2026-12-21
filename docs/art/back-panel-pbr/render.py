from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
base=bpy.data.collections['Back previous']; candidate=bpy.data.collections['backPanel candidate']
cam=bpy.data.objects['Edge view']
target=Vector((-.198,-.20,-.0023))
cam.location=target+Vector((.13,-.10,-.14))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.ortho_scale=.095
for view,camera in [('rear',bpy.data.objects['Rear view']),('corner',cam)]:
    scene.camera=camera
    for state in ('before','after'):
        base.hide_render=state!='before'; candidate.hide_render=state!='after'
        scene.render.filepath=str(out/f'{state}-{view}.png')
        bpy.ops.render.render(write_still=True)
