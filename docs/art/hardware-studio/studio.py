import bpy,math,random,os
from mathutils import Vector
from math import pi,sin,cos
random.seed(73)
s=bpy.context.scene
for o in list(bpy.data.objects):
 if o.type in ('LIGHT','CAMERA') or o.name.startswith(('VRM left fin','VRM top fin','IO armor milled','Chipset heatsink rib','Fine masked copper')):bpy.data.objects.remove(o,do_unlink=True)
col=bpy.data.collections.new("PHOTO | Precision hardware")
s.collection.children.link(col)
def v(x,y,z):return Vector((x*.001,y*.001,z*.001))
def mat(name,color,m=0,r=.38,noise=0):
 a=bpy.data.materials.get(name) or bpy.data.materials.new(name);a.use_nodes=True
 n=a.node_tree.nodes;l=a.node_tree.links.new;n.clear()
 p=n.new('ShaderNodeBsdfPrincipled');out=n.new('ShaderNodeOutputMaterial');l(p.outputs[0],out.inputs['Surface'])
 p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=m;p.inputs['Roughness'].default_value=r
 if noise:
  t=n.new('ShaderNodeTexCoord');f=n.new('ShaderNodeTexNoise');f.inputs['Scale'].default_value=noise;f.inputs['Detail'].default_value=2
  l(t.outputs['Object'],f.inputs[0]);b=n.new('ShaderNodeBump');b.inputs['Strength'].default_value=.22;b.inputs['Distance'].default_value=.000035;l(f.outputs[0],b.inputs['Height']);l(b.outputs[0],p.inputs['Normal'])
  t.location=(-750,0);f.location=(-550,0);b.location=(-300,0)
 p.location=(0,0);out.location=(300,0)
 return a
mask=mat('Satin black solder mask',(.006,.011,.014),.17,.39,4800)
an=mat('Gunmetal oxide',(.064,.082,.1),.83,.29,6700)
steel=mat('Brushed nickel steel',(.47,.5,.54),.91,.27,9200)
dark=mat('Molded graphite polymer',(.014,.016,.019),.08,.39,5500)
gold=mat('ENIG contact gold',(.89,.45,.095),.88,.22)
ink=mat('Ceramic white',(.74,.77,.75),0,.49)
blk=mat('Etching',(.005,.006,.008),0,.6)
copper=mat('Machined copper',(.91,.256,.046),.72,.24)
track=mat('Gloss routes',(.052,.078,.081),.38,.32)
cer=mat('Ceramic',(.22,.135,.065),.15,.4)
tin=mat('Tin solder',(.42,.44,.45),.85,.27)
blue=mat('Cap polarity',(.02,.042,.12),.12,.37)
mat('Studio charcoal',(.01,.012,.016),.05,.75,2200)
def obj(name,data):
 o=bpy.data.objects.new(name,data);col.objects.link(o);return o
def mesh(name,vs,fs,m,bev=0):
 d=bpy.data.meshes.new(name);d.from_pydata(vs,[],fs);d.update();o=obj(name,d);d.materials.append(m)
 if bev:
  b=o.modifiers.new('Edge glints','BEVEL');b.width=bev*.001;b.segments=3;b.harden_normals=True;b.limit_method='ANGLE'
  o.modifiers.new('Face normals','WEIGHTED_NORMAL')
 return o
batch={}
def box(x,y,z,w,h,d,m,bev=0,a=0):
 vs,fs=batch.setdefault((m,bev),([],[]));k=len(vs)
 for Z in (-1,1):
  for X,Y in [(-1,-1),(1,-1),(1,1),(-1,1)]:
   vs.append(v(x+(X*w*cos(a)-Y*h*sin(a))/2,y+(X*w*sin(a)+Y*h*cos(a))/2,z+d*Z/2))
 for f in [(3,2,1,0),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]:fs.append(tuple(i+k for i in f))
def disc(x,y,z,r,m,n=24):
 vs,fs=batch.setdefault((m,0),([],[]));k=len(vs)
 vs.extend(v(x+r*cos(i*2*pi/n),y+r*sin(i*2*pi/n),z) for i in range(n));fs.append(tuple(range(k,k+n)))
def label(text,x,y,z,size,m=ink,a=0):
 d=bpy.data.curves.new('Screen print','FONT');d.body=text;d.size=size*.001;d.align_x='CENTER';d.align_y='CENTER';d.space_character=1.06
 o=obj('Ink | '+text,d);o.location=v(x,y,z);o.rotation_euler.z=a;d.materials.append(m)
def screw(x,y,z):
 disc(x,y,z,1.43,tin,36)
 for a in [0,pi/2]:box(x,y,z+.016,2,.43,.024,blk,0,a+.34)
for o in list(bpy.data.objects):
 if o.name.startswith(('Socket frame fastener','Bracket screw')):
  x,y,z=o.location*1000;screw(x,y,z+o.dimensions.z*500+.03)
 if o.name.startswith('VRM capacitor top'):
  x,y,z=o.location*1000;disc(x,y,6.9,1.85,steel)
  label('5K',x,y+.48,6.93,1.16,blue);label('820',x,y-.54,6.93,1.04,blue)
 if o.name.startswith('VRM choke'):
  x,y,z=o.location*1000;label('R22',x,y,4.25,1.85)
 if o.name.startswith('DIMM end latch'):
  x,y,z=o.location*1000
  for j in range(3):box(x,y-.8+.8*j,9.51,5,.38,.36,an,.08)
for i in range(34):
 box(-87,19+i*3.23,16,29,1.68,7,an,.19)
for i in range(30):box(-67+i*3.35,130,15,1.9,18,6.8,an,.16)
for i in range(14):box(60+i*2,-71,13,1.15,49,2.1,an,.14)
box(-91,75,20.8,16,110,2.8,an,.45)
box(-82.9,75,22,.65,108,.5,copper,.1)
label('P C   W O R L D',-91,81,22.25,6.3,ink,pi/2)
for i in range(8):box(-91,28+i*2.1,22.26,13,.72,.04,copper,0,.33)
box(73,-69,14.7,26,26,1.5,an,.55)
label('B650',73,-68,15.5,6.7)
label('P C   W O R L D',73,-74,15.5,1.85,copper)
label('SOCKET   AM5',6,36.6,7.04,2.1,blk)
label('L O T E S',6,87.4,7.04,1.85,blk)
label('+',-38,-70,5.07,6,an);label('CR2032',-38,-75,5.07,2.8,an);label('LITHIUM   3V',-38,-78,5.07,1.6,an)
for i in range(4):
 x=64+i*9.5;label('DDR5_'+['A1','A2','B1','B2'][i],x,131,.995,1.74)
 for y in range(4,122):
  if abs(y-65)<3:continue
  for sign in [-1,1]:box(x+sign*1.45,y,5.28,.27,.36,1.6,gold)
for x,y,t in [(49,68,'DDR5   DUAL CHANNEL'),(-8,-46,'PC WORLD   /   B650 PRO'),(-11,-51,'REV  1.0     •     ATX     /     PCIe  4.0'),(102,54,'ATX_PWR1'),(2,146,'CPU_FAN'),(76,-115,'SATA   6 G b / s'),(48,-143,'USB  2.0')]:
 label(t,x,y,1.02,3.65 if y==-46 else 1.85,ink,pi/2 if y in (61,68,54) else 0)
# Routed groups in the solder mask, illustrative only.
def line(x,y,u,w,z,th,m):
 dx=u-x;dy=w-y
 box((x+u)/2,(y+w)/2,z,math.hypot(dx,dy)+.018,th,.018,m,0,math.atan2(dy,dx))
for X,Y,A,L,B,N in [(16,40,0,70,12,40),(5,76,0,83,-9,24),(-70,6,0,98,12,13),(-40,18,0,124,-16,17),(-67,-20,0,117,15,18),(-19,58,pi,55,12,20),(-20,85,pi,55,9,19),(-83,-112,pi/2,106,11,18),(-14,-91,pi/2,118,-12,34),(33,-98,pi/2,142,12,25),(67,-130,pi/2,104,-14,25),(97,-60,pi/2,135,8,16),(-39,-139,0,75,11,14),(-50,-65,0,104,11,24),(-48,106,0,113,8,19),(-68,-44,0,52,-12,14)]:
 for j in range(N):
  k=j*.435;u=L*.34+k*.54; pts=[(0,k),(u,k),(u+abs(B),k+B),(L,k+B)]
  p=[(X+x*cos(A)-y*sin(A),Y+x*sin(A)+y*cos(A)) for x,y in pts]
  for h,(a,b) in enumerate(zip(p,p[1:])):line(*a,*b,.821+.002*h,.189,track)
for i in range(140):
 x=random.uniform(-111,110);y=random.uniform(-140,140)
 for j in range(random.randint(2,9)):
  disc(x,y,.85,.29,tin,10);disc(x,y,.861,.185,blk,10);x+=1
for i,(x,y) in enumerate([(-45,31),(-44,79),(-34,17),(4,13),(44,36),(42,91),(51,105),(51,7),(-27,110),(38,110),(79,-24),(97,-101),(-102,-74),(22,-65),(-91,-32),(-82,-117),(46,-89),(33,-119),(54,-46),(-29,-98),(103,118),(98,-15),(-62,-49),(-52,-121),(46,-20)]):
 label('C'+str(105+i*8),x+1,y-2,.98,1.28)
 for j in range(7):
  for k in range(2):
   a=x+k*2.8;b=y+j*1.18
   box(a,b,1.22,1.17,.76,.72,cer if (i+k)%3 else blk,.07)
   for t in [-1,1]:box(a+.79*t,b,1.19,.42,.83,.74,tin,.058)
for i,(x,y) in enumerate([(-33,53),(-34,93),(48,18),(-90,-52),(-95,-105),(44,-65),(47,-120),(22,-42),(85,-39),(104,94)]):
 box(x,y,1.6,6.9,7.2,1.45,dark,.22)
 for j in range(8):
  for t in [-1,1]:box(x+t*3.8,y+j*.8-2.8,1.23,1.3,.38,.57,steel,.08)
 label('PW'+str(i+18),x,y+.6,2.37,1.42);label('24F08',x,y-.86,2.37,1.04)
box(6,62,5.57,10.4,10.2,.12,mask,.05)
for i in range(4):
 for j in range(6):
  x=2.43+i*2.38;y=58.52+j*1.39
  box(x,y,5.86,1.11,.69,.43,cer,.065)
  for t in [-1,1]:box(x+t*.73,y,5.85,.39,.73,.42,tin,.05)
for x in (-18.4,30.4):
 for y in (47,77):
  box(x,y,7.08,2.95,7,.18,an,.08)
  box(x,y,7.29,2.27,6.2,.42,steel,.17)
for y in (25,99):
 box(6,y,5.96,11,4.3,1.3,dark,.3)
 box(6,y,6.65,7,3,.4,an,.15)
for y in (37,87):
 for x in (-17,29):
  for a in range(6):
   box(x+1.09*cos(a*pi/3),y+1.09*sin(a*pi/3),7.856,.29,.25,.035,an)
for x in (-19,31):
 for y in (41,83):
  disc(x,y,7.017,.74,an)
  disc(x,y,7.021,.45,blk)
for i in range(17):
 for y in [31.93,92.03]:
  box(-14+i*2.4,y,4.67,1.26,.54,.18,an,.06)
for i in range(3):
 box(6,62+i*0.18,5.634,1,.08,.001,ink)
for i,((m,b),(vs,fs)) in enumerate(batch.items()):mesh('Detail %02d | '%i+m.name,vs,fs,m,b)
s.render.engine='CYCLES';s.cycles.samples=10;s.cycles.use_denoising=True;s.cycles.max_bounces=5;s.cycles.use_adaptive_sampling=True
s.render.resolution_percentage=100;s.render.image_settings.file_format='PNG';s.render.film_transparent=False
s.world=bpy.data.worlds.new('Midnight softbox');s.world.color=(.18,.21,.29)
s.view_settings.view_transform='AgX';s.view_settings.look='AgX - Medium High Contrast';s.view_settings.exposure=.2
def aim(o,pos,target):
 o.location=v(*pos);o.rotation_euler=(v(*target)-o.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,target,w,h,p,c):
 d=bpy.data.lights.new(name,'AREA');d.shape='RECTANGLE';d.size=w/1000;d.size_y=h/1000;d.energy=p;d.color=c;aim(obj(name,d),pos,target)
light('Key softbox',(-170,180,310),(0,30,0),305,145,3.7,(1,.94,.84))
light('Glacier strip',(185,120,168),(0,40,0),45,242,1.7,(.54,.78,1))
light('Rim',(-251,-12,81),(0,20,0),40,310,2.5,(.65,.83,1))
light('Bounce',(60,-260,180),(0,0,5),240,110,1.65,(1,.67,.42))
def camera(name,pos,target,lens,fstop):
 d=bpy.data.cameras.new(name);o=obj(name,d);aim(o,pos,target);d.lens=lens;d.clip_start=.002;d.clip_end=5;d.dof.use_dof=True;d.dof.focus_distance=(o.location-v(*target)).length;d.dof.aperture_fstop=fstop;d.dof.aperture_blades=9;return o
wide=camera('01 | Full ATX',(-317,-395,635),(0,-21,3),63,23)
detail=camera('02 | Socket',(-56,-116,232),(6,61,6),71,11)
s.camera=wide;s.render.resolution_x=1800;s.render.resolution_y=1500
s.render.filepath='//ATX.png';s.render.use_file_extension=True
s.render.use_border=False;s.render.use_compositing=False
s.render.use_sequencer=False
s.render.threads_mode='FIXED';s.render.threads=6
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('PC-WORLD-AM5-Studio.blend'),compress=True)
for cam,x,y,name in [(detail,1600,1066,'Socket'),(wide,1800,1500,'ATX')]:
 s.camera=cam;s.render.resolution_x=x;s.render.resolution_y=y;s.render.filepath='//'+name+'.png'
 bpy.ops.render.render(write_still=True)

