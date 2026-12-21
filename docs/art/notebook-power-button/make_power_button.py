"""Notebook capacitive-fingerprint power key, tactile switch and flex connector."""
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
from make_assets import box, cap, empty, material, mesh, ring, shot

black=material("Matte power key polymer",(.030,.038,.050),.07,.48,.18)
glass=material("Dark hard coated fingerprint sensor surface",(.061,.076,.100),.17,.31,.13)
glass.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value=.42
steel=material("Stamped steel retaining bracket",(.49,.54,.60),.86,.30,.14)
rubber=material("Silicone key return pad",(.037,.045,.053),.02,.74,.17)
pcb=material("Power button PCB solder mask",(.025,.082,.055),.18,.46,.15)
chip=material("Black capacitive controller molding",(.022,.026,.033),.06,.55)
gold=material("Gold-plated contacts",(.76,.45,.12),.85,.25)
polyimide=material("Amber flexible circuit",(.49,.21,.047),.05,.47,.10)
blue=material("Blue FFC end stiffener",(.033,.16,.38),.04,.47)
ink=material("Muted white marking",(.57,.64,.60),.02,.67)
light=material("Pale indicator lightpipe",(.39,.70,.78),.04,.31)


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
    cap("M1.6 screw shank",.072,.23,(0,0,-.088),steel,group,root,12 if lod else 32)
    cap("Low profile screw head",.163,.074,(0,0,.046),steel,group,root,16 if lod else 40)
    for angle in (0,pi/2):
        mark=box("Cross drive recess",(0,0,.087),(.202,.039,.005),black,group,root,.004)
        mark.rotation_euler.z=angle


def build(group,lod):
    root=empty("Power key assembly",group)
    bracket=empty("retaining_bracket",group,parent=root)
    # Retaining frame surrounds the key instead of covering the sensing face.
    for x in (-.89,.89):
        box("Stamped bracket side rail",(x,0,.13),(.26,1.69,.19),steel,group,bracket,.052)
    for y in (-.76,.76):
        box("Bracket cross rail",(0,y,.13),(1.78,.17,.19),steel,group,bracket,.038)
    for x in (-1.28,1.28):
        ring("Bracket open mounting ear",.091,.239,.12,(x,0,.09),
            steel,group,bracket,16 if lod else 44)
        bridge_x=-1.06 if x<0 else 1.06
        box("Bent mounting ear bridge",(bridge_x,0,.09),(.31,.45,.12),
            steel,group,bracket,.045)
    lower=empty("power_board",group,(0,0,.10),root)
    box("Power button PCB",(0,0,0),(1.60,1.47,.085),pcb,group,lower,.035)
    for x in (-.50,.50):
        box("Controller IC",(x,.38,.065),(.30,.29,.095),chip,group,lower,.019)
        for i in range(4):
            box("Soldered IC terminal",(x-.104+i*.068,.54,.050),(.029,.085,.035),
                gold,group,lower)
    switch=empty("tactile_switch",group,(0,-.02,.14),lower)
    box("Mechanical tactile switch body",(0,0,0),(.61,.60,.14),black,group,switch,.042)
    cap("Central tactile actuator",.146,.081,(0,0,.101),steel,group,switch,16 if lod else 36)
    for sign in (-1,1):
        box("Switch solder terminal",(sign*.30,0,-.041),(.18,.18,.046),
            gold,group,switch,.009)
    spring=empty("return_spring",group,(0,0,.31 if lod else .54),root)
    ring("Flexible key support dome",.21,.49,.12,(0,0,0),rubber,group,spring,
         20 if lod else 52)
    for x in (-.47,.47):
        box("Key travel guide",(x,0,.01),(.12,.50,.14),black,group,spring,.025)
    key=empty("keycap",group,(0,0,.48) if lod else (-.77,-.27,1.05),root)
    if not lod:
        key.rotation_euler.y=-pi/10
    box("Mechanical button cap body",(0,0,0),(1.48,1.48,.21),black,group,key,.115)
    sensor=empty("fingerprint_surface",group,(0,0,.115),key)
    box("Coated capacitive fingerprint sensor",(0,0,0),(1.20,1.20,.058),
        glass,group,sensor,.071)
    for x in (-.66,.66):
        box("Button guide side feature",(x,0,-.117),(.12,.66,.13),black,group,key,.019)
    box("Lightpipe housing",(0,-.70,.041),(.41,.066,.046),light,group,key,.02)
    # Flex cable joins the power-button module to a board-side connector.
    ffc=empty("board_cable_socket",group,(2.17,.34,.043),root)
    box("FPC connector floor",(0,0,.056),(.81,.36,.112),black,group,ffc,.021)
    box("Rear retaining wall",(0,.135,.136),(.81,.10,.18),black,group,ffc,.018)
    for x in (-.376,.376):
        box("Fixed side guide",(x,0,.135),(.058,.34,.18),black,group,ffc,.014)
    for i in range(12):
        x=(i-5.5)*.05
        box("Board-side fine pitch contact",(x,-.023,.124),
            (.023,.17,.022),gold,group,ffc)
    latch=empty("cable_latch",group,(0,.132,.206),ffc)
    if not lod:
        latch.rotation_euler.x=-pi*.45
    box("FPC flip-lock actuator",(0,-.13,-.04),(.78,.25,.099),
        black,group,latch,.022)
    for x in (-.355,.355):
        pin=cap("Actuator journal",.055,.088,(x,0,0),steel,group,latch,10 if lod else 24)
        pin.rotation_euler.y=pi/2
    ribbon=empty("fingerprint_flex",group,parent=root)
    # Flat flex has a continuous routed shape across the side of the key.
    path=[(.55,.31,.18),(.86,.27,.20),(1.08,.15,.20),(1.43,-.09,.19),
          (1.82,-.17,.19),(2.17,-.07 if lod else -.39,.17 if lod else .25)]
    verts=[]
    for x,y,z in path:
        for dy,dz in ((-.25,-.016),(.25,-.016),(.25,.016),(-.25,.016)):
            verts.append((x,y+dy,z+dz))
    faces=[(3,2,1,0)]
    for i in range(len(path)-1):
        faces.extend((i*4+j,i*4+(j+1)%4,(i+1)*4+(j+1)%4,(i+1)*4+j) for j in range(4))
    faces.append(tuple(range((len(path)-1)*4,len(path)*4)))
    mesh("Flexible routed amber circuit",verts,faces,polyimide,group,ribbon,.009 if not lod else 0)
    end=empty("ffc_end",group,(2.17,.03 if lod else -.37,.17 if lod else .25),ribbon)
    box("Blue cable insertion stiffener",(0,-.10,.018),(.67,.30,.041),blue,group,end,.015)
    for i in range(12):
        x=(i-5.5)*.05
        box("Fine gold FFC finger",(x,.052,-.017),(.027,.19,.010),gold,group,end)
    screw(group,root,"bracket_screw",(-1.28,0,.16 if lod else .71),lod)
    screw(group,root,"module_screw",(1.28,0,.16 if lod else .91),lod)
    if not lod:
        label("PWR",(-.73,-.57,.048),.12,group,lower)
        for i in range(8):
            x=-.63+i*.18
            box("Small passive component",(x,-.55,.059),(.071,.065,.039),
                chip,group,lower,.006)
        ref=empty("Reference mainboard patch",group,parent=root)
        box("Local motherboard patch",(2.17,.43,-.095),(1.60,1.32,.16),
            pcb,group,ref,.048)
        label("PWR / FPC",(1.60,.87,-.012),.12,group,ref)


def export(scene):
    lod=scene.collection.children["notebook-power-button | LOD"]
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
    target=bpy.data.scenes.new("Export power key")
    bpy.context.window.scene=target
    asset=empty("notebook_power_key_asset",target.collection)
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
        part.name="powerkey_"+parent.name.split(".")[0]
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
    path=folder/"notebook-power-button.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-power-button",build,(3.7,-5.7,7.2),(.36,.0,.50),5.5,-.20)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1280
scene.render.resolution_y=930
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-power-button.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
