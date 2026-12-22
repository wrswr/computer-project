import bpy, json, os, hashlib
from mathutils import Vector
OUT=r'E:\computerstudy\docs\art\gpu-memory-package-study'
BLEND=os.path.join(OUT,'gpu-memory-study.blend')
PNG=os.path.join(OUT,'gpu-memory-study.png')
GLB=os.path.join(OUT,'gpu-memory-study.glb')
bpy.ops.wm.open_mainfile(filepath=BLEND)
# Consolidate visually equivalent per-object detail materials for a small draw-call set.
def get_or_make(name, color, metallic, roughness):
    m=bpy.data.materials.get(name)
    if m: return m
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=roughness
    return m
mark=get_or_make('M_Die_mark',(.10,.14,.15),.18,.32)
vram_top=get_or_make('M_VRAM_top',(.12,.13,.14),.14,.32)
objects=[o for o in bpy.context.scene.objects if o.type in {'MESH','CURVE'} and o.name!='Studio_Backdrop']
for o in objects:
    for slot in o.material_slots:
        if slot.material and slot.material.name.startswith('M_Die_mark_'): slot.material=mark
        elif slot.material and slot.material.name.startswith('M_VRAM_top_'): slot.material=vram_top
    if o.type=='CURVE' or o.modifiers:
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active=o
        bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.select_set(False)
# Name-based hit groups survive the merge. Board detail is its own non-selectable teaching surface.
objects=[o for o in bpy.context.scene.objects if o.type=='MESH' and o.name!='Studio_Backdrop']
roles={
 'gpu-core-selection':[o for o in objects if o.name.startswith('gpu-core-')],
 'gpu-vram-selection':[o for o in objects if o.name.startswith('gpu-vram-')],
 'gpu-board-detail':[o for o in objects if not o.name.startswith(('gpu-core-','gpu-vram-'))],
}
merged=[]
for name, group in roles.items():
    if not group: continue
    bpy.ops.object.select_all(action='DESELECT')
    for o in group: o.select_set(True)
    bpy.context.view_layer.objects.active=group[0]
    if len(group)>1: bpy.ops.object.join()
    ob=bpy.context.object; ob.name=name; ob.data.name=name+'_mesh'; ob.select_set(True); merged.append(ob)
bpy.ops.object.select_all(action='DESELECT')
for ob in merged: ob.select_set(True)
bpy.context.view_layer.objects.active=merged[0]
bpy.ops.export_scene.gltf(filepath=GLB,export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
tri=0; mats=set()
for ob in merged:
    ev=ob.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=ev.to_mesh(); tri+=sum(max(0,len(p.vertices)-2) for p in me.polygons); ev.to_mesh_clear()
    mats.update(slot.material.name for slot in ob.material_slots if slot.material)
meta={
 'asset':'GPU core and board-mounted graphics memory teaching close-up',
 'source':'Original generic observation sample; not an RTX 4060 PCB recreation',
 'units':'metres','axes':{'Blender_up':'Z','glTF_up':'Y'},
 'dimensions_mm':[96.2,76.2,5.15], 'triangle_count':tri,
 'blender_mesh_objects':len(merged),'material_count':len(mats),'material_names':sorted(mats),
 'semantic_nodes':{'core':'gpu-core-selection','vram':'gpu-vram-selection','board':'gpu-board-detail'},
 'semantic_selection':'GPU core meshes are merged into one selectable core node; four illustrative GDDR packages are merged into one selectable VRAM node.',
 'illustrative_only':['four memory packages are a visual teaching arrangement, not a package count for RTX 4060','guide traces are decorative and do not depict real circuit routing','package and die proportions are approximate','8 GB is an RTX 4060 board specification, not derived from this package count'],
 'source_urls':['https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification','https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html']}
for f in ('gpu-memory-study.glb','gpu-memory-study.blend','gpu-memory-study.png'):
    with open(os.path.join(OUT,f),'rb') as h: meta.setdefault('sha256',{})[f]=hashlib.sha256(h.read()).hexdigest()
with open(os.path.join(OUT,'manifest.json'),'w',encoding='utf-8') as h: json.dump(meta,h,ensure_ascii=False,indent=2)
print('GPU_MEMORY_OPTIMIZED='+json.dumps(meta,ensure_ascii=False))
