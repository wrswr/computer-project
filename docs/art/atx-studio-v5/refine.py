from pathlib import Path
import bpy,numpy as np
from math import pi,cos,sin
from mathutils import Vector
out=Path(__file__).resolve().parent
s=bpy.context.scene
src=(out.parent/'atx-studio-v2/studio.py').read_text(encoding='utf-8-sig')
exec(src[src.index('def mat'):src.index('ink=mat')])
exec(src[src.index('def mesh'):src.index('# Tower heat')])
exec(src[src.index('def lamp'):src.index('lamp((.35')])
bpy.context.preferences.filepaths.save_version=0
def group(n):
 global q
 q=bpy.data.collections.new('V3_'+n);s.collection.children.link(q)
group('TowerRotor')
black=mat('PBT charcoal',(.016,.022,.03),.16,.35)
blade=mat('Glass filled nylon',(.045,.059,.074),.22,.32)
copper=mat('Copper heat spreader',(.7,.263,.085),.87,.27)
metal=mat('Milled aluminium',(.28,.31,.34),.86,.32)
silver=mat('Stainless fastener',(.54,.58,.6),.91,.23)
dark=mat('Gunmetal',(.064,.078,.091),.81,.34)
# Brushing follows local UVs, embedded in GLB.
rng=np.random.default_rng(735)
img=bpy.data.images.new('Linear brush',width=256,height=512,alpha=False)
img.colorspace_settings.name='Non-Color'
rough=np.clip(.345+rng.normal(0,.055,(512,1))+rng.normal(0,.016,(512,256)),.16,.56)
img.pixels.foreach_set(np.dstack((rough,rough,rough,np.ones_like(rough))).astype('f').ravel())
img.filepath_raw=str(out/'brush.png');img.file_format='PNG';img.save();img.pack()
for m in (metal,dark):
 t=m.node_tree;n=t.nodes.new('ShaderNodeTexImage');n.image=img
 t.links.new(n.outputs['Color'],t.nodes.get('Principled BSDF').inputs['Roughness'])
def uv(o,axes=(0,2)):
 d=o.data;layer=d.uv_layers.new(name='UVMap')
 for l in d.loops:
  p=d.vertices[l.vertex_index].co;layer.data[l.index].uv=(p[axes[0]]*2,p[axes[1]]*3)
 return o
Y=-.21345;Z=1.9387
def drum(n,x,y,z,r,length,m,steps=64):
 vs=[(a,y+r*cos(i*2*pi/steps),z+r*sin(i*2*pi/steps)) for a in (x-length/2,x+length/2) for i in range(steps)]
 f=[tuple(reversed(range(steps))),tuple(range(steps,steps*2))]+[(i,(i+1)%steps,(i+1)%steps+steps,i+steps) for i in range(steps)]
 return uv(mesh(n,vs,f,m,min(.0016,length*.17)),(1,2))
for o in bpy.data.objects:
 if o.name=='Graphite polymer.009' or (o.name.startswith('Fin.') or o.name=='Fin' or o.name=='Card rail') and o in list(bpy.data.collections['PCW_Studio_Kit'].objects):
  o.hide_render=o.hide_viewport=True
# Square fan frame, circular bore, continuous rounded lip.
for side in (-1,1):
 box('Frame spar',-.24,Y+side*.363,Z,.155,.036,.757,black,.006)
 box('Frame crossbar',-.24,Y,Z+side*.363,.155,.7,.036,black,.006)
 for h in (-1,1):
  y=Y+side*.336;z=Z+h*.336
  box('Corner boss',-.236,y,z,.15,.078,.078,black,.012)
  drum('Damping washer',-.153,y,z,.029,.015,black)
  drum('Fastener',-.143,y,z,.018,.01,silver)
  drum('Hex drive',-.1378,y,z,.009,.0015,black,6)
for i in range(9):
 verts=[];faces=[]
 for j in range(25):
  t=j/24
  for k in range(13):
   u=k/12
   r=.077+.244*t+.009*sin(pi*u)*t**5
   a=2*pi*i/9+.39*t*t-.065*sin(pi*t)+(u-.5)*(.86-.41*t)
   x=-.221+(.083-.039*t)*(u-.5)+.017*sin(pi*u)*(.5+t*.5)
   verts.append((x,Y+r*cos(a),Z+r*sin(a)))
   if j*k:
    p=j*13+k;faces.append((p-14,p-1,p,p-13))
 o=mesh('Swept rotor',verts,faces,blade)
 for f in o.data.polygons:f.use_smooth=True
 o.modifiers.new('Blade thickness','SOLIDIFY').thickness=.004
 e=o.modifiers.new('Rounded edge','BEVEL');e.width=.0012;e.segments=2;e.limit_method='ANGLE'
for x,r,w,m in [(-.235,.101,.12,black),(-.17,.093,.014,dark),(-.162,.082,.005,metal),(-.158,.068,.004,black),(-.154,.027,.005,metal)]:
 drum('Bearing',x,Y,Z,r,w,m)
for x,r,t,m in [(-.166,.338,.011,black),(-.168,.352,.004,copper),(-.159,.074,.002,copper),(-.151,.02,.002,silver),(-.288,.339,.012,black)]:
 ring(x,Y,Z,r,t,m,True)
for i in range(4):
 a=pi/4+i*pi/2
 for j in range(5):
  t=.31+j*.068
  box('Corner web',-.235,Y+cos(a)*t,Z+sin(a)*t,.137,.06,.06,black,.004) if .34<t<.47 else None
for i in range(48):
 z=1.569+i*.0157
 uv(box('Cooling fin',-.313,Y,z,.012,.674,.0045,metal,.0008))
group('GPU_Radiator')
for x,w in [(-.834,.811),(-.076,.137)]:
 uv(box('GPU end cover',x,-.333,1.265,w,.046,.18,dark,.009))
for z in (1.171,1.356):
 uv(box('GPU chassis flange',-.622,-.339,z,1.238,.045,.019,metal,.004))
for i in range(35):
 uv(box('GPU fin',-.424+i*.0082,-.318,1.263,.0038,.069,.155,metal,.0007))
for z in (1.222,1.304):
 drum('Copper tube',-.289,-.356,z,.011,.306,copper)
for x in (-1.19,-.471,-.048):
 for z in (1.214,1.312):
  ring(x,-.357,z,.013,.003,silver)
  box('Slot',x,-.359,z,.019,.003,.004,black,.0004)
group('ChipDetails')
for o in list(bpy.data.collections['V3_SurfaceMount'].objects):
 if not o.name.startswith('QFN'):continue
 x,y,z=o.matrix_world@sum((Vector(v) for v in o.bound_box),Vector())/8
 for side in (-1,1):
  for i in range(7):
   dx=(i-3)*.006
   box('Tin termination',x+dx,.448,z+side*.025,.003,.005,.005,silver,.0005)
   box('Tin termination',x+side*.025,.448,z+dx,.005,.005,.003,silver,.0005)
lamp((.423,-.46,2.277),(-.22,Y,Z),7,(.83,.94,1),.43)
lamp((-.49,-.74,.98),(-.48,-.32,1.28),3,(1,.86,.68),.38)
s.render.resolution_x=1440;s.render.resolution_y=1000;s.cycles.samples=18
def shot(n,p,t,size):
 s.camera.location=p;s.camera.rotation_euler=(Vector(t)-Vector(p)).to_track_quat('-Z','Y').to_euler()
 s.camera.data.ortho_scale=size;s.render.filepath=str(out/(n+'.png'))
 if n=='wired':bpy.ops.wm.save_as_mainfile(filepath=str(out/'wired.blend'))
 bpy.ops.render.render(write_still=True)
shot('wired',(3.21,-6.25,3.49),(-.214,-.012,1.763),3.04)
shot('rotor',(.83,-1.05,2.29),(-.249,-.267,1.959),1.45)
shot('radiator',(.07,-1.92,1.69),(-.52,-.333,1.283),1.37)
