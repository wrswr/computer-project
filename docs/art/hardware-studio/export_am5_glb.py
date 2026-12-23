"""Export only the authored AM5 motherboard collection to a standalone GLB."""
from pathlib import Path
import bpy
ROOT=Path(__file__).resolve().parent
src=ROOT/'PC-WORLD-AM5-Studio.blend'
out=ROOT/'PC-WORLD-AM5-Studio.glb'
bpy.ops.wm.open_mainfile(filepath=str(src))
collection=bpy.data.collections.get('PHOTO | Precision hardware')
if collection is None: raise RuntimeError('Expected authored collection missing')
# Convert text labels on a copied scene to meshes so the GLB is self-contained.
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for ob in collection.all_objects:
    if ob.type in {'MESH','CURVE','FONT'}:
        objects.append(ob)
        ob.select_set(True)
if not objects: raise RuntimeError('No authored mesh objects found')
bpy.context.view_layer.objects.active=next((o for o in objects if o.type=='MESH'),objects[0])
for ob in objects:
    if ob.type in {'CURVE','FONT'}:
        bpy.context.view_layer.objects.active=ob
        ob.select_set(True)
        bpy.ops.object.convert(target='MESH')
        ob.select_set(False)
bpy.ops.object.select_all(action='DESELECT')
for ob in collection.all_objects:
    if ob.type in {'MESH','CURVE','FONT'}: ob.select_set(True)
bpy.context.view_layer.objects.active=next(o for o in collection.all_objects if o.type=='MESH')
bpy.ops.export_scene.gltf(filepath=str(out),export_format='GLB',use_selection=True,export_apply=True,export_materials='EXPORT',export_texcoords=True,export_normals=True,export_cameras=False,export_lights=False,export_yup=True)
print('EXPORTED',out,'MESHES',sum(o.type=='MESH' for o in collection.all_objects))
