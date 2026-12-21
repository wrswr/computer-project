"""Generic 14-inch edge-lit TFT-LCD teaching exploded assembly."""
from pathlib import Path
from collections import defaultdict
import json
import sys
import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, empty, material, shot

metal=material("Stamped rear aluminum",(.44,.47,.51),.88,.32,.10)
black=material("Black edge frame",(.025,.030,.039),.18,.44)
white=material("Diffuse white reflector",(.83,.85,.83),.03,.70)
guide=material("Light guide PMMA",(.63,.82,.88),.05,.30)
diffuser=material("Frosted diffuser",(.71,.79,.83),.02,.62)
prism=material("Brightness enhancement film",(.52,.66,.70),.13,.31)
polarizer=material("Smoked rear polarizer",(.08,.14,.19),.05,.32)
tft=material("TFT array glass",(.33,.45,.43),.12,.25)
lc=material("Liquid crystal teaching layer",(.51,.64,.58),.07,.37)
cf=material("Color filter glass",(.35,.31,.40),.08,.27)
front=material("Front polarizer",(.046,.065,.082),.13,.24)
pcb=material("Driver board solder mask",(.036,.12,.083),.09,.44)
gold=material("Gold contact",(.70,.43,.12),.70,.29)
amber=material("Polyimide COF",(.63,.28,.052),.12,.41)
chip=material("Epoxy integrated circuit",(.028,.034,.042),.08,.54)
led=material("LED phosphor",(.94,.83,.43),.02,.37)
connector=material("Connector LCP",(.13,.15,.18),.05,.39)
colors=[material("Enlarged subpixel "+c,rgb,.08,.30) for c,rgb in
        [("R",(.58,.025,.035)),("G",(.025,.48,.12)),("B",(.029,.095,.55))]]

def build(group,lod):
    root=empty("panel",group)
    def level(name,index,z):
        # Rear-to-front staircase is solely for the exploded studio image.
        return empty(name,group,(0,0,z) if lod else (index*.10,index*1.10,index*.83),root)
    shell=level("rear_tray",0,.0)
    box("Stamped shallow rear tray",(0,0,0),(31.8,18.5,.12),metal,group,shell,.025)
    for x in (-15.82,15.82):
        box("Folded lateral lip",(x,0,.13),(.12,18.5,.30),metal,group,shell,.03)
    for y in (-9.19,9.19):
        box("Folded transverse lip",(0,y,.13),(31.55,.12,.30),metal,group,shell,.03)
    ledrail=level("edge_led_rail",1,.12)
    box("Edge LED PCB",(0,-8.92,0),(31.15,.35,.075),pcb,group,ledrail,.012)
    for i in range(32 if lod else 64):
        n=32 if lod else 64
        x=-15.15+30.3*i/(n-1)
        box("Side firing LED housing",(x,-8.86,.055),(.25,.20,.10),white,group,ledrail,.01)
        box("LED optical window",(x,-8.74,.055),(.19,.055,.06),led,group,ledrail)
    layers=[
        ("reflector",.10,.025,white),
        ("light_guide",.20,.16,guide),
        ("diffuser",.293,.026,diffuser),
        ("prism_film",.327,.026,prism),
        ("rear_polarizer",.36,.026,polarizer),
        ("tft_glass",.406,.066,tft),
        ("liquid_crystal",.455,.025,lc),
        ("color_filter",.503,.066,cf),
        ("front_polarizer",.552,.026,front),
    ]
    for index,(name,z,thick,mat) in enumerate(layers,2):
        part=level(name,index,z)
        box(name,(0,0,0),(31.0,17.4,thick),mat,group,part,0 if lod else .009)
        if name=="color_filter" and not lod:
            # Deliberately enlarged RGB/black-matrix detail on a small edge patch.
            box("Enlarged black matrix inset",(0,-8.12,thick/2+.008),(7.8,.83,.016),black,group,part)
            for i in range(60):
                box("Magnified RGB stripe",(-3.77+i*.128,-8.12,thick/2+.021),
                    (.099,.68,.016),colors[i%3],group,part)
        if name=="tft_glass" and not lod:
            for i in range(36):
                box("Enlarged gate trace",(-7.0+i*.40,-8.14,thick/2+.02),
                    (.023,.70,.009),gold,group,part)
    bezel=level("front_edge_frame",11,.586)
    for x in (-15.62,15.62):
        box("Side black retention strip",(x,0,.02),(.22,17.82,.11),black,group,bezel,.016)
    for y in (-8.83,8.83):
        box("Top/bottom retention strip",(0,y,.02),(31.45,.22,.11),black,group,bezel,.016)
    board=empty("driver_board",group,(0,-9.20,.28) if lod else (0,-11.0,.74),root)
    box("Panel driver PCB",(0,0,0),(26.8,1.26,.10),pcb,group,board,.025)
    for x in (-8.0,-3.8,1.7,8.3):
        box("Panel controller",(x,0,.105),(.85,.52,.13),chip,group,board,.025)
        for i in range(9):
            for y in (-.30,.30):
                box("IC pin",(x-.32+i*.08,y,.077),(.041,.13,.035),metal,group,board)
    for i in range(30):
        x=-12.6+i*.85
        box("Passive component",(x,.40,.09),(.17,.12,.08),connector,group,board,.015)
    cof=empty("panel_cof_flex",group,(0,-8.65,.35) if lod else (0,-10.25,.84),root)
    for x in (-10.2,-3.4,3.4,10.2):
        box("COF film",(x,0,0),(2.8,.62,.033),amber,group,cof,.012)
        box("Chip on film",(x,0,.03),(.75,.21,.045),chip,group,cof,.01)
        for i in range(12):
            box("COF bond trace",(x-1.27+i*.23,.20,.022),(.024,.20,.009),gold,group,cof)
    header=empty("edp_header",group,(4.0,-.30,.07),board)
    box("Shielded micro coax base",(0,0,.10),(1.82,.55,.20),metal,group,header,.025)
    box("Socket dielectric",(0,-.10,.15),(1.65,.36,.13),connector,group,header)
    for i in range(30):
        box("0.5 mm pitch contact",((i-14.5)*.05,-.20,.20),(.022,.20,.025),gold,group,header)
    plug=empty("edp_plug",group,(0,-.45,.07) if lod else (0,-1.1,.11),header)
    box("Cable plug shielding",(0,0,.12),(1.80,.38,.19),metal,group,plug,.02)
    box("Foil pull tab",(0,-.33,.12),(1.66,.32,.045),black,group,plug,.015)
    cable=empty("edp_cable",group,(0,-.28,.10),plug)
    box("Wrapped flat micro coax bundle",(0,-.85,0),(1.60,1.70,.08),black,group,cable,.025)
def export(scene):
    lod=scene.collection.children["notebook-lcd-panel | LOD"]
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
    target=bpy.data.scenes.new("Export LCD panel")
    bpy.context.window.scene=target
    asset=empty("notebook_lcd_panel_asset",target.collection)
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
        part.name="lcd_"+parent.name.split(".")[0]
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
    path=folder/"notebook-lcd-panel.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")



default=bpy.context.scene
scene=shot("notebook-lcd-panel",build,(24,-35,24),(0,4,4.0),43,-.40)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=14
scene.render.resolution_x=1440
scene.render.resolution_y=1080
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-lcd-panel.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
