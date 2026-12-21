from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
source=(out.parent/'cpu-detail-refinement'/'export_cpu.py').read_text()
source=source.split('bpy.ops.export_scene.gltf(')[0]
source=source.replace('out=Path(__file__).resolve().parent','out=out')
exec(compile(source,'cpu_batch','exec'))
for obj in objects:
    data=obj.data
    uv=data.uv_layers.new(name='Package XY')
    for loop in data.loops:
        p=data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.x/(.04*6.35)+.5,p.z/(.04*6.35)+.5)
bpy.ops.export_scene.gltf(filepath=str(out/'cpu-pbr.glb'),export_format='GLB',use_selection=True,export_yup=True)
# The socket is a standalone reference asset, not part of the CPU bounds.
for obj in objects: obj.hide_render=True
bpy.data.collections['CPU export'].hide_render=True
bpy.ops.object.select_all(action='DESELECT')
socket_objects=[]
for ob in bpy.data.collections['Socket reference'].objects:
    data=ob.data.copy()
    data.transform(basis)
    obj=bpy.data.objects.new('Socket export '+ob.name,data)
    bpy.context.scene.collection.objects.link(obj); obj.select_set(True); socket_objects.append(obj)
bpy.context.view_layer.objects.active=socket_objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'socket-reference.glb'),export_format='GLB',use_selection=True,export_yup=True)
