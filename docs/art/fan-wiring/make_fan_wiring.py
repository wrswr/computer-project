"""Independent PWM cable connector and hinged cable guide for the PC workshop."""
from collections import defaultdict
from math import pi, cos, sin
from pathlib import Path
import json
import sys

import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, shot, tubes

black=material("Black molded PA66",(.024,.030,.037),.06,.46,.18)
guide=material("Matte reinforced nylon",(.075,.084,.100),.05,.48,.17)
steel=material("Tin plated crimp and pins",(.54,.58,.64),.84,.29,.08)
gold=material("Contact surface",(.66,.42,.14),.83,.25)
wire=material("Graphite PVC insulation",(.025,.030,.035),.05,.51,.14)
pcb=material("Green-black solder mask",(.018,.083,.057),.16,.42,.13)
case=material("Graphite powder-coated steel",(.078,.089,.105),.43,.55,.18)
ink=material("Pale silkscreen",(.52,.61,.55),.02,.74)


def lettering(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def pwm(group,lod):
    root=empty("pwm assembly",group)
    header=empty("header",group,parent=root)
    pins=empty("pins",group,parent=root)
    plug=empty("plug",group,(0,0,.175) if lod else (.03,.50,1.04),root)
    if not lod:
        plug.rotation_euler.x=-pi*.60
    leads=empty("leads",group,parent=plug)
    pitch=.254
    for i in range(4):
        x=(i-1.5)*pitch
        box("Exposed plated square header pin",(x,0,.379),(.064,.064,.52),
            steel,group,pins,.009)
        if not lod:
            box("Pin solder foot",(x,0,-.006),(.102,.110,.035),gold,group,pins,.009)
    box("Header insulating base",(0,0,.085),(1.09,.34,.17),black,group,header,.025)
    # Guide projects beside the first three pins, leaving the fourth PWM pin outside.
    box("Offset polarization guide",(-.127,.28,.365),(.77,.11,.62),black,group,header,.027)
    for x in (-.477,.225):
        box("Guide tapered margin",(x,.28,.29),(.065,.09,.47),guide,group,header,.015)
    for i in range(5):
        box("Plug cavity side divider",((i-2)*pitch,0,.35),(.056,.29,.70),black,group,plug,.009)
    for y in (-.176,.176):
        box("Plug cavity long wall",(0,y,.35),(1.075,.070,.70),black,group,plug,.014)
    for i in range(4):
        x=(i-1.5)*pitch
        # Two crimp lips form a narrow, visible receptacle opening.
        for y in (-.068,.068):
            box("Recessed female terminal",(x,y,.22),(.087,.026,.24),
                steel,group,plug,.004 if not lod else 0)
        box("Crimp rear support",(x,0,.59),(.14,.13,.18),guide,group,plug,.010)
        line=[(x,0,.69),(x,0,.91),(x*.995,-.032,1.08),
              (x*.96+.10,-.10,1.31),(x*.85+.31,-.15,1.53),
              (x*.71+.54,-.18,1.71),(x*.70+.81,-.20,1.84)]
        tubes("Individual insulated PWM lead",[line],.052,wire,group,leads,lod)
    for x in (-.558,.304):
        box("Guide mating rail",(x,.27,.37),(.072,.115,.70),guide,group,plug,.018)
    box("Cable retention lip",(0,0,.665),(1.06,.32,.095),black,group,plug,.012)
    if not lod:
        for i in range(4):
            box("Grip rib",(-.344+i*.228,-.223,.49),(.08,.036,.24),guide,group,plug,.008)
        ref=empty("Reference board",group,parent=root)
        box("Motherboard patch",(0,0,-.115),(2.31,1.50,.21),pcb,group,ref,.05)
        lettering("CPU_FAN",(-.51,-.51,.004),.15,group,ref)
        lettering("1",(-.43,-.28,.004),.097,group,ref)


def clip_arc(name,inner,outer,depth,parent,group,lod):
    # Arch is hollow so the cable bundle has a real passage.
    segments=12 if lod else 36
    samples=[pi-i*pi/segments for i in range(segments+1)]
    coords=[]
    for y,r in ((-depth/2,outer),(depth/2,outer),(depth/2,inner),(-depth/2,inner)):
        coords += [(r*cos(t)+outer,y,r*sin(t)) for t in samples]
    n=len(samples)
    faces=[(q*n+i,q*n+i+1,((q+1)%4)*n+i+1,((q+1)%4)*n+i)
           for q in range(4) for i in range(n-1)]
    faces.extend([(0,n,2*n,3*n),(n-1,2*n-1,3*n-1,4*n-1)])
    return mesh(name,coords,faces,guide,group,parent,.018,smooth=True)


def clip(group,lod):
    root=empty("routing clip",group)
    base=empty("base",group,parent=root)
    lid=empty("lid",group,(-.67,0,.25),root)
    if not lod:
        lid.rotation_euler.y=-pi*.39
    box("Case clip base",(0,0,.105),(1.88,1.17,.21),black,group,base,.085)
    box("Raised cable saddle",(0,0,.224),(1.23,.83,.18),guide,group,base,.061)
    for y in (-.46,.46):
        box("Fixed hinge support",(-.672,y,.26),(.27,.185,.37),guide,group,base,.041)
    pin=cap("Hinge pivot",.10,1.04,(0,0,0),steel,group,lid,16 if lod else 36)
    pin.rotation_euler.x=pi/2
    clip_arc("Curved hinged retaining strap",.52,.67,.88,lid,group,lod)
    box("Snap lip",(1.36,0,-.07),(.25,.90,.15),guide,group,lid,.038)
    box("Release thumb lever",(1.52,0,.065),(.30,.83,.11),guide,group,lid,.027)
    box("Base locking catch",(.68,0,.27),(.265,.92,.24),black,group,base,.044)
    for x in (-.75,.75):
        box("Case adhesive mounting pad",(x,0,-.027),(.28,.78,.052),black,
            group,base,.021)
    harness=empty("cable_route",group,parent=root)
    for i in range(4):
        x=-.225+i*.15
        line=[(x-.22,-2.05,.34),(x-.07,-1.39,.35),(x,-.52,.34),(x,.57,.34),
              (x+.09,1.51,.34),(x+.39,2.16,.34)]
        tubes("Routed cable",[line],.067,wire,group,harness,lod)
    if not lod:
        for y in (-1.35,1.38):
            box("Small harness wrap",(0 if y<0 else .12,y,.35),(.70,.11,.14),
                black,group,harness,.027)
        ref=empty("Case tray patch",group,parent=root)
        box("Steel tray",(0,0,-.16),(3.67,5.28,.25),case,group,ref,.10)
        for x in (-1.28,1.28):
            box("Pressed channel return",(x,0,-.035),(.18,4.91,.14),case,group,ref,.04)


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
    target=bpy.data.scenes.new("Export "+scene.name)
    bpy.context.window.scene=target
    asset=empty(scene.name+"_asset",target.collection)
    result={"file":scene.name+".glb","nodes":[]}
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
        part.name=scene.name+"_"+parent.name.split(".")[0]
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
    path=folder/result["file"]
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                              export_yup=True,export_animations=False,export_lights=False,
                              export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    return result


default=bpy.context.scene
scenes=[
    shot("pwm4",pwm,(2.6,-5.8,5.42),(.12,.16,.66),3.30,-.24),
    shot("cable-clip",clip,(6,-7.5,7.2),(.1,0,.55),6.50,-.30),
]
bpy.context.window.scene=scenes[0]
bpy.data.scenes.remove(default)
for scene in scenes:
    scene.render.threads=2
    scene.cycles.samples=12
    scene.render.resolution_x=1080
    scene.render.resolution_y=830
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"fan-wiring.blend"))
for scene in scenes:
    bpy.context.window.scene=scene
    bpy.ops.render.render(write_still=True)
manifest={"units":"meters","up":"+Y","assets":[export(scene) for scene in scenes]}
(OUT/"realtime-candidate"/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
