"""Original M.2 motherboard heat spreader, protective film and fasteners."""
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

metal=material("Anodized graphite aluminum",(.115,.135,.16),.81,.33,.22)
cut=material("Exposed machined aluminum",(.53,.57,.64),.85,.30,.16)
steel=material("Nickel plated mounting steel",(.48,.52,.58),.83,.31,.12)
pad_mat=material("Soft gray thermal silicone",(.31,.37,.42),.02,.76,.19)
film=material("Translucent blue protective liner",(.049,.26,.43),.1,.25)
film.node_tree.nodes["Principled BSDF"].inputs["Coat Weight"].default_value=.45
pcb=material("Black green motherboard laminate",(.023,.070,.050),.12,.50,.14)
ssdpcb=material("SSD green laminate",(.012,.109,.063),.12,.45,.13)
epoxy=material("NAND package epoxy",(.02,.025,.031),.06,.55,.13)
gold=material("Gold contact plating",(.72,.42,.10),.85,.28)
polymer=material("Black socket polymer",(.027,.034,.04),.05,.53)


def mounting_screw(group,parent,name,pos,lod):
    pivot=empty(name,group,pos,parent)
    cap("Thread shaft",.09,.33,(0,0,-.155),steel,group,pivot,12 if lod else 32)
    cap("Flanged pan head",.212,.095,(0,0,.056),steel,group,pivot,16 if lod else 48)
    cap("Rounded crown",.168,.035,(0,0,.119),steel,group,pivot,16 if lod else 40)
    for angle in (0,pi/2):
        drive=box("Cross-drive recess",(0,0,.139),(.25,.046,.007),polymer,group,pivot,.006)
        drive.rotation_euler.z=angle
    if not lod:
        thread=[(.105*cos(i*pi/10),.105*sin(i*pi/10),-.30+i*.0037) for i in range(77)]
        tubes("Machined thread",[thread],.016,steel,group,pivot)


def build(group,lod):
    root=empty("heatsink assembly",group)
    # In the installed position, pad bottom meets the SSD component tops.
    cover=empty("heatsink",group,(0,0,.66) if lod else (1.68,.20,2.44),root)
    if not lod:
        cover.rotation_euler.y=-pi*.37
        cover.rotation_euler.z=-pi*.055
    box("Extruded aluminum heat spreader",(0,0,.115),(2.60,7.42,.23),metal,group,cover,.085)
    for x in (-1.13,1.13):
        box("Machined edge chamfer",(x,0,.154),(.13,7.27,.15),cut,group,cover,.04)
    # Longitudinal ridges increase exposed surface on the original cover.
    for i in range(9 if not lod else 5):
        x=-.93+i*(.2325 if not lod else .465)
        box("Extruded cooling rib",(x,0,.326),(.118 if not lod else .185,7.19,.24),
            metal,group,cover,.038 if not lod else .018)
    for y in (-3.94,3.94):
        box("Folded terminal bridge",(0,y*.935,.098),(1.23,.44,.196),metal,group,cover,.052)
        ring("Fastener mounting eyelet",.118,.322,.18,(0,y,.09),cut,group,cover,16 if lod else 40)
    heatpad=empty("thermal_pad",group,(0,0,-.045),cover)
    box("Silicone thermal interface pad",(0,0,0),(1.96,6.78,.090),pad_mat,group,heatpad,.035)
    liner=empty("protective_film",group,(0,0,-.094),cover)
    if not lod:
        liner.location.z=-.21
        liner.location.y=.45
        liner.rotation_euler.x=pi/8
    box("Peel-away protective sheet",(0,0,0),(1.99,6.80,.008),film,group,liner,.005)
    box("Extended pull tab",(0,3.57,0),(.70,.45,.012),film,group,liner,.025)
    post=empty("mounting_posts",group,parent=root)
    for y in (-3.94,3.94):
        cap("Hex motherboard standoff",.240,.22,(0,y,.11),steel,group,post,6)
        ring("Threaded standoff boss",.101,.173,.41,(0,y,.425),steel,group,post,14 if lod else 40)
    mounting_screw(group,root,"screw_front",(0,-3.94,.85 if lod else 1.16),lod)
    mounting_screw(group,root,"screw_tail",(0,3.94,.85 if lod else 1.56),lod)
    if lod:
        return
    ref=empty("Reference motherboard and SSD",group,parent=root)
    box("Motherboard context",(0,0,-.13),(3.83,9.30,.23),pcb,group,ref,.06)
    box("SSD PCB",(0,0,.265),(2.20,7.81,.12),ssdpcb,group,ref,.025)
    box("M.2 socket housing",(0,-4.13,.22),(2.38,.51,.43),polymer,group,ref,.053)
    for x in (-.88,-.74,-.60,-.46,-.32,-.18,-.04,.10,.24,.38,.52,.66,.80):
        box("SSD plated edge",(x,-3.83,.332),(.055,.33,.005),gold,group,ref,.002)
    for y,w,h in ((-2.40,1.10,1.06),(-1.11,.94,.80),(.66,1.47,1.34),(2.18,1.47,1.34)):
        box("Controller or NAND package",(0,y,.435),(w,h,.20),epoxy,group,ref,.031)
    for y in (-3.05,-1.76,-.40,1.46,3.02):
        for k in range(8):
            box("Surface mount passive",(-.84+k*.24,y,.366),(.099,.074,.081),steel,group,ref,.009)


def export(scene):
    lod=scene.collection.children["m2-heatsink | LOD"]
    lod.hide_viewport=False
    bpy.context.view_layer.update()
    graph=bpy.context.evaluated_depsgraph_get()
    scale=Matrix.Scale(.01,4)
    batches=defaultdict(list)
    materials={}
    for obj in lod.objects:
        if obj.type!="MESH":
            continue
        parent=obj.parent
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
        batches[parent].append(data)
    target=bpy.data.scenes.new("Export")
    bpy.context.window.scene=target
    asset=empty("m2_heatsink_asset",target.collection)
    result={"units":"meters","up":"+Y","nodes":[]}
    nodes={}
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
        part.name="m2_"+parent.name.split(".")[0]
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
    path=folder/"m2-heatsink.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                              export_yup=True,export_animations=False,export_lights=False,
                              export_cameras=False)
    result["triangles"]=sum(item["triangles"] for item in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("m2-heatsink",build,(9,-11,12),(.45,0,1.08),11.7,-.29)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=17
scene.render.resolution_x=1280
scene.render.resolution_y=960
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"m2-heatsink.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
