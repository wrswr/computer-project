"""DDR5 laptop SO-DIMM and low-profile side-retention socket."""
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

pcb=material("Emerald black solder mask",(.018,.109,.064),.20,.37,.16)
fr4=material("Exposed fiberglass edge",(.25,.17,.068),.04,.58)
gold=material("Hard gold plated pads",(.81,.48,.12),.85,.24)
steel=material("Stamped spring steel",(.53,.57,.64),.87,.29,.13)
black=material("Dark slot LCP",(.024,.030,.039),.06,.47,.17)
chip=material("Molded DRAM epoxy",(.023,.026,.033),.06,.54,.17)
ceramic=material("MLCC dielectric",(.46,.32,.14),.10,.49)
host=material("Laptop board mask",(.018,.045,.045),.16,.50,.15)
ink=material("Muted component marks",(.42,.50,.46),.02,.70)
KEY=-.125
positions=[-3.32+i*.05 for i in range(134) if abs(-3.32+i*.05-KEY)>.067]


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def pcb_outline(group,parent):
    points=[(-3.48,.07),(-3.41,0),(KEY-.05,0),(KEY-.05,.40),
            (KEY+.05,.40),(KEY+.05,0),(3.41,0),(3.48,.07),
            (3.48,2.32),(3.30,2.32),(3.30,2.55),(3.48,2.55),
            (3.48,2.94),(3.42,3.0),(-3.42,3.0),(-3.48,2.94),
            (-3.48,2.55),(-3.30,2.55),(-3.30,2.32),(-3.48,2.32)]
    n=len(points)
    vertices=[(x,y,z) for z in (-.060,.060) for x,y in points]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    obj=mesh("69.6 x 30 mm DDR5 PCB with actual side notches",vertices,faces,pcb,group,parent,.008)
    obj.data.materials.append(fr4)
    for poly in list(obj.data.polygons)[2:]:
        poly.material_index=1


def build(group,lod):
    root=empty("SO DIMM socket assembly",group)
    slot=empty("socket",group,parent=root)
    contact=empty("socket_contacts",group,parent=root)
    box("Molded socket lower bed",(0,-.14,.105),(7.20,.71,.21),black,group,slot,.033)
    box("Recessed upper shroud",(0,-.30,.432),(7.20,.40,.15),black,group,slot,.028)
    box("Rear wall",(0,-.48,.30),(7.20,.10,.40),black,group,slot,.018)
    for x in (-3.54,3.54):
        box("End guide",(x,-.18,.30),(.16,.61,.40),black,group,slot,.022)
    box("DDR5 asymmetric locating bridge",(KEY,-.035,.275),(.080,.32,.31),black,group,slot,.009)
    for x in positions:
        for sign in (-1,1):
            z=.274+sign*.072
            if lod:
                vertices=[(x-.012,-.31,z+sign*.039),(x+.012,-.31,z+sign*.039),
                          (x+.012,-.08,z),(x-.012,-.08,z)]
                mesh("Gold spring contact",vertices,[(0,1,2,3) if sign>0 else (3,2,1,0)],
                     gold,group,contact)
            else:
                tubes("Stamped spring terminal",[[(x,-.36,z+sign*.05),(x,-.23,z+sign*.025),
                      (x,-.12,z),(x,-.06,z+sign*.012)]],.010,gold,group,contact)
    for sign in (-1,1):
        side="left" if sign<0 else "right"
        anchor=empty("clip_"+side,group,(sign*3.56,.04,.21),root)
        if not lod:
            anchor.rotation_euler.z=-sign*pi/21
        box("Clip fixed base",(sign*3.62,.04,.13),(.30,.34,.26),steel,group,slot,.028)
        box("Flexible metal retaining arm",(sign*.025,1.045,.055),(.095,1.95,.13),
            steel,group,anchor,.022)
        box("Bent terminal end",(sign*.025,2.215,.09),(.11,.40,.19),steel,group,anchor,.022)
        box("Inward retaining tooth",(-sign*.16,2.205,.092),(.19,.145,.090),steel,group,anchor,.018)
        box("Finger release tab",(sign*.13,2.30,.13),(.26,.35,.09),steel,group,anchor,.026)
        if not lod:
            for i in range(4):
                box("Release grip stamped rib",(sign*.13,2.20+i*.060,.184),
                    (.22,.025,.012),steel,group,anchor,.005)
    module=empty("module",group,(0,-.22,.274),root)
    if not lod:
        module.rotation_euler.x=pi/7
    pcb_outline(group,module)
    for x in positions:
        for sign in (-1,1):
            z=sign*.061
            if lod:
                coords=[(x-.014,.019,z),(x+.014,.019,z),(x+.014,.40,z),(x-.014,.40,z)]
                mesh("Gold-plated pad",coords,[(0,1,2,3) if sign>0 else (3,2,1,0)],
                     gold,group,module)
            else:
                box("Gold finger", (x,.207,sign*.064),(.027,.38,.009),gold,group,module,.002)
    for sign in (-1,1):
        for i,x in enumerate((-2.28,-1.03,1.03,2.28)):
            box("DRAM FBGA package",(x,1.14,sign*.137),(1.10,.95,.154),chip,group,module,
                .027 if not lod else .012)
            if not lod and sign>0:
                label("DRAM %02d"%(i+1),(x-.40,1.15,.217),.101,group,module)
    box("DDR5 power management IC",(0,2.15,.131),(.62,.49,.142),chip,group,module,.021)
    box("SPD hub",(-.66,2.30,.104),(.33,.29,.088),chip,group,module,.015)
    if not lod:
        label("PMIC",(-.215,2.13,.206),.115,group,module)
        label("SPD",(-.76,2.29,.150),.070,group,module)
        label("DDR5 SO-DIMM / 262",(-3.10,2.78,.062),.14,group,module)
    for i in range(29 if not lod else 13):
        x=-3.10+i*(.22 if not lod else .515)
        for y in (.55,1.78):
            box("Surface mount capacitor",(x,y,.092),(.083,.059,.064),ceramic,group,module,
                .007 if not lod else 0)
            if not lod:
                for sign in (-1,1):
                    box("Solder termination",(x+sign*.035,y,.09),(.026,.063,.050),
                        steel,group,module,.005)
    if not lod:
        ref=empty("Notebook motherboard patch",group,parent=root)
        box("Motherboard context",(0,1.15,-.12),(8.20,4.42,.21),host,group,ref,.06)
        label("SO-DIMM  /  SLOT A",(-3.43,-.82,-.012),.15,group,ref)
        for x in (-3.80,3.80):
            for i in range(12):
                box("Board SMD component",(x,-.65+i*.32,.041),(.13,.10,.084),
                    ceramic,group,ref,.008)


def export(scene):
    lod=scene.collection.children["sodimm-ddr5 | LOD"]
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
    target=bpy.data.scenes.new("Export SO-DIMM")
    bpy.context.window.scene=target
    asset=empty("sodimm_asset",target.collection)
    result={"units":"meters","up":"+Y","nodes":[]}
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
        part.name="sodimm_"+parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        result["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    folder=OUT/"realtime-candidate"
    folder.mkdir(exist_ok=True)
    file=folder/"sodimm-ddr5.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("sodimm-ddr5",build,(4.4,-8.7,10.4),(0,1.1,.64),9.8,-.23)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1280
scene.render.resolution_y=940
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"sodimm-ddr5.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
