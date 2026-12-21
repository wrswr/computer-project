from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
m=bpy.data.materials['Graphite polymer PBR']; tree=m.node_tree
p=tree.nodes.get('Principled BSDF')
def tex(name):
    im=bpy.data.images.load(str(out/name),check_existing=True)
    im.colorspace_settings.name='Non-Color'
    if not im.packed_file: im.pack()
    n=tree.nodes.new('ShaderNodeTexImage'); n.image=im
    return n
rough=tex('coat-rough.png')
tree.links.new(rough.outputs['Color'],p.inputs['Roughness'])
normal=tex('coat-normal.png'); n=tree.nodes.new('ShaderNodeNormalMap')
n.inputs['Strength'].default_value=.18
tree.links.new(normal.outputs['Color'],n.inputs['Color'])
tree.links.new(n.outputs['Normal'],p.inputs['Normal'])
bpy.ops.wm.save_as_mainfile(filepath=str(out/'side-panel-pbr.blend'))
exec(compile((out/'export.py').read_text(encoding='utf-8-sig'),'panel_export','exec'))
