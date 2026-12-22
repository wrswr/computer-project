import bpy, math, json, os, hashlib
from mathutils import Vector
from math import sin, cos, pi
OUT=r'E:\computerstudy\docs\art\gpu-memory-package-study'; os.makedirs(OUT,exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene; scene.unit_settings.system='METRIC'; scene.unit_settings.scale_length=1.0
scene.render.engine='CYCLES'; scene.cycles.samples=16; scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=1280; scene.render.resolution_y=960; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'; scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-.4
scene.world.use_nodes=True; scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.018,.025,.04,1); scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.28

def mat(name,color,metal=0,rough=.4):
 m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough; return m
pcb=mat('M_PCB_black_soldermask',(.018,.028,.031),.08,.39); edge=mat('M_PCB_copper_layers',(.42,.20,.075),.65,.3)
substrate=mat('M_GPU_package_substrate',(.10,.065,.045),.22,.38); die=mat('M_Silicon_die',(.055,.08,.09),.32,.25)
chip=mat('M_GDDR_package_mold',(.09,.10,.105),.1,.42); solder=mat('M_Tin_solder',(.58,.62,.65),.78,.24)
gold=mat('M_Gold_contacts',(.78,.48,.12),.82,.2); silk=mat('M_Silkscreen',(.52,.64,.59),.05,.55)
black=mat('M_Passive_black',(.025,.032,.034),.04,.3); backdrop=mat('M_Studio',(.025,.035,.05),0,.48)
def cube(name,loc,dim,material,bw=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(material)
 if bw: m=o.modifiers.new('Small manufactured edge radius','BEVEL'); m.width=bw; m.segments=3; m.use_clamp_overlap=True; n=o.modifiers.new('Weighted normals','WEIGHTED_NORMAL'); n.keep_sharp=True
 return o
def text(name,body,loc,size,material,rot=(0,0,0)):
 cu=bpy.data.curves.new(name+'_font','FONT'); cu.body=body; cu.size=size; cu.extrude=.00001; cu.align_x='CENTER'; cu.align_y='CENTER'; o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=rot; o.data.materials.append(material); return o
def curve(name,pts,radius,material):
 cu=bpy.data.curves.new(name+'_path','CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=radius; cu.bevel_resolution=1; sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
 for p,v in zip(sp.points,pts): p.co=(*v,1)
 o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); o.data.materials.append(material); return o
# 96 x 76 mm generic PCB observation crop. Not an RTX 4060 PCB layout.
cube('gpu-board-crop',(0,0,0),(.096,.076,.002),pcb,.0005)
# Layer edge visible along perimeter.
cube('gpu-board-edge-copper',(0,0,-.0009),(.0962,.0762,.00035),edge,0)
# Central graphics package/substrate and silicon die, separately selectable.
cube('gpu-core-package-substrate',(0,0,.0018),(.031,.029,.0026),substrate,.0010)
# BGA perimeter pads visible as repeated small contacts. They are schematic and not pinout.
for side in ('N','S','E','W'):
 for i in range(13):
  t=(i-6)*.0018
  if side in ('N','S'): x=t; y=(.0154 if side=='N' else -.0154); dims=(.0011,.00055,.00018)
  else: x=(.0164 if side=='E' else -.0164); y=t; dims=(.00055,.0011,.00018)
  cube(f'gpu-core-contact-{side}-{i+1:02}',(x,y,.00115),dims,gold,.00007)
cube('gpu-core-die',(0,0,.00355),(.019,.017,.0011),die,.00038)
# die surface subtle grid bars, intentionally decorative, not circuit traces
for i in range(5):
 x=(i-2)*.0026
 cube(f'gpu-core-die-mark-{i+1}',(x,0,.00412),(.00022,.013,.00005),mat('M_Die_mark_'+str(i+1),(.10+.008*i,.14,.15),.18,.32),0)
# Four separate GDDR package samples in illustrative arrangement. No per-package capacity claim.
positions=[(-.030,.019),(.030,.019),(-.030,-.019),(.030,-.019)]
for idx,(x,y) in enumerate(positions,1):
 tag=f'{idx:02}'
 cube(f'gpu-vram-package-{tag}',(x,y,.0019),(.013,.0105,.0023),chip,.00062)
 cube(f'gpu-vram-top-{tag}',(x,y,.00312),(.0085,.0058,.00016),mat('M_VRAM_top_'+tag,(.12,.13,.14),.14,.32),0)
 # short contact rows at the underside-facing package edges are stylized, without asserting pin map
 for j in range(8):
  dx=(j-3.5)*.00115
  for yy in (y-.0054,y+.0054): cube(f'gpu-vram-contact-{tag}-{j:02}-{int(yy>y)}',(x+dx,yy,.00074),(.00072,.00035,.00016),gold,0)
# A restrained constellation of passives around the packages; no interpreted net routing.
for i in range(16):
 x=(-.041+(i%8)*.0117); y=(-.031+(i//8)*.062)
 cube(f'gpu-pcb-passive-{i+1:02}',(x,y,.0013),(.0022,.0011,.00055),black,.00014)
# A few disconnected geometric guide traces, explicitly illustrative only.
for i in range(3):
 y=(-.008+i*.008)
 curve(f'gpu-guide-trace-{i+1}',[(-.044,y,.00115),(-.040,y,.00115),(-.037,y+.002,.00115),(-.021,y+.002,.00115)],.00010,edge)
# Printed neutral position IDs. These describe sample selection groups, not chip designations.
for i,(x,y) in enumerate(positions,1): text(f'gpu-vram-mark-{i}',f'M{i}',(x,y-.0078,.00106),.0020,silk)
text('gpu-study-silkscreen','GPU MEMORY STUDY',(0,-.034,.00106),.0033,silk)
# Raised test-point rings and local contact dots near central package.
for i in range(6):
 x=(-.008+i*.0032); y=.0195
 bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.00075,depth=.00016,location=(x,y,.00118)); o=bpy.context.object; o.name=f'gpu-test-point-{i+1}'; o.data.materials.append(gold)
# camera, lights and simple studio floor
bpy.ops.object.camera_add(location=(.115,-.135,.19)); cam=bpy.context.object; cam.name='Camera_GPU_Memory'; cam.data.type='ORTHO'; cam.data.ortho_scale=.155; scene.camera=cam; cam.rotation_euler=(Vector((0,0,.001))-cam.location).to_track_quat('-Z','Y').to_euler()
for name,loc,power,size,color in [('Key',(.02,-.04,.16),1.2,.11,(1,.82,.67)),('Fill',(-.14,-.02,.09),.7,.1,(.62,.79,1)),('Rim',(.01,.15,.13),1.6,.08,(1,1,1))]:
 bpy.ops.object.light_add(type='AREA',location=loc); l=bpy.context.object; l.name='Studio_'+name; l.data.energy=power; l.data.shape='DISK'; l.data.size=size; l.data.color=color; l.rotation_euler=(Vector((0,0,0))-l.location).to_track_quat('-Z','Y').to_euler()
cube('Studio_Backdrop',(0,0,-.004),(.32,.32,.001),backdrop,.0002)
scene.render.filepath=os.path.join(OUT,'gpu-memory-study.png')
# Save editable source and render one review frame.
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'gpu-memory-study.blend'))
bpy.ops.render.render(write_still=True)
# Convert text labels for reliable glTF embedding and export all sample components except studio backdrop/camera/lights.
export=[]
for o in list(scene.objects):
 if o.type in {'MESH','CURVE'} and o.name!='Studio_Backdrop':
  if o.type=='CURVE' and hasattr(o.data,'body'):
   bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.select_set(False)
  export.append(o)
# Keep every named selectable mesh separate.
bpy.ops.object.select_all(action='DESELECT')
for o in export:o.select_set(True)
bpy.context.view_layer.objects.active=export[0]
glb=os.path.join(OUT,'gpu-memory-study.glb')
bpy.ops.export_scene.gltf(filepath=glb,export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
# Count evaluated triangles and file hashes.
tri=0
for o in export:
 if o.type=='MESH':
  ev=o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me=ev.to_mesh(); tri+=sum(max(0,len(p.vertices)-2) for p in me.polygons); ev.to_mesh_clear()
meta={'asset':'GPU core and board-mounted graphics memory teaching close-up','source':'Original generic observation sample; not an RTX 4060 PCB recreation','units':'metres','axes':{'Blender_up':'Z','glTF_up':'Y'},'dimensions_mm':[96.2,76.2,5.15],'triangle_count':tri,'blender_mesh_objects':sum(o.type=='MESH' for o in export),'semantic_name_groups':{'core':['gpu-core-package-substrate','gpu-core-die','gpu-core-contact-*','gpu-core-die-mark-*'],'vram':['gpu-vram-package-01..04','gpu-vram-top-01..04','gpu-vram-contact-*','gpu-vram-mark-1..4']},'illustrative_only':['four memory packages are a visual teaching arrangement, not a package count for RTX 4060','guide traces are decorative and do not depict real circuit routing','package and die proportions are approximate','8 GB is an RTX 4060 board specification, not derived from this package count'],'source_urls':['https://www.msi.com/Graphics-Card/GeForce-RTX-4060-VENTUS-2X-BLACK-8G-OC/Specification','https://www.intel.com/content/www/us/en/support/articles/000057824/graphics.html']}
for f in ('gpu-memory-study.glb','gpu-memory-study.blend','gpu-memory-study.png'):
 with open(os.path.join(OUT,f),'rb') as h: meta.setdefault('sha256',{})[f]=hashlib.sha256(h.read()).hexdigest()
with open(os.path.join(OUT,'manifest.json'),'w',encoding='utf-8') as h: json.dump(meta,h,ensure_ascii=False,indent=2)
print('GPU_MEMORY_META='+json.dumps(meta,ensure_ascii=False))
