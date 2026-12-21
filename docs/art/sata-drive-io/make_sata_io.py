"""Editable 2.5-inch drive, SATA L-key data and power connector candidate."""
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
from make_assets import box, empty, material, mesh, shot, tubes, cap, ring

metal=material("Graphite anodized SSD enclosure",(.075,.092,.113),.78,.34,.15)
black=material("Black injection-molded connector",(.023,.028,.035),.04,.46,.16)
rubber=material("Cable overmold",(.018,.023,.029),.04,.63,.18)
steel=material("Steel latch and screws",(.52,.57,.65),.87,.26,.11)
gold=material("SATA gold plated blades",(.83,.49,.12),.86,.25)
pcb=material("Green SSD substrate",(.024,.087,.054),.15,.44)
datawire=material("Dark red SATA jacket",(.24,.027,.035),.08,.44,.14)
ink=material("Pale industrial marking",(.48,.57,.61),.05,.70)
PITCH=.127


def label(body,pos,size,group,parent,rotate=0):
    text=bpy.data.curves.new(body,"FONT")
    text.body=body
    text.size=size
    text.materials.append(ink)
    obj=bpy.data.objects.new(body,text)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos
    obj.rotation_euler.x=rotate


def l_outline(width,thickness,hook):
    a,b=width/2,thickness/2
    return [(-a,-b),(a,-b),(a,b),(-a+hook,b),(-a+hook,b+.11),(-a,b+.11)]


def blade(name,width,depth,group,parent):
    outline=l_outline(width,.115,.112)
    n=len(outline)
    coords=[(x,y,z) for z in (0,depth) for x,y in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return mesh(name,coords,faces,black,group,parent,.008)


def receptacle(name,width,group,parent):
    inner=l_outline(width+.055,.166,.137)
    outer=[(-width/2-.145,-.205),(width/2+.145,-.205),
           (width/2+.145,.302),(-width/2+.17,.302),
           (-width/2+.075,.302),(-width/2-.145,.302)]
    coords=[]
    for outline,z in ((outer,0),(outer,.46),(inner,.46),(inner,0)):
        coords.extend((x,y,z) for x,y in outline)
    n=len(inner)
    faces=[(q*n+i,q*n+(i+1)%n,((q+1)%4)*n+(i+1)%n,((q+1)%4)*n+i)
           for q in range(4) for i in range(n)]
    return mesh(name,coords,faces,black,group,parent,.010)


def flat_data_cable(group,parent,lod):
    path=[(0,0,.81),(0,0,1.06),(.03,-.017,1.27),(.15,-.04,1.53),
          (.37,-.065,1.75),(.70,-.10,1.93),(1.05,-.14,2.02)]
    verts=[]
    for x,y,z in path:
        for dx,dy in ((-.33,-.06),(.33,-.06),(.33,.06),(-.33,.06)):
            verts.append((x+dx,y+dy,z))
    faces=[(3,2,1,0)]
    for row in range(len(path)-1):
        faces.extend((row*4+i,row*4+(i+1)%4,(row+1)*4+(i+1)%4,(row+1)*4+i) for i in range(4))
    faces.append(tuple(range((len(path)-1)*4,len(path)*4)))
    mesh("Flat red SATA data cable jacket",verts,faces,datawire,group,parent,.016 if not lod else 0)


def cable_end(group,root,name,x,count,lod):
    width=(count-1)*PITCH+.20
    plug=empty(name+"_plug",group,(x,0,.26) if lod else (x,.85,1.20+(count==15)*.10),root)
    if not lod:
        plug.rotation_euler.x=-pi*.61
    lead=empty(name+"_cable",group,parent=plug)
    receptacle("Hollow L-shaped mating nose",width,group,plug)
    for i in range(count):
        xx=(i-(count-1)/2)*PITCH
        if lod:
            box("Female recessed contact",(xx,.103,.235),(.077,.025,.29),gold,group,plug)
        else:
            tubes("Curved spring terminal", [[(xx,.118,.09),(xx,.09,.21),
                  (xx,.107,.30),(xx,.128,.40)]],.018,gold,group,plug)
    box("Molded plug back",(0,.045,.64),(width+.32,.51,.35),black,group,plug,.066)
    for i in range(6 if count==15 else 3):
        xx=(-.38+i*.152) if count==15 else (-.24+i*.24)
        box("Strain relief slot",(xx,.304,.65),(.066,.040,.193),rubber,group,plug,.013)
    box("Cable exit overmold",(0,.045,.86),(width*.85,.39,.20),rubber,group,lead,.048)
    if count==7:
        # Common example with a spring-lock data cable.
        latch=empty("data_latch",group,(0,.306,.57),plug)
        box("Spring clip release", (0,.045,-.08),(.61,.071,.45),steel,group,latch,.027)
        box("Locking clip hook",(0,-.01,-.315),(.43,.075,.092),steel,group,latch,.018)
        flat_data_cable(group,lead,lod)
    else:
        for i in range(5):
            xx=(i-2)*.28
            line=[(xx,0,.89),(xx,0,1.08),(xx-.013,-.01,1.29),
                  (xx-.06,-.033,1.53),(xx-.21,-.06,1.76),
                  (xx-.47,-.10,1.96),(xx-.69,-.13,2.06)]
            tubes("Individual insulated power lead",[line],.093,rubber,group,lead,lod)
    return width


def build(group,lod):
    root=empty("SATA drive edge assembly",group)
    drive=empty("drive",group,parent=root)
    edge=empty("connector_blades",group,parent=drive)
    contacts=empty("contacts",group,parent=drive)
    # 2.5-inch training enclosure: 70 x 100 x 7 mm.
    box("Anodized drive bottom shell",(-.48,0,-5.01),(7.0,.70,9.96),metal,group,drive,.10)
    box("Front edge molded end plate",(-.48,0,-.058),(7.0,.64,.17),black,group,drive,.025)
    for x,count in ((1.13,7),(-.72,15)):
        width=(count-1)*PITCH+.20
        local=empty("drive_blade",group,(x,0,0),edge)
        blade("Drive keyed L tongue",width,.53,group,local)
        for i in range(count):
            xx=x+(i-(count-1)/2)*PITCH
            length=.322 if i%4 else .414
            box("Exposed plated drive contact",(xx,.061,.53-length/2),
                (.079,.010,length),gold,group,contacts,.003 if not lod else 0)
        box("Drive connector base land",(x,0,-.018),(width+.17,.37,.18),
            black,group,edge,.018)
    for x in (-3.38,2.35):
        for z in (-1.20,-8.70):
            screw=cap("Enclosure fastener",.153,.042,(x,-.362,z),steel,group,drive,16 if lod else 32)
            screw.rotation_euler.x=pi/2
            if not lod:
                mark=box("Fastener slot",(x,-.388,z),(.162,.010,.026),black,group,drive,.004)
    cable_end(group,root,"data",1.13,7,lod)
    cable_end(group,root,"power",-.72,15,lod)
    if not lod:
        ref=empty("Drive edge markings",group,parent=drive)
        label("SATA  /  DATA",(.54,-.365,-.37),.123,group,ref,pi/2)
        label("POWER",(-1.12,-.365,-.37),.143,group,ref,pi/2)
        box("Unbranded inset drive label",(-.48,-.36,-2.8),(5.86,.024,3.65),black,group,ref,.047)
        label("2.5 SSD",(-2.99,-.382,-1.71),.40,group,ref,pi/2)


def export(scene):
    lod=scene.collection.children["sata-drive-io | LOD"]
    lod.hide_viewport=False
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    scale=Matrix.Scale(.01,4)
    groups=defaultdict(list)
    mats={}
    for obj in lod.objects:
        if obj.type not in {"MESH","CURVE"}:
            continue
        parent=obj.parent
        if parent.name.startswith("drive_blade"):
            parent=parent.parent
        evaluated=obj.evaluated_get(graph)
        data=bpy.data.meshes.new_from_object(evaluated,depsgraph=graph)
        original=list(data.materials)
        data.materials.clear()
        for old in original:
            if old.name not in mats:
                mat=bpy.data.materials.new(old.name+" realtime")
                mat.use_nodes=True
                for prop in ("Base Color","Metallic","Roughness"):
                    mat.node_tree.nodes["Principled BSDF"].inputs[prop].default_value=old.node_tree.nodes["Principled BSDF"].inputs[prop].default_value
                mats[old.name]=mat
            data.materials.append(mats[old.name])
        data.transform(scale @ parent.matrix_world.inverted() @ evaluated.matrix_world)
        groups[parent].append(data)
    target=bpy.data.scenes.new("Export SATA")
    bpy.context.window.scene=target
    asset=empty("sata_drive_asset",target.collection)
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
        part.name="sata_"+parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        nodes[parent]=part
        result["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    # Save absolute transforms before building the node hierarchy.
    transforms={source:part.matrix_basis.copy() for source,part in nodes.items()}
    for source,part in nodes.items():
        if source.parent in nodes:
            parent=nodes[source.parent]
            part.parent=parent
            part.matrix_basis=transforms[source.parent].inverted() @ transforms[source]
    folder=OUT/"realtime-candidate"
    folder.mkdir(exist_ok=True)
    file=folder/"sata-drive-io.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,
                             export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("sata-drive-io",build,(3.8,-7.2,7.8),(-.25,.08,.48),5.5,-10.26)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"sata-drive-io.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
