from pathlib import Path
import bpy,random,math,os
from mathutils import Vector
from math import pi,cos,sin
bpy.ops.wm.read_factory_settings(use_empty=True)
base=Path('studio.py').read_text(encoding='utf-8-sig')
exec(base[:base.index('for o in list')]+base[base.index('col=bpy'):base.index('for o in list',base.index('col=bpy'))])
random.seed(42)
pcb=mat('Petrol multilayer',(.006,.022,.023),.24,.32,17500)
resin=mat('Moulded epoxy',(.014,.016,.018),.12,.45,21500)
oxide=mat('Bare die',(.071,.078,.096),.74,.24,24000)
laser=mat('Laser ablation',(.37,.39,.40),.32,.49)
foil=mat('Fine routes',(.018,.053,.051),.38,.29)
dust=mat('Graphite paper',(.013,.016,.021),.05,.68,4300)
edge=mat('Laminate',(.09,.054,.018),.22,.48)
bluegreen=mat('Jade',(.018,.129,.096),.31,.44)
box(0,0,-2,560,560,4,dust)
def plate(name,poly,z,h,m,b):
 a=len(poly);vertices=[v(x,y,t) for t in (z,z+h) for x,y in poly]
 faces=[tuple(reversed(range(a))),tuple(range(a,a*2))]+[(i,(i+1)%a,(i+1)%a+a,i+a) for i in range(a)]
 import bmesh
 o=mesh(name,vertices,faces,m,0)
 bm=bmesh.new()
 bm.from_mesh(o.data)
 bmesh.ops.triangulate(bm,faces=[f for f in bm.faces if len(f.verts)>4],ngon_method='BEAUTY')
 bm.to_mesh(o.data)
 bm.free()
 o.data.update()
 return o
outline=[(-40,-10.6),(-39.6,-11),(35.9,-11),(35.9,-10),(39.8,-10),(40,-9.8),(40,-7.2),(36,-7.2),(36,-6.05),(40,-6.05),(40,9.8),(39.8,10),(35.9,10),(35.9,11),(-39.6,11),(-40,10.6)]
def arc(r):return [(-40+r*sin(i*pi/48),r*cos(i*pi/48)) for i in range(49)]
plate('2280 | fibre core',outline+arc(1.86),.09,.755,edge,.046)
plate('2280 | solder mask',outline+arc(1.86),.842,.048,pcb,.015)
plate('Ground | mounting fork',arc(1.89)+arc(3.64)[::-1],.89,.039,gold,.009)
for i in range(11):
 a=(i+1)*pi/12;x=-40+2.76*sin(a);y=2.76*cos(a)
 disc(x,y,.932,.205,copper);disc(x,y,.936,.123,blk)
def wire(x,y,X,Y,m=foil,z=.897,w=.058):
 box((x+X)/2,(y+Y)/2,z,math.hypot(x-X,y-Y),w,.009,m,0,math.atan2(Y-y,X-x))
def via(x,y):
 disc(x,y,.911,.115,an,12);disc(x,y,.914,.062,blk,12)
for j in range(39):
 y=-9.54+.5*j
 if -7.38<y<-5.86:continue
 box(38.15,y,.923,3.24,.345,.061,gold,.024)
 wire(36.54,y,34.75,y);wire(34.75,y,32.75,y*.8);wire(32.75,y*.8,26,y*.8)
 if j%3==1:via(34.75,y)
for j in range(36):
 for sign in [1,-1]:
  y=sign*(6.8+j*.108);x=-34+j*.14
  wire(x,y,-15+j*.053,y);wire(-15+j*.053,y,-12+j*.053,y-3*sign)
  wire(-12+j*.053,y-3*sign,11+j*.085,y-3*sign)
  wire(11+j*.085,y-3*sign,14+j*.085,y);wire(14+j*.085,y,29,y)
for j in range(76):
 for sy in [-1,1]:via(-37+j*.945,10.56*sy)
def passive(x,y,t=0,a=0):
 w=.47 if t else .38
 box(x,y,1.123,.59,w,.38,blk if t else cer,.049,a)
 for k in [-1,1]:
  X=x+.387*k*cos(a);Y=y+.387*k*sin(a)
  box(X,Y,.952,.48,w+.1,.115,tin,.04,a)
  box(X,Y,1.104,.239,w,.36,steel,.033,a)
def code(x,y,z,m):
 for i in range(15):
  for j in range(15):
   if i==0 or j==0 or (i==14 and j%2==0) or (j==14 and i%2==0) or random.random()>.56:box(x+i*.1,y+j*.1,z,.102,.102,.005,m)
def frame(x,y,w,h):
 for i in [-1,1]:
  for j in [-1,1]:
   X=x+i*w/2;Y=y+j*h/2;wire(X,Y,X-i*1.5,Y,ink,.951,.118);wire(X,Y,X,Y-j*1.5,ink,.951,.118)
for num,x in enumerate([-27.5,-11.9]):
 frame(x,0,14.48,16.98)
 for i in range(16):
  for j in [-1,1]:disc(x-6.1+i*.809,j*7.55,1.025,.213,tin)
 box(x,0,1.146,13.87,16.34,.253,an,.1)
 box(x,0,1.66,13.74,16.24,.827,resin,.165)
 disc(x-5.61,6.82,2.08,.32,an);disc(x-5.61,6.82,2.09,.25,blk)
 for txt,dy,size in [('PC WORLD',3.58,1.64),('3D NAND',1.24,1.26),('PW8T  •  '+str(num+1)+'A',-.85,.94),('26W47    8B2F',-2.37,.79)]:label(txt,x,dy,2.085,size,laser)
 code(x-5.38,-6.61,2.09,laser)
 for j in range(11):box(x+1.1+j*.405,-5.96,2.087,.105 if j%3 else .24,1.08,.009,laser)
 for i in range(9):passive(x-5.8+i*1.44,9.5,i%3)
 label('U0'+str(1+num)+'   /   FLASH',x,-9.55,.93,1.08)
x=19
# Wide ground plane under controller and its bypass capacitors.
box(19,0,.912,16.9,21.72,.042,pcb,.014)
frame(x,.7,13.4,13.4)
box(x,.7,1.168,13,13,.49,bluegreen,.12)
box(x,.7,1.704,11.64,11.64,.73,oxide,.28)
for dy,tx,size in [(2.85,'PCW',1.93),(.64,'N V M e',1.13),(-1.2,'PCIE  4.0   x4',.85),(-2.45,'C48   REV.02',.69)]:label(tx,x,dy+.7,2.09,size,ink)
disc(14.15,5.5,2.09,.32,laser)
for i in range(15):
 for sign in [-1,1]:box(x-5.3+i*.75,.7+sign*6.12,1.45,.35,.21,.108,tin,.023)
for X,Y in [(-36.1,5.68),(-36.1,-5.68),(-19.69,0),(-3.67,0),(11.16,1),(26.86,.4),(32.89,.4)]:
 for j in range(-4,5):passive(X,Y+j*.747,j%3)
for j in range(6):
 for y in [8.5,9.52,-8.36,-9.53]:passive(13.3+j*2.03,y,random.randrange(2))
for x,y in [(3,4.86),(3,-4.84),(29.9,5.18),(29.9,-4.4)]:
 box(x,y,1.44,4.1,4.1,.93,resin,.14);label('1R0',x,y,1.925,1.22,laser)
 for j in [-1,1]:box(x+2.15*j,y,1.21,.36,3.5,.57,tin,.082)
for i in range(4):
 for j in range(6):passive(-1+i*1.62,-1.87+j*.71,j%2)
for i in range(18):via(8+random.uniform(-1.42,1.42),random.uniform(-6,6))
for x in [7.44,9.42]:
 for j in range(5):passive(x,3.2+j*1.2,0,pi/2);passive(x,-3.2-j*1.2,1,pi/2)
for x,y,tx in [(2,9.36,'NVMe   /   2280'),(2,-9.41,'PC WORLD   R2'),(30,9,'J1'),(29,-8.78,'C192'),(-36,9.68,'A1')]:label(tx,x,y,.937,1.01)
for i in range(4):box(-36.92+i*.57,-9.55,.927,.28,1.15,.036,copper,0,-.28)
exec(base[base.index('for i,((m,b)'):base.index("light('Key softbox'")]+base[base.index('def camera'):base.index('wide=camera')])
s.world.color=(.09,.11,.16)
light('Diffusion',(-68,42,125),(0,0,0),92,46,.32,(1,.92,.79))
light('Edge',(-4,70,33),(0,0,0),140,12,.235,(.59,.84,1))
light('Side strip',(77,-35,48),(8,1,0),18,97,.22,(1,.71,.42))
light('Fill',(-26,-61,84),(-8,0,0),94,99,.19,(.73,.83,1))
s.view_settings.exposure=-.95
wide=camera('Field | full module',(-54,-98,149),(-1,-1,1.55),71,19)
macro=camera('Contact | controller',(39,-42,68),(23,0,1.45),74,13)
s.camera=wide;s.render.resolution_x=1800;s.render.resolution_y=970
s.cycles.samples=16;s.cycles.max_bounces=4;s.cycles.use_denoising=True
s.render.threads_mode='FIXED';s.render.threads=6
bpy.context.preferences.filepaths.save_version=0
s.render.image_settings.file_format='PNG'
s.render.filepath='//nvme.png'
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath('NVMe-Studio.blend'),compress=True)
for cam,name,w,h in [(wide,'nvme',1800,970),(macro,'nvme-controller',1440,960)]:
 s.camera=cam;s.render.resolution_x=w;s.render.resolution_y=h;s.render.filepath='//'+name+'.png';bpy.ops.render.render(write_still=True)



