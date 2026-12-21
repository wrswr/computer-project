"""Export only candidate geometry with the existing V4.2 scale and basis."""
from pathlib import Path
from math import pi
import gc
import bpy
import numpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
col=bpy.data.collections['GPU candidate']
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for obj in col.objects:
    if obj.type not in {'MESH','CURVE'}: continue
    ev=obj.evaluated_get(deps); data=ev.to_mesh()
    if not data: continue
    transform=basis @ ev.matrix_world
    remaps={}
    for p in data.polygons:
        if not len(data.materials) or not data.materials[p.material_index]: continue
        name=data.materials[p.material_index].name
        verts,faces,smooth=batches.setdefault(name,([],[],[]))
        remap=remaps.setdefault(name,{})
        face=[]
        for i in p.vertices:
            if i not in remap:
                remap[i]=len(verts); verts.append(tuple(transform @ data.vertices[i].co))
            face.append(remap[i])
        faces.append(face); smooth.append(p.use_smooth)
    ev.to_mesh_clear()
export=bpy.data.collections.new('Export GPU')
bpy.context.scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for name,(verts,faces,smooth) in batches.items():
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces)
    data.materials.append(bpy.data.materials[name])
    for p,s in zip(data.polygons,smooth): p.use_smooth=s
    data.update()
    obj=bpy.data.objects.new(name,data); export.objects.link(obj); obj.select_set(True); objects.append(obj)
bpy.context.view_layer.objects.active=objects[0]
del batches
gc.collect()
bpy.ops.export_scene.gltf(filepath=str(OUT/'gpu-detail-candidate.glb'),export_format='GLB',use_selection=True,export_yup=True)
