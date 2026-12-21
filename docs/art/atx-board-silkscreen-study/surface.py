import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-pbr-candidate/motherboard.glb')
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get()
for z in (.11,.10,.09,.08,.07,.06,.05,.04,.03,.02,.01,0):
    row=[]
    for x in (.036,.039,.042,.045,.048,.051,.054,.057,.060):
        hit,p,n,idx,obj,mat=bpy.context.scene.ray_cast(dg,Vector((x,-1,z)),Vector((0,1,0)))
        row.append((obj.name,round(p.y,6)) if hit else ('none',0))
    print('ROW',z,row)
