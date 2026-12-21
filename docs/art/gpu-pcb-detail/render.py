from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
root=out.parents[2]
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
s=bpy.context.scene
s.render.engine='CYCLES'; s.cycles.device='CPU'; s.cycles.samples=8
s.cycles.use_denoising=True
s.render.threads_mode='FIXED'; s.render.threads=2
s.render.resolution_x=720; s.render.resolution_y=420; s.render.resolution_percentage=100
s.view_settings.view_transform='AgX'; s.view_settings.exposure=-1
s.world.color=(.18,.18,.18)
center=Vector((-.475,.3445,.0562))
bpy.ops.object.camera_add(location=center+Vector((0,0,.35)))
cam=bpy.context.object; cam.rotation_euler=(0,0,0)
cam.data.type='ORTHO'; cam.data.ortho_scale=.035; cam.data.clip_start=.001; cam.data.clip_end=10
s.camera=cam
for offset,power,size in [((-.05,.045,.10),2,.07),((.07,.01,.12),1,.06),((0,-.07,.08),1.5,.045)]:
    bpy.ops.object.light_add(type='AREA',location=center+Vector(offset))
    l=bpy.context.object; l.data.energy=power; l.data.shape='DISK'; l.data.size=size
    l.rotation_euler=(center-l.location).to_track_quat('-Z','Y').to_euler()
for name,path in [('before','docs/art/gpu-material-refinement/gpu-matte.glb'),('after','docs/art/gpu-pcb-detail/gpu-pcb-edge.glb')]:
    existing=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(root/path))
    objects=list(set(bpy.data.objects)-existing)
    s.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    for o in objects: bpy.data.objects.remove(o,do_unlink=True)
    for m in list(bpy.data.materials): bpy.data.materials.remove(m)
