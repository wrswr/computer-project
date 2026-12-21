"""Notebook replaceable DC-in barrel socket, bracket, harness and adapter end."""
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
from make_assets import box, cap, empty, material, ring, shot, tubes

steel=material("Nickel plated barrel and bracket",(.48,.53,.61),.87,.28,.13)
black=material("Black socket molded polymer",(.026,.032,.038),.05,.48,.16)
rubber=material("Black cable grip elastomer",(.017,.023,.029),.02,.62,.15)
gold=material("Gold center contact",(.75,.45,.13),.85,.25)
white=material("Pale internal connector nylon",(.63,.67,.61),.03,.52)
wire=material("Graphite insulated wire",(.023,.029,.036),.03,.53,.12)
red=material("Red insulated wire",(.31,.027,.033),.04,.51)
blue=material("Blue identification wire",(.029,.095,.31),.03,.49)
pcb=material("Notebook PCB solder mask",(.018,.073,.050),.15,.47)
ink=material("Muted silkscreen",(.52,.60,.56),.02,.70)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def build(group,lod):
    root=empty("DC-in assembly",group)
    jack=empty("jack",group,(-1.73,0,.53),root)
    jack.rotation_euler.x=pi/2
    # Local +Z is the exterior opening. The interior of the barrel is genuinely hollow.
    ring("Socket entrance plated shield",.381,.464,.15,(0,0,.0),
         steel,group,jack,24 if lod else 64)
    ring("Deep cylindrical outside contact wall",.378,.44,.56,(0,0,-.30),
         steel,group,jack,24 if lod else 64)
    ring("Inside insulated contact liner",.093,.105,.57,(0,0,-.32),
         black,group,jack,24 if lod else 64)
    # Inner contact tube and recessed sense-contact receptacle.
    ring("Concentric power contact",.105,.177,.49,(0,0,-.30),
         steel,group,jack,24 if lod else 64)
    ring("Recessed center signal-contact socket",.050,.093,.18,(0,0,-.44),
         gold,group,jack,16 if lod else 40)
    box("Molded socket rear stop",(0,0,-.67),(1.05,1.05,.18),black,group,jack,.10)
    for sign in (-1,1):
        box("Square locating side rib",(sign*.486,0,-.28),(.15,.84,.72),
            black,group,jack,.066)
    box("Rear harness exit collar",(0,0,-.80),(.73,.46,.22),rubber,group,jack,.08)
    bracket=empty("mounting_bracket",group,(-1.73,-.02,.99 if lod else 1.47),root)
    box("Stamped jack retaining cross strap",(0,0,0),(1.22,.64,.095),steel,group,bracket,.055)
    for sign in (-1,1):
        box("Bent bracket side leg",(sign*.55,0,-.20),(.11,.64,.40),
            steel,group,bracket,.039)
    box("Screw ear bridge",(.72,0,-.42),(.46,.62,.085),steel,group,bracket,.038)
    ring("Open screw mounting ear",.115,.29,.09,(.99,0,-.42),steel,group,bracket,
         16 if lod else 44)
    screw=empty("bracket_screw",group,(-.74,-.02,.64 if lod else 1.59),root)
    cap("M2 screw stem",.092,.29,(0,0,-.12),steel,group,screw,12 if lod else 32)
    cap("Screw head",.207,.092,(0,0,.052),steel,group,screw,16 if lod else 48)
    for angle in (0,pi/2):
        slot=box("Cross recess",(0,0,.102),(.25,.043,.007),black,group,screw,.005)
        slot.rotation_euler.z=angle
    header=empty("board_socket",group,(1.78,1.56,.055),root)
    box("Board connector floor",(0,0,.07),(.96,.48,.14),white,group,header,.035)
    box("Connector rear wall",(0,.20,.19),(.96,.10,.29),white,group,header,.027)
    for x in (-.442,.442):
        box("Connector locating side wall",(x,0,.19),(.076,.45,.27),white,group,header,.022)
        box("SMT hold-down tab",(x,.14,.024),(.13,.16,.04),steel,group,header,.01)
    for i in range(6):
        x=(i-2.5)*.135
        box("Recessed motherboard terminal",(x,-.03,.184),(.045,.32,.044),
            gold,group,header,.006)
    plug_y=1.30 if lod else .93
    plug=empty("internal_plug",group,(1.78,plug_y,.24 if lod else .33),root)
    for i in range(7):
        box("Female cavity separator",((i-3)*.135,.026,0),(.038,.34,.25),
            white,group,plug,.009)
    for z in (-.125,.125):
        box("Female cavity outer wall",(0,.026,z),(.855,.34,.048),white,group,plug,.013)
    for i in range(6):
        box("Female crimp terminal",((i-2.5)*.135,.04,0),(.048,.18,.034),
            steel,group,plug,.005)
    box("Cable backing housing",(0,-.20,0),(.90,.20,.29),white,group,plug,.035)
    latch=empty("internal_plug_lock",group,(0,-.15,.16),plug)
    box("Polarized locking tab",(0,.09,0),(.34,.31,.06),white,group,latch,.019)
    harness=empty("dc_harness",group,parent=root)
    for i,mat in enumerate((red,red,wire,wire,wire,blue)):
        offset=(i-2.5)*.12
        points=[(-1.73+offset,.91,.53),(-1.45+offset,1.16,.46),
                (-.90+offset,1.28,.38),(-.33+offset,1.22,.28),
                (.24+offset,1.05,.25),(.92+offset,.83,.24 if lod else .31),
                (1.78+(i-2.5)*.135,plug_y-.30,.24 if lod else .33)]
        tubes("Insulated DC harness conductor",[points],.044,mat,group,harness,lod)
    # External barrel end is separate, with coaxial contacts and an identification pin.
    adapter=empty("adapter_plug",group,(-1.73,-.25,.53) if lod else (-1.73,-1.84,.60),root)
    adapter.rotation_euler.x=-pi/2
    ring("External 7.4 mm barrel sleeve",.29,.37,.68,(0,0,.34),
         steel,group,adapter,24 if lod else 64)
    ring("Adapter inner insulator",.236,.289,.66,(0,0,.34),
         black,group,adapter,24 if lod else 64)
    ring("Inner conducting tube",.184,.235,.58,(0,0,.31),
         steel,group,adapter,24 if lod else 64)
    cap("Small center identification pin",.040,.54,(0,0,.32),
        gold,group,adapter,16 if lod else 32)
    cap("Exterior adapter molded handle",.51,.79,(0,0,-.38),
        rubber,group,adapter,24 if lod else 56)
    lead=empty("adapter_cable",group,parent=adapter)
    for i in range(5 if not lod else 3):
        cap("Strain relief rib",.36-i*.025,.085,(0,0,-.82-i*.12),
            rubber,group,lead,16 if lod else 36)
    tubes("External DC cable",[[(0,0,-1.19),(0,0,-1.46),(.05,0,-1.72),
          (.19,.02,-1.95),(.37,.04,-2.17)]],.14,rubber,group,lead,lod)
    if not lod:
        ref=empty("Reference mounting area",group,parent=root)
        box("Mainboard patch",(1.42,1.67,-.10),(2.55,1.40,.15),pcb,group,ref,.065)
        label("DC-IN",(1.30,2.11,-.020),.16,group,ref)
        box("Chassis seat",(-1.72,0,-.095),(1.61,1.54,.16),black,group,ref,.08)
        box("Auxiliary mounting boss",(-.74,-.02,.17),(.37,.42,.38),black,group,ref,.08)


def export(scene):
    lod=scene.collection.children["notebook-dc-in | LOD"]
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
    target=bpy.data.scenes.new("Export DC-in")
    bpy.context.window.scene=target
    asset=empty("notebook_dc_in_asset",target.collection)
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
        part.name="dcin_"+parent.name.split(".")[0]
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
    path=folder/"notebook-dc-in.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-dc-in",build,(3.7,-6.4,7.5),(-.15,-.40,.56),7.25,-.23)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-dc-in.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
