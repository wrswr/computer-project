from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
for part,view in [('sidePanel','Front view'),('backPanel','Rear view')]:
    other='backPanel' if part=='sidePanel' else 'sidePanel'
    for version in ('before','after'):
        bpy.data.collections[other+' baseline'].hide_render=True
        bpy.data.collections[other+' candidate'].hide_render=True
        bpy.data.collections[part+' baseline'].hide_render=version!='before'
        bpy.data.collections[part+' candidate'].hide_render=version!='after'
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/(part+'-'+version+'.png'))
        bpy.ops.render.render(write_still=True)
