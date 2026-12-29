from pathlib import Path
import bpy,numpy as np
from math import pi,cos,sin
from mathutils import Vector,geometry
out=Path(__file__).resolve().parent
s=bpy.context.scene
q=bpy.data.collections['V3_SleevedPower']
src=(out.parent/'atx-studio-v2/studio.py').read_text(encoding='utf-8-sig')
exec(src[src.index('def mesh'):src.index('# Tower heat')])
exec(src[src.index('def lamp'):src.index('lamp((.35')])
bpy.context.preferences.filepaths.save_version=0
# Periodic 2-over-2 textile with individual filaments. Tangent space +Y.
N=512
y,x=np.mgrid[0:N,0:N].astype(np.float32)/N
a,b=(x+y)*14,(x-y)*14
def strand(f):
 return np.sin(pi*(f%1))**.62*(.93+.07*np.cos(10*pi*f))
h=np.where((np.floor(a)+np.floor(b))%4<2,strand(a)+.18*strand(b),strand(b)+.18*strand(a))
def grad(axis):return (np.roll(h,1,axis)-np.roll(h,-1,axis))*3.4
v=np.stack([grad(1),grad(0),np.ones_like(h)],axis=-1)
v/=np.linalg.norm(v,axis=-1,keepdims=True)
im=bpy.data.images.new('PCW_PET_weave',width=N,height=N,alpha=False)
im.colorspace_settings.name='Non-Color'
im.pixels.foreach_set(np.dstack((v*.5+.5,np.ones_like(h))).astype('f').ravel())
im.filepath_raw=str(out/'weave.png');im.file_format='PNG';im.save();im.pack()
for name in ['Braided charcoal','Braided ochre']:
 m=bpy.data.materials[name];nt=m.node_tree;n=nt.nodes
 p=next(z for z in n if z.type=='BSDF_PRINCIPLED')
 p.inputs['Roughness'].default_value=.38
 if name.endswith('charcoal'):p.inputs['Base Color'].default_value=(.028,.034,.043,1)
 tex=n.new('ShaderNodeTexImage');tex.image=im
 norm=n.new('ShaderNodeNormalMap');norm.inputs['Strength'].default_value=.85
 nt.links.new(tex.outputs['Color'],norm.inputs['Color']);nt.links.new(norm.outputs[0],p.inputs['Normal'])
def braid(o):
 pts=o.data.splines[0].bezier_points;r=o.data.bevel_depth
 path=[pts[0].co.copy()]
 for a,b in zip(pts,pts[1:]):
  path.extend(geometry.interpolate_bezier(a.co,a.handle_right,b.handle_left,b.co,13)[1:])
 tangents=[(path[min(i+1,len(path)-1)]-path[max(i-1,0)]).normalized() for i in range(len(path))]
 axis=tangents[0].orthogonal().normalized();L=0;verts=[];faces=[];uv=[];steps=16
 for i,(co,t) in enumerate(zip(path,tangents)):
  if i:
   axis=tangents[i-1].rotation_difference(t)@axis
   L+=(co-path[i-1]).length
  u=L/(2*pi*r)
  for j in range(steps):
   ang=2*pi*j/steps
   verts.append(co+r*(cos(ang)*axis+sin(ang)*t.cross(axis)))
   if i:
    k=(i-1)*steps+j;l=(i-1)*steps+(j+1)%steps
    faces.append((k,l,l+steps,k+steps))
    uv.extend([(j/steps,last),((j+1)/steps,last),((j+1)/steps,u),(j/steps,u)])
  last=u
 obj=mesh('PET '+o.name,verts,faces,o.data.materials[0])
 layer=obj.data.uv_layers.new(name='UVMap')
 layer.data.foreach_set('uv',np.array(uv,dtype='f').ravel())
 for f in obj.data.polygons:f.use_smooth=True
 o.hide_render=o.hide_viewport=True
for o in list(q.objects):
 if o.type=='CURVE':braid(o)
 if o.name.startswith(('ATX latch','GPU latch','EPS latch','Comb rib')):o.hide_render=o.hide_viewport=True
rubber=bpy.data.materials['Polymer'];metal=bpy.data.materials['Titanium'];copper=bpy.data.materials['Satin copper'];ink=bpy.data.materials['Obsidian']
for x,z,w,h in [(.216,1.894,.064,.33),(-.818,2.466,.116,.062)]:
 for d in (-1,1):
  box('Plug rail',x+d*(w/2+.001),.379,z,.006,.06,h-.006,ink,.001)
 for i in range(1,12 if h>.1 else 2):
  box('Mould rib',x,.348,z-h/2+i*h/(12 if h>.1 else 2),w+.005,.011,.002,ink,.0006)
 box('Lock tongue',x-w/2-.009,.372,z,.009,.084,.031,rubber,.002)
 box('Lock lip',x-w/2-.013,.411,z,.015,.011,.031,ink)
 for i in range(4):box('Thumb grip',x-w/2-.015,.336+i*.005,z,.004,.002,.029,metal,.0006)
for x in [.389,.547]:
 box('Comb fascia',x,.111,1.894,.028,.012,.343,ink,.003)
 for j in range(12):
  z=1.894+(j-5.5)*.0265
  box('Comb tooth',x,.103,z,.019,.005,.017,metal if j not in (2,9) else copper,.002)
 for z in [1.731,2.057]:box('End stop',x,.11,z,.033,.019,.009,copper,.002)
for z in (1.187,1.059):
 box('GPU bridge',-.179,-.518,z,.121,.011,.025,ink,.003)
 for x in [-.224,-.194,-.164,-.134]:box('Grip',x,-.525,z,.017,.005,.014,metal,.001)
box('PCIe clip',-.182,-.252,1.441,.041,.01,.066,rubber)
box('PCIe stop',-.182,-.257,1.414,.043,.016,.012,ink)
for i in range(4):box('Release rib',-.182,-.259,1.451+i*.006,.033,.005,.003,metal,.001)
for j in range(2):
 for i in range(4):
  box('Split shell',-.182+(i-1.5)*.0265,-.221+j*.028,1.462,.025,.026,.012,ink,.002)
lamp((.67,-.33,2.36),(.37,.14,1.91),9,(.92,.97,1),.43)
lamp((-.63,-.71,1.54),(-.18,-.38,1.26),4,(.78,.89,1),.34)
s.render.resolution_x=1440;s.render.resolution_y=980;s.cycles.samples=18
def shot(n,cam,target,size):
 s.camera.location=cam;s.camera.rotation_euler=(Vector(target)-Vector(cam)).to_track_quat('-Z','Y').to_euler()
 s.camera.data.ortho_scale=size;s.render.filepath=str(out/(n+'.png'))
 if n=='wired':bpy.ops.wm.save_as_mainfile(filepath=str(out/'wired.blend'))
 bpy.ops.render.render(write_still=True)
if not (out/'atx.png').exists():shot('atx',(.78,-1.7,2.63),(.366,.212,1.914),.96)

shot('wired',(2.68,-6.25,3.45),(-.214,-.012,1.763),2.97)
shot('gpu',(.81,-1.64,2.09),(-.23,-.319,1.322),.91)
