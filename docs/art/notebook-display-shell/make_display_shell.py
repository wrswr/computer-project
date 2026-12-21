"""Display enclosure for the PC WORLD Mobile Study 14 LCD candidate."""
from collections import defaultdict
from math import atan2, cos, sin, pi
from pathlib import Path
import json
import sys

import bpy
from mathutils import Matrix

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(OUT.parent / "cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

aluminum = material("Fine blasted graphite aluminum", (.17, .20, .23), .81, .33, .09)
polymer = material("Matte molded bezel", (.034, .040, .049), .07, .42, .12)
rib = material("Reinforced screw boss polymer", (.074, .084, .093), .14, .49)
metal = material("Stamped hinge reinforcement", (.37, .41, .45), .84, .34)
brass = material("Threaded brass insert", (.54, .32, .12), .78, .30)
tape = material("Black woven adhesive", (.032, .033, .037), .04, .82, .18)
pcb = material("Antenna flexible circuit substrate", (.25, .13, .061), .12, .55)
copper = material("Antenna copper foil", (.49, .23, .095), .72, .39)
wire = material("Graphite coated antenna lead", (.058, .062, .067), .08, .53)
light_wire = material("Grey coated antenna lead", (.34, .36, .37), .08, .53)


def outline(width, height, radius, steps):
    points = []
    for x, y, start in [(width/2-radius, height/2-radius, 0),
                        (-width/2+radius, height/2-radius, 90),
                        (-width/2+radius, -height/2+radius, 180),
                        (width/2-radius, -height/2+radius, 270)]:
        for i in range(steps+1):
            angle = (start+90*i/steps)*pi/180
            points.append((x+radius*cos(angle), y+radius*sin(angle)))
    return points


def plate(name, center, width, height, radius, depth, mat, group, parent, lod):
    points = outline(width, height, radius, 5 if lod else 12)
    count = len(points)
    vertices = [(x, y, z) for z in (-depth/2, depth/2) for x, y in points]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2*count))]
    faces.extend((i, (i+1)%count, (i+1)%count+count, i+count) for i in range(count))
    part = mesh(name, vertices, faces, mat, group, parent)
    part.location = center
    return part


def cut(part, cutter):
    modifier = part.modifiers.new("Machine opening", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.object = cutter
    bpy.context.view_layer.objects.active = part
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def soften(part, width):
    bevel = part.modifiers.new("Soft machining radius", "BEVEL")
    bevel.width = width
    bevel.segments = 2
    bevel.harden_normals = True
    normal = part.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True


def build(group, lod):
    root = empty("display_shell", group)
    cover = empty("rear_cover", group, parent=root)
    tray = plate("Anodized closed back", (0,-.65,-.245), 32.4,21.10,.60,.20, aluminum, group,cover,lod)
    soften(tray, .045)
    wall = plate("Rounded raised perimeter", (0,-.65,.12), 32.4,21.10,.60,.72, aluminum,group,cover,lod)
    inside = plate("Pocket cutter", (0,-.65,.12), 32.02,20.72,.40,1.6, aluminum,group,cover,lod)
    cut(wall, inside)
    for x, width in [(0,2.0),(4,2.10),(-10.8,2.7),(10.8,2.7)]:
        cut(wall, box("Lower edge cable or hinge exit", (x,-11.14,.12),
                      (width,.75,1.50), aluminum,group,cover))
    soften(wall, .032)

    support = empty("panel_supports", group, parent=cover)
    for x in (-15.47,15.47):
        for y in (-7.6,-3.1,3.1,7.6):
            box("Support pad against panel rear tray", (x,y,-.103), (.36,.79,.085), tape,group,support,.018)
    for x in (-9,9):
        box("Removable adhesive seat", (x,8.91,-.106), (6,.35,.08), tape,group,support,.02)


    for side, x in (("left",-10.8),("right",10.8)):
        reinforcement = empty("hinge_"+side, group, (x,-10.47,0), cover)

        box("Hinge load spreader under rear cover", (0,0,-.08), (2.82,1.06,.18), metal,group,reinforcement,.040)
        for dx in (-.78,.78):
            ring("Raised threaded insert", .090,.19,.25,(dx,0,.12),brass,group,reinforcement,14 if lod else 28)
    guides = empty("edp_cable_guides",group,parent=cover)
    for x in (3.02,4.98):
        box("Strain relief side stop", (x,-10.49,.02), (.12,.96,.30), rib,group,guides,.018)
    box("Cable insulation pad", (4,-10.54,-.113), (1.98,.83,.062), tape,group,guides,.01)

    for side, sign, sheath in (("left",-1,light_wire),("right",1,wire)):
        antenna = empty("antenna_"+side, group, (sign*12,9.55,-.09), cover)
        box("Bonded antenna substrate", (0,0,0), (5.4,.31,.10), pcb,group,antenna,.012)
        for i in range(3):
            box("Antenna foil", (-.44+i*.44,0,.057), (.35,.20,.014), copper,group,antenna,.003)
        # Local routed leads end at the lower service openings. The chassis harness is separate.
        path = [(sign*2.4,0,.02),(sign*3.87,-.35,.02),(sign*3.87,-4,.02),
                (sign*3.87,-15,.02),(sign*3.87,-19.55,.02),(-sign*1.2,-20.58,.02)]
        if lod:
            for a,b in zip(path,path[1:]):
                ob=box("Simplified coax route",tuple((p+q)*.5 for p,q in zip(a,b)),
                       (((b[0]-a[0])**2+(b[1]-a[1])**2)**.5,.072,.072),sheath,group,antenna)

                ob.rotation_euler.z=atan2(b[1]-a[1],b[0]-a[0])
        else:
            tubes("Routed miniature antenna coax", [path], .037, sheath,group,antenna)

    bezel = empty("front_bezel",group,(0,0,.79) if lod else (0,8.4,7.0),root)
    face = plate("Matte front bezel", (0,-.65,0),32.4,21.10,.60,.18,polymer,group,bezel,lod)
    screen_cut = plate("Active display opening", (0,0,0),31.0,17.4,.16,.9,polymer,group,bezel,lod)
    cut(face, screen_cut)
    for name,x,radius in (("Camera opening",0,.219),("Microphone left",-2.50,.060),("Microphone right",2.50,.060)):
        cut(face,cap(name,radius,.9,(x,9.46,0),polymer,group,bezel,16 if lod else 32))
    soften(face,.024)
    for x in (-12,-7,-3,3,7,12):
        for y in (-10.89,9.63):
            box("Molded bezel snap tab", (x,y,-.16), (.42,.13,.24),polymer,group,bezel,.018)
    for x in (-15.94,15.94):
        for y in (-6,-2,2,6):
            box("Side latch", (x,y,-.16), (.13,.41,.24),polymer,group,bezel,.018)
def export(scene):
    lod=scene.collection.children["notebook-display-shell | LOD"]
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
    target=bpy.data.scenes.new("Export display shell")
    bpy.context.window.scene=target
    asset=empty("notebook_display_shell_asset",target.collection)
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
        part.name="lid_"+parent.name.split(".")[0]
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
    path=folder/"notebook-display-shell.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")




default=bpy.context.scene
scene=shot("notebook-display-shell",build,(16,-33,42),(0,2.4,2.0),45.2,-1.07)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=10
scene.render.resolution_x=1320
scene.render.resolution_y=990
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-display-shell.blend"))
export(scene)
bpy.context.window.scene=scene
scene.collection.children["notebook-display-shell | LOD"].hide_viewport=True
bpy.ops.render.render(write_still=True)

