import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-gpu-v2-candidate/gpu.glb')
bpy.context.view_layer.update()
dg=bpy.context.evaluated_depsgraph_get()
for j in range(21):
    line=''
    for i in range(61):
        x=-.615+1.23*i/60
        y=-.32+.70*j/20
        hit,loc,n,idx,obj,mat=bpy.context.scene.ray_cast(dg,Vector((x,y,1)),Vector((0,0,-1)))
        name=obj.name if hit else ''
        line+= 'P' if 'PCB' in name else 'B' if 'anodized' in name else '.' if not hit else 'X'
    print('ROW',j,line)
