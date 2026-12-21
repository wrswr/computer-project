import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-pbr-candidate/motherboard.glb')
bpy.context.view_layer.update()
for o in bpy.data.objects:
    if o.type=='MESH':
        p=[o.matrix_world @ Vector(c) for c in o.bound_box]
        print('BOX',o.name,tuple(round(min(v[i] for v in p),4) for i in range(3)),tuple(round(max(v[i] for v in p),4) for i in range(3)),[m.name for m in o.data.materials])
