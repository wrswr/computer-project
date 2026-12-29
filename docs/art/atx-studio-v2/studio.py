import bpy, math, sys
from math import pi, sin, cos
from mathutils import Vector
from pathlib import Path
out=Path(__file__).resolve().parent
s=bpy.context.scene
s.render.engine='CYCLES'
s.render.threads_mode='FIXED';s.render.threads=12
s.cycles.device='CPU';s.cycles.samples=24;s.cycles.use_denoising=True;s.cycles.max_bounces=5
s.render.resolution_x=1440;s.render.resolution_y=1200;s.render.resolution_percentage=100
s.render.image_settings.file_format='PNG'
s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.21
for c in bpy.data.collections:
 if c.name.startswith(('CURRENT','Current workshop')):c.hide_render=True;c.hide_viewport=True
 if c.name.startswith(('IMPROVED','Improved product')):c.hide_render=False;c.hide_viewport=False
q=bpy.data.collections.new('PCW_Studio_Kit');s.collection.children.link(q)
def mat(n,col,metal=.7,r=.28,glow=0):
 m=bpy.data.materials.new(n);m.use_nodes=True
 p=m.node_tree.nodes.get('Principled BSDF').inputs
 p['Base Color'].default_value=(*col,1);p['Metallic'].default_value=metal;p['Roughness'].default_value=r
 if glow:p['Emission Color'].default_value=(*col,1);p['Emission Strength'].default_value=glow
 return m
ink=mat('Obsidian',(.018,.024,.031),.52)
alloy=mat('Titanium',(.22,.25,.29),.89)
bronze=mat('Satin copper',(.62,.22,.075),.86)
rubber=mat('Polymer',(.008,.011,.016),.07,.42)
ice=mat('Opal',(.22,.84,1),.05,.21,3.7)
amber=mat('Pilot',(1,.23,.04),0,.3,4)
def mesh(n,v,f,m,b=0):
 d=bpy.data.meshes.new(n);d.from_pydata(v,[],f);d.update()
 o=bpy.data.objects.new(n,d);q.objects.link(o);d.materials.append(m)
 if b:
  a=o.modifiers.new('Radius','BEVEL');a.width=b;a.segments=3;a.harden_normals=True
  o.modifiers.new('Normals','WEIGHTED_NORMAL')
 return o
def box(n,x,y,z,w,d,h,m,b=.002):
 v=[(x+i*w/2,y+j*d/2,z+k*h/2) for k in (-1,1) for i,j in ((-1,-1),(1,-1),(1,1),(-1,1))]
 return mesh(n,v,[(3,2,1,0),(4,5,6,7)]+[(i,(i+1)%4,4+(i+1)%4,4+i) for i in range(4)],m,b)
def ring(x,y,z,r,t,m,ax=False):
 bpy.ops.mesh.primitive_torus_add(major_radius=r,minor_radius=t,major_segments=96,minor_segments=10,location=(x,y,z),rotation=(0,pi/2,0) if ax else (pi/2,0,0))
 o=bpy.context.object;o.name='Trim';o.data.materials.append(m)
 for a in list(o.users_collection):a.objects.unlink(o)
 q.objects.link(o)
def label(body,x,y,z,size,m):
 t=bpy.data.curves.new('Silk','FONT');t.body=body;t.size=size;t.align_x='CENTER';t.align_y='CENTER';t.extrude=.0006
 o=bpy.data.objects.new('Lettering',t);q.objects.link(o);o.location=(x,y,z);o.rotation_euler.x=pi/2;t.materials.append(m)
# Tower heat spreader with milled edges, terminal caps and ventilation grooves
box('Tower lid',-.462,-.632,1.94,.328,.035,.803,ink,.016)
for x in [-.61,-.314]:box('Chamfer strip',x,-.652,1.94,.012,.008,.732,bronze)
for z in [1.62,1.713,2.166,2.259]:
 for x in [-.546,-.378]:
  ring(x,-.65,z,.031,.007,alloy);ring(x,-.653,z,.019,.012,bronze)
for i in range(9):box('Grooves',-.462,-.651,1.81+i*.017,.19,.004,.007,rubber,.001)
label('N O V A',-.462,-.655,2.039,.052,ice)
for i in range(46):box('Stacked fins',-.627,-.193,1.57+i*.0163,.025,.799,.006,alloy,.001)
# GPU edge
box('Card rail',-.614,-.337,1.275,1.246,.04,.207,ink,.014)
box('Card reveal',-.614,-.358,1.342,1.16,.008,.009,bronze)
label('P C   W O R L D',-.819,-.359,1.262,.065,alloy)
for i in range(18):
 o=box('Fin',-.485+i*.023,-.361,1.261,.012,.011,.11,alloy)
box('LED',-1.17,-.36,1.262,.022,.01,.071,amber)
for x in [-.028,.083]:box('DIMM diffuser',x,.245,1.944,.035,.026,.749,ice,.01)
# Exhaust fan and concentric intake light guides
for z in [.659,1.492,2.325]:
 ring(1.275,0,z,.354,.012,ice,True)
 ring(1.272,0,z,.377,.007,alloy,True)
ring(-1.225,-.18,2.159,.348,.037,ink,True)
ring(-1.195,-.18,2.159,.336,.009,ice,True)
for i in range(9):
 v=[];f=[]
 for j in range(13):
  u=j/12;r=.084+u*.235
  for k in range(6):
   a=i*2*pi/9+.45*u*u+(.45+.27*(1-u))*k/5
   v.append((-1.215+.053*(k/5-.5)+.014*sin(pi*u),-.18+r*cos(a),2.159+r*sin(a)))
   if j*k:
    p=j*6+k;f.append((p-7,p-1,p,p-6))
 o=mesh('Swept blade',v,f,alloy);o.modifiers.new('Wall','SOLIDIFY').thickness=.006
for i in range(5):ring(-1.19,-.18,2.159,.012+.021*i,.012,ink if i!=3 else bronze,True)
box('Lower sill',0,-.741,.296,2.47,.035,.51,ink,.016)
for i in range(38):box('Sill louver',-.98+i*.031,-.761,.29,.012,.008,.235,rubber)
label('PC WORLD   /   01',.7,-.761,.279,.069,alloy)
box('Shroud seam',0,-.76,.56,2.451,.008,.009,ice)
def lamp(pos,target,power,color,width):
 l=bpy.data.lights.new('Strip','AREA');l.shape='RECTANGLE';l.size=width;l.size_y=.12;l.energy=power;l.color=color
 o=bpy.data.objects.new('Softbox',l);q.objects.link(o);o.location=pos;o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
lamp((.35,-.58,2.78),(-.35,.22,1.5),47,(.47,.82,1),1.67)
lamp((.85,-.55,1.25),(-.51,-.1,1.75),27,(1,.52,.25),.73)
lamp((2,-3,2.3),(0,0,1.55),155,(.8,.91,1),2)
s.camera=bpy.data.objects['Full ATX product camera'];s.camera.data.ortho_scale=5.12
s.camera.location=(4,-6.7,3.12);s.camera.rotation_euler=(Vector((0,0,1.48))-s.camera.location).to_track_quat('-Z','Y').to_euler()
s.view_settings.look='AgX - Medium High Contrast'
bpy.context.preferences.filepaths.save_version=0
s.render.filepath=str(out/'tower.png')
bpy.ops.wm.save_as_mainfile(filepath=str(out/'tower.blend'))
bpy.ops.render.render(write_still=True)
