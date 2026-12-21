import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/docs/art/gpu-material-refinement/gpu-matte.glb')
for o in bpy.data.objects:
    if o.type == 'MESH':
        area=sum(p.area for p in o.data.polygons)
        print('AREA',round(area,5),o.name, [m.name if m else '-' for m in o.data.materials])
