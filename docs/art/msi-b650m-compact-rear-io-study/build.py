"""Independent compact rear-I/O port-cluster candidate for visual study."""
import bpy, bmesh, json
from pathlib import Path
from mathutils import Vector

OUT=Path('E:/computerstudy/docs/art/msi-b650m-compact-rear-io-study')
OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=True
scene.render.resolution_x=1000; scene.render.resolution_y=850; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.1
scene.world=bpy.data.worlds.new('Neutral studio world'); scene.world.color=(.16,.16,.16)

def material(name,color,metal=0,rough=.4):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
 return m
steel=material('Zinc plated steel',(.43,.46,.48),.78,.32)
black=material('Connector polymer',(.025,.032,.038),.04,.38)
blue=material('USB insert blue',(.025,.18,.46),.1,.3)
gold=material('Contact metal',(.72,.47,.13),.78,.26)
green=material('Audio ring green',(.08,.52,.19),.25,.32)
pink=material('Audio ring rose',(.68,.12,.23),.25,.32)
cyan=material('Audio ring cyan',(.04,.48,.65),.25,.32)
red=material('Audio ring amber',(.67,.35,.07),.25,.32)

root=bpy.data.objects.new('Compact rear-I-O teaching assembly',None); scene.collection.objects.link(root)
def link_mesh(ob,name,mat):
 ob.name=name
 for c in list(ob.users_collection): c.objects.unlink(ob)
 scene.collection.objects.link(ob)
 ob.data.materials.clear(); ob.data.materials.append(mat); ob.parent=root
 return ob
def cube(name,loc,dim,mat,bev=.25):
 bpy.ops.mesh.primitive_cube_add(size=1,location=tuple(v/1000 for v in loc)); ob=bpy.context.object; ob.dimensions=tuple(v/1000 for v in dim); bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 link_mesh(ob,name,mat)
 if bev:
  m=ob.modifiers.new('Edge radius','BEVEL');m.width=min(bev/1000,min(ob.dimensions)*.18);m.segments=2
  n=ob.modifiers.new('Face normals','WEIGHTED_NORMAL'); n.keep_sharp=True
 return ob
def cylx(name,y,z,r,depth,mat):
 bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r/1000,depth=depth/1000,location=(0,y/1000,z/1000),rotation=(0,1.57079632679,0))
 return link_mesh(bpy.context.object,name,mat)

# Common ATX rear-I/O shield envelope, modeled in mm and exported in meters.
# Front view axes: horizontal Y spans 158.75 mm, vertical Z spans 44.45 mm.
 cube('Compact stamped carrier',(0,0,22.225),(.6,158.75,44.45),steel,.18)
# Port centers are illustrative and arranged to fit the envelope; this is not
# claimed to be a dimensionally faithful MSI port map.
def holeblock(name,y,z,w,h,face=black):
 # Outer connector shell and visible aperture ring, front plane is X=0.
 cube(name+' shell',(-2.0,y,z),(4.0,w,h),steel,.35)
 cube(name+' aperture',(-4.15,y,z),(.3,w-1.3,h-1.3),face,.18)

# Left-to-right connector groups across the standard-scale shield envelope.
holeblock('Flash BIOS button',-72,9,5.5,5.5,black)
holeblock('DisplayPort',-57,10,17.5,9.0,black)
holeblock('HDMI',-37,10,16.5,9.0,black)
for z in (6.5,14.5): holeblock('USB-A high speed',-16,z,14.0,7.0,blue)
for z in (6.5,14.5,22.5,30.5): holeblock('USB-A stack',5,z,14.0,7.0,black)
holeblock('2.5G LAN',29,17,17,15,black)
# RJ45 spring contact impression.
for i in range(8): cube('LAN contact %02d'%i,(-4.5,29+(i-3.5)*1.25,22.8),(.3,.32,.2),gold,0)
for z,ma in zip((8.5,17,25.5),(red,green,pink)):
 cylx('Audio jack surround',54,z,4.2,1.2,ma); cylx('Audio jack dark bore',54,z,2.5,1.8,black)
# Antenna pass-through pair.
for z in (9,24):
 cylx('Wi-Fi antenna barrel',72,z,3.0,2.0,gold); cylx('Antenna bore',72,z,1.6,2.4,black)
# Perimeter returns suggest folded edges without enlarging the standard envelope.
 cube('Top folded return',(-.55,0,44.05),(1.2,158.0,.8),steel,.16)
 cube('Bottom folded return',(-.55,0,.4),(1.2,158.0,.8),steel,.16)
 for y in (-78.8,78.8): cube('End return',(-.55,y,22.225),(1.2,.8,43.5),steel,.16)

# Product studio camera and neutral lights.
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
camd=bpy.data.cameras.new('Compact I-O close camera'); cam=bpy.data.objects.new('Compact I-O close camera',camd); scene.collection.objects.link(cam); cam.location=(-.34,-.045,.080); camd.type='ORTHO'; camd.ortho_scale=.23; aim(cam,(0,0,.022)); scene.camera=cam
def area(name,loc,power,size,color):
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);scene.collection.objects.link(o);o.location=loc;aim(o,(0,0,.022))
area('Key',(-.22,-.1,.18),22,.18,(1,.97,.91));area('Fill',(-.15,.18,.08),12,.2,(.8,.9,1));area('Rim',(.08,.02,.11),18,.16,(1,1,1))
scene.render.filepath=str(OUT/'compact-io-after.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'compact-rear-io.blend'))
bpy.ops.object.select_all(action='DESELECT')
for ob in scene.objects:
 if ob.type=='MESH' or ob is root: ob.select_set(True)
bpy.context.view_layer.objects.active=root
bpy.ops.export_scene.gltf(filepath=str(OUT/'compact-rear-io.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
tris=0; bad=0; deg=0; meshes=0
deps=bpy.context.evaluated_depsgraph_get()
for ob in scene.objects:
 if ob.type!='MESH':continue
 meshes+=1; me=bpy.data.meshes.new_from_object(ob.evaluated_get(deps),depsgraph=deps); bm=bmesh.new();bm.from_mesh(me)
 bad+=sum(not e.is_manifold for e in bm.edges);deg+=sum(f.calc_area()<1e-14 for f in bm.faces);tris+=sum(len(f.verts)-2 for f in bm.faces)
 bm.free();bpy.data.meshes.remove(me)
print(json.dumps({'meshObjects':meshes,'triangles':tris,'nonManifoldEdges':bad,'degenerateFaces':deg},indent=2))
