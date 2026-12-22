"""Create an isolated semantic B650M candidate with compacted rear I/O and shield."""
import bpy, bmesh, json
from pathlib import Path
from math import radians
from mathutils import Vector

ROOT=Path('E:/computerstudy'); OUT=ROOT/'docs/art/msi-pro-b650m-a-wifi-io-align'; OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(ROOT/'docs/art/msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend'))
root=bpy.data.collections['B650M-A editable parts']; io=next(c for c in root.children if c.name.startswith('07'))
# Repack port groups by their actual object bounds. Each connector's internal
# geometry and dimensions stay intact. Target ranges fit within 158.75 mm.
def bounds(ob):
 pts=[ob.matrix_world @ v.co for v in ob.data.vertices]
 return (min(v.y for v in pts),max(v.y for v in pts),min(v.z for v in pts),max(v.z for v in pts))
def kind(name):
 n=name.lower()
 if 'flash bios' in n:return 'flash'
 if 'displayport' in n:return 'display'
 if 'hdmi' in n:return 'hdmi'
 if 'usb 3.2 gen2 upper' in n:return 'usb2'
 if 'usb 3.2 gen1' in n:return 'usb1'
 if '2.5g lan' in n or 'rj45' in n:return 'lan'
 if 'wifi' in n or 'antenna' in n:return 'wifi'
 if 'audio' in n:return 'audio'
 return None
targets={'flash':-.074,'display':-.062,'hdmi':-.0445,'usb2':-.02875,'usb1':-.01375,'lan':.0025}
for ob in io.objects:
 if ob.type!='MESH':continue
 k=kind(ob.name)
 if not k:continue
 y0,y1,_,_=bounds(ob);cy=(y0+y1)/2
 if k in targets:target=targets[k]
 elif k=='wifi':target=.015 if cy>-.029 else .025
 else:
  old=min((-.052,-.066,-.080),key=lambda v:abs(v-cy));target={-.052:.043,-.066:.057,-.080:.071}[old]
 ob.location.y += target-cy

# Independent shield aligned to the compacted port cloud. Dimensions are a
# conventional teaching envelope, not a verified OEM drawing.
steel=bpy.data.materials.new('I-O shield satin steel'); steel.diffuse_color=(.40,.43,.46,1); steel.use_nodes=True
p=steel.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(.40,.43,.46,1);p.inputs['Metallic'].default_value=.72;p.inputs['Roughness'].default_value=.34
shieldcol=bpy.data.collections.new('08 Rear I-O shield study');root.children.link(shieldcol)
def box(name,loc,dim,mat=steel):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.name=name;o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 for c in list(o.users_collection):c.objects.unlink(o)
 shieldcol.objects.link(o);o.data.materials.append(mat);return o
plate=box('Compact I-O shield blank',(-.12465,0,.022225),(.00065,.15875,.04445))
# Each rectangular aperture comes from its matching transformed metal shell bounds.
for sh in [o for o in io.objects if o.type=='MESH' and 'folded shield' in o.name.lower()]:
 y0,y1,z0,z1=bounds(sh);y=(y0+y1)/2;z=(z0+z1)/2;w=(y1-y0)+.0005;h=(z1-z0)+.0005
 bpy.ops.mesh.primitive_cube_add(size=1,location=(-.12465,y,z));c=bpy.context.object;c.name='cut '+sh.name;c.dimensions=(.003,w,h);bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
 bpy.context.view_layer.objects.active=plate;plate.select_set(True);c.select_set(False)
 m=plate.modifiers.new('Pierced '+sh.name,'BOOLEAN');m.operation='DIFFERENCE';m.solver='EXACT';m.object=c;bpy.ops.object.modifier_apply(modifier=m.name);bpy.data.objects.remove(c,do_unlink=True)
# Audio and antenna use the physical housing bounds independently.
for key,r,needle in [('audio',.0048,'audio jack housing'),('wifi',.00345,'wifi connector mount')]:
 for ob in [o for o in io.objects if o.type=='MESH' and needle in o.name.lower()]:
  y0,y1,z0,z1=bounds(ob);y=(y0+y1)/2;z=(z0+z1)/2
  bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=r-.00035,depth=.003,location=(-.12465,y,z),rotation=(0,1.57079632679,0));c=bpy.context.object
  bpy.context.view_layer.objects.active=plate;plate.select_set(True);c.select_set(False);m=plate.modifiers.new('Pierced round '+key,'BOOLEAN');m.operation='DIFFERENCE';m.solver='EXACT';m.object=c;bpy.ops.object.modifier_apply(modifier=m.name);bpy.data.objects.remove(c,do_unlink=True)

# Named semantic copies follow existing Atlas group IDs. No source/default file touched.
def sem(col,name):
 n=name.lower()
 if col.startswith('01'):return 'pcb'
 if col.startswith('02'):return 'cpu-socket-am5'
 if col.startswith('03'):
  if 'chipset' in n or 'pro series' in n:return 'chipset'
  if 'upper' in n:return 'vrm-upper'
  if 'left' in n:return 'vrm-left'
  return 'vrm-components'
 if col.startswith('04'):
  for i in range(1,5):
   if n.startswith('dimm '+str(i)):return 'dimm-'+str(i)
  return 'dimm-details'
 if col.startswith('05'):
  for i in range(1,4):
   if n.startswith('pci_e'+str(i)):return 'pcie-e'+str(i)
  return 'pcie-details'
 if col.startswith('06'):return 'm2-1' if 'shield' in n or 'thermal pad' in n or 'm2_1' in n else 'm2-2'
 if col.startswith('07'):return 'rear-io'
 if col.startswith('08'):return 'rear-io-shield'
 if 'battery' in n or 'cr2032' in n:return 'rtc-battery'
 return 'board-details'
deps=bpy.context.evaluated_depsgraph_get();groups={}
for c in root.children:
 for ob in c.objects:
  if ob.type!='MESH':continue
  ev=ob.evaluated_get(deps);me=bpy.data.meshes.new_from_object(ev,depsgraph=deps);me.transform(ob.matrix_world)
  cp=bpy.data.objects.new(ob.name+' semantic',me);bpy.context.scene.collection.objects.link(cp);groups.setdefault(sem(c.name,ob.name),[]).append(cp)
merged=[]
for key,objects in groups.items():
 bpy.ops.object.select_all(action='DESELECT')
 for o in objects:o.select_set(True)
 bpy.context.view_layer.objects.active=objects[0]
 if len(objects)>1:bpy.ops.object.join()
 o=bpy.context.view_layer.objects.active;o.name='msi-b650m-'+key
 bm=bmesh.new();bm.from_mesh(o.data);bmesh.ops.dissolve_limit(bm,angle_limit=radians(.1),verts=list(bm.verts),edges=list(bm.edges));bm.to_mesh(o.data);bm.free();o.data.calc_loop_triangles();merged.append(o)

# Board-focused same-axis image, with the same source camera/framing retained.
scene=bpy.context.scene;scene.render.engine='CYCLES';scene.cycles.device='CPU';scene.cycles.samples=12;scene.cycles.use_denoising=True;scene.view_settings.exposure=1.0
scene.render.resolution_x=1000;scene.render.resolution_y=850;scene.render.resolution_percentage=100
scene.render.filepath=str(OUT/'io-after.png');bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'b650m-io-aligned.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in merged:o.select_set(True)
bpy.context.view_layer.objects.active=merged[0]
bpy.ops.export_scene.gltf(filepath=str(OUT/'motherboard-semantic-io-aligned.glb'),export_format='GLB',use_selection=True,export_yup=True)
triangles=sum(len(o.data.loop_triangles) for o in merged); meshes=len(merged)
print(json.dumps({'semanticGroups':[o.name for o in merged],'meshCount':meshes,'triangles':triangles},indent=2))
