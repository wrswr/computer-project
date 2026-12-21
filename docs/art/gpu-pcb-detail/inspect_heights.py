import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-gpu-v2-candidate/gpu.glb')
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()


for y in (.33,.34,.345,.35,.355,.36,.365,.37,.375):
    for x in (-.59,-.55,-.5,-.45,-.4,-.36):
        hit,loc,n,idx,obj,mat=bpy.context.scene.ray_cast(dg,Vector((x,y,1)),Vector((0,0,-1)))
        print('POINT',x,y,round(loc.z,6) if hit else '-',obj.name if hit else '-')
