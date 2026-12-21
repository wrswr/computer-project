from pathlib import Path
from math import sin,cos,pi
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
base=bpy.data.collections['PSU baseline']; cand=bpy.data.collections['PSU candidate']
def mat(name,c,m,r):
 a=bpy.data.materials.new(name); a.use_nodes=True
 p=a.node_tree.nodes.get('Principled BSDF')
 p.inputs['Base Color'].default_value=(*c,1)
 p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
 return a
fan=mat('Fan graphite polymer',(.022,.026,.030),.03,.45)
label=mat('Label satin charcoal',(.018,.021,.024),.12,.53)
ink=mat('Label silver ink',(.48,.50,.51),.22,.42)
def mesh(name,verts,faces,material,smooth=False):
 me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(material); me.update()
 ob=bpy.data.objects.new(name,me); cand.objects.link(ob)
 for p in me.polygons: p.use_smooth=smooth
 return ob
# Fan visible behind the guard, permanently part of the sealed enclosure.
verts=[]; faces=[]
for b in range(7):
 k=len(verts); nr=6; nc=4
 for side in (-1,1):
  for i in range(nr):
   t=i/(nr-1)
   for j in range(nc):
    u=j/(nc-1); r=.012+.039*t
    a=2*pi*b/7+.65*t**1.4+(u-.5)*(.68-.22*t)
    verts.append((r*cos(a),-.038+side*.0003+(u-.5)*.003,r*sin(a)))
 layer=nr*nc
 for i in range(nr-1):
  for j in range(nc-1):
   a=k+i*nc+j
   faces.extend([(a,a+1,a+1+nc,a+nc),(a+layer+nc,a+layer+nc+1,a+layer+1,a+layer)])
 edge=list(range(nc))+[i*nc+nc-1 for i in range(1,nr)]
 edge += [(nr-1)*nc+j for j in range(nc-2,-1,-1)]
 edge += [i*nc for i in range(nr-2,0,-1)]
 faces.extend((k+a,k+b1,k+b1+layer,k+a+layer) for a,b1 in zip(edge,edge[1:]+edge[:1]))
mesh('Sealed fan impeller',verts,faces,fan,True)
verts=[(.011*cos(2*pi*i/32),y,.011*sin(2*pi*i/32)) for y in (-.041,-.035) for i in range(32)]
faces=[tuple(reversed(range(32))),tuple(range(32,64))]
faces += [(i,(i+1)%32,(i+1)%32+32,i+32) for i in range(32)]
mesh('Fan hub',verts,faces,fan)
# Side label sits inside the original case envelope.
mesh('Specification label', [(-.053,.04305,-.052),(.053,.04305,-.052),
    (.053,.04305,.052),(-.053,.04305,.052)],[(0,1,2,3)],label)
from mathutils import Matrix
for txt,z,size in [('ATX POWER',.027,.008),('MODULAR  /  SAMPLE',.012,.0038),
                   ('DC OUTPUT',-.012,.004),('PC WORLD  /  STUDY',-.033,.0034)]:
 cu=bpy.data.curves.new('Label type','FONT'); cu.body=txt; cu.size=size
 cu.materials.append(ink)
 ob=bpy.data.objects.new('Label '+txt,cu); cand.objects.link(ob)
 ob.location=(.046,.04312,z); ob.rotation_euler=(pi/2,0,pi)
for name,file in [('Powder coated steel','powder-rough'),('Grille enamel steel','steel-rough')]:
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
for ob in cand.objects:
 if ob.type=='MESH' and ob.data.users==1: project(ob.data,ob.matrix_world)
for state in ('before','after'):
 base.hide_render=state!='before'; cand.hide_render=state!='after'
 for view in ('Fan','Modular','AC'):
  scene.camera=bpy.data.objects[view]; scene.render.filepath=str(out/f'{state}-{view.lower()}.png')
  bpy.ops.render.render(write_still=True)
base.hide_render=True; cand.hide_render=False
cam=bpy.data.objects['Fan']; cam.location=(.20,.25,.14)
cam.rotation_euler=(-cam.location).to_track_quat('-Z','Y').to_euler()
scene.camera=cam; scene.render.filepath=str(out/'label.png')
bpy.ops.render.render(write_still=True)
bpy.ops.wm.save_as_mainfile(filepath=str(out/'psu-pbr.blend'))
