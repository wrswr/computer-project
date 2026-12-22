"""Build a photo-reference display, deliberately not a reconstructed motherboard."""
import bpy, json, hashlib
from pathlib import Path
from mathutils import Vector

root=Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=12; s.cycles.use_denoising=True
s.render.resolution_x=1000; s.render.resolution_y=600; s.render.resolution_percentage=100
s.view_settings.view_transform='AgX'; s.view_settings.exposure=-.2
s.world=bpy.data.worlds.new('Neutral photo study world'); s.world.color=(.08,.08,.08)
collection=bpy.data.collections.new('MSI Trident X 9th motherboard | photo reference only'); s.collection.children.link(collection)
def link(o):
    for c in list(o.users_collection): c.objects.unlink(o)
    collection.objects.link(o); return o
def mat(name, color, metallic=0, rough=.5):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=rough
    return m
def photo_mat(name, filename):
    m=bpy.data.materials.new(name); m.use_nodes=True; nt=m.node_tree; nt.nodes.clear()
    out=nt.nodes.new('ShaderNodeOutputMaterial')
    img=bpy.data.images.load(str(filename),check_existing=False); img.pack()
    t=nt.nodes.new('ShaderNodeTexImage'); t.image=img
    emission=nt.nodes.new('ShaderNodeEmission'); emission.inputs['Strength'].default_value=1.0
    nt.links.new(t.outputs['Color'],emission.inputs['Color']); nt.links.new(emission.outputs['Emission'],out.inputs['Surface'])
    return m
frame=mat('Matte dark photo frame',(.018,.024,.03),.22,.6)
overview=photo_mat('Wikimedia photo | system overview',root/'textures'/'trident-x9-system-overview.jpg')
detail=photo_mat('Wikimedia photo | motherboard context crop',root/'textures'/'trident-x9-board-context.jpg')
def cube(name,loc,dims,ma):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=link(bpy.context.object); o.name=name; o.dimensions=dims
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(ma); return o
def panel(name,center,width,height,ma):
    cube(name+' | frame',(center,0,-.006),(width+.014,height+.014,.012),frame)
    verts=[(center-width/2,-height/2,0),(center+width/2,-height/2,0),(center+width/2,height/2,0),(center-width/2,height/2,0)]
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],[(0,1,2,3)]); me.materials.append(ma); me.uv_layers.new(name='Photo UV')
    for lp in me.loops: me.uv_layers.active.data[lp.index].uv=[(0,0),(1,0),(1,1),(0,1)][lp.vertex_index]
    o=bpy.data.objects.new(name,me); collection.objects.link(o); o['asset_kind']='2D photographic reference panel, not motherboard geometry'; return o
panel('Source photo | complete open MSI Trident X 9th system',-.238,.45,.30,overview)
panel('Crop | obscured Trident X 9th motherboard area',.235,.33,.30,detail)
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('Photo study camera'); cam=bpy.data.objects.new('Photo study camera',cd); s.collection.objects.link(cam); cd.type='ORTHO'; cd.ortho_scale=1.05; s.camera=cam
cam.location=(0,0,1.35); aim(cam,(0,0,0))
for name,loc,power,size,color in [('Soft key',(-.42,-.25,.65),35,.55,(1,.93,.84)),('Fill',(.46,.12,.55),22,.44,(.8,.88,1))]:
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    o=bpy.data.objects.new(name,d); s.collection.objects.link(o); o.location=loc; aim(o,(0,0,0))
s.render.filepath=str(root/'msi-trident-x9-photo-overview.png'); bpy.ops.render.render(write_still=True)
cam.location=(.235,0,1.05); cd.ortho_scale=.42; aim(cam,(.235,0,0))
s.render.filepath=str(root/'msi-trident-x9-board-context.png'); bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(root/'msi-trident-x9-board-photo-study.blend'))
for o in bpy.context.selected_objects:o.select_set(False)
for o in collection.objects:o.select_set(True)
bpy.context.view_layer.objects.active=collection.objects.get('Crop | obscured Trident X 9th motherboard area')
bpy.ops.export_scene.gltf(filepath=str(root/'msi-trident-x9-board-photo-study.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_extras=True)
print(json.dumps({'meshObjects':sum(o.type=='MESH' for o in collection.objects),'panels':2,'modelledMotherboardGeometry':False,
                  'overviewPhotoBytes':(root/'textures'/'trident-x9-system-overview.jpg').stat().st_size,
                  'contextPhotoBytes':(root/'textures'/'trident-x9-board-context.jpg').stat().st_size},indent=2))
