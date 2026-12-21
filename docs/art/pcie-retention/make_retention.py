"""PCIe x16 socket, pivoting ejector and case expansion bracket fasteners."""
from collections import defaultdict
from pathlib import Path
from math import pi, sin, cos
import json
import sys

import bpy
from mathutils import Matrix

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

polymer = material("Graphite glass filled nylon",(.025,.032,.040),.05,.49,.13)
latch_mat = material("Dark silver molded latch",(.096,.114,.136),.15,.40,.13)
steel = material("Zinc plated steel",(.52,.56,.63),.83,.32,.15)
black = material("Black oxide screw",(.061,.071,.086),.72,.32,.12)
gold = material("Card edge plating",(.78,.47,.11),.83,.27)
pcb = material("Black green PCB",(.023,.077,.055),.16,.45,.16)
ink = material("PCB silkscreen",(.45,.57,.48),.05,.65)


def text_on_board(name,pos,size,group,parent):
    curve=bpy.data.curves.new(name,"FONT")
    curve.body=name
    curve.size=size
    curve.materials.append(ink)
    obj=bpy.data.objects.new(name,curve)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def plate(name,outline,depth,group,parent,mat):
    n=len(outline)
    points=[(x,y,z) for z in (-depth/2,depth/2) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return mesh(name,points,faces,mat,group,parent,.008)


def pcie(group,lod):
    root=empty("pcie assembly",group)
    socket=empty("socket",group,parent=root)
    contacts=empty("contacts",group,parent=root)
    latch=empty("latch",group,(4.68,0,.50),root)
    if not lod:
        latch.rotation_euler.y=pi/5
    for y in (-.30,.30):
        box("Molded socket wall",(0,y,.59),(9.20,.235,.91),polymer,group,socket,.038)
    box("Socket base",(0,0,.16),(9.20,.87,.32),polymer,group,socket,.035)
    for x in (-4.50,4.50):
        box("Fixed endwall",(x,0,.6),(.20,.65,.88),polymer,group,socket,.027)
    key=-3.13
    box("Asymmetric polarization bridge",(key,0,.68),(.18,.42,.71),
        polymer,group,socket,.018)
    for row in (-1,1):
        for i in range(82):
            x=-4.33+i*.10+(0 if i<12 else .25)
            if abs(x-key)<.11:
                continue
            if lod:
                verts=[(x-.017,row*.195,.40),(x+.017,row*.195,.40),
                       (x+.017,row*.108,.77),(x-.017,row*.108,.77)]
                mesh("Gold spring contact",verts,[(0,1,2,3) if row>0 else (3,2,1,0)],
                     gold,group,contacts)
            else:
                tubes("Formed contact", [[(x,row*.265,.28),(x,row*.207,.46),
                      (x,row*.119,.68),(x,row*.104,.76),(x,row*.152,.84)]],
                      .019,gold,group,contacts)
    for y in (-.31,.31):
        box("Latch fixed hinge cheek",(4.73,y,.46),(.49,.19,.58),polymer,group,socket,.043)
        box("Latch fork side",(0,y*.67,.27),(.53,.18,.66),latch_mat,group,latch,.045)
    pin=cap("Latch hinge pin",.118,.74,(0,0,0),steel,group,latch,16 if lod else 32)
    pin.rotation_euler.x=pi/2
    box("Latch card retention hook",(-.41,0,.22),(.42,.19,.14),latch_mat,group,latch,.039)
    box("Wide thumb paddle",(.39,0,.52),(.62,.68,.18),latch_mat,group,latch,.044)
    if not lod:
        for i in range(6):
            box("Paddle grip rib",(.145+i*.09,0,.624),(.028,.52,.035),
                polymer,group,latch,.008)
        for y in (-.48,.48):
            box("Steel solder anchor",(-4.32,y,.29),(.45,.16,.22),steel,group,socket,.027)
        carrier=empty("Photographic motherboard patch",group,parent=root)
        box("Board patch",(0,0,-.10),(10.70,2.67,.19),pcb,group,carrier,.07)
        text_on_board("PCIe x16",(-4.3,-1.02,.002),.22,group,carrier)
        # Detached edge coupon gives context without implying a second playable card.
        card=empty("Reference card edge",group,(0,.94,1.48),root)
        card.rotation_euler.x=pi/4
        outline=[(-4.42,0),(-3.24,0),(-3.24,.24),(-3.02,.24),(-3.02,0),
                 (4.24,0),(4.24,.27),(4.61,.27),(4.61,1.36),(-4.42,1.36)]
        plate("PCB edge with notch and retention tang",outline,.12,group,card,pcb)
        for i in range(82):
            x=-4.33+i*.10+(0 if i<12 else .25)
            if abs(x-key)>.11:
                for z in (-.064,.064):
                    box("Card gold finger",(x,.20,z),(.061,.35,.009),gold,group,card,.002)


def screw(group,parent,name,pos,lod):
    root=empty(name,group,pos,parent)
    cap("Steel screw shaft",.13,.49,(0,0,-.22),black,group,root,12 if lod else 32)
    cap("Flanged screw head",.315,.13,(0,0,.09),black,group,root,20 if lod else 48)
    cap("Raised drive crown",.242,.061,(0,0,.179),black,group,root,20 if lod else 48)
    for angle in (0,pi/2):
        tool=box("Cross recess", (0,0,.211),(.315,.058,.005),polymer,group,root,.008)
        tool.rotation_euler.z=angle
    if not lod:
        points=[(.145*cos(2*pi*i/20),.145*sin(2*pi*i/20),-.445+i*.0045)
                for i in range(89)]
        tubes("Visible screw thread",[points],.024,steel,group,root)
        for i in range(24):
            a=i*2*pi/24
            box("Head grip knurl",(.31*cos(a),.31*sin(a),.095),(.035,.035,.10),
                black,group,root,.008)


def bracket(group,lod):
    root=empty("case retention frame",group)
    rail=empty("case_rail",group,parent=root)
    bracket_part=empty("gpu_bracket",group,parent=root)
    # Deck coordinate is PCB horizontal; slot plate is perpendicular to chassis wall.
    box("Folded chassis cross rail",(0,0,.085),(5.4,1.04,.17),black,group,rail,.047)
    for x in (-1.03,1.03):
        bore=ring("Threaded rail boss",.158,.30,.12,(x,0,.21),steel,group,rail,12 if lod else 36)
    box("Rail return flange",(0,.52,-.32),(5.4,.17,.86),black,group,rail,.04)
    for x in (-1.03,1.03):
        tab=ring("Slotted screw mounting ear",.19,.41,.087,(x,0,.298),steel,group,bracket_part,
                 20 if lod else 48)
        box("Bent ear extension",(x,.48,.30),(.81,.71,.087),steel,group,bracket_part,.026)
    # Stamped dual-slot bracket with genuine open ventilation spaces.
    for x in (-1.98,1.98):
        box("Long folded edge flange",(x,1.0,-2.86),(.16,.15,6.15),steel,group,bracket_part,.035)
    for z in (.24,-5.92):
        box("Bracket horizontal closure",(0,1.0,z),(4.10,.13,.28),steel,group,bracket_part,.029)
    box("Between-slot reinforcement",(0,1.0,-2.83),(.18,.125,6.08),steel,group,bracket_part,.020)
    for x in (-1.08,1.08):
        for z in (-1.12,-1.45,-1.78,-2.11,-2.44,-2.77,-3.10,-3.43,-3.76,-4.09,-4.42):
            box("Ventilation bridge",(x,1.0,z),(1.60,.12,.105),steel,group,bracket_part,.018 if not lod else 0)
    for x in (-1.03,1.03):
        box("Lower stamped locator toe",(x,1.00,-6.16),(.43,.17,.54),steel,group,bracket_part,.038)
    screw(group,root,"screw_left",(-1.03,0,.34 if lod else .76),lod)
    screw(group,root,"screw_right",(1.03,0,.34 if lod else 1.18),lod)
    if not lod:
        # Rear edge of the case gives a mounting reference.
        box("Rear case reference upright",(-2.68,1.14,-2.60),(.47,.25,6.8),black,group,rail,.06)


def export(scene):
    bpy.context.window.scene=scene
    lod=scene.collection.children[scene.name+" | LOD"]
    lod.hide_viewport=False
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    scale=Matrix.Scale(.01,4)
    mats={}
    batches=defaultdict(list)
    for obj in lod.objects:
        if obj.type not in {"MESH","CURVE"}:
            continue
        parent=obj.parent
        evaluated=obj.evaluated_get(graph)
        data=bpy.data.meshes.new_from_object(evaluated,depsgraph=graph)
        old=list(data.materials)
        data.materials.clear()
        for original in old:
            if original.name not in mats:
                mat=bpy.data.materials.new(original.name+" realtime")
                mat.use_nodes=True
                for prop in ("Base Color","Metallic","Roughness"):
                    mat.node_tree.nodes["Principled BSDF"].inputs[prop].default_value=original.node_tree.nodes["Principled BSDF"].inputs[prop].default_value
                mats[original.name]=mat
            data.materials.append(mats[original.name])
        data.transform(scale @ parent.matrix_world.inverted() @ evaluated.matrix_world)
        batches[parent].append(data)
    target=bpy.data.scenes.new("export")
    bpy.context.window.scene=target
    asset=empty(scene.name+"_asset",target.collection)
    manifest={"file":scene.name+".glb","nodes":[]}
    for parent,meshes in batches.items():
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
        manifest["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    path=OUT/"realtime-candidate"
    path.mkdir(exist_ok=True)
    glb=path/manifest["file"]
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_cameras=False,
                             export_lights=False)
    manifest["bytes"]=glb.stat().st_size
    manifest["triangles"]=sum(node["triangles"] for node in manifest["nodes"])
    return manifest


default=bpy.context.scene
scenes=[
    shot("pcie-latch",pcie,(4,-10,9.5),(.15,.13,.55),12.1,-.23),
    shot("gpu-bracket",bracket,(8,-13,10),(0,.4,-2.2),9.7,-6.48),
]
bpy.context.window.scene=scenes[0]
bpy.data.scenes.remove(default)
for scene in scenes:
    scene.render.threads=2
    scene.cycles.samples=16
    scene.render.resolution_x=1280
    scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"pcie-retention.blend"))
for scene in scenes:
    bpy.context.window.scene=scene
    bpy.ops.render.render(write_still=True)
manifest={"units":"meters","up":"+Y","assets":[export(scene) for scene in scenes]}
(OUT/"realtime-candidate"/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
