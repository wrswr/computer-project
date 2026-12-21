from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
old=bpy.data.collections['Harness candidate']; new=bpy.data.collections['Harness PBR']
old.hide_viewport=False
for col in (old,new):
    for ob in col.objects:
        for key in ob.data.shape_keys.key_blocks[1:]: key.value=1 if key.name=='Stage 1' else 0
source=bpy.data.objects['Staged harness V4.2 refined']
names=list(source['section_names'])
idx=next(i for i,n in enumerate(names) if ' wire ' in n)
ids=sorted({v for p in source.data.polygons if source.data.attributes['harness_section'].data[p.index].value==idx for v in p.vertices})
key=bpy.data.objects['Harness PBR mesh'].data.shape_keys.key_blocks['Stage 1'].data
ring=ids[(len(ids)//12)*6:][:6]
target=sum((key[i].co for i in ring),Vector())/len(ring)
cam=bpy.data.objects['Connector']; cam.location=target+Vector((.014,-.018,.023))
cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
cam.data.clip_start=.0001; cam.data.ortho_scale=.026; scene.camera=cam
for state in ('before','after'):
    old.hide_render=state!='before'; new.hide_render=state!='after'
    scene.render.filepath=str(out/(state+'-braid.png'))
    bpy.ops.render.render(write_still=True)
