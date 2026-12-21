from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
files={'coat-rough.png','coat-normal.png','steel-rough.png'}
old=[im for im in bpy.data.images if im.name in files]
for im in old:
    replacement=bpy.data.images.load(str(out/im.name),check_existing=False)
    replacement.colorspace_settings.name='Non-Color'; replacement.pack()
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for node in m.node_tree.nodes:
            if node.type=='TEX_IMAGE' and node.image==im: node.image=replacement
    bpy.data.images.remove(im)
    replacement.name=replacement.name.removesuffix('.001')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'side-panel-pbr.blend'))
exec(compile((out/'export.py').read_text(encoding='utf-8-sig'),'panel_export','exec'))
