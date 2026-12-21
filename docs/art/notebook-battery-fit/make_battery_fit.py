"""Narrow battery and bay candidate for the Mobile Study 14 base."""
import json
from math import pi
from pathlib import Path
import struct
import sys

import bpy
from mathutils import Vector

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, empty, material, ring, tubes

steel=material("Stamp formed bay support",(.29,.32,.35),.76,.39)
brass=material("Battery boss insert",(.56,.34,.13),.76,.34)
pad=material("Compressible bay spacer",(.058,.063,.072),.04,.76)
wire=material("Battery harness black jacket",(.045,.049,.054),.04,.60)
MOUNTS=[(-.113,.098),(-.060,.098),(.060,.098),(.113,.098),(0,.050)]
Y=-.0124


def pos(x,y,z):
    return (x,-z,y)


def block(name,point,size,mat,group,parent,edge=0):
    x,y,z=size
    return box(name,pos(*point),(x,z,y),mat,group,parent,edge)


def build(scene):
    group=scene.collection
    root=empty("mobile_battery_fit_asset",group)
    before=set(bpy.data.objects)
    source=OUT.parent/"notebook-battery"/"realtime-candidate"/"notebook-battery.glb"
    bpy.ops.import_scene.gltf(filepath=str(source))
    nodes={o.name:o for o in set(bpy.data.objects)-before}
    source_root=next(o for o in nodes.values() if o.parent is None)
    pack=nodes["notebook_battery"]
    pack.parent=root
    pack.name="fit_narrow_battery_pack"
    pack.location=pos(0,Y,.074)
    pack.rotation_euler.y=pi
    pack.scale=(248/272,42/82,1)
    # The donor harness and five molded ears do not go to the same places on
    # this chassis. New ears below are independent from the scaled enclosure.
    bpy.data.objects.remove(nodes["notebook_harness"],do_unlink=True)
    # Original donor ears lie on x tracks; remove disconnected components that
    # extend beyond the compressed perimeter by cutting the excess on both sides.
    for sign in (-1,1):
        cutter=box("Donor mount ear trim",(0,sign*4.88*.01,.003),
                   (.29,.01525,.020),pad,group,pack)
        modifier=pack.modifiers.new("Trim scaled donor mounting ears","BOOLEAN")
        modifier.operation="DIFFERENCE"
        modifier.object=cutter
        bpy.context.view_layer.objects.active=pack
        bpy.ops.object.modifier_apply(modifier=modifier.name)
        bpy.data.objects.remove(cutter,do_unlink=True)
    bay=empty("fit_battery_bay",group,parent=root)
    ears=empty("fit_battery_mount_ears",group,parent=root)
    for index,(x,z) in enumerate(MOUNTS,1):
        seat=empty(f"fit_battery_boss_{index}",group,pos(x,Y+.0013,z),bay)
        ring("Battery captive insert",.00102,.00310,.0026,(0,0,0),brass,group,seat,18)
        block("Boss support bridge",(x,Y+.0036,z),(.0082,.0020,.007),steel,group,bay,.00025)
        ring("Pack flange with open screw eye",.00114,.0034,.00165,pos(x,Y-.0010,z),
             steel,group,ears,18)
        join_z=z-.0044 if z>.074 else z+.0044
        block("Side flange bridge",(x,Y-.0010,join_z),(.0054,.00165,.0052),steel,group,ears,.00023)
        screw=nodes["notebook_screw_"+str(index)]
        screw.name=f"fit_battery_screw_{index}"
        screw.parent=root
        screw.rotation_euler.y=pi
        screw.location=pos(x,Y-.00235,z)
    # Bridge from the four forward bosses to the solid front strip of the carrier.
    for x,z in MOUNTS[:4]:
        block("Front carrier attachment riser",(x,-.00645,z),(.0072,.0050,.0064),
              steel,group,bay,.00020)
    # Reach the side ledges without adding a screw above the touchpad center.
    block("Cross brace behind touchpad",(0,-.0095,.050),(.133,.0015,.0058),
          steel,group,bay,.00022)
    for x in (-.064,.064):
        block("Cross brace side end tab",(x,-.0069,.050),(.0052,.0052,.0064),
              steel,group,bay,.00020)
    for x in (-.100,-.054,.054,.100):
        block("Insulating seat pad",(x,Y+.0004,.091),(.011,.0008,.0045),pad,group,bay,.00016)
    for x in (-.1245,.1245):
        block("Lateral guide stop",(x,Y-.0018,.074),(.0013,.0038,.011),pad,group,bay,.00023)
    block("Near edge resilient seat",(0,Y+.0011,.0524),(.019,.0022,.0030),pad,group,bay,.00022)

    header=nodes["notebook_board_socket"]
    header.name="fit_battery_board_socket"
    header.parent=root
    header.rotation_euler.y=pi
    header.location=pos(-.030,-.0139,.0343)
    plug=nodes["notebook_battery_plug"]
    plug.name="fit_battery_line_plug"
    plug.parent=root
    plug.rotation_euler.y=pi
    plug.location=pos(-.030,-.0166,.0392)
    nodes["notebook_plug_latch"].name="fit_battery_plug_latch"
    harness=empty("fit_battery_line_harness",group,parent=root)
    for i in range(8):
        offset=(i-3.5)*.00142
        line=[pos(-.027+offset,-.0162,.0543),pos(-.027+offset,-.0163,.0498),
              pos(-.029+offset,-.0165,.0462),pos(-.030+offset,-.0166,.0434)]
        tubes("Closed pack to board conductor",[line],.00038,wire,group,harness)
    block("Battery harness retention tape",(-.027,-.0170,.0527),(.015,.00062,.004),
          pad,group,harness,.00020)
    empty("fit_battery_header_anchor",group,header.location,root)
    empty("fit_battery_case_anchor",group,pack.location,root)
    bpy.data.objects.remove(source_root,do_unlink=True)
    return root,pack


def studio(scene):
    scene.world=bpy.data.worlds.new("Battery bay studio")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.20,.24,.30,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.52
    target=Vector((0,-.073,-.014))
    for name,power,point in [("Main",15,(-.19,-.20,-.20)),
                              ("Fill",11,(.16,.04,-.19)),("Rim",9,(.12,-.21,-.10))]:
        data=bpy.data.lights.new(name,"AREA")
        data.energy=power
        data.shape="DISK"
        data.size=.15
        obj=bpy.data.objects.new(name,data)
        scene.collection.objects.link(obj)
        obj.location=point
        obj.rotation_euler=(target-obj.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Battery pack bottom view")
    camera=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(camera)
    camera.location=(.08,-.17,-.29)
    camera.rotation_euler=(target-camera.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.300
    optics.clip_start=.001
    scene.camera=camera
    scene.render.engine="CYCLES"
    scene.cycles.samples=11
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1320
    scene.render.resolution_y=820
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-battery-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root,pack=build(scene)
studio(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-battery-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for obj in [root,*root.children_recursive]:
    obj.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-battery-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,export_yup=True,
                         export_animations=False,export_cameras=False,export_lights=False)
with path.open("rb") as stream:
    stream.read(12)
    size,_=struct.unpack("<II",stream.read(8))
    gltf=json.loads(stream.read(size))
out=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
         triangles=sum(gltf["accessors"][p["indices"]]["count"]//3 for m in gltf["meshes"] for p in m["primitives"]),
         nodes=[{k:v for k,v in n.items() if k in ("name","translation","children","mesh","rotation","scale")}
                for n in gltf["nodes"]])
path.with_name("manifest.json").write_text(json.dumps(out,indent=2)+"\n",encoding="utf-8")
bpy.ops.render.render(write_still=True)

