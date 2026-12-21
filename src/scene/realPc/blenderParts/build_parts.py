"""Original, dimensioned PC WORLD parts. Blender coordinates are board-local metres.
X/Y are the board plane and Z points out of the board. Export preserves that
coordinate system for the game. Run in a fresh Blender background process.
"""
import bpy
import bmesh
import json
import math
from pathlib import Path
from mathutils import Matrix, Vector

root = Path(__file__).resolve().parents[4]
out = root / 'public/models/real-pc/blender-parts/v4.1'
out.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)

def material(name, rgb, metal, rough):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    p = m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value = (*rgb, 1)
    p.inputs['Metallic'].default_value = metal
    p.inputs['Roughness'].default_value = rough
    return m

pcb = material('Dark green PCB', (.018,.035,.028), .16,.43)
substrate = material('Organic package substrate', (.035,.087,.055), .1,.47)
black = material('Graphite polymer', (.019,.024,.028), .05,.49)
rubber = material('Rubber isolation pads', (.012,.015,.018), .0,.78)
steel = material('Brushed nickel', (.46,.49,.51), .86,.27)
al = material('Satin anodized aluminum', (.12,.15,.17), .78,.32)
fin = material('Dark aluminum fins', (.075,.09,.10), .74,.36)
gold = material('Gold plated contacts', (.65,.40,.13), .86,.25)
copper = material('Copper heat pipe', (.48,.23,.09), .78,.28)
chip = material('Molded IC package', (.025,.029,.031), .08,.55)
ceramic = material('Ceramic capacitors', (.22,.17,.10), .12,.54)
recess = material('Recesses', (.006,.008,.009), .02,.72)

BOX = [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
groups = {}
offset = Vector((0,0,0))
col = None

def group(name, index):
    global col, offset
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    offset = Vector((index * .42, 0, 0))
    groups[name] = (col, offset.copy())

def mesh(name, verts, faces, mat, bevel=0):
    data = bpy.data.meshes.new(name)
    data.from_pydata(verts, [], faces)
    data.materials.append(mat)
    data.update()
    if any(token in name for token in ('swept blade','fan inner shroud','Fan inlet lip','shroud with fan opening','Stamped motherboard tray','Rear stamped wall')):
        bm=bmesh.new()
        bm.from_mesh(data)
        bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
        bm.to_mesh(data)
        bm.free()
        data.update()
    ob = bpy.data.objects.new(name, data)
    col.objects.link(ob)
    ob.location = offset
    if bevel:
        b = ob.modifiers.new('Edge radius', 'BEVEL')
        b.width = bevel
        b.segments = 2
        b.harden_normals = True
        n = ob.modifiers.new('Weighted face normals', 'WEIGHTED_NORMAL')
        n.keep_sharp = True
    return ob

def box_points(c, s):
    x,y,z = c
    a,b,d = (v/2 for v in s)
    return [(x-a,y-b,z-d),(x+a,y-b,z-d),(x+a,y+b,z-d),(x-a,y+b,z-d),
            (x-a,y-b,z+d),(x+a,y-b,z+d),(x+a,y+b,z+d),(x-a,y+b,z+d)]

def box(name, c, s, m, b=0):
    return mesh(name, box_points(c,s), BOX, m, min(b,min(s)*.35))

def boxes(name, items, m):
    v,f = [],[]
    for c,s in items:
        start = len(v)
        v.extend(box_points(c,s))
        f.extend(tuple(start+i for i in face) for face in BOX)
    return mesh(name,v,f,m)

def cylinder(name, c, r, length, axis, mat, count=32):
    q = Vector((0,0,1)).rotation_difference(Vector(axis).normalized())
    v = []
    for z in (-length/2, length/2):
        for i in range(count):
            a = 2*math.pi*i/count
            v.append(tuple(Vector(c) + q @ Vector((r*math.cos(a),r*math.sin(a),z))))
    f = [tuple(reversed(range(count))), tuple(range(count,2*count))]
    f += [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
    ob = mesh(name,v,f,mat)
    for p in ob.data.polygons:
        if p.index >= 2: p.use_smooth = True
    return ob

def polygon_xy(name, pts, bottom, top, mat, bevel=0):
    n = len(pts)
    v = [(x,y,z) for z in (bottom,top) for x,y in pts]
    f = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    f += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    return mesh(name,v,f,mat,bevel)

def pipe(name, points, radius, mat):
    curve = bpy.data.curves.new(name,'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 4 if name.endswith('conductor') else 12
    curve.bevel_depth = radius
    curve.bevel_resolution = 1 if name.endswith('conductor') else 2
    curve.use_fill_caps = True
    s = curve.splines.new('BEZIER')
    s.bezier_points.add(len(points)-1)
    for p,co in zip(s.bezier_points,points):
        p.co = co
        p.handle_left_type = p.handle_right_type = 'AUTO'
    curve.materials.append(mat)
    ob = bpy.data.objects.new(name,curve)
    col.objects.link(ob)
    ob.location = offset

def fan_y(cx, cy, cz, r, name):
    # Swept, pitched blades have thickness and a curved leading edge.
    cylinder(name+' hub', (cx,cy,cz), r*.24, .0045, (0,1,0), black, 32)
    cylinder(name+' hub cap', (cx,cy-.0024,cz), r*.17, .0006, (0,1,0), fin, 24)
    for i in range(7):
        a = i*2*math.pi/7
        profile=((.22,0,0),(.48,.025,-.0012),(.75,.16,-.0022),
                 (.96,.37,-.0014),(.91,.61,.0008),(.70,.49,.0011),
                 (.45,.31,.0008),(.22,.25,.0003))
        verts=[]
        for thickness in (0,.00065):
            for rr,ang,pitch in profile:
                verts.append((cx+r*rr*math.cos(a+ang),cy+pitch+thickness,cz+r*rr*math.sin(a+ang)))
        n=len(profile)
        faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
        faces += [(j,(j+1)%n,(j+1)%n+n,j+n) for j in range(n)]
        mesh(name+' swept blade',verts,faces,black)

def ring_axis(name, center, outer, inner, depth, axis, mat, n=48):
    q=Vector((0,0,1)).rotation_difference(Vector(axis).normalized())
    v=[]
    for z in (-depth/2,depth/2):
        for r in (inner,outer):
            for i in range(n):
                a=i*math.tau/n
                v.append(tuple(Vector(center)+q@Vector((r*math.cos(a),r*math.sin(a),z))))
    f=[]
    for i in range(n):
        j=(i+1)%n
        f.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),
                  (i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
    return mesh(name,v,f,mat)

def fan_plate(name,cx,cy,cz,width,depth,radius,thickness,mat):
    # Rectangular shroud section with a real circular opening.
    n=64; verts=[]
    for y in (cy-thickness/2,cy+thickness/2):
        for outer in (False,True):
            for i in range(n):
                a=i*math.tau/n
                dx,dz=math.cos(a),math.sin(a)
                r=min(width/2/max(abs(dx),1e-8),depth/2/max(abs(dz),1e-8)) if outer else radius
                verts.append((cx+r*dx,y,cz+r*dz))
    faces=[]
    for i in range(n):
        j=(i+1)%n
        faces.extend([(i,j,n+j,n+i),(2*n+i,3*n+i,3*n+j,2*n+j),
                      (i,2*n+i,2*n+j,j),(n+i,n+j,3*n+j,3*n+i)])
    return mesh(name,verts,faces,mat)

group('cpu',0)
box('AM5 organic substrate', (0,0,-.0029), (.040,.040,.0012), substrate,.00045)
box('IHS solder interface', (0,0,-.0018), (.027,.027,.00035), fin,.0003)
# Characteristic AM5 heat spreader cut-outs expose the package around the edges.
outline = [(-.017,-.017),(-.010,-.017),(-.010,-.013),(-.005,-.013),(-.005,-.018),
           (.005,-.018),(.005,-.013),(.010,-.013),(.010,-.017),(.017,-.017),
           (.017,-.008),(.013,-.008),(.013,.008),(.017,.008),(.017,.017),
           (.010,.017),(.010,.013),(.005,.013),(.005,.018),(-.005,.018),
           (-.005,.013),(-.010,.013),(-.010,.017),(-.017,.017),(-.017,.008),
           (-.013,.008),(-.013,-.008),(-.017,-.008)]
polygon_xy('Machined AM5 heat spreader',outline,-.0016,.0015,steel,.00045)
boxes('Package surface capacitors', [((x,y,-.0020),(.0007,.0011,.00045))
      for x in (-.0185,.0185) for y in [i*.0018 for i in range(-8,9)]],ceramic)
# Flat LGA lands are on the CPU underside; spring contacts belong to the socket.
verts, faces = [], []
for i in range(42):
    for j in range(42):
        if 15 <= i <= 26 and 15 <= j <= 26: continue
        x,y = (i-20.5)*.00086,(j-20.5)*.00086
        k=len(verts)
        verts += [(x-.00028,y-.00028,-.00353),(x-.00028,y+.00028,-.00353),
                  (x+.00028,y+.00028,-.00353),(x+.00028,y-.00028,-.00353)]
        faces.append((k,k+1,k+2,k+3))
mesh('Underside LGA lands',verts,faces,gold)

group('memory',1)
for x in (-.0095,.0095):
    box('DDR5 PCB', (x,0,.013), (.0013,.13335,.026), pcb,.00015)
    # Split edge contacts leave the DDR5 key unobstructed.
    for side in (-1,1):
        boxes('DIMM edge fingers', [((x+side*.00068,(i-61)*.0010,.0016),(.00010,.00065,.0032))
              for i in range(123) if abs((i-61)*.001-.006)>.0018],gold)
        box('Heat spreader plate', (x+side*.0017,0,.0155), (.0021,.130,.022),al,.00065)
        boxes('Heat spreader ribs', [((x+side*.0029,y,.016),(.0005,.0012,.017))
              for y in [i*.006 for i in range(-9,10)]],fin)
    box('Spreader crown', (x,0,.027), (.0057,.130,.002),black,.00055)

group('storage',2)
box('M.2 2280 PCB', (0,0,0), (.080,.022,.0008),pcb,.00022)
boxes('M.2 edge fingers', [((-.038,(i-10)*.0009,.00043),(.003,.00055,.00012))
      for i in range(21)],gold)
box('NVMe controller',(-.020,0,.0013),(.010,.012,.0018),chip,.00035)
for x in (.002,.019):
    box('NAND package',(x,0,.0012),(.013,.014,.0016),chip,.0003)
boxes('M.2 passives', [((x,y,.00085),(.001,.00055,.0005))
      for x in (-.030,-.013,-.010,.030) for y in (-.007,-.004,.003,.006)],ceramic)
cylinder('M.2 retention rim',(.0385,0,.0001),.0015,.0009,(0,0,1),gold,20)
cylinder('M.2 retention screw',(.0385,0,.001),.0014,.001,(0,0,1),steel,16)

group('cooler',3)
box('Nickel plated copper base',(0,0,.0024),(.038,.040,.0048),steel,.001)
box('Mounting bridge',(0,0,.007),(.047,.014,.004),al,.0007)
for y in (-.035,.035):
    box('Mounting bar',(0,y,.004),(.012,.008,.003),steel,.0005)
    cylinder('Captive mounting screw',(0,y,.006),.0024,.004,(0,0,1),steel,16)
for i in range(5):
    y=(i-2)*.018
    pipe('Six millimetre heat pipe',[(-.014,y,.004),(-.022,y,.020),(-.020,y,.135),
         (-.014,y,.152),(.012,y,.152),(.020,y,.137),(.020,y,.022),(.014,y,.004)],.003,fin)
for i in range(50):
    box('Aluminum cooling fin', (0,0,.036+i*.00245), (.045,.125,.00045),fin)
box('Top fin cap',(0,0,.158),(.045,.125,.001),al,.0005)
# Fan is on the +X face, blowing through the fin stack along -X.
for y in (-.057,.057):
    box('Fan side frame',(.035,y,.095),(.025,.006,.120),black,.001)
for z in (.038,.152):
    box('Fan top and bottom frame',(.035,0,z),(.025,.114,.006),black,.001)
for y in (-.055,.055):
    for z in (.040,.150):
        box('Fan vibration pad',(.048,y,z),(.003,.008,.008),rubber,.0007)
# Rotate the fan geometry from the Y axis to the X axis.
before = set(col.objects)
fan_y(0,0,0,.052,'Tower fan')
ring_axis('Tower fan inner shroud',(0,0,0),.057,.0525,.015,(0,1,0),black)
for ob in set(col.objects)-before:
    ob.rotation_euler[2] = math.pi/2
    ob.location = offset + Vector((.035,0,.095))
for y in (-.062,.062):
    pipe('Spring fan clip',[(.041,y,.046),(.030,y,.034),(-.018,y,.034),(-.022,y,.046)],.0008,steel)

group('gpu',4)
# Origin is the card centre. The PCIe edge enters the board at local
# (-10 mm, +8.3 mm, -59.1 mm); fans face down (-Y).
box('Graphics PCB',(0,.008,-.002),(.194,.0018,.105),pcb,.0003)
box('PCIe edge substrate',(-.010,.008,-.056),(.089,.0018,.009),pcb,.0002)
for side in (-1,1):
    boxes('PCIe gold fingers', [((-.052+i*.00105,.008+side*.001,-.058),(.00065,.00013,.006))
          for i in range(80) if abs(i-14)>1],gold)
box('GPU backplate',(0,.011,0),(.196,.002,.108),al,.001)
boxes('Backplate recessed ribs', [((x,.0122,0),(.001,.0005,.080))
      for x in [i*.008 for i in range(-10,11)]],fin)
box('GPU silicon',(-.013,.003,0),(.020,.007,.020),chip,.0006)
box('GPU cold plate',(-.013,-.002,0),(.032,.004,.032),copper,.0006)
for i in range(75):
    box('Exposed heatsink fin',(-.092+i*.00245,-.009,0),(.00055,.015,.097),fin)
for z in (-.050,.050):
    box('Shroud edge rail',(0,-.014,z),(.199,.023,.006),black,.0012)
for x in (-.04975,.04975):
    fan_plate('GPU shroud with fan opening',x,-.021,0,.0995,.105,.039,.007,black)
for x in (-.047,.047):
    ring_axis('Fan inlet lip',(x,-.025,0),.040,.0375,.002,(0,1,0),fin)
    fan_y(x,-.021,0,.035,'GPU fan')
# Rear bracket has four open display apertures.
for y in (-.020,.014):
    box('Bracket long flange',(-.111,y,-.001),(.002,.007,.120),steel,.0005)
for z in (-.056,-.023,.005,.031,.055):
    box('Bracket port divider',(-.111,-.003,z),(.002,.029,.007),steel,.0004)
box('Bracket PCB mounting flange',(-.104,.006,0),(.016,.003,.096),steel,.0005)
box('8 pin power housing',(.066,.014,.048),(.020,.012,.012),black,.0007)
boxes('Power terminal cavities', [((.059+i*.0042,.0202,.045+j*.0042),(.0025,.0004,.0025))
      for i in range(4) for j in range(2)],recess)

group('psu',5)
box('ATX PSU folded enclosure',(0,0,0),(.140,.086,.150),al,.0015)
box('PSU lid',(0,.043,0),(.138,.0015,.147),black,.0006)
cylinder('PSU fan recess',(0,-.0433,0),.057,.001,(0,1,0),recess,48)
fan_y(0,-.0444,0,.051,'PSU fan')
for i in range(9):
    x=(i-4)*.010
    half=math.sqrt(max(0,.055**2-x*x))
    box('PSU fan grille bar',(x,-.047,0),(.0013,.0015,half*2),steel,.0003)
box('AC inlet surround',(-.0705,0,-.030),(.002,.029,.041),black,.0007)
box('AC inlet recess',(-.0717,0,-.030),(.001,.020,.028),recess,.0006)
box('Rocker switch',(-.071,0,.012),(.003,.020,.019),black,.0006)
for y in (-.034,.034):
    for z in (-.064,.064):
        cylinder('PSU rear screw',(-.0707,y,z),.002,.001,(1,0,0),steel,12)
box('Modular cable panel',(.0705,0,0),(.002,.065,.123),black,.0008)
for z in (-.048,-.027,-.006,.015,.036):
    box('Modular socket housing',(.072,0,z),(.002,.022,.014),recess,.0004)
    boxes('Modular socket contacts', [((.0732,y,z+dz),(.0003,.002,.002))
          for y in (-.007,-.002,.003,.008) for dz in (-.004,.004)],gold)

def cut_sheet(name, a0, a1, b0, b1, holes, axis, plane, thickness, mat):
    # Rectangular sheet with real openings, partitioned into non-overlapping cells.
    aa=sorted({a0,a1,*[max(a0,min(a1,h[i])) for h in holes for i in (0,1)]})
    bb=sorted({b0,b1,*[max(b0,min(b1,h[i])) for h in holes for i in (2,3)]})
    cells=set()
    for i,(a,b) in enumerate(zip(aa,aa[1:])):
        for j,(c,d) in enumerate(zip(bb,bb[1:])):
            u,v=(a+b)/2,(c+d)/2
            if any(h[0]<u<h[1] and h[2]<v<h[3] for h in holes): continue
            cells.add((i,j))
    verts=[]; faces=[]; indices={}
    def vertex(i,j,side):
        key=(i,j,side)
        if key not in indices:
            p=[aa[i],bb[j]]
            p.insert(axis,plane+side*thickness/2)
            indices[key]=len(verts); verts.append(tuple(p))
        return indices[key]
    for i,j in cells:
        corners=((i,j),(i+1,j),(i+1,j+1),(i,j+1))
        front=[vertex(x,y,1) for x,y in corners]
        back=[vertex(x,y,-1) for x,y in corners]
        faces.extend([tuple(front),tuple(reversed(back))])
        for k,neighbor in enumerate(((i,j-1),(i+1,j),(i,j+1),(i-1,j))):
            if neighbor not in cells:
                q=(k+1)%4
                faces.append((front[k],back[k],back[q],front[q]))
    mesh(name,verts,faces,mat)

group('case',6)
# 422 x 472 x 244 mm mid tower. Rear is -X, glass is +Z.
for y in (-.234,.234):
    for z in (-.120,.120):
        box('Folded longitudinal rail',(0,y,z),(.418,.004,.004),black,.0007)
for x in (-.209,.209):
    for z in (-.120,.120):
        box('Vertical corner post',(x,0,z),(.004,.466,.004),black,.0007)
    for y in (-.234,.234):
        box('Cross frame return',(x,y,0),(.004,.004,.240),black,.0006)
box('Chassis floor',(0,-.235,0),(.415,.002,.237),al,.0005)
# Tray openings route the ATX, EPS and graphics leads behind the board.
cut_sheet('Stamped motherboard tray',-.205,.205,-.138,.230,
          [(.063,.115,-.100,.100),(-.168,-.086,.184,.217),(.048,.122,-.219,-.145)],
          2,-.079,.0013,al)
for x in (-.188,-.080,.030):
    for y in (-.133,.008,.149):
        cylinder('Brass board standoff',(x,y,-.075),.0032,.0065,(0,0,1),gold,12)
        cylinder('Standoff bore',(x,y,-.0716),.0014,.0004,(0,0,1),recess,12)
for y in (-.070,.070):
    box('Rubber routing grommet lip',(.064,y,-.077),(.003,.045,.0025),rubber,.0007)
# Rear wall: PSU, motherboard I/O and seven expansion-slot apertures.
holes=[(-.224,-.145,-.068,.088),(.025,.171,-.074,-.034),(-.141,.024,-.069,.061)]
cut_sheet('Rear stamped wall',-.232,.232,-.118,.118,holes,0,-.209,.0015,al)
for i in range(7):
    if i in (4,5): continue  # Two slots occupied by the graphics bracket.
    y=-.134+i*.023
    box('Expansion slot cover',(-.2095,y,-.004),(.0015,.020,.128),fin,.0004)
    boxes('Slot cover perforations',[((-.2104,y+(j-2)*.003,-.050+k*.009),(.0002,.0014,.006))
          for j in range(5) for k in range(11)],recess)
# The shroud sits above the PSU, clear of the motherboard tray.
box('PSU shroud top',(0,-.138,.023),(.408,.0018,.184),black,.0006)
box('PSU shroud side return',(0,-.151,.113),(.408,.027,.0018),black,.0006)
boxes('Shroud vent slots',[((-.020+i*.008,-.137,.030),(.003,.0002,.080))
      for i in range(24)],recess)
# Open mesh front and top, with individual bars rather than a flat texture.
boxes('Front mesh vertical bars',[((.211,0,-.112+i*.004),(.0015,.452,.0008))
      for i in range(57)],fin)
boxes('Front mesh horizontal bars',[((.2112,-.224+i*.004,0),(.0015,.0008,.228))
      for i in range(113)],fin)
boxes('Top vent slats',[((-.199+i*.006,.235,0),(.0017,.0017,.228))
      for i in range(67)],fin)
for z in (-.113,.113):
    box('Top mesh edge',(0,.235,z),(.410,.002,.004),black,.0005)
for y in (-.125,0,.125):
    # Front intake fan frame, motor and swept blades face +X.
    ring_axis('Front fan frame',(.187,y,0),.059,.050,.018,(1,0,0),black)
    cylinder('Front fan motor',(.188,y,0),.013,.014,(1,0,0),black,24)
    for i in range(7):
        a=i*math.tau/7
        pts=[]
        for r,t in ((.014,0),(.030,.06),(.049,.38),(.048,.68),(.029,.40),(.014,.25)):
            pts.append((.188,y+r*math.cos(a+t),r*math.sin(a+t)))
        mesh('Front fan blade',pts,[tuple(range(6))],black)
for x in (-.175,.175):
    for z in (-.092,.092):
        box('Rubber foot',(x,-.239,z),(.038,.008,.030),rubber,.002)

group('sidePanel',7)
# Local origin is the centre of the glass panel; installed at +Z.
glass=material('Smoked tempered glass',(.25,.32,.34),.02,.18)
bs=glass.node_tree.nodes.get('Principled BSDF')
bs.inputs['Alpha'].default_value=.16
glass.surface_render_method='DITHERED'
box('Tempered glass pane',(0,0,0),(.414,.464,.002),glass,.0006)
for x in (-.205,.205):
    box('Glass edge frit',(x,0,.0002),(.006,.462,.0024),black,.0004)
for y in (-.230,.230):
    box('Glass edge frit',(0,y,.0002),(.410,.006,.0024),black,.0004)
for x in (-.196,.196):
    for y in (-.220,.220):
        cylinder('Panel thumbscrew',(x,y,.0024),.004,.003,(0,0,1),steel,20)
        box('Thumbscrew slot',(x,y,.004),(.0045,.0007,.0002),recess)

group('backPanel',8)
box('Pressed steel rear side panel',(0,0,0),(.414,.464,.0014),al,.0008)
for x in (-.204,.204):
    box('Panel return flange',(x,0,.002),(.004,.460,.004),fin,.0005)
for y in (-.227,.227):
    box('Panel return flange',(0,y,.002),(.410,.004,.004),fin,.0005)
box('Rear panel pull tab',(-.185,0,-.002),(.024,.050,.004),black,.0006)

group('powerCabling',9)
# Coordinates are global board/case metres. All connectors terminate at their
# mating faces; the three looms pass through the tray openings.
box('ATX 24 pin plug',(.03426,.06287,-.0585),(.011,.052,.013),black,.0009)
box('ATX locking latch',(.0405,.06287,-.057),(.002,.021,.006),fin,.0004)
box('EPS 8 pin plug',(-.12874,.15287,-.0585),(.019,.011,.013),black,.0008)
box('EPS locking latch',(-.12874,.159,-.057),(.009,.002,.006),fin,.0004)
box('GPU 8 pin plug',(-.03164,-.0035,.0406),(.020,.013,.012),black,.0008)
box('GPU plug latch',(-.03164,.0035,.0406),(.009,.002,.006),fin,.0004)
box('PSU modular plug',(-.063,-.184,.010),(.012,.024,.105),black,.0008)
# Thin individual insulated conductors. Offset in the plane perpendicular to
# each route so the bundle remains legible in the cable compartment.
def loom(name, points, count, spacing=.0024):
    for i in range(count):
        off=(i-(count-1)/2)*spacing
        coords=[(x,y+off,z) for x,y,z in points]
        pipe(name+' conductor',coords,.0010,black)
loom('ATX',[(.03426,.06287,-.051),(.052,.06287,-.049),(.082,.060,-.060),
            (.090,.052,-.097),(.088,-.090,-.101),(.088,-.157,-.100),(.015,-.173,-.100),
            (-.056,-.184,.010)],24,.0018)
loom('EPS',[(-.12874,.15287,-.051),(-.12874,.175,-.050),(-.12874,.199,-.069),
            (-.12874,.200,-.101),(-.150,-.112,-.101),(-.150,-.160,-.101),(-.060,-.183,.010)],8)
loom('GPU',[(-.03164,.003,.0406),(.020,.012,.043),(.082,-.025,.025),
            (.090,-.068,-.096),(.088,-.120,-.102),(.006,-.180,-.100),
            (-.057,-.184,.010)],8)
for y in (-.100,-.025,.050):
    box('Cable tie strap',(.088,y,-.100),(.030,.004,.006),rubber,.0005)

# Save editable geometry before producing game meshes.
bpy.context.scene.unit_settings.system = 'METRIC'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'pc-world-atx-parts-v4.1.blend'))
deps = bpy.context.evaluated_depsgraph_get()
transform = Matrix.Rotation(math.pi/2,4,'X') @ Matrix.Scale(6.35,4)
reports = []
for name,(collection,origin) in groups.items():
    batches = {}
    for ob in collection.objects:
        ev = ob.evaluated_get(deps)
        data = ev.to_mesh()
        if not data: continue
        matrix = transform @ Matrix.Translation(-origin) @ ev.matrix_world
        for p in data.polygons:
            material_name = data.materials[p.material_index].name
            verts,faces,smooth,remap = batches.setdefault(material_name,([],[],[],{}))
            face=[]
            for vi in p.vertices:
                key=(ob.name,vi)
                if key not in remap:
                    remap[key]=len(verts)
                    verts.append(tuple(matrix @ data.vertices[vi].co))
                face.append(remap[key])
            faces.append(face)
            smooth.append(p.use_smooth)
        ev.to_mesh_clear()
    export_col = bpy.data.collections.new('Export '+name)
    bpy.context.scene.collection.children.link(export_col)
    bpy.ops.object.select_all(action='DESELECT')
    selected=[]
    for matname,(verts,faces,smooth,_) in batches.items():
        data=bpy.data.meshes.new(matname)
        data.from_pydata(verts,[],faces)
        data.materials.append(bpy.data.materials[matname])
        for p,flag in zip(data.polygons,smooth): p.use_smooth=flag
        data.update()
        ob=bpy.data.objects.new(matname,data)
        export_col.objects.link(ob)
        ob.select_set(True)
        selected.append(ob)
    bpy.context.view_layer.objects.active=selected[0]
    path=out/(name+'.glb')
    bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',use_selection=True,export_yup=True)
    reports.append({'part':name,'bytes':path.stat().st_size,'material_batches':len(selected)})
    for ob in list(export_col.objects):
        data=ob.data
        bpy.data.objects.remove(ob,do_unlink=True)
        bpy.data.meshes.remove(data)
    bpy.data.collections.remove(export_col)
(out/'export-report.json').write_text(json.dumps(reports,indent=2),encoding='utf-8')
print('PARTS',json.dumps(reports))
