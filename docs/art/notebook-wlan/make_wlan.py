"""M.2 2230 WLAN card, antenna snap connectors and retaining bracket."""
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

pcb=material("WLAN green solder mask",(.020,.101,.060),.17,.38,.15)
fr4=material("Exposed laminate",(.26,.18,.08),.04,.56)
gold=material("Gold mating contacts",(.79,.47,.12),.85,.25)
steel=material("Nickel shield and stamped bracket",(.48,.54,.62),.87,.29,.12)
black=material("Black connector polymer",(.027,.032,.041),.04,.48,.13)
white=material("Off-white antenna insulation",(.72,.74,.73),.01,.60,.12)
wire=material("Black coaxial insulation",(.022,.028,.033),.03,.54,.13)
chip=material("RF IC epoxy",(.026,.029,.035),.06,.57)
label_mat=material("Matte identification film",(.62,.67,.63),.02,.68,.10)
ink=material("Dark identification print",(.029,.039,.038),.02,.72)
host=material("Notebook board solder mask",(.015,.059,.045),.17,.45)
KEY=-.39
GAP=.10


def label(body,pos,size,group,parent,mat=ink):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(mat)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def outline_card(group,parent):
    outline=[(-1.1,0),(KEY-GAP,0),(KEY-GAP,.30),(KEY+GAP,.30),
             (KEY+GAP,0),(1.1,0),(1.1,2.91),(1.01,3),(.19,3)]
    outline += [(.19*cos(i*pi/18),3-.19*sin(i*pi/18)) for i in range(1,19)]
    outline += [(-1.01,3),(-1.1,2.91)]
    n=len(outline)
    coordinates=[(x,y,z) for z in (-.05,.05) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,n*2))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    obj=mesh("22 x 30 mm WLAN PCB with E-key and retaining recess",
             coordinates,faces,pcb,group,parent,.009)
    obj.data.materials.append(fr4)
    for face in list(obj.data.polygons)[2:]:
        face.material_index=1


def positions(side):
    return [-.925+i*.05+side*.025 for i in range(38-side)
            if abs(-.925+i*.05+side*.025-KEY)>.107]


def antenna(group,root,card,name,x,y,lod,mat):
    terminal=empty(name+"_socket",group,(x,y,.083),card)
    # Separate dielectric and coaxial center contact within the circular shell.
    box("Grounded antenna socket foot",(0,0,0),(.185,.185,.035),steel,group,terminal,.018)
    ring("Circular RF outer contact",.052,.098,.058,(0,0,.042),
         gold,group,terminal,12 if lod else 40)
    ring("Inner insulating ring",.018,.050,.028,(0,0,.035),
         black,group,terminal,12 if lod else 36)
    cap("RF signal contact",.016,.038,(0,0,.042),gold,group,terminal,10 if lod else 24)
    # In the default card pose, its socket is aligned with the removable antenna head.
    pos=(x,y-.23,.445) if lod else (x+(.09 if name=="main" else -.09),y-.15,1.28)
    head=empty(name+"_plug",group,pos,root)
    ring("Snap on coaxial cable plug shell",.094,.116,.063,(0,0,-.023),
         steel,group,head,16 if lod else 48)
    cap("Shield crimp cap",.112,.032,(0,0,.024),steel,group,head,16 if lod else 48)
    box("Coax cable exit collar",(0,.125,.005),(.105,.19,.09),steel,group,head,.024)
    lead=empty(name+"_cable",group,parent=head)
    route=[(0,.18,0),(.01,.35,.01),(.04,.49,.02),(.13,.70,.025),
           (.24,.90,.06),(.36,1.06,.08),(.57,1.24,.13)]
    tubes("Antenna micro-coaxial lead",[route],.0405,mat,group,lead,lod)


def build(group,lod):
    root=empty("WLAN card assembly",group)
    socket=empty("m2_socket",group,parent=root)
    box("E-key slot lower housing",(0,-.16,.10),(2.29,.55,.20),black,group,socket,.035)
    box("E-key slot upper shroud",(0,-.25,.414),(2.29,.40,.10),black,group,socket,.024)
    box("Socket rear wall",(0,-.43,.27),(2.29,.10,.29),black,group,socket,.02)
    for x in (-1.09,1.09):
        box("Guide sidewall",(x,-.16,.275),(.10,.54,.28),black,group,socket,.018)
    box("E-key locating bridge",(KEY,-.13,.27),(.166,.22,.27),black,group,socket,.01)
    for row in (0,1):
        for x in positions(row):
            box("Slot spring contact",(x,-.16,.235+row*.075),(.022,.23,.025),
                gold,group,socket,.003 if not lod else 0)
    post=empty("mounting_post",group,(0,2.77,0),root)
    cap("Hex support base",.21,.12,(0,0,.06),steel,group,post,6)
    ring("Threaded stand-off",.102,.175,.11,(0,0,.175),steel,group,post,16 if lod else 40)
    card=empty("card",group,(0,-.23,.29),root)
    if not lod:
        card.rotation_euler.x=pi/12
    outline_card(group,card)
    for side in (0,1):
        for x in positions(side):
            z=.052 if side else -.052
            if lod:
                coords=[(x-.014,.019,z),(x+.014,.019,z),(x+.014,.36,z),(x-.014,.36,z)]
                mesh("WLAN card gold finger",coords,[(0,1,2,3) if side else (3,2,1,0)],
                     gold,group,card)
            else:
                box("Gold card contact",(x,.19,z),(.028,.34,.008),gold,group,card,.002)
    box("Stamped RF shield housing",(0,1.32,.142),(1.87,1.31,.184),steel,group,card,.039)
    box("Identification label",(0,1.31,.237),(1.72,1.10,.009),label_mat,group,card,.019)
    if not lod:
        label("WLAN / 6E",(-.73,1.50,.244),.14,group,card)
        label("M.2 2230   KEY E",(-.73,1.23,.244),.10,group,card)
        label("TRAINING SAMPLE",(-.73,1.02,.244),.078,group,card)
        for i in range(8):
            box("Visible RF passive",(-.8+i*.23,.56,.091),(.08,.065,.082),chip,group,card,.008)
        label("MAIN",(-.83,2.21,.055),.087,group,card)
        label("AUX",(.48,2.21,.055),.087,group,card)
    antenna(group,root,card,"main",-.61,2.51,lod,white)
    antenna(group,root,card,"aux",.61,2.51,lod,wire)
    bracket=empty("retaining_bracket",group,(0,2.77,.43 if lod else 1.29),root)
    ring("Bracket retaining screw eye",.125,.255,.075,(0,0,0),steel,group,bracket,16 if lod else 40)
    for sign in (-1,1):
        box("Stamped bracket wing",(sign*.42,-.06,0),(.65,.30,.075),steel,group,bracket,.047)
        box("Antenna restraint return",(sign*.67,-.07,-.075),(.16,.30,.18),steel,group,bracket,.032)
    screw=empty("retaining_screw",group,(0,2.77,.49 if lod else 1.55),root)
    cap("M2 screw stem",.092,.28,(0,0,-.12),steel,group,screw,12 if lod else 32)
    cap("Screw head",.205,.095,(0,0,.050),steel,group,screw,16 if lod else 40)
    for angle in (0,pi/2):
        cross=box("Cross recess",(0,0,.103),(.25,.046,.008),black,group,screw,.006)
        cross.rotation_euler.z=angle
    if not lod:
        ref=empty("Reference motherboard",group,parent=root)
        box("Mainboard local area",(0,1.12,-.12),(3.3,3.94,.20),host,group,ref,.06)
        label("WLAN 2230",(-1.44,-.68,-.015),.14,group,ref,label_mat)


def export(scene):
    lod=scene.collection.children["notebook-wlan | LOD"]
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
    target=bpy.data.scenes.new("Export WLAN")
    bpy.context.window.scene=target
    asset=empty("notebook_wlan_asset",target.collection)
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
        part.name="wlan_"+parent.name.split(".")[0]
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
    path=folder/"notebook-wlan.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-wlan",build,(3.0,-5.0,6.8),(0,1.37,.65),5.25,-.22)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-wlan.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
