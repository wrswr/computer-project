from pathlib import Path
import bpy
from math import pi
from mathutils import Matrix
out=Path(__file__).resolve().parent
src=out.parent/'gpu-detail-refinement'
bpy.context.preferences.filepaths.save_version=0
script=(src/'export_gpu.py').read_text().split("bpy.ops.export_scene.gltf(")[0]
script=script.replace("OUT=Path(__file__).resolve().parent","OUT=out")
exec(compile(script,'gpu_batch','exec'))
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
def project(mesh, transform):
    uv=mesh.uv_layers.new(name='Surface projection')
    normal=transform.to_3x3().inverted().transposed()
    for poly in mesh.polygons:
        n=normal @ poly.normal
        axis=max(range(3),key=lambda i:abs(n[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in poly.loop_indices:
            p=transform @ mesh.vertices[mesh.loops[li].vertex_index].co
            uv.data[li].uv=(p[u]*3,p[v]*3)
for obj in objects:
    project(obj.data,Matrix.Identity(4))
    obj.hide_render=True
for obj in bpy.data.collections['GPU candidate'].objects:
    if obj.type=='MESH' and obj.data.users==1:
        project(obj.data,basis @ obj.matrix_world)
baseline=bpy.data.collections['GPU baseline']
candidate=bpy.data.collections['GPU candidate']
baseline.hide_render=True
candidate.hide_render=False
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.camera=bpy.data.objects['Fan view']
scene.render.filepath=str(out/'before.png')
bpy.ops.render.render(write_still=True)
for mat in bpy.data.materials:
    if not mat.use_nodes: continue
    name=mat.name.lower()
    if 'fan' in name: kind='fan'
    elif any(s in name for s in ('aluminum','aluminium','backplate','nickel','steel','graphite metal')): kind='metal'
    elif any(s in name for s in ('polymer','nylon','shroud','plastic')): kind='polymer'
    else: continue
    bs=mat.node_tree.nodes.get('Principled BSDF')
    if not bs: continue
    im=bpy.data.images.load(str(out/(kind+'.png')),check_existing=True)
    im.colorspace_settings.name='Non-Color'; im.pack()
    node=mat.node_tree.nodes.new('ShaderNodeTexImage'); node.image=im
    mat.node_tree.links.new(node.outputs['Color'],bs.inputs['Roughness'])
scene.render.filepath=str(out/'after.png')
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'gpu-pbr.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in objects: obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'gpu-pbr.glb'),export_format='GLB',use_selection=True,export_yup=True)
