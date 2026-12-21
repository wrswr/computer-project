"""Board-end battery connector and passive harness guide for Mobile Study 14."""
from pathlib import Path
import json
import struct
import sys

import bpy
from mathutils import Vector

OUT=Path(__file__).resolve().parent
ART=OUT.parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(ART/"cooling-power"))
from make_assets import box, empty, material, tubes

bracket=material("Folded shield support",(.39,.43,.47),.84,.31)
liner=material("Black nonconductive spacer",(.042,.047,.059),.05,.70)
clip_material=material("Satin polyamide harness guide",(.08,.094,.11),.10,.45)
cable=material("Flexible insulated loom",(.035,.039,.046),.05,.56)
strap=material("Woven strain-relief tape",(.10,.112,.122),.06,.75)
SOCKET=(-.030,-.0139,.0343)
PLUG=(-.030,-.0166,.0392)


def pos(x,y,z):
    return (x,-z,y)


def block(name,point,dims,mat,group,parent,bevel=0):
    x,y,z=dims
    return box(name,pos(*point),(x,z,y),mat,group,parent,bevel)


def import_ends(group,root):
    before=set(bpy.data.objects)
    path=ART/"notebook-battery-fit"/"realtime-candidate"/"notebook-battery-fit.glb"
    bpy.ops.import_scene.gltf(filepath=str(path))
    new=set(bpy.data.objects)-before
    parts={o.name:o for o in new}
    socket=parts["fit_battery_board_socket"]
    plug=parts["fit_battery_line_plug"]
    latch=parts["fit_battery_plug_latch"]
    socket.name="battery_dock_board_socket"
    plug.name="battery_dock_line_plug"
    latch.name="battery_dock_plug_latch"
    socket.parent=root
    plug.parent=root
    socket.location=pos(*SOCKET)
    plug.location=pos(*PLUG)
    keep={socket,plug,latch}
    for item in new-keep:
        bpy.data.objects.remove(item,do_unlink=True)
    return plug


def build(scene):
    group=scene.collection
    root=empty("mobile_battery_connector_fit_asset",group)
    plug=import_ends(group,root)
    dock=empty("battery_dock_socket_cradle",group,parent=root)
    # Lining at either edge of the donor socket keeps the mating mouth open.
    for side in (-1,1):
        x=-.030+side*.01215
        block("Insulated seating shoe",(x,-.01445,.0334),(.00165,.0010,.0072),
              liner,group,dock,.00013)
        block("Folded socket side retainer",(x,-.01650,.0334),(.00125,.0035,.0068),
              bracket,group,dock,.00013)
        block("Side ledge lands on adapter carrier",(x+side*.00105,-.01440,.0328),
              (.0030,.0007,.0054),bracket,group,dock,.00014)
    block("Rear bridge outside entry envelope",(-.030,-.0155,.0296),
          (.0255,.0018,.0010),bracket,group,dock,.00012)

    guide=empty("battery_dock_chassis_guide",group,parent=root)
    for x in (-.0367,-.0196):
        block("Guide mounting foot",(x,-.0134,.0507),(.0032,.0012,.0050),
              clip_material,group,guide,.00020)
        block("Open channel retaining cheek",(x,-.0153,.0507),(.0011,.0038,.0039),
              clip_material,group,guide,.00016)
    block("Insulating harness bed",(-.02815,-.01455,.0507),(.0165,.0011,.0043),
          liner,group,guide,.00015)
    lock=empty("battery_dock_service_strap",group,pos(-.0277,-.0171,.0507),guide)
    block("Service strap across eight conductors",(0,0,0),(.0178,.00045,.0037),
          strap,group,lock,.00010)

    harness=empty("battery_dock_harness",group,parent=root)
    for i in range(8):
        offset=(i-3.5)*.00142
        route=[(-.030+offset,-.0166,.0434),(-.030+offset,-.0166,.0463),
               (-.0285+offset,-.01615,.0507),(-.027+offset,-.0162,.0543)]
        tubes("Eight-way loom",[[pos(*p) for p in route]],.00036,cable,group,harness,True)
    anchors=empty("battery_dock_anchors",group,parent=root)
    for name,point in {
        "board_footprint":SOCKET,"plug_released":(-.030,-.0166,.0452),
        "guide_center":(-.02815,-.01615,.0507),"pack_exit":(-.027,-.0162,.0543),
    }.items():
        empty("battery_dock_"+name+"_anchor",group,pos(*point),anchors)
    return root


def stage(scene):
    target=Vector(pos(-.030,-.0148,.043))
    scene.world=bpy.data.worlds.new("Battery loom studio")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.18,.23,.29,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.55
    for name,energy,where in [("Key",1.35,(-.020,.030,-.070)),
                              ("Fill",1.00,(-.085,-.053,-.055)),
                              ("Rim",.55,(.012,-.085,-.040))]:
        data=bpy.data.lights.new(name,"AREA")
        data.energy=energy
        data.size=.039
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location=where
        obj.rotation_euler=(target-obj.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Board-end connector close view")
    cam=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(cam)
    cam.location=(-.003,-.086,-.086)
    cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.048
    optics.clip_start=.0005
    scene.camera=cam
    scene.render.engine="CYCLES"
    scene.cycles.samples=14
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1280
    scene.render.resolution_y=870
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-battery-connector-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root=build(scene)
stage(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-battery-connector-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for node in [root,*root.children_recursive]:
    node.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-battery-connector-fit.glb"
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
bpy.ops.render.render(write_still=True)
