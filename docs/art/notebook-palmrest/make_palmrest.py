"""14-inch teaching notebook palmrest and structural carrier frame."""
from pathlib import Path
from collections import defaultdict
from math import pi, cos, sin
import json, sys
import bpy
from mathutils import Matrix
OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot

shell=material("Bead blasted dark anodized aluminum",(.145,.166,.191),.78,.34,.13)
frame=material("Diecast magnesium alloy carrier",(.24,.27,.29),.72,.53,.16)
poly=material("Glass reinforced black polymer",(.036,.043,.048),.08,.53,.17)
brass=material("Brass threaded insert",(.61,.38,.12),.78,.27)
steel=material("Stamped nickel steel bracket",(.48,.51,.56),.87,.29,.12)
rubber=material("Black foam seating tape",(.027,.032,.039),.02,.80,.17)

SCREWS=[(-14.2,9.55),(14.2,9.55),(-14.2,.9),(14.2,.9),
        (-14.2,-9.25),(14.2,-9.25),(-5.15,-9.25),(5.15,-9.25)]
KEYBOARD=(0,4.05,28.6,10.95,.32)
TOUCHPAD=(0,-5.23,11.66,7.16,.22)
POWER=(13.55,10.16,1.20,.72,.18)

def rounded_plate(name,center,w,h,r,depth,mat,group,parent,lod):
    points=[]
    steps=4 if lod else 12
    for cx,cy,theta in [(w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),
                        (-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)]:
        for i in range(steps+1):
            a=(theta+i*90/steps)*pi/180
            points.append((cx+r*cos(a),cy+r*sin(a)))
    n=len(points)
    verts=[(x,y,z) for z in (-depth/2,depth/2) for x,y in points]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]+[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    ob=mesh(name,verts,faces,mat,group,parent)
    ob.location=center
    return ob

def drill_openings(plate,holes,group,parent,lod,depth):
    for name,x,y,w,h,r in holes:
        cutter=rounded_plate(name+" cutter",(x,y,plate.location.z),w,h,r,depth+1.0,poly,group,parent,lod)
        mod=plate.modifiers.new(name,"BOOLEAN")
        mod.operation="DIFFERENCE"
        mod.object=cutter
        bpy.context.view_layer.objects.active=plate
        bpy.ops.object.modifier_apply(modifier=mod.name)
        bpy.data.objects.remove(cutter,do_unlink=True)
    bevel=plate.modifiers.new("Machined opening and rim","BEVEL")
    bevel.width=.025
    bevel.segments=2
    bevel.harden_normals=True
    weighted=plate.modifiers.new("Weighted face normals","WEIGHTED_NORMAL")
    weighted.keep_sharp=True

def build(group,lod):
    root=empty("palmrest_assembly",group)
    deck=empty("upper_deck",group,parent=root)
    panel=rounded_plate("Unibody top deck",(0,0,0),32,22,.43,.19,shell,group,deck,lod)
    drill_openings(panel,[("Keyboard opening",*KEYBOARD),("Touchpad opening",*TOUCHPAD),("Power button opening",*POWER)],group,deck,lod,.19)
    carrier=empty("structural_midframe",group,(0,0,-.40),deck)
    plate=rounded_plate("Inner carrier pressing",(0,0,0),31.42,21.43,.35,.17,frame,group,carrier,lod)
    # Larger apertures leave the external milled lips visible and support ledges accessible.
    drill_openings(plate,[("Keyboard backing opening",0,4.05,28.90,11.10,.32),
                          ("Touchpad backing opening",0,-5.23,11.93,7.28,.22),
                          ("Button backing opening",13.55,10.16,1.37,.87,.17),
                          ("Left palmrest weight relief",-10.7,-5.7,6.6,5.8,.35),
                          ("Right palmrest weight relief",10.7,-5.7,6.6,5.8,.35)],group,carrier,lod,.17)
    # Continuous outer flange, side port openings, and rear relief are modeled as physical wall segments.
    rim=empty("bottom_cover_mating_rim",group,(0,0,-.95),carrier)
    for x in (-15.63,15.63):
        for y1,y2 in [(-10.20,-1.65),(-.65,1.45),(2.65,3.7),(4.9,10.18)]:
            box("Segmented sidewall return",(x,(y1+y2)/2,0),(.20,y2-y1,.84),frame,group,rim,.045)
    for y in (-10.43,10.43):
        box("Front or rear return",(0,y,0),(31.16,.22,.84),frame,group,rim,.055)
    for x in (-15.40,15.40):
        for y in (-10.2,10.2):
            box("Rounded inside corner",(x,y,0),(.42,.40,.84),frame,group,rim,.10)
    # Eight base-cover screw positions match the existing 320 x 220 mm teaching shell.
    inserts=empty("base_screw_bosses",group,(0,0,-.79),carrier)
    for x,y in SCREWS:
        ring("Open brass threaded insert",.102,.20,.52,(x,y,0),brass,group,inserts,16 if lod else 32)
        ring("Reinforced mounting boss",.20,.34,.96,(x,y,.26),poly,group,inserts,16 if lod else 32)
        for angle in (0,pi/2):
            for side in (-1,1):
                ob=box("Boss rib",(x+side*.43*cos(angle),y+side*.43*sin(angle),.40),(.32,.12,.62),poly,group,inserts,.02)
                ob.rotation_euler.z=angle
    retain=empty("cover_clip_receivers",group,(0,0,-.61),rim)
    for x in (-12.0,-7.0,-2.0,2.0,7.0,12.0):
        for side in (-1,1):
            y=side*10.19
            # Two uprights and one bridge form an open receiver slot.
            for dx in (-.29,.29):
                box("Clip receiver upright",(x+dx,y,0),(.14,.40,.30),poly,group,retain,.018)
            box("Clip receiver crossbar",(x,y,-.14),(.70,.40,.12),poly,group,retain,.018)
    for side in (-1,1):
        for y in (-6.0,-1.2,3.3,7.3):
            for dy in (-.29,.29):
                box("Side clip receiver upright",(side*15.40,y+dy,0),(.40,.14,.30),poly,group,retain,.018)
            box("Side clip receiver crossbar",(side*15.40,y,-.14),(.40,.70,.12),poly,group,retain,.018)
    keyboard=empty("keyboard_seating_rails",group,(0,4.05,-.18),carrier)
    for x in (-14.43,14.43):
        box("Keyboard side shelf",(x,0,0),(.25,11.0,.13),steel,group,keyboard,.015)
    for y in (-5.58,5.58):
        box("Keyboard transverse shelf",(0,y,0),(28.6,.22,.13),steel,group,keyboard,.015)
    for x in (-12,-8,-4,4,8,12):
        for side in (-1,1):
            box("Keyboard retention tab",(x,side*5.64,-.07),(.52,.52,.14),steel,group,keyboard,.025)
    backplate=empty("keyboard_backing_pan",group,(0,4.05,-.32),carrier)
    pan=rounded_plate("Stamped keyboard support pan",(0,0,0),29.13,11.37,.33,.10,steel,group,backplate,lod)
    drill_openings(pan,[("Keyboard flex passage",0,-4.92,2.9,.48,.12)],group,backplate,lod,.10)
    for x in (-13.9,13.9):
        box("Pan side attachment flange",(x,0,.21),(.23,10.9,.31),steel,group,backplate,.025)
    for x in (-10.7,10.7):
        box("Palmrest relief cross strut",(x,-5.0,-.28),(6.9,.48,.20),frame,group,carrier,.035)
    pad=empty("touchpad_support",group,(0,-5.23,-.18),carrier)
    for x in (-5.94,5.94):
        box("Touchpad guide rail",(x,0,0),(.22,7.28,.15),steel,group,pad,.018)
    for y in (-3.73,3.73):
        box("Touchpad end shelf",(0,y,0),(11.9,.24,.15),steel,group,pad,.015)
    for x,y in [(-4.6,-3.8),(0,-3.8),(4.6,-3.8),(-4.6,3.8),(4.6,3.8)]:
        ring("Touchpad bracket threaded boss",.085,.21,.33,(x,y,-.12),brass,group,pad,16 if lod else 32)
    bracket=empty("removable_touchpad_bracket",group,(0,-9.11,-.34 if lod else -.75),carrier)
    box("Removable stamped retaining rail",(0,0,0),(11.4,.34,.10),steel,group,bracket,.025)
    for x in (-4.6,0,4.6):
        ring("Bracket mounting eye",.09,.20,.10,(x,0,0),steel,group,bracket,14 if lod else 32)
    for i,x in enumerate((-4.6,0,4.6)):
        screw=empty("touchpad_bracket_screw_"+str(i+1),group,(x,0,-.14 if lod else -.60),bracket)
        cap("Screw head",.16,.09,(0,0,0),steel,group,screw,12 if lod else 24)
        cap("Screw shaft",.08,.27,(0,0,.17),steel,group,screw,10 if lod else 20)
        for angle in (0,pi/2):
            slot=box("Screw recess",(0,0,-.05),(.19,.036,.014),poly,group,screw)
            slot.rotation_euler.z=angle
    hinges=empty("hinge_reinforcement",group,(0,9.45,-.48),carrier)
    for x in (-10.8,10.8):
        box("Hinge load-spreading plate",(x,0,0),(2.5,1.45,.18),steel,group,hinges,.04)
        for dx in (-.78,.78):
            ring("Hinge threaded sleeve",.11,.22,.30,(x+dx,0,-.13),brass,group,hinges,16 if lod else 32)
    brackets=empty("board_battery_mounts",group,(0,0,-.46),carrier)
    for x,y in [(-11.7,-5),(-6.9,-5.7),(6.9,-5.7),(11.7,-5),(-8.9,5.2),(9.4,5.2),(0,5.3)]:
        # Mounting points located on reinforcing bridges below the keyboard recess.
        box("Short board mounting bridge",(x,y,.04),(.75,.59,.13),frame,group,brackets,.025)
        ring("Board standoff",.095,.22,.31,(x,y,-.14),brass,group,brackets,16 if lod else 32)
    for x in (-9.0,9.0):
        for y in (-7.55,-3.65):
            box("Battery seating pad",(x,y,-.20),(1.30,.40,.13),rubber,group,brackets,.03)
def export(scene):
    lod=scene.collection.children["notebook-palmrest | LOD"]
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
    target=bpy.data.scenes.new("Export palmrest")
    bpy.context.window.scene=target
    asset=empty("notebook_palmrest_asset",target.collection)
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
        part.name="palmrest_"+parent.name.split(".")[0]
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
    path=folder/"notebook-palmrest.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")




default=bpy.context.scene
scene=shot("notebook-palmrest",build,(17,-28,40),(0,0,0),38.7,-3.0)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=12
scene.render.resolution_x=1440
scene.render.resolution_y=1080
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-palmrest.blend"))
bpy.ops.render.render(write_still=True)
hero=scene.collection.children["notebook-palmrest | HERO"]
root=next(obj for obj in hero.objects if obj.name.startswith("palmrest_assembly"))
root.rotation_euler.x=pi
root.location.z=.5
scene.render.filepath="//notebook-palmrest-inside.png"
scene.cycles.samples=10
bpy.ops.render.render(write_still=True)
root.rotation_euler.x=0
root.location.z=0
export(scene)

