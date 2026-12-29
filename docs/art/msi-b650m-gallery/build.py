"""Front projection digitized from MSI gallery photo 1664782103. See README for limits."""
from pathlib import Path
import bpy
src=(Path(__file__).resolve().parent.parent/'msi-pro-b650m-a-wifi/build.py').read_text(encoding='utf-8-sig')
exec(src[:src.index('# PCB, through')])
exec(src[src.index('def annuli'):src.index("annuli('Mounting")])
k=243.84/696
X=lambda x:(x-512)*243.84/688
Y=lambda y:(404-y)*k
def rect(n,x,y,w,h,b,t,m=black,c=detailcol,r=.12):
 return box(n,X(x),Y(y),(t+b)/2,w*k,h*k,t-b,m,c,r)
def cyl(n,x,y,r,b,t,m=steel,c=detailcol):
 return cylinders(n,[(X(x),Y(y),(t+b)/2,r*k,t-b)],m,c,32)
def contour(n,pts,b,t,m,c):
 return prism(n,[(X(x),Y(y)) for x,y in reversed(pts)],b,t,m,c,.18)
def stroke(n,x,y,u,v,w,z,m=inner,c=vrmcol):
 lines(n,[(X(x),Y(y),X(u),Y(v),k*w)],z,m,c)
def text(s,x,y,z,h,angle=0,c=detailcol):
 label(s,X(x),Y(y),z,k*h,c,angle)
def screw(x,y,r,z,c):
 cyl('Fastener',x,y,r,z,z+.45,steel,c)
 for a in [0,pi/2]:
  dx=cos(a)*r*.63;dy=sin(a)*r*.63
  stroke('Cross',x-dx,y-dy,x+dx,y+dy,1.5,z+.47,inner,c)
board=rect('PRO B650M-A WIFI',512,404,696,696,-.8,.8,mask,pcbcol,.4)
holes=[(197,82),(264,79),(634,79),(836,79),(198,522),(631,522),(198,654),(631,709),(837,710)]
for x,y in holes:
 cyl('Mount bore shadow',x,y,7,.8,.84,inner,pcbcol)
 cylinders('Ground pads',[(X(x+10*cos(i*pi/4)),Y(y+10*sin(i*pi/4)),.85,.35,.08) for i in range(8)],tin,pcbcol,10)
# Upper and left VRM shrouds
rect('Left fins',279,255,196,323,1,18,alu,vrmcol,.6)
rect('Left face',252,255,146,323,18,24,rib,vrmcol,.45)
for x in (331,343,355,367):rect('Fin',x,255,6,319,18,22,alu,vrmcol)
for y in range(97,259,18):
 stroke('Diagonal',180,y,324,y+96,2.4,24.04,inner)
for x in (205,232,259,286):stroke('Short groove',x,95,324,95+(324-x)*.667,1.8,24.05)
stroke('Bead',180,264,304,348,1.5,24.06,ink)
stroke('Bead',180,344,287,416,3,24.06,ink)
stroke('Bead',280,399,324,334,2,24.06,ink)
rect('Top fins',499,90,247,80,1,15,alu,vrmcol)
for y in [108,118,128]:rect('Top edge',499,y,247,5,15,18,rib,vrmcol)
rect('Top shroud',498,76,211,55,15,23,rib,vrmcol,.55)
for x in (416,439,462,485):stroke('Top groove',x,50,x+48,81 if x<450 else 77,1.6,23.03)
for x in (489,507,526,545,564):stroke('Top channel',x,102,x+36,49,2 if x==489 else 5,23.05,ink if x==489 else inner)
# Capacitor locations counted on front photo.
def cap(x,y,r=9):
 cyl('Sleeve',x,y,r+1,.85,5,black)
 cyl('Aluminium can',x,y,r,1,7.4,steel)
 cyl('Lid',x,y,r*.89,7.4,7.46,tin)
 stroke('Cathode',x-r*.65,y-r*.47,x+r*.65,y-r*.47,2,7.49,chip,detailcol)
for y in (148,171,194,217,240,263,286,310):cap(389,y)
for x in (510,531,551,572,593,613):cap(x,147)
for x,y in [(789,95),(789,116),(781,158),(781,194),(804,281),(819,398),(842,398),(292,546),(314,546),(290,662),(311,662),(330,662),(568,730)]:cap(x,y)
# Closed AM5 shipping protector, no invented contact array.
rect('Socket body',526,320,163,209,1,4,black,socketcol,.7)
ringframe('Load frame',X(525),Y(320),155*k,199*k,4,4,6,steel,socketcol)
rect('AM5 cover',526,318,117,130,4,7,black,socketcol,1.9)
for y in (190,446):
 rect('Cooler bracket',524,y,174,30,1,9,black,socketcol,2)
 rect('Bracket ear',525,y,21,37,8,13,black,socketcol,1)
 for x in (448,601):
  cyl('Boss',x,y,14,1,9.5,black,socketcol)
  screw(x,y,10,9.5,socketcol)
for x in (462,586):
 for y in (232,404):screw(x,y,9,6,socketcol)
rect('Load arm',610,336,5,144,4,7,steel,socketcol,.8)
for a,b,d,e in [(610,266,622,247),(622,247,616,232),(610,406,587,423),(587,423,535,423)]:stroke('Lever bend',a,b,d,e,5,7,steel,socketcol)
text('PRO B650M-A WIFI',634,471,1,11,pi/2)
# DIMM and expansion slots
for i,x in enumerate([686,712,738,764]):
 n='DIMM '+str(i+1)
 rect(n,x,319,22,393,1,4,black,dimmcol)
 for sign in (-1,1):
  rect(n+' rail',x+sign*8,319,5,366,3,10,black,dimmcol)
  rect(n+' latch',x,319+sign*195,18,23,3,12,black,dimmcol,.6)
  boxes(n+' contact bank',[((X(x+sign*4),Y(143+j*2.4),6.0),(.23,.23,3.1)) for j in range(148) if abs(143+j*2.4-322)>4],tin,dimmcol)
 rect(n+' key',x,322,12,5,4,10,black,dimmcol)
for j,(x,y,w) in enumerate([(416,578,255),(325,636,72),(416,693,255)]):
 n='PCI_E'+str(j+1)
 rect(n,x,y,w,23,1,5,inner,pciecol)
 for sign in (-1,1):
  rect(n+' rail',x,y+sign*8,w,6,4,10,steel if not j else black,pciecol)
 rect(n+' key',331,y,4,11,4,10,black,pciecol)
 if j!=1:rect(n+' latch',566,y,43,32,2,11,black,pciecol,.65)
 text(n,290,y-16,.95,5)
rect('M2_1 shield',457,518,252,64,1,9,alu,m2col,.6)
for x in (359,375,409,469,484,500,532,545):rect('Shield flute',x,518,4,61,9,9.42,rib,m2col)
for x in (343,570):screw(x,518,7,9,m2col)
rect('M2_2',389,632,26,67,1,5,black,m2col)
rect('M2_2 mouth',396,632,8,61,5,5.2,tin,m2col)
for x in (555,611):
 cyl('M2 boss',x,632,10,1,4,steel,m2col)
 cyl('M2 thread',x,632,4,4,4.2,inner,m2col)
cyl('Battery holder',254,577,33,1,4,black)
cyl('CR2032',254,577,28,4,6,steel)
text('+',241,574,6.1,10)
text('CR2032',238,587,6.1,7)
# PCH cover, two visible fasteners, diagonal inlay
rect('Chipset base',716,628,169,157,1,7,alu,vrmcol,.6)
for y in (664,677,690,703):rect('Chipset fins',761,y,77,6,7,9,rib,vrmcol)
contour('Chipset cover',[(632,549),(758,549),(802,581),(802,598),(724,706),(678,706),(632,672)],7,12,rib,vrmcol)
for x in (680,699,718,737,758):stroke('Chipset diagonal',x,550,max(633,x-84),550+min(84,x-633)*1.44,2,12.04,ink if x==758 else inner)
stroke('Chipset edge',728,705,801,600,3,12.1,ink)
stroke('Chipset edge',632,658,699,705,3,12.1,ink)
for x,y in [(655,648),(766,604)]:cyl('Chipset anchor',x,y,9,12,12.5,black,vrmcol)
text('PRO',705,681,12.1,18,.967,vrmcol)
text('SERIES',719,691,12.1,18,.967,vrmcol)
def socket(name,x,y,n,vertical=False):
 w,h=(30,n*12) if vertical else (n*12,27)
 rect(name,x,y,w+3,h+3,1,6,black,headercol)
 for i in range(n):
  for j in (-6,6):
   off=(i-(n-1)*.5)*12
   u,v=(x+j,y+off) if vertical else (x+off,y+j)
   rect(name+' well',u,v,10,10,6,6.1,inner,headercol)
   ringframe(name+' divider',X(u),Y(v),12*k,12*k,.35,6,11,black,headercol)
   rect(name+' terminal',u,v,2.4,2.4,6,7,tin,headercol)
socket('CPU_PWR1',306,76,4)
socket('CPU_PWR2',357,76,2)
socket('ATX_PWR1',834,307,12,True)
for x in (755,806):
 rect('SATA vertical',x,734,47,20,1,7,black,headercol)
 rect('SATA slot',x,734,37,10,7,7.2,inner,headercol)
 rect('SATA tongue',x,733,32,2,7.2,7.6,chip,headercol)
for y,h in [(597,46),(657,70)]:
 rect('SATA edge',836,y,37,h,1,13,black,headercol,.5)
 rect('SATA edge relief',823,y,3,h-4,13,13.5,rib,headercol)
rect('USB C header',834,439,19,49,1,6,steel,headercol)
rect('USB C recess',834,439,13,39,6,6.4,inner,headercol)
for x,y,w,h in [(672,77,32,16),(707,77,32,16),(652,121,32,17),(367,732,33,16),(463,732,36,17),(530,733,43,18),(601,733,43,18),(690,733,38,17),(237,733,39,17),(355,451,14,36)]:
 rect('Header',x,y,w,h,1,3,black,headercol)
 for t in range(4):
  for d in (-3.4,3.4):
   u,v=(x+(t-1.5)*7,y+d) if w>h else (x+d,y+(t-1.5)*7)
   rect('Visible pin',u,v,1.7,1.7,3,6.5,tin,headercol)
for x,y,r in [(225,648,8),(247,648,8),(197,696,9),(197,730,9)]:
 cyl('Audio sleeve',x,y,r,1,7,gold)
 cyl('Audio lid',x,y,r-1,7,7.3,steel)
for x,y,w,h in [(239,687,23,24),(480,636,42,43),(531,632,21,22),(268,463,17,16),(388,458,18,27),(669,101,16,16),(698,101,17,16),(738,101,16,16),(793,138,17,17),(793,212,17,16),(818,551,15,18)]:
 rect('Package',x,y,w,h,1,2.5,chip)
 for j in (-1,1):
  boxes('Lead bank',[((X(x+j*(w/2+1.5)),Y(y+d*3),1.3),(1,.45,.45)) for d in range(-int(h/6),int(h/6)+1)],tin,detailcol)
# Only small isolated highlights inside exposed PCB windows, not a texture.
import json
pads=json.loads((out/'surface-points.json').read_text())
boxes('Visible SMD highlights',[((X(x),Y(y),1.01),(w*k,h*k,.37)) for x,y,w,h in pads],tin,detailcol,.055)
for x,y,w,h in [(249,463,22,12),(284,505,12,11),(592,509,15,18),(595,535,12,12),(388,459,16,24),(439,665,15,9),(798,455,10,12),(717,91,12,8),(302,730,16,8)]:
 rect('Surface package',x,y,w,h,.85,1.9,chip)
for x,y in [(226,648),(247,648),(197,696),(197,730)]:cyl('Audio metal band',x,y,6,7.3,7.35,tin)
for y in (190,446):
 for x in (448,601):
  cyl('Bracket screw seat',x,y,9.5,9.46,9.6,inner,socketcol)
  screw(x,y,7.7,9.6,socketcol)
for y in (576,693):
 for i in range(76):
  x=293+i*3.21
  if abs(x-331)>4:rect('PCI spring',x,y,1.2,4,5,6.1,tin,pciecol,.04)
for a,b,c,d in [(171,441,213,441),(213,441,228,457),(228,480,228,496),(228,496,216,510),(216,510,216,540),(216,540,203,555),(203,555,203,627),(203,627,215,639),(563,182,587,158),(587,158,671,158),(557,462,580,485),(580,485,630,485)]:stroke('Visible gold line',a,b,c,d,1,.87,gold,pcbcol)
for body,x,y in [('M2_2',364,603),('JFP1',676,748),('JFP2',630,748),('M2_1',337,480),('JAUD1',241,748),('JUSB',579,748),('SYS_FAN1',637,137)]:text(body,x,y,.91,5)
exec(src[src.index('def aim'):src.index("light('Rear softbox'")])
exec(src[src.index('camdata='):src.index("bpy.ops.wm.save_as_mainfile")])
scene.render.threads=8;scene.render.resolution_x=1350;scene.render.resolution_y=1350
scene.cycles.samples=10
scene.view_settings.exposure=-2.05
def shot(n,pos,scale,target=(0,0,0)):
 cam.location=pos;camdata.ortho_scale=scale;aim(cam,target)
 scene.render.filepath=str(out/(n+'.png'))
 if n=='front':bpy.ops.wm.save_as_mainfile(filepath=str(out/'gallery.blend'))
 bpy.ops.render.render(write_still=True)
shot('front',(0,0,.6),.275)
shot('angle',(-.135,-.15,.55),.316)
shot('chipset',(.16,-.12,.27),.118,(.068,-.073,0))
