from pathlib import Path
import bpy, math
from mathutils import Vector
out=Path(__file__).resolve().parent
root=out.parents[2]
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=8
s.cycles.use_denoising=True; s.render.threads_mode='FIXED'; s.render.threads=2
s.render.resolution_x=720; s.render.resolution_y=680; s.render.resolution_percentage=100
s.view_settings.view_transform='AgX'; s.view_settings.exposure=-1.5
target=Vector((.048,-.0008,.091))
bpy.ops.object.camera_add(location=target+Vector((.012,-.25,.012)))
cam=bpy.context.object; cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.type='ORTHO'; cam.data.ortho_scale=.065; cam.data.clip_start=.001; s.camera=cam
for delta,power,size in [((-.04,-.15,.06),3,.09),((.07,-.12,.01),1.5,.08),((0,-.14,-.06),1,.09)]:
    bpy.ops.object.light_add(type='AREA',location=target+Vector(delta))
    l=bpy.context.object; l.data.energy=power; l.data.size=size
    l.rotation_euler=(target-l.location).to_track_quat('-Z','Y').to_euler()
for name,path in [('before','public/models/real-pc-pbr-candidate/motherboard.glb'),
                  ('after','docs/art/atx-board-silkscreen-study/motherboard-study.glb')]:
    existing=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root/path))
    objects=list(set(bpy.data.objects)-existing)
    s.render.filepath=str(out/(name+'.png')); bpy.ops.render.render(write_still=True)
    for o in objects: bpy.data.objects.remove(o,do_unlink=True)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
