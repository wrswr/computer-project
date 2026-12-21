"""Notebook mechanical clickpad with sensor board, support bracket and FFC."""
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
from make_assets import box, cap, empty, material, mesh, ring, shot

glass=material("Satin charcoal glass touch surface",(.052,.062,.077),.11,.28,.12)
glass.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value=.35
pcb=material("Low-profile sensor board",(.024,.084,.058),.14,.48,.11)
electrode=material("Copper capacitive electrode pattern",(.38,.26,.087),.65,.36)
steel=material("Brushed support bracket steel",(.48,.53,.60),.85,.30,.13)
black=material("Black formed plastic",(.026,.033,.041),.05,.50,.12)
rubber=material("Elastomer support pad",(.032,.039,.047),.02,.74,.12)
gold=material("Plated connector contacts",(.79,.47,.13),.85,.25)
chip=material("Controller package",(.022,.027,.033),.05,.53)
film=material("Amber flex substrate",(.48,.22,.05),.05,.44,.12)
blue=material("Blue FFC stiffener",(.035,.18,.39),.05,.49)
ink=material("Muted board marking",(.53,.62,.56),.02,.69)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def screw(group,parent,name,pos,lod):
    root=empty(name,group,pos,parent)
    cap("Small Philips screw shank",.074,.22,(0,0,-.087),steel,group,root,12 if lod else 30)
    cap("Low-profile screw head",.168,.064,(0,0,.046),steel,group,root,16 if lod else 40)
    for angle in (0,pi/2):
        cross=box("Cross-driver recess",(0,0,.083),(.20,.036,.005),black,group,root,.004)
        cross.rotation_euler.z=angle


def grid(group,parent,lod):
    # A sparse faceted capacitive pattern is visible only when glass is lifted.
    coords=[]
    faces=[]
    cols,rows=(17,11) if lod else (36,21)
    pitch_x=10.3/cols
    pitch_y=5.5/rows
    for row in range(rows):
        for col in range(cols):
            x=-5.15+(col+.5)*pitch_x
            y=-2.92+(row+.5)*pitch_y
            a,b=pitch_x*.42,pitch_y*.42
            i=len(coords)
            coords.extend(((x-a,y,.004),(x,y-b,.004),(x+a,y,.004),(x,y+b,.004)))
            faces.append((i,i+1,i+2,i+3))
    mesh("Capacitive electrode grid schematic",coords,faces,electrode,group,parent)


def build(group,lod):
    root=empty("Mechanical clickpad assembly",group)
    support=empty("support_bracket",group,parent=root)
    box("Back structural rail",(0,3.09,.078),(10.78,.62,.16),steel,group,support,.082)
    for x in (-4.75,0,4.75):
        ring("Bracket open screw ear",.101,.24,.15,(x,3.59,.08),
            steel,group,support,16 if lod else 44)
        box("Connected bracket ear bridge",(x,3.35,.078),(.48,.39,.16),
            steel,group,support,.047)
    for x in (-5.25,5.25):
        box("Long leaf hinge support",(x,-.02,.080),(.34,5.75,.15),
            steel,group,support,.036)
        box("Elastomer damping strip",(x,-1.38,.17),(.27,2.05,.067),
            rubber,group,support,.037)
    # Independent click leaf and tactile switch beneath the front edge.
    click=empty("click_spring",group,(0,-2.65,.19),root)
    box("Flexible metal click leaf",(0,0,0),(4.40,1.0,.075),steel,group,click,.044)
    for sign in (-1,1):
        box("Leaf folded stop",(sign*2.03,.22,-.065),(.38,.47,.15),
            steel,group,click,.042)
    actuator=empty("click_switch",group,(0,-2.64,.29),root)
    box("Tactile switch housing",(0,0,0),(.55,.49,.16),black,group,actuator,.046)
    cap("Tactile switch plunger",.13,.07,(0,0,.11),steel,group,actuator,16 if lod else 36)
    board=empty("sensor_board",group,(0,0,.30 if lod else .51),root)
    box("Touchpad PCB",(0,0,0),(11.32,6.82,.12),pcb,group,board,.065)
    for x in (-4.93,4.93):
        ring("Touchpad locating ground eye",.105,.20,.12,(x,-3.56,0),
            gold,group,board,16 if lod else 40)
        box("Mounting tab web",(x,-3.37,0),(.31,.32,.12),pcb,group,board,.04)
    electrodes=empty("electrodes",group,(0,0,.064),board)
    grid(group,electrodes,lod)
    box("Capacitive controller",(0,2.98,.13),(.68,.48,.136),chip,group,board,.026)
    for i in range(6):
        x=-.25+i*.10
        for sign in (-1,1):
            box("Controller electrode terminal",(x,2.98+sign*.24,.079),
                (.035,.105,.044),steel,group,board,.005)
    if not lod:
        label("TOUCH SENSOR",(-1.20,2.62,.066),.136,group,board)
    ffc=empty("ffc_header",group,(2.25,3.15,.061),board)
    box("ZIF insulating connector floor",(0,0,.061),(.94,.38,.12),
        black,group,ffc,.023)
    box("Rear connector body",(0,-.145,.15),(.94,.10,.20),
        black,group,ffc,.021)
    for x in (-.43,.43):
        box("Connector end support",(x,0,.15),(.080,.36,.22),
            black,group,ffc,.018)
    for i in range(14):
        x=(i-6.5)*.050
        box("Fine pitch ZIF contact",(x,.025,.138),(.023,.17,.028),
            gold,group,ffc)
    lock=empty("ffc_lock",group,(0,-.125,.235),ffc)
    if not lod:
        lock.rotation_euler.x=pi*.42
    box("Independent flip actuator",(0,.135,-.05),(.91,.27,.12),
        black,group,lock,.024)
    for x in (-.405,.405):
        pin=cap("Flip hinge journal",.060,.10,(x,0,0),steel,group,lock,12 if lod else 24)
        pin.rotation_euler.y=pi/2
    ribbon=empty("ffc_ribbon",group,(2.25,3.43,.50) if lod else (2.25,3.91,.78),root)
    box("Flat flex substrate",(0,.89,0),(.85,1.8,.028),film,group,ribbon,.017)
    box("Blue insertion stiffener",(0,.17,.023),(.90,.36,.049),
        blue,group,ribbon,.017)
    for i in range(14):
        x=(i-6.5)*.050
        box("Exposed gold flex finger",(x,.016,-.018),(.026,.21,.010),gold,group,ribbon)
        if not lod:
            box("Fine flex conductor",(x,1.00,.016),(.016,1.22,.008),gold,group,ribbon)
    panel=empty("glass_surface",group,(0,0,.50) if lod else (-4.55,-.31,1.62),root)
    if not lod:
        panel.rotation_euler.y=-pi/12
    box("Matte glass touch surface",(0,0,0),(11.50,7.00,.17),
        glass,group,panel,.084)
    for x in (-5.45,5.45):
        box("Thin perimeter bonding strip",(x,0,-.104),(.22,6.71,.045),
            rubber,group,panel,.020)
    for i,x in enumerate((-4.75,0,4.75),1):
        screw(group,root,"bracket_screw_"+str(i),(x,3.59,.17 if lod else .82),lod)
    for i,x in enumerate((-4.93,4.93),1):
        screw(group,root,"module_screw_"+str(i),(x,-3.56,.39 if lod else 1.05),lod)


def export(scene):
    lod=scene.collection.children["notebook-touchpad | LOD"]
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
    target=bpy.data.scenes.new("Export touchpad")
    bpy.context.window.scene=target
    asset=empty("notebook_touchpad_asset",target.collection)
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
        part.name="touchpad_"+parent.name.split(".")[0]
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
    path=folder/"notebook-touchpad.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
        export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-touchpad",build,(9,-12,16),(-2.1,.65,.65),17.5,-.15)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1380
scene.render.resolution_y=950
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-touchpad.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
