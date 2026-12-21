"""Generic 14-inch modular notebook motherboard teaching model."""
from pathlib import Path
from collections import defaultdict
import json, sys, random, bmesh
import bpy
from math import pi, cos, sin
from mathutils import Matrix, Vector
OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot

HOLES=[(-11.7,-5),(-6.9,-5.7),(6.9,-5.7),(11.7,-5),(-8.9,5.2),(9.4,5.2),(0,5.3)]
board_report=[]

green=material("Dark emerald solder mask",(.025,.105,.071),.18,.52,.12)
edge=material("FR4 substrate",(.30,.22,.09),.08,.63)
gold=material("ENIG contacts",(.74,.45,.13),.78,.26)
copper=material("Muted copper traces",(.21,.22,.09),.42,.49)
steel=material("Stamped nickel shield",(.48,.51,.56),.88,.30,.12)
black=material("Glass filled LCP",(.025,.032,.037),.06,.50)
chip=material("Molded semiconductor",(.035,.042,.047),.06,.58)
silicon=material("Exposed silicon die",(.17,.24,.30),.61,.22)
ceramic=material("MLCC ceramic",(.44,.34,.23),.09,.51)
white=material("Board silkscreen",(.71,.79,.71),.05,.63)
amber=material("Polyimide flex",(.58,.24,.046),.10,.46)
blue=material("ZIF reinforcement",(.06,.18,.38),.08,.48)
module_green=material("Module solder mask",(.052,.16,.085),.12,.47)

def label(name,pos,size,group,parent):
    # Engraved style technical silkscreen, studio only.
    data=bpy.data.curves.new(name,"FONT")
    data.body=name
    data.size=size
    data.extrude=0
    data.materials.append(white)
    ob=bpy.data.objects.new(name,data); group.objects.link(ob)
    ob.parent=parent; ob.location=pos

def build(group,lod):
    root=empty("notebook_mainboard",group)
    board=empty("pcb",group,parent=root)
    shape=[(-12.7,-5.9),(-7.8,-5.9),(-7.8,-6.6),(7.7,-6.6),(7.7,-5.9),(12.7,-5.9),
           (12.7,4.3),(10.3,4.3),(10.3,6.0),(-10.0,6.0),(-10.0,4.3),(-12.7,4.3)]
    n=len(shape)
    coords=[(x,y,z) for z in (-.075,.075) for x,y in shape]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    base=mesh("Routed multilayer PCB outline",coords,faces,green,group,board)
    base.data.materials.append(edge)
    for p in base.data.polygons:
        if p.index>=2: p.material_index=1
    for x,y in HOLES:
        hole=cap("Mounting bore cutter",.15,.45,(x,y,0),black,group,board,16 if lod else 32)
        mod=base.modifiers.new("Mounting drill","BOOLEAN"); mod.operation="DIFFERENCE"; mod.object=hole
        bpy.context.view_layer.objects.active=base
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(hole,do_unlink=True)
        ring("ENIG mounting annulus",.15,.27,.022,(x,y,.086),gold,group,board,16 if lod else 32)
    # Open every bore before edge treatment; measure the finished PCB mesh in place.
    bevel=base.modifiers.new("PCB edge radius","BEVEL")
    bevel.width=.012
    bevel.segments=2
    bevel.harden_normals=True
    normals=base.modifiers.new("Weighted corners","WEIGHTED_NORMAL")
    normals.keep_sharp=True
    bpy.context.view_layer.update()
    evaluated=base.evaluated_get(bpy.context.evaluated_depsgraph_get())
    bm=bmesh.new()
    bm.from_mesh(evaluated.data)
    nonmanifold=sum(not e.is_manifold for e in bm.edges)
    bm.free()
    bore_results=[]
    for x,y in HOLES:
        hits=[]
        for dx,dy in [(0,0),(.08,0),(-.08,0),(0,.08),(0,-.08)]:
            hits.append(bool(evaluated.ray_cast(Vector((x+dx,y+dy,.4)),Vector((0,0,-1)),distance=.8)[0]))
        solid=bool(evaluated.ray_cast(Vector((x+.34,y,.4)),Vector((0,0,-1)),distance=.8)[0])
        bore_results.append({"center_cm":[x,y],"five_rays_clear":not any(hits),"adjacent_pcb_present":solid})
    board_report.append({"collection":group.name,"nonmanifold_edges":nonmanifold,"holes":bore_results})
    cpu=empty("cpu_bga_soldered",group,(-3.8,3.2,.08),root)
    box("BGA organic package",(0,0,.14),(3.6,3.3,.26),module_green,group,cpu,.04)
    box("Bare processor die",(0,0,.31),(1.9,1.46,.09),silicon,group,cpu,.03)
    for x in (-1.48,1.48):
        for i in range(12):
            box("Package decoupling capacitor",(x,-1.18+i*.215,.30),(.12,.085,.065),ceramic,group,cpu,.009)
    vrm=empty("vrm",group,(-.50,3.36,.08),root)
    for i in range(5):
        y=-1.25+i*.59
        box("Power stage",(0,y,.10),(.47,.45,.16),chip,group,vrm,.025)
        box("Molded choke",(.66,y,.16),(.48,.48,.28),black,group,vrm,.035)
        for j in range(3):
            box("Decoupling bank",(1.11,y-.14+j*.14,.07),(.18,.10,.10),ceramic,group,vrm)
    for index,x in enumerate((-3.8,3.8)):
        socket=empty("sodimm_socket_"+str(index+1),group,(x,-1.8,.08),root)
        # 69.6mm module; split mouth conveys the key.
        for left,right in [(-3.58,-.64),(-.44,3.58)]:
            box("SODIMM socket lower shell",((left+right)/2,0,.055),(right-left,.44,.11),black,group,socket,.015)
            box("SODIMM socket upper shell",((left+right)/2,0,.30),(right-left,.44,.10),black,group,socket,.015)
            count=24 if lod else 64
            for i in range(count):
                xx=left+(right-left)*(i+.5)/count
                box("Upper spring contact",(xx,-.19,.25),(.025,.15,.025),gold,group,socket)
                box("Lower spring contact",(xx,-.19,.112),(.025,.15,.025),gold,group,socket)
        box("SODIMM key",(-.54,0,.18),(.18,.44,.14),black,group,socket,.008)
        for side in (-1,1):
            box("Retention arm",(side*3.58,-1.4,.13),(.09,2.5,.25),steel,group,socket,.02)
            box("Spring detent",(side*3.48,-2.45,.25),(.23,.36,.17),steel,group,socket,.02)
        ram=empty("sodimm_module_"+str(index+1),group,(0,-1.65,.18 if lod else 1.0),socket)
        # Two polygons create a functional notch instead of a painted mark.
        outline=[(-3.48,-1.48),(3.48,-1.48),(3.48,1.48),(-.44,1.48),(-.44,1.23),(-.64,1.23),(-.64,1.48),(-3.48,1.48)]
        nn=len(outline)
        verts=[(a,b,z) for z in (-.055,.055) for a,b in outline]
        mesh("Notched DRAM module",verts,[tuple(reversed(range(nn))),tuple(range(nn,2*nn))]+[(i,(i+1)%nn,(i+1)%nn+nn,i+nn) for i in range(nn)],module_green,group,ram)
        for i in range(4):
            box("DRAM package",(-2.55+i*1.55,-.08,.12),(1.08,.94,.13),chip,group,ram,.02)
        for i in range(42 if lod else 100):
            xx=-3.32+i*6.64/(41 if lod else 99)
            if -.69<xx<-.39: continue
            box("Gold edge finger",(xx,1.33,.062),(.035,.24,.012),gold,group,ram)
        box("SPD hub",(2.85,-.95,.10),(.38,.35,.09),chip,group,ram,.01)
    for name,x,y,length,key in [("nvme",8.9,2.45,8.0,"M"),("wlan",-9.0,-.3,3.0,"E")]:
        socket=empty(name+"_socket",group,(x,y,.08),root)
        key_center=.66 if key=="M" else -.53
        for left,right in [(-1.12,key_center-.10),(key_center+.10,1.12)]:
            width=right-left
            box("M.2 socket lower shell",((left+right)/2,0,.045),(width,.48,.09),black,group,socket,.01)
            box("M.2 socket upper shell",((left+right)/2,0,.24),(width,.48,.09),black,group,socket,.01)
        box("M.2 physical key",(key_center,0,.14),(.18,.48,.11),black,group,socket,.008)
        for i in range(22):
            xx=-.96+i*.09
            if abs(xx-key_center)<.12: continue
            box("M.2 upper contact",(xx,-.21,.197),(.035,.16,.024),gold,group,socket)
            box("M.2 lower contact",(xx,-.21,.083),(.035,.16,.024),gold,group,socket)
        module=empty(name+"_module",group,(0,-length/2-.12,.14 if lod else .79),socket)
        # Open mounting notch at the free end, and physical M/E edge-key clearance.
        bottom=-length/2
        top=length/2
        shape=[(-1.1,bottom)]
        shape.extend((.15*cos(pi-i*pi/12),bottom+.15*sin(pi-i*pi/12)) for i in range(13))
        shape.extend([(1.1,bottom),(1.1,top),(key_center+.11,top),
                      (key_center+.11,top-.24),(key_center-.11,top-.24),
                      (key_center-.11,top),(-1.1,top)])
        count=len(shape)
        verts=[(xx,yy,z) for z in (-.05,.05) for xx,yy in shape]
        mesh("Keyed M.2 laminate",verts,[tuple(reversed(range(count))),tuple(range(count,2*count))]+
             [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)],module_green,group,module)
        for i in range(24):
            xx=-1.02+i*2.04/23
            if abs(xx-key_center)<.13: continue
            box("M.2 gold edge contact",(xx,top-.11,.055),(.036,.20,.01),gold,group,module)
        box("M.2 controller",(0,length/2-.80,.11),(1.12,.94,.13),chip,group,module,.02)
        if name=="nvme":
            for yy in (-1.65,.35):
                box("NAND flash",(0,yy,.11),(1.58,1.52,.14),chip,group,module,.025)
        else:
            box("RF shield",(0,-.45,.13),(1.50,1.06,.16),steel,group,module,.025)
            for xx in (-.58,.58):
                ring("Antenna coax snap",.06,.13,.08,(xx,-1.1,.15),gold,group,module,12)
        # Curved half annulus follows the mounting notch, without spanning its opening.
        pad_verts=[(r*cos(i*pi/12),-length/2+r*sin(i*pi/12),.056) for r in (.15,.25) for i in range(13)]
        mesh("M.2 mounting half annulus",pad_verts,[(i,i+13,i+14,i+1) for i in range(12)],gold,group,module)
        cap("M.2 standoff",.13,.16,(0,-length-.12,.08),steel,group,socket,16)
    # ZIF connectors and power/fan headers around board perimeter.
    for name,x,y,pins,w in [("edp",-7.0,4.7,30,1.8),("keyboard",-3.2,-5.62,32,2.0),
                ("touchpad",.1,-5.62,12,.85),("battery",3.0,-5.63,8,1.4),
                ("fan",-7.4,2.0,4,.85),("speaker",5.4,-5.35,4,.85),("io_flex",10.0,-1.2,20,1.45)]:
        connector=empty(name+"_connector",group,(x,y,.08),root)
        box("Insulator", (0,0,.13),(w,.48,.22),black,group,connector,.018)
        box("Actuator or keyed shroud",(0,-.18,.20),(w,.17,.14),blue if pins>=12 else white,group,connector,.012)
        for i in range(pins):
            xx=(-.5+(i+.5)/pins)*(w-.13)
            box("Visible plated terminal",(xx,.10,.247),(.025,.22,.025),gold,group,connector)
    for side in (-1,1):
        io=empty(("left" if side<0 else "right")+"_usb_c_ports",group,(side*12.2,2.8,.08),root)
        for yy in (-1.1,1.0):
            box("USB-C shield",(0,yy,.25),(.80,.96,.33),steel,group,io,.075)
            box("Port mouth",(side*.405,yy,.25),(.025,.72,.19),black,group,io,.03)
            box("Contact tongue",(side*.423,yy,.25),(.03,.54,.045),black,group,io)
    # Surface population around functional regions, fixed deterministic placement.
    rng=random.Random(43)
    occupied=[]
    for i in range(260 if lod else 650):
        x=rng.uniform(-11.4,11.4); y=rng.uniform(-5.1,5.1)
        if (-7.6<x<4.9 and -5.1<y<-.8) or (-5.9<x<1.6 and 1.6<y<5.0) or (7.6<x<10.3) or (-10.3<x<-7.7 and -4.0<y<0.5): continue
        if any((x-hx)**2+(y-hy)**2<.43**2 for hx,hy in HOLES): continue
        if any((x-px)**2+(y-py)**2<.24**2 for px,py in occupied): continue
        if any(abs(x-cx)<wx and abs(y-cy)<wy for cx,cy,wx,wy in
               [(-7,4.7,1.25,.45),(-7.4,2,.65,.50),(10,-1.2,1.0,.50),
                (5.4,-5.35,.60,.65),(3,-5.63,.9,.55),(-3.2,-5.62,1.2,.55),
                (.1,-5.62,.65,.55),(-12.2,2.8,.7,1.8),(12.2,2.8,.7,1.8)]): continue
        occupied.append((x,y))
        w=rng.choice([.09,.12,.18])
        box("Surface passive",(x,y,.12),(w,.075,.065),ceramic if i%3 else chip,group,board,.005 if not lod else 0)
        if i%3==0:
            box("Via or test pad",(x+.14,y,.082),(.045,.045,.012),gold,group,board)
    for i in range(24):
        x=-7.0+i*.22
        box("Memory bus trace",(x,.45,.081),(.025,1.75,.007),copper,group,board)
    if not lod:
        for name,x,y in [("CPU / BGA",-5.5,1.15),("VRM",-.3,1.5),("DDR5 A",-6.8,-.98),("DDR5 B",.8,-.98),("M.2 2280",7.7,3.0),("WLAN",-10.0,.4),("BAT",2.6,-5.1),("FAN",-7.8,2.45),("eDP",-7.8,5.18),("KBD",-4.1,-5.1),("TP",-.2,-5.1)]:
            label(name,(x,y,.084),.25,group,board)
        label("PC WORLD / MOBILE BOARD STUDY",(-6.3,5.25,.084),.30,group,board)
def export(scene):
    lod=scene.collection.children["notebook-mainboard | LOD"]
    lod.hide_viewport=False
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    scale=Matrix.Scale(.01,4)
    groups=defaultdict(list)
    materials={}
    for obj in lod.objects:
        if obj.type not in {"MESH","CURVE"}:
            continue
        evaluated=obj.evaluated_get(graph)
        data=bpy.data.meshes.new_from_object(evaluated,depsgraph=graph)
        originals=list(data.materials)
        data.materials.clear()
        for old in originals:
            if old.name not in materials:
                mat=bpy.data.materials.new(old.name+" realtime")
                mat.use_nodes=True
                for prop in ("Base Color","Metallic","Roughness"):
                    mat.node_tree.nodes["Principled BSDF"].inputs[prop].default_value=old.node_tree.nodes["Principled BSDF"].inputs[prop].default_value
                materials[old.name]=mat
            data.materials.append(materials[old.name])
        data.transform(scale @ obj.parent.matrix_world.inverted() @ evaluated.matrix_world)
        groups[obj.parent].append(data)
    target=bpy.data.scenes.new("Export mobile mainboard")
    bpy.context.window.scene=target
    asset=empty("notebook_mainboard_asset",target.collection)
    result={"units":"meters","up":"+Y","nodes":[]}
    nodes={}
    for parent,meshes in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        pieces=[]
        for data in meshes:
            obj=bpy.data.objects.new("fragment",data)
            target.collection.objects.link(obj)
            obj.select_set(True)
            pieces.append(obj)
        bpy.context.view_layer.objects.active=pieces[0]
        if len(pieces)>1:
            bpy.ops.object.join()
        part=bpy.context.object
        part.name="mobile_"+parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        nodes[parent]=part
        result["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    transforms={source:part.matrix_basis.copy() for source,part in nodes.items()}
    for source,part in nodes.items():
        if source.parent in nodes:
            part.parent=nodes[source.parent]
            part.matrix_basis=transforms[source.parent].inverted() @ transforms[source]
    folder=OUT/"realtime-candidate"
    folder.mkdir(exist_ok=True)
    path=folder/"notebook-mainboard.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")




default=bpy.context.scene
scene=shot("notebook-mainboard",build,(15,-23,33),(0,0,.2),31,-.35)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1500
scene.render.resolution_y=1000
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-mainboard.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
(OUT/"pcb-structure.json").write_text(json.dumps(board_report,indent=2)+"\n",encoding="utf8")



