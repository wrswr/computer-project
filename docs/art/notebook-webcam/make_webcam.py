"""Notebook camera/microphone board, privacy shutter and flex connector."""
from collections import defaultdict
from pathlib import Path
from math import pi, sin, cos
import json
import sys

import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot

pcb=material("Green camera module solder mask",(.020,.095,.057),.16,.43,.15)
fr4=material("Exposed PCB laminate",(.25,.17,.078),.03,.57)
black=material("Matte optical housing plastic",(.020,.026,.034),.04,.51,.15)
bezel=material("Textured notebook display bezel",(.042,.052,.068),.08,.55,.18)
steel=material("Shield and plated package",(.48,.53,.60),.86,.30,.15)
gold=material("Gold signal contact",(.77,.44,.12),.86,.25)
glass=material("Deep cyan optical lens coating",(.026,.095,.135),.55,.13,.04)
glass.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value=.85
red=material("Muted privacy indicator red",(.39,.025,.038),.05,.46)
silicone=material("Acoustic sealing foam",(.033,.039,.044),.02,.78,.16)
chip=material("Black controller epoxy",(.025,.029,.034),.06,.54)
film=material("Amber flexible circuit",(.49,.23,.042),.04,.48,.10)
blue=material("Blue cable end stiffener",(.035,.15,.37),.04,.47)
ink=material("Muted white module silkscreen",(.57,.64,.59),.02,.68)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def lens_surface(group,parent,lod):
    count=24 if lod else 64
    sections=[(.159,.245),(.136,.271),(.092,.293),(.039,.304),(.003,.307)]
    vertices=[(r*cos(i*2*pi/count),r*sin(i*2*pi/count),z)
              for r,z in sections for i in range(count)]
    faces=[(q*count+i,q*count+(i+1)%count,(q+1)*count+(i+1)%count,(q+1)*count+i)
           for q in range(len(sections)-1) for i in range(count)]
    faces.append(tuple(range((len(sections)-1)*count,len(sections)*count)))
    mesh("Curved coated optical lens",vertices,faces,glass,group,parent,smooth=True)


def microphone(group,board,name,x,lod):
    root=empty(name,group,(x,0,.048),board)
    box("MEMS microphone package base",(0,0,.024),(.40,.30,.048),black,group,root,.016)
    # Small visible sound inlet with open concentric port and a dark cavity.
    for sign in (-1,1):
        box("Microphone metal shell side",(sign*.16,0,.072),(.08,.30,.08),
            steel,group,root,.009)
        box("Microphone metal shell edge",(0,sign*.119,.072),(.26,.062,.08),
            steel,group,root,.009)
    ring("MEMS acoustic port rim",.028,.113,.025,(0,0,.104),
         steel,group,root,14 if lod else 40)
    cap("Dark recessed acoustic cavity",.027,.009,(0,0,.062),black,group,root,14 if lod else 32)
    ring("Acoustic sealing foam",.051,.157,.045,(0,0,.145),
         silicone,group,root,18 if lod else 48)
    for sign in (-1,1):
        box("Grounded microphone solder terminal",(sign*.17,.12,-.004),
            (.065,.08,.013),gold,group,root)


def build(group,lod):
    root=empty("Camera module assembly",group)
    module=empty("camera_board",group,parent=root)
    box("Thin camera board laminate",(0,0,0),(5.72,.88,.095),pcb,group,module,.039)
    for x in (-2.74,2.74):
        ring("Plated mounting eye",.104,.18,.10,(x,.57,0),fr4,group,module,
             16 if lod else 40)
        ring("Mount ground land",.104,.155,.016,(x,.57,.053),gold,group,module,
             16 if lod else 36)
    camera=empty("lens_module",group,(0,0,.048),module)
    box("Camera sensor package",(0,0,.061),(.66,.64,.122),black,group,camera,.059)
    cap("Molded optical barrel",.276,.145,(0,0,.151),black,group,camera,
        24 if lod else 64)
    ring("Front lens rim",.161,.240,.075,(0,0,.235),black,group,camera,
         24 if lod else 64)
    ring("Optical inner surround",.129,.158,.025,(0,0,.263),steel,group,camera,
         20 if lod else 48)
    lens_surface(group,camera,lod)
    microphone(group,module,"microphone_left",-1.70,lod)
    microphone(group,module,"microphone_right",1.70,lod)
    box("Camera control processor",(-.88,0,.106),(.42,.39,.116),chip,group,module,.025)
    cap("Small status indicator lens",.058,.034,(.62,.04,.079),red,group,module,12 if lod else 36)
    for i in range(10 if lod else 18):
        x=-2.36+i*(.47 if lod else .25)
        box("Surface mount passive",(x,-.31,.071),(.072,.048,.052),
            black,group,module,.006 if not lod else 0)
        if not lod:
            for sign in (-1,1):
                box("Solder terminal",(x+sign*.031,-.31,.069),(.023,.053,.035),
                    steel,group,module,.003)
    connector=empty("cable_header",group,(2.38,-.075,.051),module)
    box("Low profile flex cable connector base",(0,0,.040),(.78,.34,.080),
        black,group,connector,.017)
    box("Connector rear wall",(0,.13,.104),(.78,.084,.152),black,group,connector,.015)
    for x in (-.358,.358):
        box("Connector guide end wall",(x,.0,.11),(.065,.31,.14),
            black,group,connector,.014)
    for i in range(12):
        x=(i-5.5)*.05
        box("Fine camera cable contact",(x,-.03,.090),(.022,.18,.018),
            gold,group,connector)
    latch=empty("cable_lock",group,(0,.125,.164),connector)
    if not lod:
        latch.rotation_euler.x=-pi*.46
    box("Camera cable flip lock",(0,-.13,-.046),(.74,.26,.096),black,group,latch,.019)
    for x in (-.345,.345):
        pin=cap("Actuator pivot pin",.050,.078,(x,0,0),steel,group,latch,10 if lod else 24)
        pin.rotation_euler.y=pi/2
    cable=empty("flex_cable",group,(2.38,-.27,.14) if lod else (2.38,-.67,.26),root)
    box("Flexible camera cable tab",(0,-.53,0),(.63,1.10,.027),film,group,cable,.013)
    box("Cable insertion stiffener",(0,-.105,.016),(.67,.27,.032),blue,group,cable,.015)
    for i in range(12):
        x=(i-5.5)*.05
        box("Exposed FFC contact finger",(x,-.013,-.015),(.025,.17,.009),
            gold,group,cable)
        if not lod:
            box("Fine copper ribbon trace",(x,-.56,.015),(.016,.74,.005),gold,group,cable)
    holder=empty("privacy_bezel",group,(0,0,.43) if lod else (0,1.10,.78),root)
    # The partial display bezel has three real apertures and a slider pocket.
    for y in (-.45,.45):
        box("Bezel long molding rail",(0,y,0),(5.95,.17,.14),bezel,group,holder,.034)
    for x,w in ((-2.41,1.28),(-.90,1.18),(.90,1.18),(2.41,1.28)):
        box("Bezel divider section",(x,0,0),(w,.77,.14),bezel,group,holder,.032)
    for x,r in ((-1.70,.085),(0,.279),(1.70,.085)):
        ring("Bezel optical or acoustic aperture rim",r,r+.075,.14,
             (x,0,0),bezel,group,holder,20 if lod else 56)
    for y in (-.32,.32):
        box("Privacy shutter guide track",(0.27,y,.09),(1.20,.085,.070),
            black,group,holder,.022)
    slider=empty("privacy_slider",group,(.57,0,.10),holder)
    box("Opaque lens shutter plate",(0,0,0),(.57,.57,.09),
        black,group,slider,.047)
    box("Privacy state indicator",(0,0,.053),(.36,.36,.012),
        red,group,slider,.033)
    box("User sliding tab",(0,.35,.05),(.43,.24,.10),
        bezel,group,slider,.029)
    if not lod:
        label("CAM / MIC",(-.63,.26,.049),.112,group,module)
        label("L",(-1.94,.23,.049),.083,group,module)
        label("R",(1.47,.23,.049),.083,group,module)
    for i,x in enumerate((-2.74,2.74),1):
        screw=empty("mount_screw_"+str(i),group,(x,.57,.075 if lod else .51),root)
        cap("Small camera mount screw stem",.071,.24,(0,0,-.09),steel,group,screw,12 if lod else 30)
        cap("Camera mount screw head",.166,.073,(0,0,.046),steel,group,screw,16 if lod else 40)
        for a in (0,pi/2):
            cross=box("Cross recess",(0,0,.087),(.20,.039,.005),black,group,screw,.004)
            cross.rotation_euler.z=a


def export(scene):
    lod=scene.collection.children["notebook-webcam | LOD"]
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
    target=bpy.data.scenes.new("Export webcam")
    bpy.context.window.scene=target
    asset=empty("notebook_webcam_asset",target.collection)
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
        part.name="webcam_"+parent.name.split(".")[0]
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
    path=folder/"notebook-webcam.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-webcam",build,(3.9,-7.2,9.4),(0,.22,.46),7.9,-.20)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1320
scene.render.resolution_y=900
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-webcam.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
