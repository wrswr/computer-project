"""Notebook keyboard with scissor switch layers and a separate FFC/ZIF connector."""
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
from make_assets import box, empty, material, mesh, shot, cap, tubes

key_mat=material("Matte charcoal keycap polymer",(.036,.044,.057),.04,.55,.17)
steel=material("Stamped keyboard backing steel",(.44,.49,.55),.83,.32,.12)
frame_mat=material("Black keyboard lattice",(.022,.028,.035),.04,.51,.14)
scissor_mat=material("Ivory POM scissor mechanism",(.60,.66,.64),.03,.53,.11)
dome_mat=material("Soft translucent silicone dome",(.42,.52,.48),.02,.64,.13)
film_mat=material("Gray flexible keyboard membrane",(.16,.22,.24),.09,.52,.10)
gold=material("Plated FFC mating contacts",(.79,.48,.13),.86,.25)
polyimide=material("Amber polyimide flex circuit",(.51,.22,.043),.06,.44,.12)
blue=material("Blue FFC stiffener",(.037,.19,.44),.05,.47)
black=material("Fine pitch LCP connector",(.024,.031,.041),.03,.48)
pcb=material("Notebook board solder mask",(.018,.076,.052),.15,.48)
ink=material("Off-white key legend",(.70,.76,.78),.02,.72)


def label(body,pos,size,group,parent,mat=ink):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.align_x="CENTER"
    data.align_y="CENTER"
    data.materials.append(mat)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos
    return obj


ROWS=[
    [("Esc",1),*[(f"F{i}",1) for i in range(1,13)],("Del",1)],
    [("~",1),*[(str(i),1) for i in range(1,10)],("0",1),("-",1),("=",1),("Back",1.7)],
    [("Tab",1.4),*[(c,1) for c in "QWERTYUIOP"],("[",1),("]",1),("\\",1.3)],
    [("Caps",1.7),*[(c,1) for c in "ASDFGHJKL"],(";",1),("'",1),("Enter",2.0)],
    [("Shift",2.1),*[(c,1) for c in "ZXCVBNM"],(",",1),(".",1),("/",1),("Shift",2.5)],
    [("Ctrl",1.3),("Fn",1),("Alt",1.2),("Space",6.0),("Alt",1.2),("Ctrl",1.2),("←",1),("↓",1),("→",1)]
]


def rubber_dome(group,root,lod):
    seg=14 if lod else 42
    sections=[(.57,0),(.50,.055),(.30,.15),(.20,.30),(.13,.34)]
    coords=[(r*cos(i*2*pi/seg),r*sin(i*2*pi/seg),z) for r,z in sections for i in range(seg)]
    faces=[(q*seg+i,q*seg+(i+1)%seg,(q+1)*seg+(i+1)%seg,(q+1)*seg+i)
           for q in range(len(sections)-1) for i in range(seg)]
    faces.append(tuple(range((len(sections)-1)*seg,len(sections)*seg)))
    mesh("Molded silicone switching dome",coords,faces,dome_mat,group,root,smooth=True)


def scissor_frame(group,parent,width,depth,angle,lod,name):
    root=empty(name,group,parent=parent)
    root.rotation_euler.x=angle
    for x in (-width/2,width/2):
        box("Molded scissor side arm",(x,0,0),(.125,depth,.085),scissor_mat,group,root,.018)
    for y in (-depth/2,depth/2):
        box("Molded scissor crossbar",(0,y,0),(width,.125,.085),scissor_mat,group,root,.018)
    for x in (-width/2,width/2):
        pin=cap("Scissor pivot pin",.065,.14,(x,0,0),scissor_mat,group,root,10 if lod else 24)
        pin.rotation_euler.y=pi/2
    return root


def keyboard(group,lod):
    root=empty("keyboard assembly",group)
    backing=empty("backplate",group,parent=root)
    keys=empty("keys",group,parent=root)
    membrane=empty("membrane",group,(0,0,.075),root)
    box("Stamped keyboard support plate",(0,0,-.075),(28.4,10.85,.15),steel,group,backing,.11)
    box("Flexible contact membrane",(0,0,0),(27.9,10.42,.045),film_mat,group,membrane,.055)
    for x in (-14.18,14.18):
        box("Keyboard outer lattice rail",(x,0,.22),(.10,10.85,.40),frame_mat,group,backing,.028)
    for y in (-5.36,5.36):
        box("Keyboard lattice edge",(0,y,.22),(28.4,.12,.40),frame_mat,group,backing,.028)
    key_pitch=1.84
    sample=None
    for row,items in enumerate(ROWS):
        total=sum(units for _,units in items)*key_pitch
        cursor=-total/2
        for title,units in items:
            x=cursor+units*key_pitch/2
            cursor+=units*key_pitch
            y=4.44-row*1.78
            w=units*key_pitch-.10
            h=1.58 if row else 1.28
            if title=="G":
                sample=(x,y,w,h)
                continue
            box("Low profile keycap",(x,y,.44),(w,h,.31),key_mat,group,keys,.094 if not lod else .039)
            if title!="Space":
                label(title,(x,y,.598),.28 if len(title)==1 else .19,group,keys)
    if sample is None:
        return
    x,y,w,h=sample
    switch=empty("sample_switch",group,(x,y,.11),root)
    # The sample is expanded above its real cell for the macro image.
    keycap=empty("sample_keycap",group,(0,0,.33 if lod else 1.34),switch)
    box("Removable G keycap",(0,0,0),(w,h,.31),key_mat,group,keycap,.082)
    label("G",(0,0,.157),.30,group,keycap)
    if not lod:
        for ox in (-.55,.55):
            box("Underside snap tab",(ox,0,-.19),(.14,.40,.12),key_mat,group,keycap,.025)
    outer=empty("sample_scissor_outer",group,(0,0,.17 if lod else .77),switch)
    inner=empty("sample_scissor_inner",group,(0,0,.17 if lod else .58),switch)
    scissor_frame(group,outer,1.14,.99,.10 if lod else .35,lod,"outer_scissor_mesh")
    scissor_frame(group,inner,.84,.72,-.10 if lod else -.35,lod,"inner_scissor_mesh")
    dome=empty("sample_dome",group,(0,0,0 if lod else .18),switch)
    rubber_dome(group,dome,lod)
    for ox in (-.71,.71):
        box("Stamped mechanism hook",(ox,0,.03),(.12,.64,.085),steel,group,switch,.016)
    # Two conductive layers at the keyed cell remain visible when the sample is lifted.
    cap("Upper switch contact disk",.33,.014,(x,y,.104),gold,group,membrane,16 if lod else 36)
    if not lod:
        cap("Printed annular contact",.44,.012,(x,y,.113),black,group,membrane,36)
        for radius in (.12,.23,.33):
            pts=[(x+radius*cos(i*pi/18),y+radius*sin(i*pi/18),.124) for i in range(37)]
            tubes("Contact ink trace",[pts],.015,gold,group,membrane)


def ffc(group,lod):
    root=empty("keyboard flex connector assembly",group)
    socket=empty("socket",group,parent=root)
    contacts=empty("contacts",group,parent=root)
    ribbon=empty("ribbon",group,(0,-.14,.13) if lod else (0,-.69,.13),root)
    latch=empty("latch",group,(0,.17,.33),socket)
    if not lod:
        latch.rotation_euler.x=-pi*.48
    count=30
    pitch=.05
    width=1.67
    box("ZIF molded lower shell",(0,0,.075),(width,.46,.15),black,group,socket,.028)
    box("Fixed rear shell",(0,.18,.21),(width,.10,.25),black,group,socket,.019)
    for x in (-.785,.785):
        box("Connector end wall",(x,-.04,.22),(.10,.40,.28),black,group,socket,.025)
        box("Board mounting shell lug",(x,.13,.025),(.16,.14,.05),steel,group,socket,.012)
    for i in range(count):
        x=(i-(count-1)/2)*pitch
        if lod:
            box("Fine pitch spring contact",(x,-.02,.165),(.024,.18,.032),gold,group,contacts)
        else:
            tubes("Spring contact and solder tail",[[(x,.25,.023),(x,.16,.12),
                  (x,.00,.18),(x,-.075,.175),(x,-.14,.14)]],.010,gold,group,contacts)
    box("Flip-lock actuator bar",(0,-.16,-.095),(1.61,.30,.15),frame_mat,group,latch,.025)
    for x in (-.755,.755):
        pin=cap("Actuator hinge journal",.081,.12,(x,0,0),steel,group,latch,12 if lod else 30)
        pin.rotation_euler.y=pi/2
    box("Flat amber flex ribbon",(0,-.67,0),(1.54,1.45,.035),polyimide,group,ribbon,.015)
    box("Blue insertion stiffener",(0,-.17,.023),(1.57,.38,.047),blue,group,ribbon,.023)
    for i in range(count):
        x=(i-(count-1)/2)*pitch
        box("Exposed ribbon gold finger",(x,-.008,-.019),(.027,.20,.009),gold,group,ribbon)
    if not lod:
        for i in range(count):
            x=(i-(count-1)/2)*pitch
            box("Fine flex copper conductor",(x,-.75,.021),(.017,1.08,.005),gold,group,ribbon)
        ref=empty("Reference motherboard patch",group,parent=root)
        box("Board",(0,0,-.10),(2.70,2.15,.16),pcb,group,ref,.05)
        label("KB / FFC", (0,.72,-.015),.17,group,ref)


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
        if obj.type not in {"MESH","CURVE","FONT"}:
            continue
        parent=obj.parent
        if parent.name.startswith(("outer_scissor_mesh","inner_scissor_mesh")):
            parent=parent.parent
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
        data.transform(scale @ parent.matrix_world.inverted() @ evaluated.matrix_world)
        groups[parent].append(data)
    target=bpy.data.scenes.new("Export "+scene.name)
    bpy.context.window.scene=target
    asset=empty(scene.name+"_asset",target.collection)
    nodes={}
    result={"file":scene.name+".glb","nodes":[]}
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
    shot("notebook-keyboard",keyboard,(13,-20,28),(0,0,.25),31.4,-.25),
    shot("keyboard-ffc",ffc,(2.4,-5,5.8),(0,-.43,.25),3.6,-.20),
]
bpy.context.window.scene=scenes[0]
bpy.data.scenes.remove(default)
for scene in scenes:
    scene.render.threads=2
    scene.cycles.samples=11
    scene.render.resolution_x=1200
    scene.render.resolution_y=850
hero=scenes[0].collection.children["notebook-keyboard | HERO"]
switch=next(obj for obj in hero.objects if obj.name.startswith("sample_switch"))
macro_data=bpy.data.cameras.new("Key switch macro")
macro=bpy.data.objects.new("Key switch macro",macro_data)
scenes[0].collection.children["notebook-keyboard | STUDIO"].objects.link(macro)
target=switch.location+Vector((0,0,.55))
macro.location=target+Vector((3.5,-4.8,5.5))
macro.rotation_euler=(target-macro.location).to_track_quat("-Z","Y").to_euler()
macro_data.type="ORTHO"
macro_data.ortho_scale=4.1
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-keyboard.blend"))
for scene in scenes:
    bpy.context.window.scene=scene
    bpy.ops.render.render(write_still=True)
bpy.context.window.scene=scenes[0]
overall=scenes[0].camera
scenes[0].camera=macro
scenes[0].render.filepath="//scissor-switch.png"
bpy.ops.render.render(write_still=True)
scenes[0].camera=overall
manifest={"units":"meters","up":"+Y","assets":[export(scene) for scene in scenes]}
(OUT/"realtime-candidate"/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
