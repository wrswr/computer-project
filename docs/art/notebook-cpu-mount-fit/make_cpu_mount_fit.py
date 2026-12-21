"""CPU cooler mount geometry shared by the Mobile Study 14 PCB and cold plate."""
import json
from math import pi
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector

OUT=Path(__file__).resolve().parent
ART=OUT.parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(ART/"cooling-power"))
from make_assets import box, cap, empty, material, ring

POINTS=[(.017,-.042),(.059,-.042),(.059,-.066),(.017,-.066)]
BOARD_Y=-.0131
BOARD_Z=-.022
steel=material("Stamped nickel retaining bridge",(.39,.43,.47),.87,.30)
brass=material("Threaded mounting insert",(.58,.35,.15),.80,.29)
insulator=material("Insulating rear frame pads",(.047,.052,.065),.04,.64)
spring=material("Spring steel",(.57,.60,.63),.84,.32)


def pos(x,y,z):
    return (x,-z,y)


def part(name,point,size,mat,group,parent,bevel=0):
    x,y,z=size
    return box(name,pos(*point),(x,z,y),mat,group,parent,bevel)


def board_variant(scene,root):
    source=ART/"notebook-mainboard"/"make_mainboard.py"
    text=source.read_text(encoding="utf-8-sig").split("\ndef export(",1)[0]
    # Only construct the donor meshes. Omit its prior topology audit workflow.
    start=text.index("    bpy.context.view_layer.update()")
    finish=text.index('    cpu=empty("cpu_bga_soldered"',start)
    text=text[:start]+text[finish:]
    text=text.replace('        w=rng.choice([.09,.12,.18])',
                      '        if any((x-hx)**2+(y-hy)**2 < .52**2 for hx,hy in COOLER_POINTS): continue\n'
                      '        w=rng.choice([.09,.12,.18])')
    scope={"__file__":str(source),"__name__":"mount_variant"}
    exec(compile(text,str(source),"exec"),scope)
    # Donor is centimeters; installed board is flipped around front/rear GLB Z.
    holes=[(-x*100,-(z-BOARD_Z)*100) for x,z in POINTS]
    scope["COOLER_POINTS"]=holes
    scope["HOLES"]=[*scope["HOLES"],*holes]
    collection=bpy.data.collections.new("Mainboard with four cooler bores")
    scene.collection.children.link(collection)
    scope["build"](collection,True)
    board=next(o for o in collection.objects if o.parent is None)
    board.name="cpu_mount_pcb_variant"
    board.parent=root
    board.scale=(.01,.01,.01)
    board.location=pos(0,BOARD_Y,BOARD_Z)
    board.rotation_euler.y=pi
    for obj in board.children_recursive:
        if obj.type=="EMPTY":
            obj.name="cpu_mount_mobile_"+obj.name
    return board


def hardware(group,root):
    fixed=empty("cpu_mount_insulated_backing",group,parent=root)
    moving=empty("cpu_mount_coldplate_retainer",group,parent=root)
    screws=empty("cpu_mount_captive_screws",group,parent=moving)
    for x in (.017,.059):
        part("Insulating strip between PCB and metal",(x,-.01225,-.054),
             (.0050,.00040,.0295),insulator,group,fixed,.00015)
        part("Stamped backing rail",(x,-.01152,-.054),
             (.0054,.0011,.0295),steel,group,fixed,.00020)
    part("Backplate tie bridge",(.038,-.0115,-.0676),(.042,.00115,.0038),
         steel,group,fixed,.00018)
    for i,(x,z) in enumerate(POINTS,1):
        post=empty(f"cpu_mount_post_{i}",group,pos(x,-.0134,z),fixed)
        ring("Through-PCB threaded sleeve",.00086,.00130,.0049,(0,0,0),
             brass,group,post,20)
        ring("Insulated front land",.00130,.00255,.00040,(0,0,-.00075),
             insulator,group,post,20)
        ear=empty(f"cpu_mount_ear_{i}",group,pos(x,-.01825,z),moving)
        ring("Coldplate retainer screw eye",.00154,.00325,.00100,(0,0,0),
             steel,group,ear,20)
        side=1 if x<.038 else -1
        part("Lateral retainer arm",(side*.0048,0,0),(.0075,.0010,.0037),
             steel,group,ear,.00022)
        dx=x+side*.0085
        part("Retainer longitudinal link",(dx,-.01825,(z-.054)*.5),
             (.0038,.0010,.0123),steel,group,moving,.00022)
        screw=empty(f"cpu_mount_screw_{i}",group,pos(x,-.02030,z),screws)
        cap("Captive shoulder screw head",.00211,.00080,(0,0,0),spring,group,screw,22)
        cap("Threaded core",.00081,.00565,(0,0,.00250),steel,group,screw,16)
        ring("Spring retainer",.00102,.00174,.00058,(0,0,.00082),spring,group,screw,18)
        ring("Spring lower seat",.00102,.00174,.00058,(0,0,.00169),spring,group,screw,18)
        part("Cross recess line A",(0,-.00043,0),(.0026,.00006,.00027),insulator,group,screw)
        part("Cross recess line B",(0,-.00043,0),(.00027,.00006,.0026),insulator,group,screw)
        empty(f"cpu_mount_axis_{i}",group,pos(x,-.0131,z),root)
    for x in (.0265,.0495):
        part("Pressure bridge shoulder",(x,-.01855,-.054),(.0040,.00084,.020),
             steel,group,moving,.00016)
    empty("cpu_mount_die_plane",group,pos(.038,-.01745,-.054),root)


def studio(scene):
    target=Vector((.037,.054,-.015))
    scene.world=bpy.data.worlds.new("Mount engineering photo")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.17,.22,.29,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.55
    for name,energy,at in [("Key",5,(-.02,-.04,-.12)),("Fill",4,(.11,.13,-.15)),
                           ("Rim",4,(-.07,.16,-.07))]:
        light=bpy.data.lights.new(name,"AREA")
        light.energy=energy
        light.size=.086
        obj=bpy.data.objects.new(name,light)
        scene.collection.objects.link(obj)
        obj.location=at
        obj.rotation_euler=(target-obj.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Pressure bridge detail")
    cam=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(cam)
    cam.location=(.083,.006,-.175)
    cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.085
    optics.clip_start=.001
    scene.camera=cam
    scene.render.engine="CYCLES"
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1280
    scene.render.resolution_y=910
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-cpu-mount-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root=empty("mobile_cpu_mount_fit_asset",scene.collection)
board_variant(scene,root)
hardware(scene.collection,root)
studio(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-cpu-mount-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for node in [root,*root.children_recursive]:
    node.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-cpu-mount-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                         export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
with path.open("rb") as stream:
    stream.read(12)
    size,_=struct.unpack("<II",stream.read(8))
    gltf=json.loads(stream.read(size))
manifest=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
              triangles=sum(gltf["accessors"][p["indices"]]["count"]//3 for m in gltf["meshes"] for p in m["primitives"]),
              nodes=gltf["nodes"])
path.with_name("manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf-8")
# Include the actual cold plate in the illustration without duplicating it in the candidate.
previous=set(bpy.data.objects)
bpy.ops.import_scene.gltf(filepath=str(ART/"notebook-cooling-fit"/"realtime-candidate"/"notebook-cooling-fit.glb"))
added=set(bpy.data.objects)-previous
plate=next(o for o in added if o.name=="fit_cooling_cold_plate")
bpy.context.view_layer.update()
pose=plate.matrix_world.copy()
plate.parent=None
plate.matrix_world=pose
for obj in added:
    if obj!=plate and obj not in plate.children_recursive:
        obj.hide_render=True
bpy.ops.render.render(write_still=True)
