"""Independent shielded front USB-C Key-A internal connector."""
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

steel=material("Stamped stainless shield",(.52,.57,.64),.91,.27,.13)
gold=material("Gold contact surface",(.82,.49,.13),.87,.24)
nylon=material("Dark connector LCP",(.027,.032,.041),.05,.48,.16)
rubber=material("Black cable overmold",(.021,.026,.032),.025,.57,.18)
pcb=material("Dark motherboard solder mask",(.018,.076,.052),.16,.48,.13)
ink=material("Pale marking",(.51,.60,.56),.04,.70)
PITCH=.080


def keyed_face(width,depth,chamfer):
    a,b=width/2,depth/2
    # Chamfers on one side distinguish the insertion orientation.
    return [(-a,-b+chamfer),(-a+chamfer,-b),(a-chamfer,-b),(a,-b+chamfer),
            (a,b),(-a,b)]


def shell(name,width,depth,inner_w,inner_d,height,center,group,parent,mat,chamfer=.055):
    coords=[]
    for w,d,z,c in ((width,depth,-height/2,chamfer),(width,depth,height/2,chamfer),
                    (inner_w,inner_d,height/2,chamfer*.8),(inner_w,inner_d,-height/2,chamfer*.8)):
        coords += [(x,y,z) for x,y in keyed_face(w,d,c)]
    n=6
    faces=[(q*n+i,q*n+(i+1)%n,((q+1)%4)*n+(i+1)%n,((q+1)%4)*n+i)
           for q in range(4) for i in range(n)]
    obj=mesh(name,coords,faces,mat,group,parent,.006)
    obj.location=center


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def build(group,lod):
    root=empty("type e assembly",group)
    receptacle=empty("header",group,parent=root)
    contacts=empty("header_contacts",group,parent=root)
    detent=empty("retention_springs",group,parent=root)
    plug=empty("plug",group,(0,0,.260) if lod else (.08,.65,.98),root)
    if not lod:
        plug.rotation_euler.x=-pi*.61
    cable=empty("cable",group,parent=plug)

    box("Insulating base on motherboard",(0,0,.075),(1.30,.52,.15),nylon,group,receptacle,.028)
    shell("External folded EMI shield",1.3,.52,1.19,.435,.43,(0,0,.355),
          group,receptacle,steel,.061)
    shell("Keyed socket inner housing",1.19,.435,1.125,.395,.39,(0,0,.331),
          group,receptacle,nylon,.061)
    for x in (-.58,.58):
        for y in (-.28,.28):
            box("Shield solder anchor",(x,y,.052),(.115,.112,.095),steel,group,receptacle,.009)
    for side in (-1,1):
        box("Spring contact carrier",(0,side*.144,.28),(.87,.067,.24),nylon,group,receptacle,.014)
        for i in range(10):
            x=(i-4.5)*PITCH
            if lod:
                box("Recessed spring contact",(x,side*.103,.29),(.040,.028,.20),
                    gold,group,contacts)
            else:
                tubes("Formed signal spring",[[(x,side*.14,.16),(x,side*.133,.24),
                     (x,side*.09,.31),(x,side*.116,.37),(x,side*.142,.42)]],
                     .016,gold,group,contacts)
                box("Surface mount tail",(x,side*.269,.035),(.039,.067,.018),
                    gold,group,contacts,.004)
        for x in (-.485,.485):
            spring=box("Shield locking spring", (x,side*.204,.40),(.115,.034,.19),
                       steel,group,detent,.012)
            spring.rotation_euler.x=side*pi/16

    # The cable end has a matching asymmetric metal nose and dense contact blade.
    shell("Metal mating shield",1.10,.375,1.026,.307,.310,(0,0,.155),
          group,plug,steel,.079)
    box("Internal contact blade",(0,0,.146),(.845,.115,.292),nylon,group,plug,.019)
    for side in (-1,1):
        for i in range(10):
            x=(i-4.5)*PITCH
            box("Gold signal pad",(x,side*.061,.132),(.041,.014,.235),
                gold,group,plug,.003 if not lod else 0)
        for x in (-.485,.485):
            box("Inward locking ridge",(x,side*.159,.216),(.101,.018,.057),
                steel,group,plug,.008)
    box("Cable housing",(0,0,.487),(1.34,.66,.354),rubber,group,plug,.086)
    for side in (-1,1):
        for i in range(4 if not lod else 2):
            x=-.48+i*(.32 if not lod else .96)
            box("Molded grip ridge",(x,side*.331,.47),(.103,.04,.163),nylon,group,plug,.011)
    box("Strain relief",(0,0,.701),(.98,.51,.17),rubber,group,cable,.065)
    for i in range(4 if not lod else 2):
        box("Flexible cable rib",(0,0,.78+i*.083),(.80,.43,.065),
            rubber,group,cable,.024)
    tubes("Flat shielded front panel cable", [[(0,0,.93),(.01,-.02,1.08),
           (.09,-.04,1.25),(.24,-.06,1.40),(.44,-.08,1.55),(.70,-.10,1.68)]],
          .16,rubber,group,cable,lod)
    if not lod:
        ref=empty("Motherboard patch",group,parent=root)
        box("PCB",(0,0,-.10),(2.04,1.38,.18),pcb,group,ref,.055)
        label("FRONT USB-C",(-.67,-.49,.002),.122,group,ref)
        label("A",(-.68,.40,.002),.10,group,ref)
        for x in (-.80,.80):
            for k in range(4):
                box("Nearby SMT passive",(x,-.27+k*.18,.037),(.075,.065,.07),
                    nylon,group,ref,.008)


def export(scene):
    lod=scene.collection.children["type-e | LOD"]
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
    target=bpy.data.scenes.new("Export Type E")
    bpy.context.window.scene=target
    asset=empty("type_e_asset",target.collection)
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
        part.name="type_e_"+parent.name.split(".")[0]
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
    file=folder/"type-e.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                            export_yup=True,export_animations=False,export_lights=False,
                            export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("type-e",build,(2.6,-5.8,5.6),(.12,.36,.66),3.62,-.20)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"type-e.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
