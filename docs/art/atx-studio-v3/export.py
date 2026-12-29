import bpy
from pathlib import Path
from collections import defaultdict
out=Path(__file__).resolve().parents[3]/'public/models/atx-studio-v3'
out.mkdir(exist_ok=True,parents=True)
s=bpy.context.scene
wired=Path(bpy.data.filepath).stem=='wired'
groups=defaultdict(list)
for o in list(s.objects):
 if o.hide_render or o.type not in {'MESH','FONT','CURVE'}:continue
 owner=o
 while owner.parent and not owner.get('runtimePartId'):owner=owner.parent
 key=owner.get('runtimePartId')
 if not key:
  key=next((c.name for c in o.users_collection if c.name.startswith(('V3_','PCW_Studio_Kit'))),None)
 if not key or key in ('sidePanel','powerCabling'):continue
 if any(c.name.startswith('CURRENT') for c in owner.users_collection):continue
 if o.type=='CURVE':o.data.bevel_resolution=1;o.data.resolution_u=9
 if o.type=='FONT':o.data.resolution_u=3;o.data.extrude=0
 for a in o.modifiers:
  if a.type=='BEVEL':a.segments=1
 groups[key].append(o)
dg=bpy.context.evaluated_depsgraph_get()
copies=defaultdict(list)
for k,obs in groups.items():
 for o in obs:
  ev=o.evaluated_get(dg)
  d=bpy.data.meshes.new_from_object(ev,depsgraph=dg)
  if not d.polygons:continue
  for i,slot in enumerate(o.material_slots):
   if i<len(d.materials) and slot.material:d.materials[i]=slot.material
  ob=bpy.data.objects.new('Runtime',d);ob.matrix_world=ev.matrix_world.copy();copies[k].append(ob)
bpy.ops.object.select_all(action='DESELECT')
done=[]
for k,obs in copies.items():
 for o in obs:s.collection.objects.link(o);o.select_set(True)
 bpy.context.view_layer.objects.active=obs[0]
 if len(obs)>1:bpy.ops.object.join()
 ob=obs[0];ob.name='PCW3_'+k
 bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
 ob.select_set(False);done.append(ob)
 print(k,len(obs),len(ob.data.polygons))
for ob in done:
 ob.select_set(True)
 for m in ob.data.materials:
  if m and m.use_nodes:
   for n in list(m.node_tree.nodes):
    if n.type=='BUMP':m.node_tree.nodes.remove(n)
p=out/('wired.glb' if wired else 'board.glb')
bpy.ops.export_scene.gltf(filepath=str(p),export_format='GLB',use_selection=True,export_animations=False,export_yup=True,export_cameras=False,export_lights=False)
print(p,p.stat().st_size)
