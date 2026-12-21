"""Notebook display hinge and horizontal eDP micro-coax connector."""
from collections import defaultdict
from pathlib import Path
from math import pi, cos, sin
import json
import sys

import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

steel=material("Brushed nickel steel hinge",(.47,.52,.59),.88,.29,.15)
black=material("Black oxide steel",(.061,.072,.087),.77,.35,.12)
housing=material("Dark connector polymer",(.025,.032,.040),.04,.47,.14)
gold=material("Micro connector gold contacts",(.76,.45,.12),.86,.26)
cable_mat=material("Shielded display cable fabric",(.025,.031,.039),.03,.56,.17)
polyimide=material("Amber pull-tab film",(.41,.21,.055),.04,.48,.08)
board=material("Notebook motherboard solder mask",(.017,.077,.052),.16,.43,.13)
ink=material("Pale board marking",(.50,.60,.57),.03,.66)


def screw(group,parent,name,pos,lod):
    root=empty(name,group,pos,parent)
    cap("M2.5 screw stem",.115,.39,(0,0,-.16),black,group,root,12 if lod else 32)
    cap("Flanged screw head",.247,.105,(0,0,.060),black,group,root,16 if lod else 48)
    for angle in (0,pi/2):
        slot=box("Cross recess",(0,0,.115),(.27,.055,.007),housing,group,root,.005)
        slot.rotation_euler.z=angle
    if not lod:
        points=[(.125*cos(i*pi/10),.125*sin(i*pi/10),-.34+i*.0045) for i in range(77)]
        tubes("Visible screw thread",[points],.015,steel,group,root)


def along_x(name,outer,inner,width,x,group,parent,mat,lod):
    obj=ring(name,inner,outer,width,(x,0,0),mat,group,parent,16 if lod else 48)
    obj.rotation_euler.y=pi/2
    return obj


def hinge(group,lod):
    root=empty("notebook hinge",group)
    base=empty("base_leaf",group,(0,0,.46),root)
    moving=empty("display_leaf",group,(0,0,.46),root)
    moving.rotation_euler.x=pi*.54 if lod else pi*.63
    shaft=empty("shaft",group,(0,0,.46),root)
    # True coaxial sleeves and a single full-width shaft.
    for x in (-.86,.86):
        along_x("Fixed hinge barrel sleeve",.435,.245,.63,x,group,base,steel,lod)
    along_x("Rotating hinge center knuckle",.417,.245,1.02,0,group,moving,black,lod)
    for x in (-.53,.53):
        along_x("Thrust washer",.342,.245,.075,x,group,shaft,steel,lod)
    pin=cap("Hinge steel shaft",.235,2.56,(0,0,0),steel,group,shaft,24 if lod else 64)
    pin.rotation_euler.y=pi/2
    for x in (-1.31,1.31):
        end=cap("Swaged shaft end",.31,.08,(x,0,0),black,group,shaft,20 if lod else 48)
        end.rotation_euler.y=pi/2
    # Base leg has open mounting holes, not black painted circles.
    box("Folded base mounting bridge",(0,.47,-.34),(2.90,.87,.17),steel,group,base,.075)
    for sign in (-1,1):
        x=sign*1.10
        ring("Base mounting eye",.145,.36,.17,(x,1.43,-.34),steel,group,base,
             18 if lod else 48)
        box("Stamped connecting arm",(x,.97,-.34),(.48,.72,.17),steel,group,base,.035)
        box("Vertical root flange",(sign*.86,.15,-.20),(.57,.30,.43),steel,group,base,.055)
        screw(group,root,"base_screw_"+("left" if sign<0 else "right"),
              (x,1.43,.20 if lod else .81),lod)
    # The display leaf rotates around X without translating its shared center.
    box("Moving leaf folded bridge",(0,.47,.0),(1.25,.70,.17),black,group,moving,.062)
    for y in (1.15,2.27):
        ring("Display rail mounting eye",.135,.34,.15,(0,y,0),steel,group,moving,
             18 if lod else 44)
    box("Long display rail between eyelets",(0,1.72,0),(.58,.73,.15),steel,group,moving,.044)
    box("Display rail heel",(0,.77,0),(.59,.38,.15),steel,group,moving,.035)
    for i,y in enumerate((1.15,2.27),1):
        screw(group,moving,"display_screw_"+str(i),(0,y,.10 if lod else .34),lod)
    if not lod:
        # Serrated stop surface is visible around one exposed shaft end.
        for i in range(12):
            a=i*2*pi/12
            box("Torque stop serration",(1.1,.30*cos(a),.30*sin(a)),(.21,.066,.067),
                black,group,shaft,.009)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def edp(group,lod):
    root=empty("display connector assembly",group)
    socket=empty("header",group,parent=root)
    contacts=empty("contacts",group,parent=root)
    plug=empty("plug",group,(0,-.22,.056) if lod else (0,-.83,.11),root)
    leads=empty("microcoax_cable",group,parent=plug)
    lock=empty("locking_bar",group,(0,-.15,.085),plug)
    if not lod:
        lock.rotation_euler.x=-pi*.47
    # 30 contacts at 0.5 mm pitch; the low profile mating height is about 1 mm.
    box("Low profile socket floor",(0,0,.022),(1.78,.39,.044),housing,group,socket,.013)
    box("PCB connector rear backing",(0,.16,.057),(1.78,.11,.09),housing,group,socket,.013)
    box("Stamped upper EMI shield",(0,.015,.097),(1.78,.37,.026),steel,group,socket,.008)
    for sign in (-1,1):
        box("Metal shell end return",(sign*.854,0,.058),(.073,.36,.098),steel,group,socket,.012)
        box("SMT hold down",(sign*.91,.11,.025),(.13,.16,.039),steel,group,socket,.012)
    for i in range(30):
        x=(i-14.5)*.05
        if lod:
            box("Fine pitch gold socket contact",(x,.01,.054),(.024,.20,.018),gold,group,contacts)
        else:
            tubes("Fine-pitch spring and SMT tail",[[(x,.26,.012),(x,.18,.028),
                   (x,.09,.06),(x,-.08,.058),(x,-.15,.048)]],.009,gold,group,contacts)
        box("Microcoax plug signal pad",(x,.14,.0),(.024,.20,.011),gold,group,plug)
    box("Thin microcoax plug tongue",(0,.10,-.024),(1.52,.30,.042),housing,group,plug,.008)
    box("Stamped cable-side shield",(0,-.14,.023),(1.77,.30,.089),steel,group,plug,.026)
    for sign in (-1,1):
        box("Plug guide alignment ear",(sign*.84,.08,.009),(.085,.29,.051),steel,group,plug,.008)
        box("Mechanical locking arm",(sign*.845,.10,0),(.032,.26,.035),steel,group,lock,.009)
    box("Locking bar crosspiece",(0,.245,0),(1.72,.038,.037),steel,group,lock,.008)
    box("Cable pull tab",(0,-.38,.062),(1.50,.58,.035),polyimide,group,leads,.044)
    for i in range(30 if not lod else 15):
        pitch=.05 if not lod else .10
        x=(i-(29 if not lod else 14)/2)*pitch
        points=[(x,-.28,.022),(x,-.48,.025),(x*.98,-.67,.03),
                (x*.84,-.86,.04),(x*.61,-1.08,.05),(x*.48,-1.33,.07),
                (x*.48+.15,-1.61,.12),(x*.48+.42,-1.85,.18)]
        tubes("Insulated microcoax conductor",[points],.023 if lod else .016,cable_mat,group,leads,lod)
    box("Flexible harness sleeve",(0,-.85,.047),(1.24,.35,.11),cable_mat,group,leads,.037)
    if not lod:
        ref=empty("Reference motherboard patch",group,parent=root)
        box("Motherboard area",(0,.17,-.08),(2.70,1.55,.15),board,group,ref,.065)
        label("EDP",(-.10,.62,.002),.17,group,ref)
        for x in (-1.12,1.12):
            for i in range(4):
                box("Nearby surface mount package",(x,-.25+i*.17,.036),(.089,.075,.064),
                    housing,group,ref,.007)


def export(scene):
    bpy.context.window.scene=scene
    lod=scene.collection.children[scene.name+" | LOD"]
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
    target=bpy.data.scenes.new("Export "+scene.name)
    bpy.context.window.scene=target
    asset=empty(scene.name+"_asset",target.collection)
    result={"file":scene.name+".glb","nodes":[]}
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
        part.name=scene.name+"_"+parent.name.split(".")[0]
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
    path=folder/result["file"]
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    return result


default=bpy.context.scene
scenes=[
    shot("display-hinge",hinge,(3.6,-5.4,4.8),(0,.62,1.14),4.75,-.16),
    shot("edp-connector",edp,(2.5,-4.9,5.2),(0,-.50,.13),3.65,-.16),
]
bpy.context.window.scene=scenes[0]
bpy.data.scenes.remove(default)
for scene in scenes:
    scene.render.threads=2
    scene.cycles.samples=13
    scene.render.resolution_x=1180
    scene.render.resolution_y=850
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-display.blend"))
for scene in scenes:
    bpy.context.window.scene=scene
    bpy.ops.render.render(write_still=True)
manifest={"units":"meters","up":"+Y","assets":[export(scene) for scene in scenes]}
(OUT/"realtime-candidate"/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
