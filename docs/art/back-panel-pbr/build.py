from pathlib import Path
from math import tau,cos,sin
import bpy
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
candidate=bpy.data.collections['backPanel candidate']
for name in ('sidePanel baseline','sidePanel candidate','backPanel baseline'):
    col=bpy.data.collections[name]
    for ob in list(col.objects): bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.collections.remove(col)
previous=bpy.data.collections.new('Back previous'); scene.collection.children.link(previous)
for ob in list(candidate.objects):
    dup=ob.copy(); dup.data=ob.data.copy(); previous.objects.link(dup)
materials={}
for ob in candidate.objects:
    if ob.type!='MESH': continue
    for i,mat in enumerate(ob.data.materials):
        if mat.name not in materials:
            materials[mat.name]=mat.copy()
            materials[mat.name].name=mat.name+' PBR'
        ob.data.materials[i]=materials[mat.name]
for old,m in materials.items():
    if old not in ('Pressed powder coated steel','Satin screw steel'): continue
    tree=m.node_tree; p=tree.nodes.get('Principled BSDF')
    def tex(file):
        im=bpy.data.images.load(str(out/file),check_existing=True)
        im.colorspace_settings.name='Non-Color'
        if not im.packed_file: im.pack()
        n=tree.nodes.new('ShaderNodeTexImage'); n.image=im
        return n
    r=tex('coat-rough.png' if old=='Pressed powder coated steel' else 'steel-rough.png')
    tree.links.new(r.outputs['Color'],p.inputs['Roughness'])
    if old=='Pressed powder coated steel':
        t=tex('coat-normal.png'); n=tree.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value=.18
        tree.links.new(t.outputs['Color'],n.inputs['Color'])
        tree.links.new(n.outputs['Normal'],p.inputs['Normal'])
dark=bpy.data.materials.new('Captive screw socket shadow'); dark.use_nodes=True
p=dark.node_tree.nodes.get('Principled BSDF')
p.inputs['Base Color'].default_value=(.018,.02,.023,1)
p.inputs['Metallic'].default_value=.65; p.inputs['Roughness'].default_value=.43
verts=[]; faces=[]
for y in (-.20,.20):
    k=len(verts)
    for z in (-.00288,-.00272):
        verts.extend((-.198+.00086*cos(tau*i/6),y+.00086*sin(tau*i/6),z) for i in range(6))
    faces.append(tuple(k+i for i in reversed(range(6))))
    faces.extend((k+i,k+(i+1)%6,k+6+(i+1)%6,k+6+i) for i in range(6))
me=bpy.data.meshes.new('Rear screw socket recesses')
me.from_pydata(verts,[],faces); me.materials.append(dark); me.update()
ob=bpy.data.objects.new('Rear captive screw socket floors',me); candidate.objects.link(ob)
bpy.context.view_layer.update()
for ob in candidate.objects:
    if ob.type!='MESH': continue
    data=ob.data; uv=data.uv_layers.active or data.uv_layers.new(name='Finish UV')
    transform=ob.matrix_world; normal=transform.to_3x3().inverted().transposed()
    for p in data.polygons:
        n=normal@p.normal; axis=max(range(3),key=lambda i:abs(n[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=transform@data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(co[u]*12,co[v]*12)
previous.hide_render=True; previous.hide_viewport=True
candidate.hide_render=False; candidate.hide_viewport=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'back-panel-pbr.blend'))
