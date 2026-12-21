from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED'; scene.render.threads=2
base=bpy.data.collections['Case baseline']; candidate=bpy.data.collections['Case candidate']
base.hide_render=True; base.hide_viewport=True
candidate.hide_render=False; candidate.hide_viewport=False
screw=bpy.data.objects['Intake recessed hex fasteners']
for state in ('before','after'):
    screw.hide_render=state=='before'
    for name,rough in [('Powder coated steel',.39),('Exposed folded steel edge',.30)]:
        tree=bpy.data.materials[name].node_tree
        p=tree.nodes.get('Principled BSDF')
        for socket in (p.inputs['Roughness'],p.inputs['Normal']):
            if state=='before':
                for link in list(socket.links): tree.links.remove(link)
                if socket.name=='Roughness': socket.default_value=rough
        # Restore links from the named texture images for the candidate.
        if state=='after':
            for node in tree.nodes:
                if node.type=='TEX_IMAGE' and node.image and node.image.name in ('coat-rough.png','steel-rough.png'):
                    tree.links.new(node.outputs['Color'],p.inputs['Roughness'])
                if node.type=='NORMAL_MAP':
                    tree.links.new(node.outputs['Normal'],p.inputs['Normal'])
    for view in ('Angle','Front','Tray'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/f'{state}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
