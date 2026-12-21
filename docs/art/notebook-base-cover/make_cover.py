"""14-inch notebook plastic base cover, vent slots, screws and snap tabs."""
from collections import defaultdict
from pathlib import Path
from math import pi, cos, sin
import json
import sys

import bpy
from mathutils import Matrix, Vector

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

case=material("Graphite textured glass-filled polymer",(.063,.077,.096),.16,.53,.20)
rib=material("Inner reinforced nylon",(.036,.045,.057),.055,.51,.18)
rubber=material("Silicone feet",(.015,.019,.024),.02,.77,.18)
steel=material("Black oxide fasteners",(.075,.088,.103),.70,.34,.12)
silver=material("Nickel plated screw shank",(.46,.51,.57),.83,.30,.11)
ink=material("Muted product marking",(.44,.50,.54),.025,.70)
SCREWS=[(-14.2,9.55),(14.2,9.55),(-14.2,.9),(14.2,.9),
        (-14.2,-9.25),(14.2,-9.25),(-5.15,-9.25),(5.15,-9.25)]


def panel_region(name,x0,x1,y0,y1,group,cover):
    return box(name,((x0+x1)/2,(y0+y1)/2,0),(x1-x0,y1-y0,.15),
               case,group,cover)


def shell_face(group,cover,lod):
    # The grid is actual open geometry, with continuous margins.
    width,depth=32.0,22.0
    panels=[
        panel_region("Front and center panel",-16,16,-10.7,5.25,group,cover),
        panel_region("Rear panel", -16,16,8.55,10.7,group,cover),
        panel_region("Left vent margin",-16,-12,5.25,8.55,group,cover),
        panel_region("Center vent margin",-2.7,2.7,5.25,8.55,group,cover),
        panel_region("Right vent margin",12,16,5.25,8.55,group,cover),
    ]
    for left,right in ((-12,-2.7),(2.7,12)):
        for i in range(4):
            y=5.25+i*1.10
            panels.append(panel_region("Vent horizontal structural rail",left,right,y,y+.16,group,cover))
        count=13 if lod else 24
        pitch=(right-left)/(count-1)
        for i in range(count):
            x=left+i*pitch
            panels.append(panel_region("Ventilation vertical bridge",x-.085,x+.085,5.25,8.55,group,cover))
    for obj in bpy.context.selected_objects:
        obj.select_set(False)
    for obj in panels:
        obj.select_set(True)
    bpy.context.view_layer.objects.active=panels[0]
    bpy.ops.object.join()
    face=bpy.context.object
    face.name="Base cover molded surface with open intake grille"
    # Eight real screw holes through the panel, cut during production.
    for x,y in SCREWS:
        cutter=cap("Screw bore cutter",.168,.8,(x-face.location.x,y-face.location.y,0),
                   silver,group,face,14 if lod else 40)
        bpy.context.view_layer.objects.active=face
        modifier=face.modifiers.new("Open mounting bore","BOOLEAN")
        modifier.operation="DIFFERENCE"
        modifier.object=cutter
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter,do_unlink=True)
    return face


def screw(group,root,cover,index,x,y,lod):
    captive=index<2
    pos=(x,y,.10 if lod else .29+index*.13)
    pivot=empty("captive_screw_"+str(index+1) if captive else "screw_"+str(index+1),
                group,pos,cover if captive else root)
    cap("Screw shank",.095,.38,(0,0,-.145),silver,group,pivot,12 if lod else 32)
    cap("Flat screw head",.211,.085,(0,0,.048),steel,group,pivot,16 if lod else 48)
    for angle in (0,pi/2):
        recess=box("Cross drive recess",(0,0,.093),(.25,.044,.005),case,group,pivot,.004)
        recess.rotation_euler.z=angle
    if captive:
        ring("Captive retaining washer",.084,.16,.044,(0,0,-.21),silver,group,pivot,12 if lod else 30)
    if not lod:
        helix=[(.105*cos(i*pi/9),.105*sin(i*pi/9),-.31+i*.0045) for i in range(67)]
        tubes("Screw shaft thread",[helix],.013,silver,group,pivot)


def clip(group,cover,name,pos,angle,lod):
    pivot=empty(name,group,pos,cover)
    pivot.rotation_euler.z=angle
    box("Snap clip root",(0,0,-.18),(.58,.22,.27),rib,group,pivot,.039)
    box("Flexible retaining tongue",(0,.13,-.39),(.43,.12,.34),rib,group,pivot,.018)
    lip=box("Molded snap hook",(0,.26,-.51),(.49,.26,.15),rib,group,pivot,.021)
    lip.rotation_euler.x=pi/10


def build(group,lod):
    root=empty("Notebook base assembly",group)
    cover=empty("cover",group,parent=root)
    shell_face(group,cover,lod)
    # Sloped molded rim and corner pieces, facing toward the inside of the laptop.
    for x in (-15.92,15.92):
        box("Side wall return",(x,0,-.27),(.16,20.86,.54),case,group,cover,.06)
    for y in (-10.70,10.70):
        box("Front or rear wall return",(0,y,-.27),(31.52,.20,.54),case,group,cover,.068)
        box("Inner lip return",(0,y*.962,-.46),(31.24,.13,.15),rib,group,cover,.035)
    for x in (-15.75,15.75):
        for y in (-10.48,10.48):
            box("Rounded mold corner",(x,y,-.26),(.48,.50,.52),case,group,cover,.12)
    feet=empty("feet",group,parent=cover)
    for x in (-11.85,11.85):
        for y in (-9.72,9.97):
            box("Elastomer anti-slip foot",(x,y,.18),(4.07,.53,.23),rubber,group,feet,.115)
    # Shallow internal bosses and open screw holes.
    for index,(x,y) in enumerate(SCREWS):
        ring("Open screw boss",.168,.32,.31,(x,y,-.225),rib,group,cover,14 if lod else 36)
        for angle in (0,pi/2):
            for sign in (-1,1):
                brace=box("Boss reinforcing rib",(x+sign*.36*cos(angle),y+sign*.36*sin(angle),-.16),
                          (.51,.10,.22),rib,group,cover,.025)
                brace.rotation_euler.z=angle
        screw(group,root,cover,index,x,y,lod)
    for x in (-12,-6,0,6,12):
        box("Interior lateral stiffener",(x,-3.7,-.146),(.105,12.7,.17),rib,group,cover,.025)
    for y in (-8.5,-4.6,-.7,3.5):
        box("Interior transverse stiffener",(0,y,-.146),(30.0,.105,.17),rib,group,cover,.025)
    # Separate molded snap tabs. Their local hinge line is X.
    specs=[]
    for i,x in enumerate((-12,-7,-2,2,7,12)):
        specs.append(("rear_"+str(i+1),(x,10.47,-.08),pi))
        specs.append(("front_"+str(i+1),(x,-10.47,-.08),0))
    for side in (-1,1):
        for i,y in enumerate((-6.0,-1.2,3.3,7.3)):
            specs.append((("left_" if side<0 else "right_")+str(i+1),(side*15.70,y,-.08),-side*pi/2))
    for name,pos,angle in specs:
        clip(group,cover,"clip_"+name,pos,angle,lod)
    if not lod:
        # Unbranded bottom marking.
        mark=empty("Exterior print",group,parent=cover)
        text=bpy.data.curves.new("PC WORLD training chassis","FONT")
        text.body="PC WORLD   /   14 INCH TRAINING CHASSIS"
        text.size=.23
        text.materials.append(ink)
        obj=bpy.data.objects.new("Chassis marking",text)
        group.objects.link(obj)
        obj.parent=mark
        obj.location=(-4.43,-7.12,.077)


def export(scene):
    lod=scene.collection.children["notebook-base-cover | LOD"]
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
    target=bpy.data.scenes.new("Export cover")
    bpy.context.window.scene=target
    asset=empty("notebook_base_cover_asset",target.collection)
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
        part.name="base_"+parent.name.split(".")[0]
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
    file=folder/"notebook-base-cover.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
        export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-base-cover",build,(17,-28,40),(0,.2,.0),39.6,-.76)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=12
scene.render.resolution_x=1340
scene.render.resolution_y=1000
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-base-cover.blend"))
bpy.ops.render.render(write_still=True)
# Flip only the detailed assembly to photograph the inside, preserving source pose.
hero=scene.collection.children["notebook-base-cover | HERO"]
root=next(obj for obj in hero.objects if obj.name.startswith("Notebook base assembly"))
root.rotation_euler.x=pi
root.location.z=.39
scene.render.filepath="//notebook-base-cover-inside.png"
scene.cycles.samples=10
bpy.ops.render.render(write_still=True)
root.rotation_euler.x=0
root.location.z=0
export(scene)
