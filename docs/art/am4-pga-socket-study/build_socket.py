import bpy, math
from mathutils import Vector
from pathlib import Path

OUT = Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene; scene.unit_settings.system='METRIC'; scene.unit_settings.scale_length=1
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.render.threads_mode='FIXED'; scene.render.threads=1; scene.cycles.samples=4; scene.cycles.use_denoising=False; scene.render.resolution_x=480; scene.render.resolution_y=370; scene.render.resolution_percentage=100
scene.world.color=(.055,.065,.08)

def mat(n,c,metal=0,rough=.4):
 m=bpy.data.materials.new(n); m.diffuse_color=(*c,1); m.use_nodes=True; p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*c,1); p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough; return m
pcb=mat('PCB substrate · dark green',(.035,.12,.075),0,.48); polymer=mat('Socket housing · black polymer',(.018,.023,.025),0,.34); steel=mat('Retention plate · brushed steel',(.34,.39,.41),.78,.29); gold=mat('PGA pins · illustrative gold',(.72,.43,.12),.76,.24); ink=mat('Index marks · ivory',(.82,.78,.62),.15,.45); bg=mat('Studio backdrop',(.025,.035,.05),0,.72)

def box(n,loc,dim,m,bev=0):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=n; o.dimensions=dim; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); o.data.materials.append(m)
 if bev: b=o.modifiers.new('Fine edge bevel','BEVEL'); b.width=bev; b.segments=3; o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o

# Teaching-size module, centered at origin. 40 mm square is a secondary retail
# package reference, not an ASUS socket drawing or precise mounting-hole survey.
box('B550F_context_board_approx',(0,0,-.0015),(.095,.095,.003),pcb,.001)
box('AM4_socket_base_approx',(0,0,.0015),(.054,.054,.004),polymer,.0012)
box('PGA_pin_field_visual_sample',(0,0,.0040),(.040,.040,.0015),polymer,.0005)
# Representative pin-hole grid, deliberately sparse and explicitly not AM4 pinout.
verts=[]; faces=[]
for row in range(13):
 for col in range(13):
  if row in (0,12) and col in (0,12): continue
  x=(col-6)*.0030; y=(row-6)*.0030
  # Flat annular marker geometry, combined below to keep the scene lightweight.
  base=len(verts); steps=12
  for z,r in ((.0047,.00052),(.0047,.00031),(.0050,.00052),(.0050,.00031)):
   for k in range(steps):
    a=2*math.pi*k/steps; verts.append((x+r*math.cos(a),y+r*math.sin(a),z))
  for k in range(steps):
   q=(k+1)%steps; faces.extend([(base+k,base+q,base+steps+q,base+steps+k),(base+2*steps+k,base+3*steps+k,base+3*steps+q,base+2*steps+q)])
mesh=bpy.data.meshes.new('Illustrative sparse socket hole markers'); mesh.from_pydata(verts,[],faces); mesh.materials.append(gold); holes=bpy.data.objects.new('Illustrative_socket_hole_grid_not_pinout',mesh); scene.collection.objects.link(holes)
# Plastic frame rails and lever/pivot cue.
for n,loc,dim in [('Left',(-.027,0,.004),(.003,.054,.006)),('Right',(.027,0,.004),(.003,.054,.006)),('Front',(0,-.027,.004),(.051,.003,.006)),('Rear',(0,.027,.004),(.051,.003,.006))]: box('Socket_polymer_frame_'+n,loc,dim,polymer,.0005)
box('Lever_pivot_block',(.031,-.018,.006),(.006,.012,.005),steel,.001)
bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.0014,depth=.003,location=(.033,-.018,.009),rotation=(math.pi/2,0,0)); bpy.context.object.name='Lever_pivot_pin'; bpy.context.object.data.materials.append(steel)
lever=box('Retention_lever_open_position_approx',(.033,.002,.009),(.002,.038,.002),steel,.0007); lever.rotation_euler[2]=math.radians(-12)
# Orientation/index cues. They communicate orientation only, not production markings.
box('Corner_index_mark',(-.022,-.022,.0072),(.004,.004,.0003),ink,.0005)
for n,loc,dim in [('Top', (0,.030,.002),(.060,.004,.004)),('Bottom',(0,-.030,.002),(.060,.004,.004)),('Left',(-.030,0,.002),(.004,.060,.004)),('Right',(.030,0,.002),(.004,.060,.004))]: box('Frame_index_'+n,loc,dim,steel,.0007)
# Background excluded from GLB.
box('Studio_backdrop',(0,0,-.009),(.18,.18,.001),bg)
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
for name,loc,power,size in [('Key',(.07,-.06,.11),.025,.09),('Fill',(-.08,-.01,.07),.015,.08),('Rim',(.01,.09,.09),.03,.07)]:
 d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; o=bpy.data.objects.new(name,d); scene.collection.objects.link(o); o.location=loc; aim(o,(0,0,0))
camd=bpy.data.cameras.new('Camera_oblique'); camd.type='ORTHO'; camd.ortho_scale=.145; cam=bpy.data.objects.new('Camera_oblique',camd); scene.collection.objects.link(cam); cam.location=(.12,-.15,.16); aim(cam,(0,0,.001)); scene.camera=cam
scene.render.image_settings.file_format='PNG'; scene.render.filepath=str((OUT/'am4-pga-socket-oblique.png').resolve())
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'am4-pga-socket.blend'))
# Export only the socket/context mesh objects, not lights/camera/backdrop.
bpy.ops.object.select_all(action='DESELECT')
for o in scene.objects:
 if o.type=='MESH' and o.name not in {'Studio_backdrop'}: o.select_set(True)
bpy.context.view_layer.objects.active=bpy.data.objects['AM4_socket_base_approx']
bpy.ops.export_scene.gltf(filepath=str(OUT/'am4-pga-socket.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
# Render is a separate final step after source and game asset have been written.
bpy.ops.render.render(write_still=True)
