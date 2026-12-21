"""Original USB 3.2 Gen 1 internal 19-pin front-panel connector."""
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
from make_assets import box, empty, material, mesh, shot, tubes

nylon=material("Midnight blue connector nylon",(.027,.056,.11),.05,.43,.18)
black=material("Black cable plug polymer",(.027,.032,.038),.07,.48,.18)
edge=material("Black strain relief elastomer",(.017,.021,.027),.02,.70,.17)
gold=material("Phosphor bronze gold plated pins",(.69,.41,.12),.85,.25)
tin=material("Tin plated female terminal",(.51,.56,.60),.86,.29)
pcb=material("Midnight green solder mask",(.018,.076,.052),.16,.48,.14)
ink=material("Muted white silkscreen",(.52,.64,.57),.05,.66)
KEY=(1,0)
PITCH=.20


def label(body,position,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=position


def build(group,lod):
    root=empty("usb header assembly",group)
    header=empty("header",group,parent=root)
    pins=empty("pins",group,parent=root)
    plug=empty("plug",group,(0,0,.16) if lod else (.05,.97,1.36),root)
    if not lod:
        plug.rotation_euler.x=-pi*.61
    cable=empty("cable",group,parent=plug)
    box("Shrouded header molded floor",(0,0,.067),(2.285,.70,.134),nylon,group,header,.024)
    box("Rear shroud long wall",(0,.30,.350),(2.285,.10,.56),nylon,group,header,.020)
    # Physical gap in the front shroud receives the protruding guide rib.
    for x in (-.6775,.6775):
        box("Split shroud sidewall",(x,-.30,.350),(.93,.10,.56),nylon,group,header,.019)
    for x in (-1.0925,1.0925):
        box("Shroud end wall",(x,0,.350),(.10,.64,.56),nylon,group,header,.021)
    for row in (0,1):
        y=(row-.5)*PITCH
        for col in range(10):
            x=(col-4.5)*PITCH
            if (row,col)==KEY:
                # Actual absence of metal at the 20th position.
                box("Blank key witness",(x,y,.139),(.115,.115,.010),
                    nylon,group,header)
                continue
            pin=box("Square plated male pin",(x,y,.365),(.063,.063,.45),
                    gold,group,pins,.005 if not lod else 0)
            if not lod:
                box("Pin solder base",(x,y,.138),(.103,.104,.023),tin,group,pins,.008)
    # Receptacle nose fits inside the header. Cavities are physically open.
    for i in range(11):
        box("Female cavity divider",((i-5)*PITCH,0,.245),(.048,.455,.49),
            black,group,plug,.007 if not lod else 0)
    for y in (-.225,0,.225):
        box("Female cavity row wall",(0,y,.245),(2.048,.052,.49),
            black,group,plug,.007 if not lod else 0)
    for row in (0,1):
        y=(row-.5)*PITCH
        for col in range(10):
            x=(col-4.5)*PITCH
            if (row,col)==KEY:
                box("Solid blocked mating position",(x,y,.22),(.156,.158,.44),
                    black,group,plug,.011 if not lod else 0)
                continue
            for side in (-1,1):
                box("Recessed female crimp contact",(x+side*.047,y,.18),
                    (.025,.082,.20),tin,group,plug,.004 if not lod else 0)
    box("Asymmetric guide nose",(0,-.30,.245),(.333,.147,.48),black,group,plug,.021)
    box("Overmold connector back",(0,0,.66),(2.22,.66,.34),black,group,plug,.066)
    for y in (-.302,.302):
        for i in range(9 if not lod else 4):
            x=-.88+i*(.22 if not lod else .58)
            box("Grip texture rail",(x,y,.638),(.067,.052,.195),edge,group,plug,.013)
    for x in (-.53,.53):
        box("Molded cable strain relief",(x,0,.884),(.84,.54,.22),edge,group,cable,.073)
        for i in range(4 if not lod else 2):
            z=.96+i*(.079 if not lod else .14)
            box("Flexible strain relief rib",(x,0,z),(.65,.48,.07),edge,group,cable,.028)
        tube=[(x,0,1.12),(x,0,1.28),(x+.04,.00,1.42),(x+.14,.02,1.56),
              (x+.30,.03,1.72),(x+.48,.07,1.88),(x+.73,.10,2.03)]
        tubes("Shielded black front USB cable",[tube],.202,edge,group,cable,lod)
    if not lod:
        ref=empty("Reference board",group,parent=root)
        box("Motherboard patch",(0,0,-.12),(3.52,2.28,.22),pcb,group,ref,.065)
        label("U32G1 / FRONT USB",(-1.09,-.83,.002),.15,group,ref)
        label("1",(1.01,-.47,.002),.112,group,ref)
        label("KEY",(-1.39,.47,.002),.105,group,ref)
        for x in (-1.42,1.42):
            for i in range(5):
                box("Board passive",(x,-.36+i*.20,.059),(.105,.105,.095),
                    black,group,ref,.009)


def export(scene):
    lod=scene.collection.children["usb3-header | LOD"]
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
        original=list(data.materials)
        data.materials.clear()
        for old in original:
            if old.name not in materials:
                mat=bpy.data.materials.new(old.name+" realtime")
                mat.use_nodes=True
                for prop in ("Base Color","Metallic","Roughness"):
                    mat.node_tree.nodes["Principled BSDF"].inputs[prop].default_value=old.node_tree.nodes["Principled BSDF"].inputs[prop].default_value
                materials[old.name]=mat
            data.materials.append(materials[old.name])
        data.transform(scale @ obj.parent.matrix_world.inverted() @ evaluated.matrix_world)
        groups[obj.parent].append(data)
    target=bpy.data.scenes.new("Export USB")
    bpy.context.window.scene=target
    asset=empty("usb3_asset",target.collection)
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
        part.name="usb3_"+parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        nodes[parent]=part
        result["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    for source,part in nodes.items():
        if source.parent in nodes:
            parent=nodes[source.parent]
            local=parent.matrix_basis.inverted() @ part.matrix_basis
            part.parent=parent
            part.matrix_basis=local
    folder=OUT/"realtime-candidate"
    folder.mkdir(exist_ok=True)
    file=folder/"usb3-header.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                              export_yup=True,export_animations=False,export_lights=False,
                              export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("usb3-header",build,(3.0,-6.6,6.3),(.07,.27,.72),4.80,-.24)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"usb3-header.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
