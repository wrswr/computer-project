from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
old=bpy.data.collections['Harness candidate']; old.hide_viewport=False
new=bpy.data.collections['Harness PBR']
for col in (old,new):
    for ob in col.objects:
        keys=ob.data.shape_keys.key_blocks
        for key in keys[1:]: key.value=1 if key.name=='Stage 1' else 0
for state in ('before','after'):
    old.hide_render=state!='before'; new.hide_render=state!='after'
    for view in ('Overview','Connector'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/f'{state}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
