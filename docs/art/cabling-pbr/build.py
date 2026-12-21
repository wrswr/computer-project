from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
scene.render.threads_mode='FIXED'; scene.render.threads=2
previous=bpy.data.objects['Harness candidate mesh']
source=bpy.data.objects['Staged harness V4.2 refined'].data
names=list(bpy.data.objects['Staged harness V4.2 refined']['section_names'])
section=source.attributes['harness_section'].data
candidate=bpy.data.collections.new('Harness PBR'); scene.collection.children.link(candidate)
obj=previous.copy(); obj.data=previous.data.copy(); candidate.objects.link(obj)
obj.name='Harness PBR mesh'
me=obj.data
assert me.shape_keys and len(me.shape_keys.key_blocks)>1
mats={}
for i,m in enumerate(me.materials):
    if m.name not in mats:
        mats[m.name]=m.copy(); mats[m.name].name=m.name+' PBR'
    me.materials[i]=mats[m.name]
def image(file,space):
    im=bpy.data.images.load(str(out/file),check_existing=True)
    im.colorspace_settings.name=space
    if not im.packed_file: im.pack()
    return im
for name,m in mats.items():
    if 'PVC' not in name: continue
    tree=m.node_tree; p=tree.nodes.get('Principled BSDF')
    def tex(file,space):
        n=tree.nodes.new('ShaderNodeTexImage'); n.image=image(file,space); return n
    c=tex('braid-color.png','sRGB')
    r=tex('braid-rough.png','Non-Color')
    t=tex('braid-normal.png','Non-Color')
    normal=tree.nodes.new('ShaderNodeNormalMap'); normal.inputs['Strength'].default_value=.42
    tree.links.new(c.outputs['Color'],p.inputs['Base Color'])
    tree.links.new(r.outputs['Color'],p.inputs['Roughness'])
    tree.links.new(t.outputs['Color'],normal.inputs['Color'])
    tree.links.new(normal.outputs['Normal'],p.inputs['Normal'])
# Source sections and vertex order precede connector-detail vertices in the candidate.
by_section={}
for p in source.polygons:
    s=section[p.index].value
    if ' wire ' in names[s]: by_section.setdefault(s,set()).update(p.vertices)
coordinates={}
basis=me.shape_keys.key_blocks[0].data
for s,vertices in by_section.items():
    ids=sorted(vertices)
    assert len(ids)%6==0
    rings=[ids[i:i+6] for i in range(0,len(ids),6)]
    centers=[sum((basis[i].co for i in ring),Vector())/6 for ring in rings]
    length=0
    for r,ring in enumerate(rings):
        if r: length+=(centers[r]-centers[r-1]).length
        for a,i in enumerate(ring): coordinates[i]=(a/6,length/.006)
uv=me.uv_layers.active or me.uv_layers.new(name='Cable weave UV')
for p in me.polygons:
    vals=[coordinates.get(me.loops[li].vertex_index) for li in p.loop_indices]
    if all(v is not None for v in vals):
        seam=max(v[0] for v in vals)-min(v[0] for v in vals)>.5
        for li,(u,v) in zip(p.loop_indices,vals):
            uv.data[li].uv=((u+1 if seam and u<.5 else u)*4,v)
    else:
        for li in p.loop_indices:
            co=basis[me.loops[li].vertex_index].co
            uv.data[li].uv=(co.x*100,co.y*100)
bpy.data.collections['Harness baseline'].hide_render=True
bpy.data.collections['Harness baseline'].hide_viewport=True
bpy.data.collections['Harness candidate'].hide_render=True
bpy.data.collections['Harness candidate'].hide_viewport=True
candidate.hide_render=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'cabling-pbr.blend'))
