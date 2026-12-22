"""Original, approximate SAPPHIRE PULSE RX 6600 teaching model. Blender -b -t 2."""
from pathlib import Path
from math import sin, cos, pi
import bpy, bmesh
from mathutils import Vector, Matrix

out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
parts=bpy.data.collections.new('Editable graphics card')
scene.collection.children.link(parts)

def mat(name,c,m,r):
    a=bpy.data.materials.new(name); a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    return a
shell=mat('Graphite molded shroud',(.006,.007,.009),.08,.54)
trim=mat('Satin graphite bevel',(.019,.021,.024),.18,.46)
fan=mat('Fan polymer',(.012,.015,.018),.03,.43)
hub=mat('Motor hub',(.025,.029,.033),.18,.38)
al=mat('Satin aluminum fins',(.30,.32,.34),.83,.35)
back=mat('Black coated backplate',(.023,.026,.030),.62,.40)
pcb=mat('Black solder mask',(.009,.012,.014),.10,.52)
gold=mat('PCIe gold plating',(.66,.43,.16),.84,.29)
steel=mat('Bracket steel',(.39,.41,.43),.85,.32)
dark=mat('Recess black',(.006,.008,.010),.02,.58)
chip=mat('Molded semiconductor',(.021,.024,.026),.03,.52)
cer=mat('Ceramic components',(.24,.19,.13),.08,.49)
cu=mat('Copper heat spreader',(.48,.22,.08),.83,.32)
ink=mat('Light gray print',(.55,.58,.60),.10,.47)

def mesh(name,vs,fs,material,smooth=False,bevel=0):
    data=bpy.data.meshes.new(name); data.from_pydata(vs,[],fs); data.materials.append(material)
    bm=bmesh.new(); bm.from_mesh(data)
    bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces)); bm.to_mesh(data); bm.free()
    data.update()
    for p in data.polygons: p.use_smooth=smooth
    ob=bpy.data.objects.new(name,data); parts.objects.link(ob)
    if bevel:
        mod=ob.modifiers.new('Edge radius','BEVEL'); mod.width=bevel; mod.segments=2
        ob.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return ob
F=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
def boxes(name,items,material,bevel=0):
    vs=[]; fs=[]
    for (x,y,z),(w,d,h) in items:
        a,b,c=w/2,d/2,h/2; k=len(vs)
        vs += [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
               (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
        fs += [tuple(k+i for i in f) for f in F]
    return mesh(name,vs,fs,material,bevel=bevel)
def panel(name,outline,y0,y1,material,bevel=0):
    n=len(outline)
    vs=[(x,y,z) for y in (y0,y1) for x,z in outline]
    fs=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    fs += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,vs,fs,material,bevel=bevel)
def ring(name,cx,y,cz,outer,inner,depth,material,n=48):
    vs=[(cx+r*cos(2*pi*i/n),yy,cz+r*sin(2*pi*i/n))
        for yy,r in ((y-depth/2,inner),(y-depth/2,outer),(y+depth/2,outer),(y+depth/2,inner))
        for i in range(n)]
    fs=[(j*n+i,j*n+(i+1)%n,((j+1)%4)*n+(i+1)%n,((j+1)%4)*n+i)
        for j in range(4) for i in range(n)]
    return mesh(name,vs,fs,material)
def disk(name,cx,y,cz,r,depth,material,n=32):
    vs=[(cx+r*cos(2*pi*i/n),yy,cz+r*sin(2*pi*i/n))
        for yy in (y-depth/2,y+depth/2) for i in range(n)]
    fs=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
    fs += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,vs,fs,material,bevel=.00025)

# The bracket end is -X, the PCIe edge is -Z and the fan face is -Y.
panel('Black PCB laminate',[(-.096,-.054),(-.080,-.056),(.080,-.054),(.079,-.043),
      (.079,.052),(.072,.057),(-.096,.057)],.0072,.0088,pcb,.00035)
panel('PCIe keyed substrate',[(-.0545,-.052),(-.0545,-.0605),(-.0435,-.0605),
      (-.0435,-.056),(-.0407,-.056),(-.0407,-.0605),(.0345,-.0605),(.0345,-.052)],
      .0072,.0088,pcb,.0001)
goldpads=[]
for side in (-1,1):
    for i in range(80):
        x=-.052+i*.00105
        if -.0437<x<-.0405: continue
        goldpads.append(((x,.008+side*.00084,-.0580),(.00064,.00008,.0045)))
boxes('Two sided PCIe contacts',goldpads,gold)
boxes('GPU package',[((-.018,.0045,.001),(.024,.004,.024))],chip,.00035)
boxes('GDDR packages',[((x,.0049,z),(.012,.0035,.012))
     for x,z in [(-.040,-.014),(-.040,.012),(.005,-.014),(.005,.012)]],chip,.0003)
boxes('PCB passives',[((x,.0064,z),(.0013,.0011,.0007))
     for x in [i*.0035-.084 for i in range(45)]
     for z in (-.045,-.041,.043,.047)],cer)
boxes('GPU cold plate',[((-.018,-.0015,.001),(.035,.007,.035))],cu,.0007)

red=mat('PULSE red accent',(.52,.012,.018),.12,.40)
# Dual axial fans in a continuous, squared PULSE-style molded housing.
for cx,xmin,xmax in [(-.053,-.0995,-.0115),(.0295,-.0115,.0815)]:
    n=80; vs=[]; fs=[]
    for layer in range(6):
        for i in range(n):
            a=2*pi*i/n; dx,dz=cos(a),sin(a)
            extent=min((xmax-cx)/dx if dx>1e-8 else (xmin-cx)/dx if dx< -1e-8 else 1e6,
                       .057/dz if dz>1e-8 else -.055/dz if dz< -1e-8 else 1e6)
            radius=[.0368,.0382,.0400,extent-.0007,extent,extent][layer]
            yy=[-.0185,-.0245,-.0230,-.0230,-.0200,-.0055][layer]
            vs.append((cx+radius*dx,yy,radius*dz))
    for j in range(5):
        fs += [(j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i) for i in range(n)]
    mesh('PULSE molded fan surround',vs,fs,shell)
    ring('Recessed inlet lip',cx,-.0240,0,.0384,.0373,.0008,trim)
    disk('Axial motor',cx,-.0186,0,.0105,.009,fan)
    disk('Fan hub cap',cx,-.024,0,.0092,.0018,hub)
    ring('Red hub ring',cx,-.0250,0,.0085,.0080,.0003,red,48)
    vs=[]; fs=[]
    for blade in range(9):
        start=len(vs); radial=12; chord=7; layer=radial*chord
        for side in (-1,1):
            for i in range(radial):
                t=i/(radial-1)
                for j in range(chord):
                    u=j/(chord-1)
                    r=(.009+(.0363-.009)*t)*(1-.028*t**5*abs(2*u-1)**2)
                    a=2*pi*blade/9+.82*t**1.35+(u-.5)*(.59-.12*t)
                    y=-.0204+(u-.5)*(.0042-.0015*t)-.0011*sin(pi*u)+side*.00024
                    vs.append((cx+r*cos(a),y,r*sin(a)))
        for i in range(radial-1):
            for j in range(chord-1):
                k=start+i*chord+j
                fs += [(k,k+1,k+1+chord,k+chord),(k+layer+chord,k+layer+chord+1,k+layer+1,k+layer)]
        edge=list(range(chord))+[i*chord+chord-1 for i in range(1,radial)]
        edge += [(radial-1)*chord+j for j in range(chord-2,-1,-1)]
        edge += [i*chord for i in range(radial-2,0,-1)]
        fs += [(start+a,start+b,start+b+layer,start+a+layer) for a,b in zip(edge,edge[1:]+edge[:1])]
    mesh('Curved axial impeller blades',vs,fs,fan,True)

def stripe(name,points,y,width,material):
    vs=[]; fs=[]
    for (x1,z1),(x2,z2) in zip(points,points[1:]):
        dx=x2-x1; dz=z2-z1; d=(dx*dx+dz*dz)**.5
        ox=-dz/d*width/2; oz=dx/d*width/2; k=len(vs)
        vs += [(x1+ox,y,z1+oz),(x1-ox,y,z1-oz),(x2-ox,y,z2-oz),(x2+ox,y,z2+oz)]
        fs.append((k,k+1,k+2,k+3))
    mesh(name,vs,fs,material)
for sign in (-1,1):
    stripe('Fine red shroud accent',[(-.098,sign*.050),(-.080,sign*.050),(-.074,sign*.054),
           (-.020,sign*.054),(-.014,sign*.050),(-.007,sign*.050),(.000,sign*.054),
           (.065,sign*.054),(.079,sign*.050)],-.02312,.00085,red)
# Aluminum fins and heat pipes behind the fans.
vs=[]; fs=[]
for i in range(72):
    x=-.093+i*.0024; k=len(vs)
    outline=[(-.015,-.046),(-.011,-.046),(-.011,-.043),(.0055,-.043),
             (.0055,.048),(-.011,.048),(-.011,.051),(-.015,.051)]
    n=len(outline)
    vs.extend((xx,y,z) for xx in (x-.00016,x+.00016) for y,z in outline)
    fs += [tuple(k+j for j in reversed(range(n))),tuple(k+n+j for j in range(n))]
    fs += [(k+j,k+(j+1)%n,k+(j+1)%n+n,k+j+n) for j in range(n)]
mesh('Dense aluminum fin stack',vs,fs,al)
for z in (-.026,.026):
    vs=[]; fs=[]; n=10
    for i in range(25):
        t=i/24; x=-.086+.155*t
        yy=-.0005-.002*sin(pi*t); zz=z*(.65+.35*sin(pi*t))
        for j in range(n):
            a=2*pi*j/n
            vs.append((x,yy+.0021*cos(a),zz+.0021*sin(a)))
    for i in range(24):
        fs += [(i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j) for j in range(n)]
    mesh('Nickel coated heatpipe',vs,fs,al,True)
plate=panel('Vented metal backplate',[(-.098,-.052),(.067,-.052),(.080,-.043),(.080,.052),
       (.072,.057),(-.098,.057)],.0105,.0125,back)
cutters=bpy.data.collections.new('Backplate cutters'); scene.collection.children.link(cutters)
for x,z,w,h in [(-.018,.001,.021,.021),(.060,-.031,.022,.009),(.060,-.015,.022,.009),
                (.060,.001,.022,.009),(.060,.017,.022,.009),(.060,.033,.022,.009),
                (.066,.052,.023,.018),
                (-.065,-.045,.018,.004),(-.038,-.045,.018,.004),(-.011,-.045,.018,.004),
                (.016,-.045,.018,.004),(.043,-.045,.018,.004)]:
    cut=panel('Backplate opening',[(x-w/2,z-h/2),(x+w/2-h*.35,z-h/2),
              (x+w/2,z+h/2),(x-w/2+h*.35,z+h/2)],.007,.016,dark)
    parts.objects.unlink(cut); cutters.objects.link(cut); cut.hide_render=True
    mod=plate.modifiers.new('Open ventilation','BOOLEAN'); mod.operation='DIFFERENCE'; mod.object=cut
cutters.hide_render=True
b=plate.modifiers.new('Plate edge chamfer','BEVEL'); b.width=.00030; b.segments=2
plate.modifiers.new('Plate normals','WEIGHTED_NORMAL')
stripe('Backplate pulse trace',[(-.096,.002),(-.071,.002),(-.061,.018),(-.049,-.019),
       (-.039,.029),(-.031,.002),(-.030,.002)],.01262,.0015,red)
stripe('Backplate pulse continuation',[(-.006,.002),(.039,.002)],.01262,.0015,red)
boxes('Backplate screws',[((x,.0130,z),(.003,.001,.003))
     for x in (-.088,.035) for z in (-.041,.044)],steel,.00055)
boxes('Screw slots',[((x,.01355,z),(.002,.00015,.0004))
     for x in (-.088,.035) for z in (-.041,.044)],dark)
# PCIe 8-pin socket opens along the card's upper edge (+Z).
boxes('PCIe 8 pin housing base',[((.066,.014,.047),(.020,.011,.002))],fan,.00035)
boxes('Power header walls',[((.066,.009,.053),(.020,.001,.011)),
      ((.066,.019,.053),(.020,.001,.011)),
      ((.0565,.014,.053),(.001,.011,.011)),((.0755,.014,.053),(.001,.011,.011)),
      *[((.066+(i-1)*.0042,.014,.053),(.00055,.010,.011)) for i in range(3)]],fan)
boxes('Power terminal pins',[((.066+(c-1.5)*.0042,.014+(r-.5)*.0042,.053),
      (.0007,.0007,.008)) for c in range(4) for r in range(2)],steel)
boxes('Power latch',[((.066,.020,.053),(.009,.0013,.008))],fan,.0002)

# Folded bracket with distinct 3 DP + 1 HDMI openings.
bracket=[((-.1115,-.023,0),(.0015,.003,.120)),
         ((-.1115,.014,0),(.0015,.003,.120)),
         ((-.103,.011,0),(.017,.003,.100))]
for z in (-.058,-.030,-.002,.026,.058):
    bracket.append(((-.1115,-.004,z),(.0015,.037,.003)))
bracket.append(((-.107,.014,.059),(.010,.004,.002)))
boxes('Folded I/O bracket',bracket,steel,.0002)
# Open metal port shells. DP has one keyed corner; HDMI has two tapered corners.
for z in (-.044,-.016,.012,.041):
    hdmi=z==.041
    def port_loop(half_y,half_z):
        if hdmi:
            return [(-half_y,-half_z*.72),(-half_y,half_z*.72),(0,half_z),
                    (half_y,half_z),(half_y,-half_z),(0,-half_z)]
        return [(-half_y,-half_z),(-half_y,half_z),(half_y,half_z),
                (half_y,-half_z*.68),(half_y*.30,-half_z)]
    outer=port_loop(.0047,.0100); inner=port_loop(.0033,.0083)
    n=len(outer); vs=[]; fs=[]
    for x,loop in ((-.1123,outer),(-.1035,outer),(-.1035,inner),(-.1123,inner)):
        vs.extend((x,-.004+y,z+zz) for y,zz in loop)
    for j in range(4):
        fs += [(j*n+i,j*n+(i+1)%n,((j+1)%4)*n+(i+1)%n,((j+1)%4)*n+i) for i in range(n)]
    mesh('HDMI shell' if hdmi else 'DisplayPort shell',vs,fs,steel)
boxes('Port inner insulators',[((-.104,-.004,z),(.001,.0065,.016))
      for z in (-.044,-.016,.012,.041)],dark)
boxes('Video port tongues',[((-.108,-.0045,z),(.005,.0014,.010 if z==.041 else .012))
      for z in (-.044,-.016,.012,.041)],trim,.00015)
# Perforated bracket strips, with open airflow cells above and below the ports.
grille=[]
for lo,hi in ((-.0245,-.0090),(.0010,.0155)):
    for j in range(6):
        y=lo+(hi-lo)*j/5
        grille.append(((-.1116,y,0),(.0012,.00065,.119)))
    for j in range(37):
        z=-.059+j*.00328
        grille.append(((-.1116,(lo+hi)/2,z),(.0012,hi-lo,.00065)))
boxes('Perforated bracket grille',grille,steel)
boxes('Bracket mounting screws',[((x,-.021,z),(.002,.002,.002))
      for x in (-.094,.084) for z in (-.044,.050)],steel,.0004)
for x in (-.094,.082):
    for z in (-.042,.048):
        disk('Shroud screw seat',x,-.022,z,.0022,.0012,dark,20)
        disk('Shroud fixing screw',x,-.0227,z,.0015,.0006,steel,20)
boxes('Screw head slots',[((x,-.02305,z),(.0018,.00012,.00035))
      for x in (-.094,.082) for z in (-.042,.048)],dark)
boxes('Upper molded edge rail',[((-.023,0,.0538),(.144,.022,.0025)),
      ((.082,0,.0538),(.008,.022,.0025))],shell,.00045)

def label(body,loc,size,rotation):
    data=bpy.data.curves.new('Printed marking','FONT'); data.body=body
    data.size=size; data.align_x='CENTER'; data.materials.append(ink)
    ob=bpy.data.objects.new('Print '+body,data); parts.objects.link(ob)
    ob.location=loc; ob.rotation_euler=rotation
back_rotation=(Matrix.Rotation(-pi/2,4,'X') @ Matrix.Rotation(pi,4,'Z')).to_euler()
label('RADEON RX 6600',(-.006,.0127,.034),.0055,back_rotation)
label('PULSE',(-.052,-.0251,-.001),.0045,(pi/2,0,0))
label('PULSE',(.035,-.0251,-.001),.0045,(pi/2,0,0))
label('RADEON RX 6600',(-.008,-.003,.0551),.005,(0,0,0))

def aim(ob,p):
    ob.rotation_euler=(Vector(p)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.size=size; data.color=color
    ob=bpy.data.objects.new(name,data); scene.collection.objects.link(ob); ob.location=pos; aim(ob,(0,0,0))
light('Key',(.01,-.30,.19),12,.20,(.94,.97,1))
light('Rim',(-.18,-.03,.12),8,.14,(1,.88,.75))
light('Fill',(.19,.12,.04),6,.18,(.84,.91,1))
data=bpy.data.cameras.new('Product camera'); data.type='ORTHO'
cam=bpy.data.objects.new('Product camera',data); scene.collection.objects.link(cam); scene.camera=cam
cam.location=(.20,-.39,.17); data.ortho_scale=.25; aim(cam,(0,-.008,0))
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=24
scene.render.resolution_x=900; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.3
bpy.ops.wm.save_as_mainfile(filepath=str(out/'sapphire-rx6600.blend'))

# Same local basis as V4.2 GPU; batch static geometry by material for runtime.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for ob in list(parts.objects):
    ev=ob.evaluated_get(deps); data=ev.to_mesh()
    if not data: continue
    transform=basis @ ev.matrix_world; remaps={}
    for p in data.polygons:
        name=data.materials[p.material_index].name
        vs,fs,sm=batches.setdefault(name,([],[],[])); remap=remaps.setdefault(name,{})
        face=[]
        for i in p.vertices:
            if i not in remap:
                remap[i]=len(vs); vs.append(tuple(transform @ data.vertices[i].co))
            face.append(remap[i])
        fs.append(face); sm.append(p.use_smooth)
    ev.to_mesh_clear()
export=bpy.data.collections.new('Runtime export'); scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for name,(vs,fs,sm) in batches.items():
    data=bpy.data.meshes.new(name); data.from_pydata(vs,[],fs); data.materials.append(bpy.data.materials[name])
    for p,s in zip(data.polygons,sm): p.use_smooth=s
    data.update()
    ob=bpy.data.objects.new(name,data); export.objects.link(ob); ob.select_set(True); objects.append(ob)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'sapphire-rx6600.glb'),export_format='GLB',use_selection=True,export_yup=True)
export.hide_render=True
for name,pos,scale in [('fan',(.20,-.39,.17),.25),('back',(.13,.34,.13),.25),
                       ('io',(-.35,-.12,.09),.20)]:
    cam.location=pos; cam.data.ortho_scale=scale; aim(cam,(0,0,0))
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
