"""Notebook edge I/O daughterboard with USB-A, USB-C, audio and FFC connection."""
from collections import defaultdict
from pathlib import Path
from math import pi
import json
import sys

import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

pcb=material("Green-black solder mask",(.018,.092,.055),.17,.43,.15)
fr4=material("Exposed board laminate",(.28,.18,.07),.04,.57)
steel=material("Stamped stainless port housing",(.52,.57,.63),.86,.29,.14)
nickel=material("Tin plated solder pads",(.48,.53,.57),.80,.30)
gold=material("Gold plated connector contact",(.78,.46,.12),.85,.23)
black=material("Black molded LCP",(.025,.031,.04),.04,.48,.12)
blue=material("Blue USB-A insulating tongue",(.025,.15,.37),.05,.45)
chip=material("Black controller epoxy",(.024,.027,.034),.05,.55)
ceramic=material("Ceramic SMD component",(.44,.30,.14),.08,.48)
film=material("Amber FFC flex substrate",(.49,.22,.043),.05,.46,.10)
stiffener=material("Blue flex stiffener",(.039,.18,.40),.04,.48)
ink=material("Muted silkscreen",(.53,.63,.55),.02,.70)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def board_shape(group,parent):
    outline=[(-3.01,-1.18),(-2.88,-1.31),(2.88,-1.31),(3.04,-1.15),
        (3.04,.63),(2.74,.96),(1.58,.96),(1.42,1.17),(-1.49,1.17),
        (-1.68,.98),(-2.78,.98),(-3.01,.75)]
    n=len(outline)
    points=[(x,y,z) for z in (-.064,.064) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    obj=mesh("Routed daughterboard PCB",points,faces,pcb,group,parent,.014)
    obj.data.materials.append(fr4)
    for poly in list(obj.data.polygons)[2:]:
        poly.material_index=1


def usb_a(group,root,lod):
    port=empty("usb_a",group,(-1.87,-.43,.49),root)
    for z in (-.34,.34):
        box("USB-A shell top or bottom",(0,0,z),(1.46,1.56,.10),steel,group,port,.037)
    for x in (-.68,.68):
        box("USB-A shell side",(x,0,0),(.10,1.56,.63),steel,group,port,.032)
    box("Rear molded terminal housing",(0,.62,0),(1.27,.32,.58),black,group,port,.046)
    box("Blue USB-A contact tongue",(0,-.16,-.11),(1.11,1.16,.14),blue,group,port,.031)
    for i in range(4):
        x=(i-1.5)*.23
        box("USB-A standard contact",(x,-.37,-.025),(.09,.48,.033),gold,group,port,.005)
    for i in range(5):
        x=(i-2)*.18
        box("USB-A SuperSpeed contact",(x,.07,.044),(.064,.19,.027),gold,group,port,.004)
    for sign in (-1,1):
        box("Stamped shield mounting foot",(sign*.76,.33,-.375),(.17,.37,.07),
            steel,group,port,.018)
    for i in range(9):
        x=(i-4)*.126
        box("USB-A exposed solder terminal",(x,.825,-.39),(.077,.18,.052),
            nickel,group,port,.007)
    if not lod:
        for x in (-.40,.40):
            box("Formed shield grip feature",(x,-.25,.398),(.37,.24,.021),
                nickel,group,port,.025)


def usb_c(group,root,lod):
    port=empty("usb_c",group,(.05,-.61,.29),root)
    shell=ring("USB-C recessed metal shell",.192,.250,1.05,(0,0,0),
        steel,group,port,20 if lod else 64)
    shell.scale.x=2.0
    shell.rotation_euler.x=pi/2
    box("USB-C rear molded body",(0,.44,0),(.91,.25,.46),black,group,port,.09)
    box("Reversible central tongue",(0,-.09,0),(.69,.84,.09),black,group,port,.036)
    for sign in (-1,1):
        for i in range(12):
            x=(i-5.5)*.050
            box("Fine USB-C plated tongue contact",(x,-.25,sign*.05),
                (.022,.37,.013),gold,group,port)
        box("Shield board mount foot",(sign*.46,.22,-.232),(.15,.29,.058),
            steel,group,port,.015)
    for i in range(12):
        x=(i-5.5)*.05
        box("USB-C visible SMT solder tail",(x,.61,-.23),(.028,.16,.042),
            nickel,group,port)


def audio(group,root,lod):
    port=empty("audio_jack",group,(1.48,-.45,.40),root)
    for sign in (-1,1):
        box("Molded audio socket sidewall",(sign*.32,.05,0),(.21,1.17,.65),
            black,group,port,.047)
        box("Molded audio socket top or bottom wall",(0,.05,sign*.27),(.44,1.17,.11),
            black,group,port,.032)
    box("Audio socket rear stop",(0,.65,0),(.85,.10,.65),black,group,port,.055)
    jack=ring("Headset jack metal entrance",.186,.31,.15,(0,-.60,0),
        steel,group,port,20 if lod else 56)
    jack.rotation_euler.x=pi/2
    # The port itself has an open entry tunnel represented ahead of the sealed housing.
    liner=ring("Audio contact sleeve",.177,.198,.30,(0,-.46,0),
        black,group,port,20 if lod else 44)
    liner.rotation_euler.x=pi/2
    for i in range(4):
        x=(-.26 if i%2==0 else .26)
        y=-.13+(i//2)*.44
        box("Audio jack solder mounting terminal",(x,y,-.365),(.14,.20,.075),
            nickel,group,port,.01)


def build(group,lod):
    root=empty("Notebook daughterboard assembly",group)
    board=empty("board",group,parent=root)
    board_shape(group,board)
    for x in (-2.66,2.65):
        ear=ring("Plated PCB mounting ear",.126,.283,.13,(x,1.13,0),
            fr4,group,board,16 if lod else 40)
        ring("Mounting hole ground land",.126,.254,.016,(x,1.13,.073),
            gold,group,board,16 if lod else 40)
    usb_a(group,board,lod)
    usb_c(group,board,lod)
    audio(group,board,lod)
    for x,y in ((-.80,.45),(1.98,.15),(2.31,-.64)):
        box("Controller or ESD protection IC",(x,y,.137),(.39,.34,.145),
            chip,group,board,.023)
        if not lod:
            for side in (-1,1):
                for i in range(5):
                    box("Soldered controller lead",(x-.139+i*.068,y+side*.18,.092),
                        (.035,.13,.045),nickel,group,board,.006)
    for i in range(30 if not lod else 16):
        x=-1.37+(i%10)*.29
        y=.46+(i//10)*.215
        box("Ceramic bypass component",(x,y,.101),(.086,.063,.073),
            ceramic,group,board,.009 if not lod else 0)
        if not lod:
            for side in (-1,1):
                box("Solder wetting fillet",(x+side*.038,y,.095),(.028,.067,.045),
                    nickel,group,board,.006)
    ffc=empty("ffc_header",group,(.37,.78,.065),board)
    box("ZIF connector floor",(0,0,.072),(1.56,.39,.144),black,group,ffc,.024)
    box("ZIF rear body",(0,-.145,.17),(1.56,.11,.21),black,group,ffc,.017)
    for x in (-.737,.737):
        box("End locating post",(x,0,.18),(.086,.38,.24),black,group,ffc,.022)
        box("Exposed SMT hold-down",(x,-.19,.028),(.13,.16,.05),
            nickel,group,ffc,.008)
    for i in range(28):
        x=(i-13.5)*.05
        box("ZIF plated socket contact",(x,.03,.157),(.022,.18,.026),
            gold,group,ffc,.004 if not lod else 0)
    lock=empty("ffc_lock",group,(0,-.13,.26),ffc)
    if not lod:
        lock.rotation_euler.x=pi*.43
    box("Independent flip-lock actuator",(0,.14,-.052),(1.53,.27,.12),
        black,group,lock,.023)
    for x in (-.71,.71):
        pin=cap("Lock pivot journal",.063,.11,(x,0,0),nickel,group,lock,10 if lod else 24)
        pin.rotation_euler.y=pi/2
    ribbon=empty("ribbon",group,(.37,.96,.195) if lod else (.37,1.30,.32),root)
    box("Flat flex cable substrate",(0,.82,0),(1.43,1.67,.038),
        film,group,ribbon,.023)
    box("Cable-end reinforcing stiffener",(0,.19,.032),(1.47,.39,.053),
        stiffener,group,ribbon,.019)
    for i in range(28):
        x=(i-13.5)*.05
        box("FFC exposed gold finger",(x,.014,-.020),(.025,.21,.010),
            gold,group,ribbon)
        if not lod:
            box("Trace under flex film",(x,.91,.021),(.017,1.05,.005),
                gold,group,ribbon)
    for i,x in enumerate((-2.66,2.65),1):
        screw=empty("screw_"+str(i),group,(x,1.13,.092 if lod else .59+i*.12),root)
        cap("M2 screw stem",.092,.28,(0,0,-.12),steel,group,screw,12 if lod else 32)
        cap("M2 screw head",.205,.09,(0,0,.052),steel,group,screw,16 if lod else 40)
        for a in (0,pi/2):
            cross=box("Drive recess",(0,0,.102),(.25,.042,.006),black,group,screw,.006)
            cross.rotation_euler.z=a
    if not lod:
        label("USB-A",(-2.27,.68,.065),.114,group,board)
        label("USB-C",(-.37,-.15,.065),.102,group,board)
        label("AUDIO",(1.04,.50,.065),.112,group,board)
        label("I/O  /  FFC",(.00,1.06,.065),.11,group,board)


def export(scene):
    lod=scene.collection.children["notebook-side-io | LOD"]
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
    target=bpy.data.scenes.new("Export I/O daughterboard")
    bpy.context.window.scene=target
    asset=empty("notebook_side_io_asset",target.collection)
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
        part.name="sideio_"+parent.name.split(".")[0]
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
    path=folder/"notebook-side-io.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
        export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-side-io",build,(3.6,-7.8,8.5),(0,.31,.32),7.8,-.21)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1320
scene.render.resolution_y=950
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-side-io.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
