"""Sealed four-cell notebook battery and removable board-side harness connector."""
from collections import defaultdict
from pathlib import Path
from math import pi, sin, cos
import json
import sys

import bpy
from mathutils import Matrix, Vector

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, empty, material, mesh, shot, cap, ring, tubes

shell=material("Matte black sealed battery case",(.021,.026,.033),.08,.54,.22)
rim=material("Reinforced mounting frame",(.043,.052,.064),.12,.47,.17)
wire=material("Dark cable insulation",(.019,.024,.029),.02,.58,.15)
steel=material("Nickel plated mounting steel",(.51,.57,.64),.83,.29,.12)
gold=material("Plated connector contacts",(.65,.40,.12),.84,.25)
pcb=material("Notebook motherboard solder mask",(.018,.065,.055),.17,.48,.15)
ink=material("Pale battery label print",(.63,.68,.69),.01,.70)
warning=material("Muted amber label",(.78,.48,.12),.02,.65)
label_mat=material("Matte printed battery label",(.045,.052,.061),.02,.72,.09)


def label(body,pos,size,group,parent,mat=ink):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(mat)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def screw(group,root,i,x,y,lod):
    pivot=empty("screw_"+str(i),group,(x,y,.24 if lod else .78+i*.038),root)
    cap("M2 captive screw stem",.09,.30,(0,0,-.12),steel,group,pivot,12 if lod else 32)
    cap("Pan screw head",.212,.088,(0,0,.055),steel,group,pivot,16 if lod else 48)
    for angle in (0,pi/2):
        obj=box("Cross drive recess",(0,0,.102),(.258,.047,.005),shell,group,pivot,.006)
        obj.rotation_euler.z=angle
    if not lod:
        line=[(.104*cos(j*pi/9),.104*sin(j*pi/9),-.26+j*.0037) for j in range(65)]
        tubes("Thread detail",[line],.015,steel,group,pivot)


def build(group,lod):
    root=empty("Notebook battery assembly",group)
    pack=empty("battery",group,parent=root)
    # Sealed pack, 272 x 82 x 5.8 mm, with separate thin external frame.
    box("Main sealed polymer case",(0,0,.30),(26.55,7.63,.53),shell,group,pack,.16)
    box("Bottom perimeter carrier",(0,0,.078),(27.2,8.20,.15),rim,group,pack,.12)
    for x in (-13.22,13.22):
        box("Short return seam",(x,0,.30),(.13,7.32,.30),rim,group,pack,.06)
    for y in (-3.77,3.77):
        box("Long return seam",(0,y,.31),(26.04,.12,.29),rim,group,pack,.06)
    mount_positions=[(-12.60,-4.35),(-5.15,-4.35),(5.45,-4.35),(12.55,-4.35),(0,4.35)]
    for i,(x,y) in enumerate(mount_positions,1):
        box("Molded screw ear bridge",(x,3.73 if y>0 else -3.73,.12),(.87,.74,.21),rim,group,pack,.10)
        ring("Reinforced mounting eyelet",.115,.39,.20,(x,y,.12),rim,group,pack,
             16 if lod else 48)
        ring("Screw seat insert",.113,.205,.035,(x,y,.235),steel,group,pack,
             16 if lod else 36)
        screw(group,root,i,x,y,lod)
    # A board-side socket is fixed to the laptop while the plug can be unplugged.
    header=empty("board_socket",group,(3.43,5.24,.20),root)
    box("Connector insulating base",(0,0,.13),(2.12,.70,.26),rim,group,header,.052)
    for x in (-1.01,1.01):
        box("Guide rail endwall",(x,-.14,.34),(.11,.46,.41),rim,group,header,.026)
        box("Shield anchor tab",(x,.36,.06),(.20,.14,.10),steel,group,header,.015)
    box("Socket rear wall",(0,.24,.34),(2.11,.13,.44),rim,group,header,.027)
    box("Socket top guide",(0,.02,.55),(2.11,.48,.11),rim,group,header,.024)
    for i in range(8):
        x=(i-3.5)*.238
        box("Socket recessed pin",(x,-.075,.334),(.075,.40,.060),gold,group,header,.008 if not lod else 0)
    plug_y=4.75 if lod else 4.34
    plug=empty("battery_plug",group,(3.43,plug_y,.47),root)
    for i in range(9):
        x=(i-4)*.238
        box("Cable plug divider",(x,.015,.0),(.056,.40,.28),shell,group,plug,.012)
    for z in (-.14,.14):
        box("Cable plug cavity cap",(0,.015,z),(1.96,.40,.05),shell,group,plug,.013)
    for i in range(8):
        x=(i-3.5)*.238
        box("Recessed female contact",(x,.08,0),(.086,.22,.045),steel,group,plug,.008)
    box("Rear cable housing",(0,-.28,0),(2.03,.37,.33),shell,group,plug,.045)
    for x in (-.97,.97):
        box("Polarized locating flank",(x,-.075,.075),(.10,.36,.21),rim,group,plug,.016)
    latch=empty("plug_latch",group,(0,-.31,.18),plug)
    box("Release grip tab",(0,.07,.03),(.76,.28,.082),rim,group,latch,.025)
    box("Locking spring tongue",(0,.30,.012),(.57,.32,.062),rim,group,latch,.018)
    leads=empty("harness",group,parent=pack)
    for i in range(8):
        x=(i-3.5)*.238+3.43
        path=[(x-.23,3.57,.34),(x-.16,3.86,.36),(x-.08,4.04,.41),
              (x,plug_y-.42,.47)]
        tubes("Insulated pack conductor",[path],.069,wire,group,leads,lod)
    if not lod:
        box("Cable routing tape",(3.34,3.72,.50),(2.22,.36,.045),rim,group,leads,.025)
        photo=empty("Printed legend",group,parent=pack)
        box("Large unbranded identification label",(-.60,-.02,.574),(23.68,6.54,.019),label_mat,group,photo,.105)
        label("OFFICE-4S",(-11.7,1.85,.589),.91,group,photo)
        label("RECHARGEABLE BATTERY PACK",(-11.60,.97,.589),.39,group,photo)
        label("56 Wh   /   PC WORLD TRAINING SAMPLE",(-11.60,.33,.589),.34,group,photo)
        label("SEALED PACK   /   SERVICE BY MODULE",(-11.60,-.43,.589),.32,group,photo,warning)
        label("MODEL  PCW-4S-56",(-11.60,-1.05,.589),.23,group,photo)
        for i in range(36):
            w=.042 if i%5 else .09
            box("Printed barcode",(7.15+i*.108,-1.54,.591),(w,.77,.006),ink,group,photo)
        label("TRAINING  /  000056", (7.02,-2.18,.589),.21,group,photo)
        ref=empty("Reference laptop board",group,parent=root)
        box("Mainboard edge context",(3.43,5.85,.055),(6.6,2.18,.19),pcb,group,ref,.088)
        label("BATT", (2.45,6.41,.156),.19,group,ref)


def export(scene):
    lod=scene.collection.children["notebook-battery | LOD"]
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
    target=bpy.data.scenes.new("Export battery")
    bpy.context.window.scene=target
    asset=empty("notebook_battery_asset",target.collection)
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
        part.name="notebook_"+parent.name.split(".")[0]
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
    file=folder/"notebook-battery.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,
                             export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-battery",build,(15,-27,30),(0,.05,.11),30.8,-.16)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1440
scene.render.resolution_y=850
overall_camera=scene.camera
detail_data=bpy.data.cameras.new("BATT connector macro")
detail_camera=bpy.data.objects.new("BATT connector macro",detail_data)
scene.collection.children["notebook-battery | STUDIO"].objects.link(detail_camera)
detail_camera.location=(7.3,1.2,6.8)
detail_camera.rotation_euler=(Vector((3.43,4.83,.42))-detail_camera.location).to_track_quat("-Z","Y").to_euler()
detail_data.type="ORTHO"
detail_data.ortho_scale=5.6
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-battery.blend"))
bpy.ops.render.render(write_still=True)
scene.camera=detail_camera
scene.render.resolution_x=1100
scene.render.resolution_y=820
scene.render.filepath="//battery-connector.png"
scene.cycles.samples=12
bpy.ops.render.render(write_still=True)
scene.camera=overall_camera
export(scene)
