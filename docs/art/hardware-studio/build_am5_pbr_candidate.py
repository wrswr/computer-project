"""Create a conservative, deterministic micro-PBR candidate for the AM5 board."""
from pathlib import Path
import math, bpy
ROOT=Path(__file__).resolve().parent
SRC=ROOT/'PC-WORLD-AM5-Studio.blend'
OUT_BLEND=ROOT/'PC-WORLD-AM5-Studio-PBR-candidate.blend'
OUT_GLB=ROOT/'PC-WORLD-AM5-Studio-PBR-candidate.glb'
bpy.ops.wm.open_mainfile(filepath=str(SRC))
TARGETS={'Satin black solder mask','Gunmetal oxide','Molded graphite polymer'}
# Periodic, low-amplitude monochrome images generated deterministically in Blender.
def make_image(name, rough=False, size=512):
    im=bpy.data.images.new(name,width=size,height=size,alpha=True,float_buffer=False)
    pixels=[]
    for y in range(size):
      v=y/size
      for x in range(size):
        u=x/size
        wave=(math.sin(2*math.pi*(u*7+v*3))+math.sin(2*math.pi*(u*11-v*5))*.55+math.sin(2*math.pi*(u*17+v*13))*.22)/1.77
        val=max(0.0,min(1.0,(.53+wave*(.065 if rough else .012))))
        if rough: rgba=(val,val,val,1)
        else: rgba=(.5+(val-.5)*.35,.5+(val-.5)*.35,1,1)
        pixels.extend(rgba)
    im.pixels[:]=pixels; im.pack(); return im
normal_img=make_image('T_AM5_MicroNormal_512')
rough_img=make_image('T_AM5_Roughness_512',True)
collection=bpy.data.collections.get('PHOTO | Precision hardware')
if collection is None: raise RuntimeError('Expected collection not found')
for material in bpy.data.materials:
    if material.name not in TARGETS: continue
    material.use_nodes=True
    nodes=material.node_tree.nodes; links=material.node_tree.links
    bsdf=next((n for n in nodes if n.type=='BSDF_PRINCIPLED'),None)
    if bsdf is None: continue
    ni=nodes.new('ShaderNodeTexImage'); ni.image=normal_img; ni.label='Subtle periodic micro-normal'; ni.location=(-560,-170); ni.image.colorspace_settings.name='Non-Color'
    nm=nodes.new('ShaderNodeNormalMap'); nm.space='TANGENT'; nm.inputs['Strength'].default_value=.16; nm.location=(-300,-170)
    links.new(ni.outputs['Color'],nm.inputs['Color']); links.new(nm.outputs['Normal'],bsdf.inputs['Normal'])
    ri=nodes.new('ShaderNodeTexImage'); ri.image=rough_img; ri.label='Subtle periodic roughness'; ri.location=(-560,80); ri.image.colorspace_settings.name='Non-Color'
    links.new(ri.outputs['Color'],bsdf.inputs['Roughness'])
# Create UVs only for meshes using the three target materials. Smart projection is local per object.
for ob in collection.all_objects:
    if ob.type!='MESH' or not any(slot.material and slot.material.name in TARGETS for slot in ob.material_slots): continue
    if not ob.data.uv_layers:
        bpy.ops.object.select_all(action='DESELECT'); ob.select_set(True); bpy.context.view_layer.objects.active=ob
        bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(island_margin=.015,angle_limit=math.radians(66))
        bpy.ops.object.mode_set(mode='OBJECT')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT_BLEND))
bpy.ops.object.select_all(action='DESELECT')
for ob in collection.all_objects:
    if ob.type in {'MESH','CURVE','FONT'}: ob.select_set(True)
for ob in collection.all_objects:
    if ob.type in {'CURVE','FONT'}:
        bpy.context.view_layer.objects.active=ob; bpy.ops.object.convert(target='MESH')
bpy.ops.object.select_all(action='DESELECT')
for ob in collection.all_objects:
    if ob.type=='MESH': ob.select_set(True)
bpy.context.view_layer.objects.active=next(o for o in collection.all_objects if o.type=='MESH')
bpy.ops.export_scene.gltf(filepath=str(OUT_GLB),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_cameras=False,export_lights=False,export_yup=True,export_image_format='AUTO')
print('PBR_CANDIDATE',OUT_GLB,'TARGETS',','.join(sorted(TARGETS)),'MESHES',sum(o.type=='MESH' for o in collection.all_objects))
