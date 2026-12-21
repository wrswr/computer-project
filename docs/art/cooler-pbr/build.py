from pathlib import Path
import bpy
from math import sin,cos,pi
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
base=bpy.data.collections['Cooler baseline']; cand=bpy.data.collections['Cooler candidate']
def material(name,color,metal,rough):
 m=bpy.data.materials.new(name); m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*color,1)
 p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
 return m
dark=material('Recessed screw slots',(.015,.018,.02),.4,.48)
steel=bpy.data.materials['Spring steel']
# Machined screw recess marks on the fan corner fasteners.
verts=[]; faces=[]
for y in (-.056,.056):
 for z in (.039,.151):
  for dy,dz in ((.0017,.00030),(.00030,.0017)):
   k=len(verts); x=.04837
   verts.extend([(x,y-dy/2,z-dz/2),(x,y+dy/2,z-dz/2),
                 (x,y+dy/2,z+dz/2),(x,y-dy/2,z+dz/2)])
   faces.append((k,k+1,k+2,k+3))
me=bpy.data.meshes.new('Cross recess'); me.from_pydata(verts,[],faces); me.materials.append(dark)
ob=bpy.data.objects.new('Screw head recesses',me); cand.objects.link(ob)
for name,file in [('Stamped aluminum fins','metal'),('Nickel cold plate','metal'),
                  ('Spring steel','metal'),('Copper heat pipe','copper'),('Graphite fan polymer','polymer')]:
 tree=bpy.data.materials[name].node_tree
 im=bpy.data.images.load(str(out/(file+'.png')),check_existing=True)
 im.colorspace_settings.name='Non-Color'; im.pack()
 node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
 tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Roughness'])
def project(data,transform):
 uv=data.uv_layers.new(name='Surface finish')
 normal=transform.to_3x3().inverted().transposed()
 for p in data.polygons:
  n=normal@p.normal; axis=max(range(3),key=lambda i:abs(n[i]))
  u,v=[i for i in range(3) if i!=axis]
  for li in p.loop_indices:
   co=transform@data.vertices[data.loops[li].vertex_index].co
   uv.data[li].uv=(co[u]*12,co[v]*12)
from mathutils import Matrix
for ob in cand.objects:
 if ob.type=='MESH' and ob.data.users==1: project(ob.data,ob.matrix_world)
for state in ('before','after'):
 base.hide_render=state!='before'; cand.hide_render=state!='after'
 for view in ('Angle','Fin','Base'):
  scene.camera=bpy.data.objects[view]; scene.render.filepath=str(out/f'{state}-{view.lower()}.png')
  bpy.ops.render.render(write_still=True)
base.hide_render=True; cand.hide_render=False; scene.camera=bpy.data.objects['Angle']
bpy.ops.wm.save_as_mainfile(filepath=str(out/'cooler-pbr.blend'))
