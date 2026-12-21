import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-gpu-v2-candidate/gpu.glb')
for o in bpy.data.objects:
    if o.type=='MESH':
        pts=[o.matrix_world @ Vector(c) for c in o.bound_box]
        print('BOX',o.name,tuple(round(min(p[i] for p in pts),5) for i in range(3)),tuple(round(max(p[i] for p in pts),5) for i in range(3)),[m.name for m in o.data.materials])
