"""Sealed CR2032-style notebook RTC battery with two-wire connector."""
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

wrap=material("Black insulating shrink wrap",(.023,.030,.038),.05,.51,.20)
fold=material("Semi-gloss shrink sleeve seam",(.038,.044,.051),.04,.44,.15)
pad=material("Dark adhesive foam",(.085,.092,.097),.01,.78,.17)
label_mat=material("Matte insulating identification film",(.57,.62,.58),.02,.68,.11)
ink=material("Black original printing",(.038,.046,.048),.02,.68)
steel=material("Tin plated terminal metal",(.49,.54,.61),.84,.29)
gold=material("Contact plating",(.76,.45,.12),.85,.25)
connector=material("Off-white connector nylon",(.59,.65,.61),.04,.46,.13)
red=material("Red insulated lead",(.38,.026,.033),.04,.48,.13)
black=material("Black insulated lead",(.022,.029,.036),.03,.55,.13)
pcb=material("Notebook board green solder mask",(.018,.076,.052),.18,.46,.15)


def label(body,pos,size,group,parent,mat=ink):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(mat)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def build(group,lod):
    root=empty("RTC assembly",group)
    adhesive=empty("adhesive_pad",group,(-1.17,0,.023),root)
    cap("Round adhesive mounting foam",.94,.046,(0,0,0),pad,group,adhesive,24 if lod else 64)
    battery=empty("battery",group,(-1.17,0,.048 if lod else .53),root)
    cap("Insulated sealed coin-cell pack",1.025,.344,(0,0,.174),wrap,group,battery,32 if lod else 96)
    ring("Wrapped rolled perimeter seam",.976,1.034,.047,(0,0,.10),
         fold,group,battery,32 if lod else 72)
    cap("Insulated upper label face",.875,.009,(0,0,.35),label_mat,group,battery,32 if lod else 72)
    box("Enclosed wire entry sleeve",(.91,0,.14),(.36,.37,.21),wrap,group,battery,.08)
    if not lod:
        label("RTC",(-.43,.28,.358),.22,group,battery)
        label("CR2032 / 3 V",(-.65,-.06,.358),.16,group,battery)
        label("TRAINING PACK",(-.62,-.39,.358),.12,group,battery)
        for sign in (-1,1):
            box("Wrapped seam fold witness",(sign*.89,.0,.314),(.17,.60,.014),
                fold,group,battery,.012)
    header=empty("rtc_header",group,(1.57,1.03,.055),root)
    box("Board-side insulating floor",(0,0,.07),(.415,.43,.14),connector,group,header,.027)
    box("Rear wall",(0,.165,.17),(.415,.10,.24),connector,group,header,.024)
    for x in (-.176,.176):
        box("Polarized header flank",(x,-.015,.17),(.063,.42,.24),connector,group,header,.017)
        box("PCB solder hold-down",(x,.14,.025),(.10,.12,.045),steel,group,header,.009)
    for x in (-.0625,.0625):
        box("Two recessed board pins",(x,-.035,.165),(.044,.30,.043),gold,group,header,.005)
    plug_y=.80 if lod else .46
    plug=empty("rtc_plug",group,(1.57,plug_y,.22 if lod else .29),root)
    for x in (-.15,0,.15):
        box("Open terminal cavity divider",(x,.026,0),(.045,.30,.22),connector,group,plug,.008)
    for z in (-.105,.105):
        box("Receptacle outer wall",(0,.026,z),(.345,.30,.05),connector,group,plug,.012)
    for x in (-.0625,.0625):
        box("Recessed female contact",(x,.04,0),(.046,.17,.037),steel,group,plug,.006)
    box("Crimp backing shell",(0,-.17,0),(.36,.16,.26),connector,group,plug,.026)
    lock=empty("plug_lock",group,(0,-.13,.145),plug)
    box("Small guide locking tab",(0,.07,0),(.18,.24,.040),connector,group,lock,.015)
    leads=empty("rtc_harness",group,parent=root)
    start_z=.19 if lod else .67
    end_z=.22 if lod else .29
    for side,mat in ((-1,red),(1,black)):
        points=[(-.11,side*.105,start_z),(.20,side*.105,start_z),
                (.50,-.16+side*.085,start_z-.04),(.83,-.14+side*.065,.20 if lod else .44),
                (1.14,.04+side*.035,.20 if lod else .36),
                (1.44+side*.06,.29,.22 if lod else .30),
                (1.57+side*.0625,plug_y-.24,end_z)]
        tubes("Insulated two-wire RTC lead",[points],.046,mat,group,leads,lod)
    if not lod:
        ref=empty("Reference motherboard mount",group,parent=root)
        box("Notebook motherboard local patch",(0,.25,-.11),(5.0,3.65,.20),pcb,group,ref,.07)
        label("RTC1",(1.21,1.56,-.008),.17,group,ref,label_mat)
        for x in (-2.16,2.12):
            for i in range(7):
                box("Nearby surface mount passive",(x,-1.06+i*.29,.023),(.10,.084,.073),
                    black,group,ref,.008)


def export(scene):
    lod=scene.collection.children["notebook-rtc | LOD"]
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
    target=bpy.data.scenes.new("Export RTC")
    bpy.context.window.scene=target
    asset=empty("notebook_rtc_asset",target.collection)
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
        part.name="rtc_"+parent.name.split(".")[0]
        if part.name.startswith("rtc_rtc_"):
            part.name=part.name[4:]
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
    file=folder/"notebook-rtc.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-rtc",build,(3.6,-5.4,6.5),(-.05,.40,.40),5.40,-.23)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=13
scene.render.resolution_x=1240
scene.render.resolution_y=900
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-rtc.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
