from pathlib import Path
root=Path(__file__).resolve().parent
lib=(root.parent/'atx-studio-v2'/'studio.py').read_text(encoding='utf-8-sig')
exec(lib[:lib.index('# Tower heat')].replace('PCW_Studio_Kit','V3_PowerStages'))
exec(lib[lib.index('def lamp'):lib.index('lamp((.35')])
bpy.context.preferences.filepaths.save_version=0
def group(n):
 global q
 q=bpy.data.collections.new(n);s.collection.children.link(q)
def grain(m,scale,bump,dist):
 n=m.node_tree.nodes;l=m.node_tree.links
 a=n.new('ShaderNodeTexNoise');a.inputs['Scale'].default_value=scale;a.inputs['Detail'].default_value=3
 l.new(n.new('ShaderNodeTexCoord').outputs['Object'],a.inputs['Vector'])
 b=n.new('ShaderNodeBump');b.inputs['Strength'].default_value=bump;b.inputs['Distance'].default_value=dist
 l.new(a.outputs['Fac'],b.inputs['Height']);l.new(b.outputs[0],next(k for k in n if k.type=='BSDF_PRINCIPLED').inputs['Normal'])
tin=mat('Nickel tin',(.49,.51,.54),.91,.31)
silk=mat('Ivory ink',(.68,.69,.64),.03,.54)
gold=mat('ENIG',(.84,.47,.11),.89,.26)
tan=mat('MLCC',(.31,.145,.057),.12,.47)
mask=mat('Carbon teal solder resist',(.009,.035,.031),.28,.39)
trace=mat('Buried conductor',(.024,.062,.055),.35,.33)
for m in [mask,ink,tin,rubber,alloy]:grain(m,225,.32,.0012)
c=next(c for c in bpy.data.collections if c.name.startswith('IMPROVED'))
parts={o.get('runtimePartId'):o for o in c.objects if o.get('runtimePartId')}
for o in parts['motherboard'].children_recursive:
 if o.name.startswith('Satin black solder'):o.material_slots[0].link='OBJECT';o.material_slots[0].material=mask
 if o.name.startswith('Anodized graphite'):o.material_slots[0].link='OBJECT';o.material_slots[0].material=ink
X=lambda u:u*.002-1.3
Z=lambda v:2.55-v*.002
def pad(n,u,v,w,h,y,d,m,b=.0006):return box(n,X(u),y-d/2,Z(v),w*.002,d,h*.002,m,b)
def txt(t,u,v,y,h,m=silk):label(t,X(u),y,Z(v),h*.002,m)
def disc(n,u,v,r,y,d,m,N=48):
 vs=[(X(u)+.002*r*cos(i*2*pi/N),a,Z(v)+.002*r*sin(i*2*pi/N)) for a in (y,y-d) for i in range(N)]
 return mesh(n,vs,[tuple(reversed(range(N))),tuple(range(N,2*N))]+[(i,(i+1)%N,(i+1)%N+N,i+N) for i in range(N)],m,min(.0007,d*.22))
def cap(u,v,y):
 disc('Cap sleeve',u,v,7.65,y,.036,ink);disc('Rolled rim',u,v,7.4,y-.035,.0025,tin)
 disc('Aluminium lid',u,v,6.7,y-.0375,.001,alloy)
 pad('Polarity stripe',u,v-4.5,8,1.6,y-.0385,.0004,bronze,0)
 txt('560',u,v-.6,y-.039,3.6,silk);txt('6.3V',u,v+2.7,y-.039,2.6,silk)
for i in range(12):
 v=143.5+i*28.6
 cap(232,v,.453)
 pad('Choke',200,v,20,20,.434,.021,ink,.003)
 txt('R22',200,v,.4127,6)
 pad('Inductor index',194,v+6,3,1,.4128,.0004,silk,0)
for j in range(12):
 u=199+j*26
 for i in range(3):pad('VRM machined rib',u+i*6,88,3.8,53,.365,.009,alloy)
for j in range(30):pad('Heatsink channel',126,106+j*11,84,4,.356,.011,ink)
for u,v in [(114,39),(539,39),(768,39),(41,537),(768,537),(41,934),(539,934),(768,934)]:
 disc('Washer',u,v,9,.455,.002,alloy);disc('Screw',u,v,6.7,.453,.005,tin)
 for a,b in [(8,1.9),(1.9,8)]:pad('Drive recess',u,v,a,b,.448,.0005,rubber,0)
group('V3_SurfaceMount')
def smd(u,v,k):
 pad('Ceramic' if k else 'Resistor',u,v,6,3,.454,.003,tan if k else rubber)
 for x in (u-3,u+3):pad('Solder joint',x,v,1.8,3.4,.455,.0045,tin)
for u,v,cols,rows in [(258,134,6,6),(256,218,4,10),(255,387,5,6),(530,246,4,12),(525,401,4,5),(714,117,4,9),(707,446,5,7),(60,559,6,7),(334,670,4,7),(461,651,6,4),(488,765,5,7),(603,842,8,7),(60,751,4,4),(285,184,3,3),(130,860,5,4)]:
 for i in range(cols):
  for j in range(rows):
   if (u+i*7+j*13+i*j)%11 not in (0,3,6):smd(u+i*11,v+j*6,(i+j)%3)
for u,v in [(272,321),(552,187),(509,706),(162,681),(402,745),(515,880),(724,215)]:
 pad('QFN',u,v,24,24,.455,.009,rubber,.001)
 txt('PCW',u,v-3,.4458,5,alloy);txt('D712',u,v+3,.4458,4,alloy)
 disc('Pin index',u-8,v-8,1,.446,.0004,tin,12)
 for j in range(-3,4):
  for a in (-13,13):
   pad('Lead',u+j*3,v+a,1.45,4,.454,.004,tin,0);pad('Lead',u+a,v+j*3,4,1.45,.454,.004,tin,0)
for u,v in [(336,524),(392,524),(275,531)]:
 txt('PC WORLD',u,v-3,.4235,4.4,alloy);txt('NV  /  04',u,v+3,.4235,3.6,alloy)
txt('PC WORLD',417,293,.3905,12,ink);txt('AM5    /    DESKTOP',417,311,.3905,5,ink)
txt('CR2032',279,734,.4278,8,ink);txt('+',280,750,.4278,12,ink)
txt('B650   /   STUDIO',632,819,.452,8)
for u,v,t in [(744,422,'ATX_PWR'),(537,88,'CPU_FAN'),(640,523,'DDR5   A1   A2   B1   B2'),(341,566,'M.2   /   PCIe'),(620,598,'PC WORLD    //    REV 03')]:txt(t,u,v,.451,6)
for u,v in [(62,632),(62,657),(62,682),(62,707),(62,732),(62,827),(84,872)]:cap(u,v,.455)
group('V3_SignalRouting')
for u,v,w,h,count in [(299,210,22,144,7),(459,642,92,40,12),(317,808,153,17,6),(460,729,85,27,9),(132,627,140,42,11),(532,107,36,44,6),(315,464,158,15,5),(533,546,156,27,10),(258,345,52,19,6),(246,918,191,23,8),(560,902,122,24,9)]:
 for i in range(count):
  x=u+i*2.2;z=v+i*2.1
  d=bpy.data.curves.new('Etch','CURVE');d.dimensions='3D';d.bevel_depth=.00076;d.bevel_resolution=1
  a=d.splines.new('POLY');a.points.add(3)
  k=min(w,h)*.44
  for b,(xx,zz) in zip(a.points,[(x,z),(x+w-k,z),(x+w,z+k),(x+w,z+h)]):b.co=(X(xx),.4546,Z(zz),1)
  o=bpy.data.objects.new('Trace',d);q.objects.link(o);d.materials.append(trace)
  disc('Via',x+w,z+h,.91,.4548,.0006,gold,10)
group('V3_Studio')
for o in bpy.data.objects:
 if o.type=='LIGHT':o.hide_render=True
lamp((-2,-1.1,3.5),(-.4,.41,1.8),89,(.71,.86,1),2.5)
lamp((1.2,-.21,1.65),(-.4,.4,1.9),42,(1,.79,.55),1.7)
lamp((-.2,-1,.5),(-.5,.45,1.9),28,(.64,.78,1),1.1)
s.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.16
s.view_settings.look='AgX - Medium High Contrast'
def visible(names):
 for n,o in parts.items():
  for t in o.children_recursive:t.hide_render=t.hide_viewport=n not in names
 for o in bpy.data.collections['PCW_Studio_Kit'].objects:o.hide_render=o.hide_viewport=True
def snap(name,pos,aim,width,w,h,samples):
 s.camera.location=pos;s.camera.rotation_euler=(Vector(aim)-Vector(pos)).to_track_quat('-Z','Y').to_euler()
 s.camera.data.ortho_scale=width;s.render.resolution_x=w;s.render.resolution_y=h;s.cycles.samples=samples
 s.render.filepath=str(root/(name+'.png'))
 bpy.ops.wm.save_as_mainfile(filepath=str(root/(name+'.blend')))
 bpy.ops.render.render(write_still=True)
visible(['motherboard','storage','cpu'])
lamp((-.55,-1.3,3.95),(-.6,.42,2.05),55,(1,.94,.88),1.45)
snap('board',(1.4,-4,3.55),(-.49,.4,1.57),2.55,1320,1560,16)

snap('vrm',(-1.87,-1.9,3.31),(-.65,.417,1.973),1.202,1500,1050,24)
visible(['case','motherboard','cpu','storage','gpu','memory','cooler','psu','backPanel'])
for o in bpy.data.collections['PCW_Studio_Kit'].objects:
 if o.type!='LIGHT':o.hide_render=o.hide_viewport=False
for k in bpy.data.collections['Improved product photography softboxes'].objects:
 if k.type=='LIGHT':k.hide_render=False;k.data.energy*=.56
group('V3_SleevedPower')
sleeve=mat('Braided charcoal',(.016,.021,.027),.16,.49)
stripe=mat('Braided ochre',(.38,.115,.038),.18,.41)
for m in (sleeve,stripe):grain(m,450,.48,.0015)
def wire(n,coords,m,r=.009):
 d=bpy.data.curves.new(n,'CURVE');d.dimensions='3D';d.bevel_depth=r;d.bevel_resolution=4;d.resolution_u=24
 a=d.splines.new('BEZIER');a.bezier_points.add(len(coords)-1)
 for b,p in zip(a.bezier_points,coords):
  b.co=p;b.handle_left_type='AUTO';b.handle_right_type='AUTO'
 o=bpy.data.objects.new(n,d);q.objects.link(o);d.materials.append(m)
for name,u,v,w,h in [('ATX',758,328,32,165),('EPS',241,42,58,31)]:
 pad(name+' housing',u,v,w,h,.418,.073,rubber,.004)
 pad(name+' collar',u,v,w+2,h+2,.367,.011,ink,.002)
 pad(name+' latch',u-w/2,v,7,15,.405,.051,alloy)
for j in range(2):
 for i in range(12):
  z=Z(328)+(i-5.5)*.0265;x=X(758)+(j-.5)*.027
  disc('ATX grommet',650+x*500,(2.55-z)*500,6,.345,.011,ink,20)
  y=.131+j*.034
  wire('ATX 24',[(x,.344,z),(x,.242,z),(x+.054,y+.023,z),(.416,y,z),(.585,y+.015,z),(.681,.27,z),(.69,.57,z)],stripe if i in (2,9) else sleeve,.0105)
 for i in range(4):
  x=X(241)+(i-1.5)*.0265;z=Z(42)+(j-.5)*.027
  wire('EPS 8',[(x,.346,z),(x,.26,z),(x,.19+j*.031,z+.071),(x,.21+j*.031,2.683),(x,.54,2.708)],stripe if i==2 else sleeve,.01)
  x=-.182+(i-1.5)*.0265;y=-.221+j*.028
  wire('PCIe 8',[(x,y,1.439),(x,y,1.476),(x,-.283,1.507+j*.029),(x,-.44-j*.028,1.436),(x,-.47-j*.027,1.141),(x+.041,-.452-j*.027,.87),(x+.085,-.297-j*.027,.636)],stripe if i==1 else sleeve,.0105)
for x in [.389,.547]:
 box('ATX comb',x,.148,1.894,.022,.062,.333,ink,.004)
 for i in range(12):box('Comb rib',x,.115,1.894+(i-5.5)*.0265,.014,.009,.015,rubber)
for z in (1.187,1.059):box('GPU comb',-.179,-.482,z,.119,.065,.022,ink,.004)
box('GPU plug',-.182,-.207,1.439,.12,.072,.041,rubber,.005)
box('GPU latch',-.182,-.246,1.43,.043,.014,.043,alloy)
lamp((.27,-.58,2.741),(-.32,.32,1.48),23,(.56,.8,1),1.4)
box('PWM 4 position plug',-.297,.399,2.448,.075,.065,.027,rubber,.003)
box('Plug key',-.297,.391,2.465,.046,.04,.009,ink)
for i in range(4):
 x=-.324+i*.018
 wire('CPU fan PWM',[(x,.374,2.448),(x,.293,2.448),(x-.034,.235,2.405),(x-.053,.202,2.304),(-.247,.154,2.258+i*.009)],bpy.data.materials['Braided charcoal'],.0041)
for o in bpy.data.collections['PCW_Studio_Kit'].objects:
 if o.name.startswith('Swept blade'):
  for p in o.data.polygons:p.use_smooth=True
snap('wired',(2.68,-6.25,3.45),(-.214,-.012,1.763),2.87,1600,1180,24)
