from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
for mat in bpy.data.materials:
    if not mat.use_nodes: continue
    for node in mat.node_tree.nodes:
        if node.type!='TEX_IMAGE' or not node.image: continue
        name=node.image.name.split('.')[0]
        if name not in ('mask-color','mask-rough','metal-rough'): continue
        image=bpy.data.images.load(str(out/(name+'.png')),check_existing=False)
        if name!='mask-color': image.colorspace_settings.name='Non-Color'
        node.image=image
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.filepath=str(out/'compact.png')
bpy.ops.render.render(write_still=True)
