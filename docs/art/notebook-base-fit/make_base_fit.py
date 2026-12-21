"""Offline bottom chassis fit candidate for the PC WORLD teaching notebook."""
import json
from math import pi
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent
ART = OUT.parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(ART / "cooling-power"))
from make_assets import box, cap, empty, material, ring, shot

metal = material("Stamped zinc plated carrier steel", (.29,.33,.38), .82,.37)
brass = material("Knurled brass chassis insert", (.60,.36,.15), .75,.33)
black = material("Graphite nylon catch", (.042,.049,.058), .09,.49)
screw_mat = material("Black nickel removable screw", (.12,.14,.17), .74,.36)
cable_flat = material("Smoke covered display cable", (.080,.079,.069), .09,.50)
cable_main = material("Light MAIN coax jacket", (.58,.57,.52), .04,.53)
cable_aux = material("Dark AUX coax jacket", (.043,.047,.051), .05,.51)

BOARD_Y = -.0131
BOARD_Z = -.022
COVER_Y = -.0232
HOLES_MM = [(-117,-50),(-69,-57),(69,-57),(117,-50),(-89,52),(94,52),(0,53)]
COVER_HOLES_MM = [(-142,95.5),(142,95.5),(-142,9),(142,9),
                  (-142,-92.5),(142,-92.5),(-51.5,-92.5),(51.5,-92.5)]


def xyz(x, y, z):
    """GLB positions (X across, Y up, Z forward) to local Blender axes."""
    return (x,-z,y)


def import_asset(folder, parent):
    existing = set(bpy.data.objects)
    path = ART/folder/"realtime-candidate"/(folder+".glb")
    bpy.ops.import_scene.gltf(filepath=str(path))
    added = set(bpy.data.objects)-existing
    root = next(obj for obj in added if obj.parent is None)
    root.parent = parent
    return root, {obj.name:obj for obj in added}


def strut(name, start, end, width, thickness, mat, group, root):
    a,b = Vector(start),Vector(end)
    delta=b-a
    obj=box(name,(a+b)/2,(delta.length,width,thickness),mat,group,root,.00012)
    obj.rotation_euler=delta.to_track_quat("X","Z").to_euler()
    return obj


def setup():
    scene=bpy.context.scene
    scene.name="Mobile Study 14 base fit"
    scene.unit_settings.system="METRIC"
    author=scene.collection
    root=empty("mobile_base_fit_asset",author)
    upper,_=import_asset("notebook-palmrest",root)
    cover_group=empty("fit_base_cover_release",author,xyz(0,COVER_Y,0),root)
    cover,cover_parts=import_asset("notebook-base-cover",cover_group)
    cover.rotation_euler.y=pi
    board_group=empty("fit_mainboard_release",author,xyz(0,BOARD_Y,BOARD_Z),root)
    board,_=import_asset("notebook-mainboard",board_group)
    board.rotation_euler.y=pi
    bpy.data.objects.remove(bpy.data.objects["palmrest_board_battery_mounts"],do_unlink=True)
    bpy.data.objects.remove(bpy.data.objects["palmrest_cover_clip_receivers"],do_unlink=True)
    bpy.context.view_layer.update()

    fastening=empty("fit_cover_fastening",author,parent=upper)
    for i,(x,y) in enumerate(COVER_HOLES_MM,1):
        lx,ly= x*.001,y*.001
        tie=empty(f"fit_cover_screw_receiver_{i:02}",author,(lx,ly,-.0175),fastening)
        ring("Extension sleeve coaxial with shell screw",.00104,.00275,.0062,
             (0,0,0),brass,author,tie,16)
    for name,screw in cover_parts.items():
        if name.startswith(("base_screw_","base_captive_screw_")):
            cap("Extended captive or removable shank",.00091,.00245,(0,0,-.00392),
                screw_mat,author,screw,14)
    catches=empty("fit_perimeter_receivers",author,parent=upper)
    for name,clip in sorted(cover_parts.items()):
        if not name.startswith("base_clip_"):
            continue
        hook=clip.matrix_world @ Vector((0,.0026,-.0051))
        catch=empty("fit_receiver_"+name.removeprefix("base_clip_"),author,hook,catches)
        catch.rotation_euler=clip.matrix_world.to_euler()
        for x in (-.00375,.00375):
            box("Receiver cheek outside hook width",(x,-.0003,-.0006),
                (.0015,.0044,.0038),black,author,catch,.00020)
        box("Hook landing below flexible tongue",(0,.00145,.00150),
            (.0080,.00145,.0010),black,author,catch,.00013)

    mount=empty("fit_pcb_support_carrier",author,parent=upper)
    pcb_points=[(-x*.001,-(BOARD_Z-y*.001)) for x,y in HOLES_MM]
    # The crossmembers sit above the board backside. Three short webs bridge
    # offsets between the asymmetrical rear bore centers and the nearest rail.
    for axis,(y,span) in enumerate([(.072,.281),(-.0305,.231)]):
        rail=empty(f"fit_carrier_rail_{axis+1}",author,(0,y,-.0109),mount)
        box("PCB carrier folded crossmember",(0,0,0),(span,.0062,.00165),metal,author,rail,.00018)
        for side in (-1,1):
            x=side*(span/2-.0034)
            box("Crossmember return tab",(x,0,.0020),(.0068,.0062,.0040),metal,author,rail,.00018)
    fasteners=empty("fit_mainboard_fasteners",author,parent=board_group)
    for i,(x,y) in enumerate(pcb_points,1):
        socket=empty(f"fit_pcb_socket_{i:02}",author,(x,y,0),mount)
        ring("Board mounting post",.00108,.00285,.0015,(0,0,-.01159),brass,author,socket,18)
        bolt=empty(f"fit_pcb_screw_{i:02}",author,(x,y,-.0010),fasteners)
        cap("PCB screw shoulder",.00235,.00072,(0,0,-.00050),screw_mat,author,bolt,16)
        cap("PCB screw threaded core",.00102,.0023,(0,0,.0010),screw_mat,author,bolt,14)
        for angle in (0,pi/2):
            tool=box("Cross-drive marking",(0,0,-.000873),(.0027,.00038,.00006),
                     metal,author,bolt)
            tool.rotation_euler.z=angle

    anchor=empty("fit_mounting_anchors",author,parent=root)
    for name,coords in {
        "keyboard_window":(0,0,-.0405),"touchpad_window":(0,0,.0523),
        "display_axis_center":(0,-.0038,-.103),
        "display_hinge_left":(-.108,-.0038,-.103),
        "display_hinge_right":(.108,-.0038,-.103),
        "display_edp_exit":(.040,-.017,-.100),
        "display_main_exit":(-.108,-.017,-.100),
        "display_aux_exit":(.108,-.017,-.100),
        "board_edp_header":(.070,BOARD_Y-.0008,BOARD_Z-.047),
        "board_wlan_area":(.090,BOARD_Y-.0008,BOARD_Z+.003)
    }.items():
        empty("fit_"+name+"_anchor",author,xyz(*coords),anchor)
    routes=empty("fit_base_harness",author,parent=upper)
    paths=[
        ("edp",[(.040,-.017,-.100),(.044,-.017,-.093),(.069,-.017,-.087),
                (.070,-.016,-.073),(.070,-.0139,-.069)],cable_flat,.0050,.0007),
        ("main",[(-.108,-.017,-.100),(-.095,-.018,-.096),(.106,-.018,-.095),
                 (.131,-.018,-.086),(.133,-.018,-.029),(.104,-.018,-.023),
                 (.086,-.017,-.008)],cable_main,.00076,.00076),
        ("aux",[(.108,-.017,-.100),(.129,-.019,-.091),(.136,-.019,-.085),
                (.136,-.019,-.030),(.106,-.019,-.018),(.093,-.017,-.008)],
         cable_aux,.00076,.00076),
    ]
    for name,points,mat,width,height in paths:
        bundle=empty(f"fit_base_{name}_guide",author,parent=routes)
        for start,end in zip(points,points[1:]):
            strut("Removable illustrative cable stage",xyz(*start),xyz(*end),
                  width,height,mat,author,bundle)
    return scene,root,cover_group,board_group


def export_manifest(path):
    with path.open("rb") as stream:
        stream.read(12)
        size,_=struct.unpack("<II",stream.read(8))
        gltf=json.loads(stream.read(size))
    nodes=gltf["nodes"]
    parents={child:i for i,node in enumerate(nodes) for child in node.get("children",[])}
    records=[dict(name=n["name"],parent=nodes[parents[i]]["name"] if i in parents else None,
                  **{k:n[k] for k in ("translation","rotation","scale","matrix","mesh") if k in n})
             for i,n in enumerate(nodes)]
    triangles=sum(gltf["accessors"][prim["indices"]]["count"]//3
                  for n in nodes if "mesh" in n for prim in gltf["meshes"][n["mesh"]]["primitives"])
    result=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
                triangles=triangles,nodes=records)
    path.with_name("manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


def render(scene,cover,board):
    # The asset was saved in its nominal pose before making this display-only explosion.
    cover.location+=Vector((.063,-.133,-.018))
    board.location.z-=.010
    world=bpy.data.worlds.new("Cool photography ambient")
    world.use_nodes=True
    world.node_tree.nodes["Background"].inputs[0].default_value=(.20,.25,.31,1)
    world.node_tree.nodes["Background"].inputs[1].default_value=.55
    scene.world=world
    target=Vector((.032,-.051,-.012))
    for name,pos,power,tint in [
        ("Large key",(-.19,-.11,-.29),22,(1,.92,.81)),
        ("Rear fill",(.19,.16,-.24),15,(.72,.83,1)),
        ("Edge strip",(.22,-.30,-.18),9,(.83,.90,1)),
    ]:
        data=bpy.data.lights.new(name,"AREA")
        data.energy=power
        data.color=tint
        data.shape="DISK"
        data.size=.20
        light=bpy.data.objects.new(name,data)
        scene.collection.objects.link(light)
        light.location=pos
        light.rotation_euler=(target-light.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Base assembly studio camera")
    camera=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(camera)
    camera.location=(.11,-.28,-.49)
    camera.rotation_euler=(target-camera.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.49
    optics.clip_start=.002
    scene.camera=camera
    scene.render.engine="CYCLES"
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1380
    scene.render.resolution_y=1050
    scene.render.resolution_percentage=100
    scene.render.image_settings.file_format="PNG"
    scene.render.filepath=str(OUT/"notebook-base-fit.png")
    bpy.ops.render.render(write_still=True)


scene,root,cover,board=setup()
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-base-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for obj in [root,*root.children_recursive]:
    obj.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-base-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
export_manifest(path)
render(scene,cover,board)
