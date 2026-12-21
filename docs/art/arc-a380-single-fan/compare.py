from pathlib import Path
import bpy
from math import pi
from mathutils import Vector, Matrix
out=Path(__file__).resolve().parent
scene=bpy.context.scene
for o in scene.objects:
    if o.type=='MESH': o.hide_render=True
bpy.ops.import_scene.gltf(filepath='E:/computerstudy/public/models/real-pc-v42-staging/gpu.glb')
objects=list(bpy.context.selected_objects)
meshes=[o for o in objects if o.type=='MESH']
rot=Matrix.Rotation(-pi/2,4,'X')
worlds={o:rot @ o.matrix_world for o in meshes}
pts=[worlds[o] @ Vector(v) for o in meshes for v in o.bound_box]
lo=Vector(tuple(min(p[i] for p in pts) for i in range(3)))
hi=Vector(tuple(max(p[i] for p in pts) for i in range(3)))
center=(lo+hi)/2
scale=Matrix.Diagonal((.190/(hi.x-lo.x),.124/(hi.y-lo.y),.039/(hi.z-lo.z),1))
transform=scale @ Matrix.Translation(-center)
for o in meshes:
    copy=o.data.copy()
    copy.transform(transform @ worlds[o])
    obj=bpy.data.objects.new('Comparison '+o.name,copy)
    scene.collection.objects.link(obj)
    o.hide_render=True
scene.render.filepath=str(out/'baseline-front.png')
bpy.ops.render.render(write_still=True)
scene.camera.location=(.13,-.17,-.28)
scene.camera.rotation_euler=(-scene.camera.location).to_track_quat('-Z','Y').to_euler()
scene.render.filepath=str(out/'baseline-back.png')
bpy.ops.render.render(write_still=True)
