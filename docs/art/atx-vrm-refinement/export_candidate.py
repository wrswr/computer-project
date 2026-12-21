"""Export the saved candidate board using the V4.2 material batching convention."""
from pathlib import Path
from math import pi
import bpy
import numpy
from mathutils import Matrix
OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
# Material-batched, Y-up export using the same board collections as V4.2.
deps=bpy.context.evaluated_depsgraph_get()
rotation=Matrix.Rotation(pi/2,4,'X')
batches={}
for col in list(bpy.data.collections):
    if col.name[:2] not in {f'{i:02}' for i in range(1,11)}:
        continue
    for obj in list(col.objects):
        if obj.type not in {'MESH','CURVE','FONT'}:
            continue
        ev=obj.evaluated_get(deps)
        data=ev.to_mesh()
        if not data:
            continue
        transform=rotation@ev.matrix_world
        flat=obj.name.startswith(('LGA contact array','DIMM spring contacts','PCIe contact springs',
            'M.2 socket solder tails','Rear solder lands','SMT tinned end caps','SMT resistor and capacitor bodies'))
        direction=-1 if obj.name.startswith('Rear solder lands') else 1
        remaps={}
        for poly in data.polygons:
            if flat and poly.normal.z*direction<.9:
                continue
            if not len(data.materials) or not data.materials[poly.material_index]:
                continue
            name=data.materials[poly.material_index].name
            verts,faces,smooth=batches.setdefault(name,([],[],[]))
            remap=remaps.setdefault(name,{})
            face=[]
            for index in poly.vertices:
                if index not in remap:
                    remap[index]=len(verts)
                    verts.append(tuple(transform@data.vertices[index].co))
                face.append(remap[index])
            faces.append(face)
            smooth.append(poly.use_smooth)
        ev.to_mesh_clear()

export=bpy.data.collections.new('Candidate export')
scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for name,(verts,faces,smooth) in batches.items():
    if not faces:
        continue
    data=bpy.data.meshes.new(name)
    data.from_pydata(verts,[],faces)
    data.materials.append(bpy.data.materials[name])
    for poly,flag in zip(data.polygons,smooth):
        poly.use_smooth=flag
    data.update()
    obj=bpy.data.objects.new(name,data)
    export.objects.link(obj)
    obj.select_set(True)
    objects.append(obj)
bpy.context.view_layer.objects.active=objects[0]
del batches
import gc
gc.collect()
bpy.ops.export_scene.gltf(filepath=str(OUT/'motherboard-vrm-candidate.glb'), export_format='GLB', use_selection=True, export_yup=True)
