import bpy, math, json, hashlib
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
BLEND = ROOT / 'ryzen-5-5600g-am4-pga.blend'
GLB = ROOT / 'ryzen-5-5600g-am4-pga.glb'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'
scene.unit_settings.scale_length=1.0
scene.render.engine='CYCLES'; scene.cycles.samples=12; scene.cycles.use_denoising=True
scene.render.resolution_x=900; scene.render.resolution_y=675; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
world=bpy.data.worlds.new('Studio neutral'); world.use_nodes=True; world.node_tree.nodes['Background'].inputs['Color'].default_value=(0.07,0.085,0.11,1); world.node_tree.nodes['Background'].inputs['Strength'].default_value=.5; scene.world=world

def mat(name,color,metal=0.0,rough=.45):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    bs=m.node_tree.nodes.get('Principled BSDF'); bs.inputs['Base Color'].default_value=(*color,1); bs.inputs['Metallic'].default_value=metal; bs.inputs['Roughness'].default_value=rough
    return m
pcb=mat('M_Package substrate green epoxy',(.045,.17,.105),0,.48)
edge=mat('M_Substrate laminate edge',(.07,.10,.075),0,.55)
metal=mat('M_IHS brushed nickel',(.62,.66,.68),.62,.34)
ink=mat('M_Laser marking dark gray',(.09,.11,.12),.18,.38)
gold=mat('M_PGA pins gold tone',(.68,.39,.095),.78,.24)
ceramic=mat('M_Contact land underside',(.12,.15,.14),.12,.43)

# Package substrate, origin at geometric center. Values are teaching approximations.
def cube(name,loc,scale,material,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name; o.dimensions=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new('Small edge radius','BEVEL'); mod.width=bevel; mod.segments=3
        o.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL')
    return o

# 40 mm nominal square class from secondary retail dimensions; not AMD CAD.
cube('Package_Substrate_40mm_approx',(0,0,0),(0.040,0.040,0.0022),pcb,.00035)
# Thin darker laminate edge line at package perimeter.
cube('Substrate_edge_band',(0,0,-.00095),(.0398,.0398,.00028),edge,.00012)
# Lidded PGA package top; IHS size is an estimate, with soft chamfer.
cube('Integrated_Heat_Spreader_IHS',(0,0,.00195),(.030,.030,.00125),metal,.00065)
# Small restrained top mark, explicitly a teaching label, not a replicated production laser etch.
def text_obj(body,name,loc,size,material):
    cu=bpy.data.curves.new(name,'FONT'); cu.body=body; cu.size=size; cu.align_x='CENTER'; cu.align_y='CENTER'; cu.extrude=0
    ob=bpy.data.objects.new(name,cu); scene.collection.objects.link(ob); ob.location=loc; ob.rotation_euler=(0,0,0); cu.materials.append(material); return ob
text_obj('AMD','Mark_AMD',(0,.0062,.00259),.0022,ink)
text_obj('RYZEN 5 5600G','Mark_Model',(0,.0020,.00259),.00175,ink)
text_obj('SOCKET AM4  |  PGA SAMPLE','Mark_Teaching',(0,-.0060,.00259),.00105,ink)
# tiny orientation triangle at one package corner, useful for visual orientation only.
verts=[(-.017,.017,.00264),(-.0135,.017,.00264),(-.017,.0135,.00264)]
me=bpy.data.meshes.new('Orientation mark mesh'); me.from_pydata(verts,[],[(0,1,2)]); me.materials.append(ink); tri=bpy.data.objects.new('Package_orientation_triangle',me); scene.collection.objects.link(tri)

# Dense illustrative pin field. It intentionally does not reproduce the proprietary AM4 pin map.
# 29x29 representative visual sample with corner omissions; exact pin sites are not represented.
vertices=[]; faces=[]; sides=6
pitch=.00125; pin_r=.00018; pin_len=.00135
for row in range(29):
  for col in range(29):
    if (row<2 and col<2) or (row<2 and col>26) or (row>26 and col<2) or (row>26 and col>26): continue
    x=(col-14)*pitch; y=(row-14)*pitch
    base=len(vertices)
    for z in (-.00225-pin_len, -.00225):
      for k in range(sides):
        a=2*math.pi*k/sides
        vertices.append((x+pin_r*math.cos(a),y+pin_r*math.sin(a),z))
    for k in range(sides):
      n=(k+1)%sides; faces.append((base+k,base+n,base+sides+n,base+sides+k))
    faces.append(tuple(base+k for k in range(sides-1,-1,-1)))
    faces.append(tuple(base+sides+k for k in range(sides)))
pmesh=bpy.data.meshes.new('Illustrative PGA pins combined'); pmesh.from_pydata(vertices,[],faces); pmesh.materials.append(gold); pmesh.update()
pins=bpy.data.objects.new('PGA_pin_array_illustrative_not_pinout',pmesh); scene.collection.objects.link(pins)

# Ground plane for photographic presentation only, excluded from GLB.
ground=mat('M_Studio backdrop',(.028,.037,.05),0,.68)
cube('Studio_Backdrop',(0,0,-.006),(.18,.18,.001),ground)

def aim(obj,target): obj.rotation_euler=(Vector(target)-obj.location).to_track_quat('-Z','Y').to_euler()
def lights():
  for n,loc,power,size,color in [('Key',(.07,-.05,.09),.065,.065,(1,.85,.68)),('Fill',(-.07,-.02,.05),.045,.07,(.68,.82,1)),('Rim',(.02,.08,.07),.075,.05,(.8,.9,1))]:
    d=bpy.data.lights.new(n,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color; o=bpy.data.objects.new(n,d); scene.collection.objects.link(o); o.location=loc; aim(o,(0,0,0))
lights()
def render_view(name,loc,target=(0,0,0),scale=.067):
  d=bpy.data.cameras.new('Camera_'+name); d.type='ORTHO'; d.ortho_scale=scale; o=bpy.data.objects.new('Camera_'+name,d); scene.collection.objects.link(o); o.location=loc; aim(o,target); scene.camera=o
  scene.render.filepath=str(ROOT/(name+'.png')); bpy.ops.render.render(write_still=True)
render_view('5600g-top',(0,-.085,.105),target=(0,0,0),scale=.066)
render_view('5600g-bottom',(0,-.085,-.105),target=(0,0,-.0003),scale=.066)
render_view('5600g-oblique',(.078,-.09,.09),target=(0,0,0),scale=.071)
# Save editable scene including cameras, lights, labels and background.
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND))
# Export only the CPU sample parts; exclude studio backdrop, cameras and lights.
export_names={o.name for o in scene.objects if o.type in {'MESH','FONT'} and o.name!='Studio_Backdrop'}
# Convert text to meshes on temporary duplicates to make the export deterministic, preserving source .blend.
export_collection=bpy.data.collections.new('EXPORT_CPU_SAMPLE'); scene.collection.children.link(export_collection)
for name in list(export_names):
  src=bpy.data.objects.get(name)
  if not src: continue
  ob=src.copy(); ob.data=src.data.copy(); export_collection.objects.link(ob)
  if ob.type=='FONT':
    bpy.context.view_layer.objects.active=ob; ob.select_set(True); bpy.ops.object.convert(target='MESH'); ob=bpy.context.object; ob.select_set(False)
  ob.name='CPU5600G_'+name
# select export meshes only
bpy.ops.object.select_all(action='DESELECT')
for ob in export_collection.objects:
  if ob.type=='MESH': ob.select_set(True)
bpy.context.view_layer.objects.active=next((o for o in export_collection.objects if o.type=='MESH'),None)
bpy.ops.export_scene.gltf(filepath=str(GLB),export_format='GLB',use_selection=True,export_apply=False,export_yup=True)
print('ART_ASSET_CREATED',str(BLEND),str(GLB),'export_objects',len(export_collection.objects))





