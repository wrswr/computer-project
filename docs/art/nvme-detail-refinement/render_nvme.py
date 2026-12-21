from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
base=bpy.data.collections['SSD baseline']
candidate=bpy.data.collections['SSD candidate']
base.hide_viewport=False
for version in ('before','after'):
    base.hide_render=version!='before'
    candidate.hide_render=version!='after'
    for view in ('Angle','Top','Connector'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/f'{version}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
bpy.data.collections['Optional cooling illustration'].hide_render=False
scene.camera=bpy.data.objects['Angle']
scene.render.filepath=str(out/'after-cooling.png')
bpy.ops.render.render(write_still=True)
