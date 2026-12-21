from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
cam=bpy.data.objects['Edge view']
target=Vector((.19,.215,.001))
cam.location=target+Vector((.13,-.10,.14))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.ortho_scale=.095; scene.camera=cam
base=bpy.data.collections['Side previous']; candidate=bpy.data.collections['sidePanel candidate']
new=[bpy.data.objects.get(n) for n in ('Glass polished cut edges','Captive screw recessed sockets')]
# Match the prior surface finish for the candidate when rendering the before state.
materials=[m for m in bpy.data.materials if m.name=='Satin screw steel PBR']
for state in ('before','after'):
    base.hide_render=state!='before'; candidate.hide_render=state!='after'
    scene.render.filepath=str(out/(state+'-edge.png'))
    bpy.ops.render.render(write_still=True)
