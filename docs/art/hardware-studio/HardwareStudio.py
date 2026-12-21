from pathlib import Path
base=Path('studio.py').read_text(encoding='utf-8-sig')
import bpy,sys
bpy.ops.wm.read_factory_settings(use_empty=True)
exec(base[:base.index('for o in list')]+base[base.index('col=bpy'):base.index('for o in list',base.index('col=bpy'))])
mode=sys.argv[-1]
green=mat('Oxide green',(.004,.058,.042),.28,.36,7200)
printmetal=mat('Etched',(.27,.3,.31),.5,.44)
floor=mat('Soft rubber',(.012,.015,.019),.1,.64,2200)
box(0,0,-3,980,980,6,floor)
def chip(x,y,z,w,h,name):
 box(x,y,z,w,h,1.1,dark,.19)
 disc(x-w/2+.85,y+h/2-.86,z+.58,.25,printmetal)
 for offset,t in [(1.4,'PCW'),(-.3,name),(-1.7,'21A  804')]:
  label(t,x,y+offset,z+.565,1.4 if offset==1.4 else .86,printmetal)
def smd(x,y,z):
 box(x,y,z,.66,.46,.41,cer,.045)
 for a in [-1,1]:box(x+a*.45,y,z,.27,.45,.42,tin,.045)
def drive(x,y,z,r,t,m):
 bpy.ops.mesh.primitive_cylinder_add(vertices=128,radius=r*.001,depth=t*.001,location=v(x,y,z))
 o=bpy.context.object;o.data.materials.append(m);o.name='Turned aluminium'
 mod=o.modifiers.new('Machined rim','BEVEL');mod.width=.00017;mod.segments=3
if mode=='memory':
 for side,y in enumerate([-18,18]):
  M=[mask,green][side];gap=[2,-4][side]
  box(0,y+2,.8,133,26,1.4,M,.24)
  for l,r in [(-66.5,gap-1.1),(gap+1.1,66.5)]:
   box((l+r)/2,y-13,.8,r-l,4,1.4,M,.12)
   for j in range(int((r-l-1)/.915)):
    a=l+.9+j*.915;box(a,y-13.05,1.53,.65,3.5,.05,gold,.019)
    box(a,y-10,1.516,.1,2.6,.023,track)
  for j in range(8):
   x=(j-3.5)*14.9+(-2 if j<4 else 2)
   chip(x,y+2.2,2.16,11.8,14.7,'D4 • 8G' if side else 'D5 • 16G')
   for k in range(6):smd(x-4.5+k*1.8,y-7,1.72)
   for k in range(6):disc(x-5+k*1.9,y+11,1.535,.17,tin)
  box(0,y+3,2,4.4,5.5,.88,dark,.18)
  for a in [-1,1]:
   for i in range(6):box(a*2.35,y+i,1.88,1,.5,.44,tin)
  for i in range(6):smd(0,y-8+i*1.1,1.72)
  label('DDR4    /    3200    +    8GB' if side else 'DDR5    /    5600    +    16GB',-40,y+13,1.54,2.14)
  label('PC WORLD       LAB   SERIES     /    '+str(4 if side else 5),38,y+13,1.54,1.9)
  for x in (-64,64):
   for i in range(9):smd(x,y-7+i*1.75,1.72)
 pos=(44,-128,274);target=(0,-2,2);lens=69
elif mode=='cpu':
 for x in [-23,23]:
  box(x,0,.72,39.7,39.7,1.32,green,.5)
  for i in range(36):
   for a in [-1,1]:disc(x+i-17.5,a*18.9,1.399,.155,gold,12)
  if x>0:
   for i in range(43):
    for j in range(43):
     if abs(i-21)<6 and abs(j-21)<6:continue
     disc(x+(i-21)*.85,(j-21)*.85,1.408,.302,gold,16)
   for i in range(4):
    for j in range(7):smd(x-3+i*2,-3.7+j*1.2,1.58)
  else:
   box(x,0,2.4,35.9,35.9,1.98,an,1.15)
   box(x,0,3.24,34.4,34.4,2.28,steel,1.08)
   label('PC WORLD',x,4,4.41,4.8,blk);label('CORE   /   GRAPHICS',x,-.6,4.41,1.85,blk)
   label('P W   6 0 0 G     •     LAB SAMPLE',x,-4,4.41,1.15,blk)
   label('ASSEMBLED   24  •  0917',x,-9.8,4.41,1.03,blk)
   for i in range(14):
    for j in range(14):
     if random.random()>.52:box(x-13+i*.31,-12+j*.31,4.411,.3,.3,.014,blk)
 pos=(42,-95,165);target=(0,-1,2);lens=66
else:
 box(-44,0,4,68,95,8,an,2.3)
 box(-44,0,8,65,92,1.6,dark,.65)
 drive(-44,11,9,29,.46,steel)
 for r in [28.6,28.1,27.5,26.9,26,22,19,18.7,17.4,15]:
  bpy.ops.mesh.primitive_torus_add(major_radius=r*.001,minor_radius=.000034,major_segments=144,minor_segments=6,location=v(-44,11,9.24))
  bpy.context.object.data.materials.append(printmetal)
 drive(-44,11,10,10,1.8,an);drive(-44,11,11,6,1,steel)
 for i in range(6):screw(-44+8*cos(i*pi/3),11+8*sin(i*pi/3),10.91)
 box(-29,-14,11.3,4.3,31,1.35,steel,.48,.4049)
 box(-29,-14,12.01,1.6,19,.09,an,.032,.4049)
 box(-36,2,10.72,1.6,8,.44,tin,.16,.4049)
 box(-37.55,5.7,10.39,2.3,2.5,.59,dark,.12,.4049)
 for j in range(6):box(-57+j*1.7,-26,9.1,.7,5,.42,copper,.07)
 for j in range(12):smd(3+j*5.1,-17.55,1.58)
 drive(-23,-28,12,7,3,an);drive(-23,-28,13.7,4,1,tin);screw(-23,-28,14.22)
 label('HDD   /   2.5',-57,-37,8.85,3.6)
 for x in [-73,-15]:
  for y in [-42,42]:screw(x,y,8.91)
 box(36,17,3.2,79,48,6.4,an,1.9)
 box(36,17,6.52,71,40,.35,dark,.14)
 label('PC WORLD',36,22,6.72,6.8);label('SATA   /   SSD',36,12,6.72,3,copper)
 for x in [1,71]:
  for y in [-3,37]:screw(x,y,6.75)
 box(35,-26,.7,80,22,1.3,mask,.4)
 for j in range(22):
  if j!=5:box(73.4,-35.45+j*.89,1.39,3.1,.63,.075,gold)
 for j in range(4):chip(8+14*j,-26,2,12.45,15,'NAND')
 chip(63,-26,2,10,11,'NVMe')
 for j in range(32):smd(6+j*2,-35,1.57)
 label('M.2   /   NVMe',62,-17.6,1.39,1.77)
 disc(-2,-26,1.41,2.4,gold);disc(-2,-26,1.43,1.66,blk)
 pos=(41,-174,314);target=(0,-3,5);lens=70
exec(base[base.index('for i,((m,b)'):base.index('wide=camera')])
s.view_settings.exposure=-1.18
bpy.data.lights['Key softbox'].energy=1.45
bpy.data.objects['Key softbox'].location=v(-263,96,260)
bpy.data.lights['Glacier strip'].energy=2.7
bpy.data.lights['Bounce'].energy=2.5
s.camera=camera('Optical bench',pos,target,lens,14)
s.render.resolution_x=1400;s.render.resolution_y=920;s.render.resolution_percentage=100
s.cycles.samples=9;s.render.image_settings.file_format='PNG'
s.render.filepath='//'+mode+'.png'
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=os.path.abspath(mode+'.blend'),compress=True)
bpy.ops.render.render(write_still=True)

