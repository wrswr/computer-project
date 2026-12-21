"""Bake candidate meshes by material in the V4.2 package basis."""
from pathlib import Path
from math import pi
import bpy
from mathutils import Matrix

out=Path(__file__).resolve().parent
col=bpy.data.collections['CPU candidate']
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for obj in col.objects:
    ev=obj.evaluated_get(deps)
    data=ev.to_mesh()
    if not data: continue
    transform=basis @ ev.matrix_world
    remaps={}
    for p in data.polygons:
        name=data.materials[p.material_index].name
        verts,faces=batches.setdefault(name,([],[]))
        remap=remaps.setdefault(name,{})
        face=[]
        for i in p.vertices:
            if i not in remap:
                remap[i]=len(verts)
                verts.append(tuple(transform @ data.vertices[i].co))
            face.append(remap[i])
        faces.append(face)
    ev.to_mesh_clear()
export=bpy.data.collections.new('CPU export')
bpy.context.scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for name,(verts,faces) in batches.items():
    mesh=bpy.data.meshes.new(name); mesh.from_pydata(verts,[],faces)
    mesh.materials.append(bpy.data.materials[name]); mesh.update()
    obj=bpy.data.objects.new(name,mesh); export.objects.link(obj)
    obj.select_set(True); objects.append(obj)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'cpu-detail-candidate.glb'),export_format='GLB',use_selection=True,export_yup=True)
