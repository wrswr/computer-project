from pathlib import Path
import bpy,math
from mathutils import Vector
out=Path(__file__).resolve().parent; root=out.parents[2]
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=8
s.cycles.use_denoising=True; s.render.threads_mode='FIXED'; s.render.threads=2
s.view_settings.view_transform='AgX'; s.view_settings.exposure=-1.5
bpy.ops.object.camera_add(location=(0,-.65,0))
full=bpy.context.object; full.rotation_euler=(math.pi/2,0,0); full.data.type='ORTHO'; full.data.ortho_scale=.34
target=Vector((.041,-.0008,-.063))
bpy.ops.object.camera_add(location=target+Vector((.035,-.17,.06)))
macro=bpy.context.object; macro.rotation_euler=(target-macro.location).to_track_quat('-Z','Y').to_euler()
macro.data.type='ORTHO'; macro.data.ortho_scale=.055; macro.data.clip_start=.001
for loc,power,size in [((-.15,-.30,.17),9,.22),((.18,-.25,.03),5,.2),((0,-.24,-.22),4,.16)]:
    bpy.ops.object.light_add(type='AREA',location=loc); l=bpy.context.object; l.data.energy=power; l.data.size=size
    l.rotation_euler=(-l.location).to_track_quat('-Z','Y').to_euler()
for name,path in [('before','public/models/real-pc-pbr-candidate/motherboard.glb'),
                  ('after','docs/art/atx-board-component-study/motherboard-components.glb')]:
    existing=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root/path))
    objects=list(set(bpy.data.objects)-existing)
    for view,cam,w,h in [('full',full,640,720),('macro',macro,640,540)]:
        s.camera=cam; s.render.resolution_x=w; s.render.resolution_y=h; s.render.resolution_percentage=100
        s.render.filepath=str(out/(name+'-'+view+'.png')); bpy.ops.render.render(write_still=True)
    for o in objects: bpy.data.objects.remove(o,do_unlink=True)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
