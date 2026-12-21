import bpy
from mathutils import Vector
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/docs/art/gpu-material-refinement/gpu-matte.glb')
bpy.context.view_layer.update(); dg=bpy.context.evaluated_depsgraph_get()
for x in [-.584,-.56,-.53,-.50,-.475,-.45,-.42,-.395,-.37]:
    spans=[]; last=None
    for i in range(61):
        y=.342+i*.0001
        hit,loc,n,idx,obj,mat=bpy.context.scene.ray_cast(dg,Vector((x,y,1)),Vector((0,0,-1)))
        name=obj.name if hit else 'none'
        if name!=last: spans.append((round(y,5),name)); last=name
    print('SPAN',x,spans)
