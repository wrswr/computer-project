"""Create an editable M.2 training assembly and independent real-time GLB."""
from pathlib import Path
from math import pi, cos, sin
import collections
import json
import sys

import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(OUT.parent / "cooling-power"))
from make_assets import box, cap, collection, empty, material, mesh, ring, shot

pcb = material("SSD midnight green solder mask", (.019,.083,.058), .18,.39,.15)
host = material("Motherboard black-green solder mask", (.022,.042,.037), .19,.55,.12)
edge = material("PCB fiberglass laminate", (.31,.20,.082), .03,.55)
gold = material("Plated connector contacts", (.82,.52,.15), .85,.24)
steel = material("Machined nickel plated steel", (.47,.51,.56), .83,.29,.17)
epoxy = material("Black chip molding", (.022,.025,.030), .07,.54,.19)
polymer = material("Socket polymer", (.029,.032,.039), .05,.46,.10)
ceramic = material("Ceramic passives", (.43,.30,.16), .1,.48)
trace = material("Copper fanout under mask", (.042,.139,.082), .3,.41)
ink = material("Pale silkscreen", (.42,.52,.49), .05,.62)
KEY = -.74
GAP = .09


def label(body,x,y,z,size,group,parent):
    data = bpy.data.curves.new(body,"FONT")
    data.body = body
    data.size = size
    data.materials.append(ink)
    obj = bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent = parent
    obj.location = (x,y,z)


def board_outline(group,parent):
    # The gold-contact edge is at Y=0; the mounting half-hole is at Y=8.
    coords = [(-1.1,0),(KEY-GAP,0),(KEY-GAP,.26),(KEY+GAP,.26),
              (KEY+GAP,0),(1.1,0),(1.1,7.91),(1.01,8),(.177,8)]
    coords += [(.177*cos(i*pi/20),8-.177*sin(i*pi/20)) for i in range(1,21)]
    coords += [(-1.01,8),(-1.1,7.91)]
    n = len(coords)
    points = [(x,y,z) for z in (-.057,.057) for x,y in coords]
    faces = [tuple(reversed(range(n))),tuple(range(n,n*2))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    obj = mesh("M.2 2280 PCB with keyed edge and end recess",points,faces,pcb,group,parent,.008)
    obj.data.materials.append(edge)
    for f in list(obj.data.polygons)[2:]:
        f.material_index = 1


def paths(group,parent,lines,mat,radius):
    data = bpy.data.curves.new("Microtrace fanout","CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 1
    data.materials.append(mat)
    for line in lines:
        sp = data.splines.new("POLY")
        sp.points.add(len(line)-1)
        for p,(x,y,z) in zip(sp.points,line):
            p.co = (x,y,z,1)
    obj = bpy.data.objects.new("Microtrace fanout",data)
    group.objects.link(obj)
    obj.parent = parent


def contacts():
    # Staggered 0.5 mm spacing on opposing faces, leaving the key opening.
    return [[-.925+i*.05+side*.025 for i in range(38-side)
             if abs(-.925+i*.05+side*.025-KEY)>.103] for side in range(2)]


def build(group,lod):
    root = empty("M.2 socket mount",group)
    socket = empty("socket",group,parent=root)
    box("Socket lower housing",(0,-.18,.10),(2.45,.55,.20),polymer,group,socket,.028)
    box("Socket upper bridge",(0,-.21,.415),(2.45,.51,.12),polymer,group,socket,.028)
    box("Socket rear wall",(0,-.442,.27),(2.45,.11,.26),polymer,group,socket,.020)
    for x in (-1.18,1.18):
        box("Socket locating wall",(x,-.21,.27),(.09,.52,.26),polymer,group,socket,.018)
    box("M-key locating bridge",(KEY,-.12,.27),(.145,.22,.26),polymer,group,socket,.014)
    for row,positions in enumerate(contacts()):
        for x in positions:
            box("Socket spring terminal",(x,-.16,.223+row*.105),(.022,.205,.025),
                gold,group,socket,.003 if not lod else 0)
    post = empty("standoff",group,(0,7.73,0),root)
    base = cap("Standoff hex base",.226,.14,(0,0,.07),steel,group,post,6)
    ring("Threaded M.2 mount boss",.103,.183,.09,(0,0,.185),steel,group,post,16 if lod else 48)
    screw = empty("retaining_screw",group,(0,7.73,.33 if lod else .91),root)
    cap("M2 retaining screw stem",.09,.28,(0,0,-.095),steel,group,screw,12 if lod else 28)
    cap("M2 retaining screw head",.223,.105,(0,0,.066),steel,group,screw,16 if lod else 48)
    for angle in (0,pi/2):
        recess = box("Cross-drive shadow",(0,0,.12),(.272,.05,.008),polymer,group,screw,.006)
        recess.rotation_euler.z = angle
    module = empty("ssd",group,(0,-.27,.287) if lod else (.0,-.27,.32),root)
    if not lod:
        module.rotation_euler.x = pi/14
    board_outline(group,module)
    for side,positions in enumerate(contacts()):
        for x in positions:
            if lod:
                z = .058 if side else -.058
                mesh("SSD gold contact",[(x-.014,.015,z),(x+.014,.015,z),
                      (x+.014,.39,z),(x-.014,.39,z)],
                     [(0,1,2,3) if side else (3,2,1,0)],gold,group,module)
            else:
                box("Gold-plated beveled finger",(x,.20,.061 if side else -.061),
                    (.028,.37,.008),gold,group,module,.002)
    for name,pos,size in (
        ("NVMe controller",(0,1.18,.153),(.91,.92,.184)),
        ("DRAM cache",(0,2.32,.145),(.83,.66,.17)),
        ("NAND package A",(0,3.73,.175),(1.48,1.21,.23)),
        ("NAND package B",(0,5.28,.175),(1.48,1.21,.23)),
        ("PMIC",(.61,6.52,.128),(.41,.43,.134))):
        box(name,pos,size,epoxy,group,module,.028 if not lod else .010)
        if not lod:
            label(name.upper(),pos[0]-size[0]*.38,pos[1]-.045,
                  pos[2]+size[2]/2+.002,.088,group,module)
    for y in (.61,.73,1.89,2.86,3.02,4.50,6.14,6.73,7.05):
        for i in range(9 if not lod else 5):
            x=-.86+i*(.215 if not lod else .43)
            box("MLCC passive",(x,y,.098),(.085,.065,.071),ceramic,group,module,.008 if not lod else 0)
            if not lod:
                for side in (-1,1):
                    box("Solder end termination",(x+side*.035,y,.096),(.023,.073,.058),steel,group,module,.004)
    if not lod:
        fanout=[]
        for row,positions in enumerate(contacts()):
            if not row:
                continue
            for i,x in enumerate(positions):
                fanout.append([(x,.39,.059),(x,.49,.059),(x*.79,.77+i%4*.07,.059),
                               (x*.79,.93,.059)])
        paths(group,module,fanout,trace,.004)
        label("M.2 2280  /  NVMe",-.94,7.23,.060,.128,group,module)
        label("M-KEY",-.99,.46,.060,.078,group,module)
        board = empty("Display carrier",group,parent=root)
        box("Motherboard demonstration area",(0,3.65,-.13),(3.27,9.30,.22),host,group,board,.064)
        label("M.2 SOCKET", -1.49,-.71,-.018,.118,group,board)
        label("2280",.57,7.77,-.018,.13,group,board)


def export_lod(source_scene):
    lod = source_scene.collection.children["nvme-m2 | LOD"]
    lod.hide_viewport = False
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    batches = collections.defaultdict(list)
    scale = Matrix.Scale(.01,4)
    mats = {}
    for obj in lod.objects:
        if obj.type != "MESH":
            continue
        parent = obj.parent
        evaluated = obj.evaluated_get(graph)
        data = bpy.data.meshes.new_from_object(evaluated,depsgraph=graph)
        originals = list(data.materials)
        data.materials.clear()
        for original in originals:
            if original.name not in mats:
                mat=bpy.data.materials.new(original.name+" realtime")
                mat.use_nodes=True
                p=mat.node_tree.nodes["Principled BSDF"]
                s=original.node_tree.nodes["Principled BSDF"]
                for key in ("Base Color","Metallic","Roughness"):
                    p.inputs[key].default_value=s.inputs[key].default_value
                mats[original.name]=mat
            data.materials.append(mats[original.name])
        data.transform(scale @ parent.matrix_world.inverted() @ evaluated.matrix_world)
        batches[parent].append(data)
    target=bpy.data.scenes.new("M2 export")
    bpy.context.window.scene=target
    asset=empty("nvme_m2_asset",target.collection)
    manifest={"units":"meters","up":"+Y","nodes":[]}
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
        part.name=parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        manifest["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    candidate=OUT/"realtime-candidate"
    candidate.mkdir(exist_ok=True)
    glb=candidate/"nvme-m2.glb"
    bpy.ops.export_scene.gltf(filepath=str(glb),export_format="GLB",use_active_scene=True,
                              export_yup=True,export_animations=False,export_lights=False,
                              export_cameras=False)
    manifest["bytes"]=glb.stat().st_size
    manifest["triangles"]=sum(node["triangles"] for node in manifest["nodes"])
    (candidate/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("nvme-m2",build,(7.8,-9.3,11.6),(0,3.8,.8),11.3,-.27)
bpy.data.scenes.remove(default)
scene.render.resolution_x=1320
scene.render.resolution_y=960
scene.render.threads=2
scene.cycles.samples=16
scene.cycles.adaptive_threshold=.10
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"nvme-m2.blend"))
bpy.ops.render.render(write_still=True)
export_lod(scene)
