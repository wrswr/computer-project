from pathlib import Path
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version = 0
# Reuse the exact V4.2 material-batched export geometry and transforms.
script = (out.parent/'atx-vrm-refinement'/'export_candidate.py').read_text()
script = script[:script.index("bpy.ops.export_scene.gltf(")]
script = script.replace("OUT = Path(__file__).resolve().parent", "OUT = out")
exec(compile(script, 'batch_export', 'exec'))
for obj in objects:
    mesh = obj.data
    uv = mesh.uv_layers.new(name='Board projection')
    for loop in mesh.loops:
        p = mesh.vertices[loop.vertex_index].co
        uv.data[loop.index].uv = ((p.x+.122045)/.24409, (p.z+.152545)/.30509)

# Only export objects participate in the comparison scene.
for obj in bpy.data.objects:
    if obj not in objects:
        obj.hide_render = True
rig = bpy.data.collections.new('PBR comparison studio')
bpy.context.scene.collection.children.link(rig)
def aim(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name, pos, power, size):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size
    obj=bpy.data.objects.new(name,data); rig.objects.link(obj); obj.location=pos; aim(obj,(0,0,0))
light('Key',(-.18,-.26,.19),9,.19)
light('Fill',(.16,-.18,-.07),5,.16)
light('Edge',(.02,-.15,.22),4,.12)
camdata=bpy.data.cameras.new('Board detail'); camdata.type='ORTHO'
cam=bpy.data.objects.new('Board detail',camdata); rig.objects.link(cam)
cam.location=(.12,-.28,.12); aim(cam,(-.045,0,.065))
camdata.ortho_scale=.15
scene=bpy.context.scene; scene.camera=cam
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=700; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
scene.render.filepath=str(out/'before.png')
bpy.ops.render.render(write_still=True)

def image_node(nodes, filename, noncolor=False):
    image=bpy.data.images.load(str(out/filename),check_existing=True)
    if noncolor: image.colorspace_settings.name='Non-Color'
    image.pack()
    node=nodes.new('ShaderNodeTexImage'); node.image=image
    return node
for mat in bpy.data.materials:
    if mat.name not in ('Satin black solder mask','Trace under mask',
                         'VRM anodized graphite','VRM machined edge'):
        continue
    mat.use_nodes=True
    nodes=mat.node_tree.nodes; links=mat.node_tree.links
    bsdf=nodes.get('Principled BSDF')
    if not bsdf: continue
    if mat.name in ('Satin black solder mask','Trace under mask'):
        col=image_node(nodes,'mask-color.png')
        links.new(col.outputs['Color'],bsdf.inputs['Base Color'])
        rough=image_node(nodes,'mask-rough.png',True)
    else:
        rough=image_node(nodes,'metal-rough.png',True)
    links.new(rough.outputs['Color'],bsdf.inputs['Roughness'])
scene.render.filepath=str(out/'after.png')
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'board-pbr.blend'))
bpy.ops.object.select_all(action='DESELECT')
for obj in objects: obj.select_set(True)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'board-pbr.glb'),export_format='GLB',
    use_selection=True,export_yup=True,export_image_format='AUTO')
