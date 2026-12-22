"""Original Lenovo ThinkPad T14 Gen 2 built-in battery teaching candidate."""
import bpy, bmesh, json
from pathlib import Path
from mathutils import Vector
OUT=Path('E:/computerstudy/docs/art/thinkpad-t14g2-battery');OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=12;s.cycles.use_denoising=True;s.render.resolution_x=1100;s.render.resolution_y=700;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX';s.view_settings.exposure=-2.0
s.world=bpy.data.worlds.new('Soft grey product studio');s.world.color=(.18,.18,.18)
col=bpy.data.collections.new('ThinkPad T14 Gen 2 battery study parts');s.collection.children.link(col)
def mat(n,c,metal=0,r=.45):
 m=bpy.data.materials.new(n);m.diffuse_color=(*c,1);m.use_nodes=True;p=m.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=r;return m
poly=mat('Graphite polymer shell',(.025,.030,.034),.02,.68);seam=mat('Shell seam',(.008,.010,.012),.04,.7);foil=mat('Cell pouch laminate',(.085,.095,.10),.18,.68);pcb=mat('Battery protection board',(.018,.075,.050),.04,.64);gold=mat('Connector contact color',(.48,.31,.09),.55,.38);wire=mat('Cable insulation',(.025,.029,.032),.01,.64);label=mat('Generic label stock',(.20,.22,.20),.01,.86);ink=mat('Printed safety markings',(.025,.03,.025),0,.92)
def box(n,loc,dim,m,b=.25):
 bpy.ops.mesh.primitive_cube_add(size=1,location=tuple(v/1000 for v in loc));o=bpy.context.object;o.name=n;o.dimensions=tuple(v/1000 for v in dim);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 for c in list(o.users_collection):c.objects.unlink(o)
 col.objects.link(o);o.data.materials.append(m)
 if b:
  mod=o.modifiers.new('Soft moulded edge','BEVEL');mod.width=min(b/1000,min(o.dimensions)*.18);mod.segments=3;o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o
def cyl(n,loc,r,depth,m):
 bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r/1000,depth=depth/1000,location=tuple(v/1000 for v in loc));o=bpy.context.object;o.name=n
 for c in list(o.users_collection):c.objects.unlink(o)
 col.objects.link(o);o.data.materials.append(m);return o
# Outer shell proxy, approximate size only. Multiple lobes evoke a slim internal pack.
box('Lower pack housing',(0,0,0),(218,86,6.8),poly,2.8)
box('Perimeter seam',(0,0,3.15),(215,83,.45),seam,.18)
box('Top shell',(0,0,5.2),(216,84,3.0),poly,2.6)
# Gentle partition pads visible as shallow underside embossing, not cell CAD.
for i,x in enumerate((-67,0,67),1):
 box(f'Cell zone {i} underside impression',(x,0,-3.55),(60,72,.45),seam,4.0)
# Mount tabs and fastener apertures represented as separate rings plus dark counters.
for i,(x,y) in enumerate(((-114,-30),(114,-30),(-114,30),(114,30)),1):
 box(f'Mounting ear {i}',(x,y,0),(18,14,3.0),poly,2.0)
 cyl(f'Fastener seat {i}',(x,y,1.65),3.3,.7,foil);cyl(f'Fastener bore {i}',(x,y,2.05),1.45,.8,seam)
# Connector end block, small multiwire lead and separate plug. No pinout is encoded.
box('Protection board cover',(-103,0,0),(17,34,1.8),pcb,1.0)
box('Battery cable boot',(-116,-9,-.5),(7,8,3.2),wire,1.0)
for i in range(5):
 y=-21+i*3
 box(f'Lead conductor colour {i+1}',(-124,y,-1.1),(14,1.2,.8),wire,.25)
box('Battery harness plug',(-132,-15,-1.1),(7,18,4.2),poly,1.0)
box('Connector latch tongue',(-136,-15,1.25),(2,5,.8),foil,.25)
for i in range(5):box(f'Connector contact {i+1}',(-136.8,-21+i*3,-1),(1,.9,1.0),gold,.1)
# Generic label area without copied brand/part number.
box('Generic safety label',(26,0,6.82),(100,39,.18),label,.9)
for y,w in ((-12,67),(-8,78),(-4,58),(0,82),(4,45)):
 box('Generic printed rule',(26,y,6.94),(w,.55,.08),ink,.08)
for i,h in enumerate((7,13,9,15,6,11,14,8,12,7,10,15,6,9,12,7,14,8,11,6)):
 box('Barcode line',(56+i*1.25,13,6.96),(.55,h*.45,.08),ink,.05)
# Neutral orthographic camera and lights.
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('Battery study camera');cam=bpy.data.objects.new('Battery study camera',cd);s.collection.objects.link(cam);cd.type='ORTHO';cd.ortho_scale=.28;cam.location=(-.32,-.25,.25);aim(cam,(0,0,0));s.camera=cam
for name,loc,power,size,colr in [('Key',(-.2,-.18,.28),3,.24,(1,.96,.89)),('Fill',(-.1,.2,.18),2,.22,(.79,.88,1)),('Rim',(.18,.05,.2),2.5,.18,(1,1,1))]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=colr;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=loc;aim(o,(0,0,0))
s.render.filepath=str(OUT/'t14g2-battery-angle.png');bpy.ops.render.render(write_still=True)
cam.location=(0,0,.42);aim(cam,(0,0,0));s.render.filepath=str(OUT/'t14g2-battery-top.png');bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'t14g2-battery.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in col.objects:o.select_set(True)
bpy.context.view_layer.objects.active=col.objects[0]
bpy.ops.export_scene.gltf(filepath=str(OUT/'t14g2-battery.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
deps=bpy.context.evaluated_depsgraph_get();tri=0;nm=0;deg=0
for o in col.objects:
 if o.type!='MESH':continue
 me=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);bm=bmesh.new();bm.from_mesh(me);tri+=sum(len(f.verts)-2 for f in bm.faces);nm+=sum(not e.is_manifold for e in bm.edges);deg+=sum(f.calc_area()<1e-14 for f in bm.faces);bm.free();bpy.data.meshes.remove(me)
print(json.dumps({'meshObjects':sum(o.type=='MESH' for o in col.objects),'triangles':tri,'nonManifoldEdges':nm,'degenerateFaces':deg},indent=2))
