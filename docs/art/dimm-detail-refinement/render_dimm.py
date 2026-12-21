from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
base=bpy.data.collections['DIMM baseline']
candidate=bpy.data.collections['DIMM candidate']
base.hide_viewport=False
for version in ('before','after'):
    base.hide_render=version!='before'
    candidate.hide_render=version!='after'
    for view in ('Angle','Edge','Top'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/f'{version}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
plates=[ob for ob in candidate.objects if ob.name.startswith(('Heat spreader','Spreader crown'))]
for ob in plates: ob.hide_render=True
scene.camera=bpy.data.objects['Angle']
scene.render.filepath=str(out/'after-pcb.png')
bpy.ops.render.render(write_still=True)
