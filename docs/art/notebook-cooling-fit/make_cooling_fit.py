"""Cooling assembly fitted to the Mobile Study 14 notebook coordinate system."""
from math import pi
from pathlib import Path
import json
import struct
import sys

import bpy
from mathutils import Vector

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, ring, tubes

copper=material("Flattened copper heat spreader",(.59,.265,.115),.83,.29)
nickel=material("Nickel plated cold plate",(.42,.48,.52),.88,.29)
brass=material("Chassis inserts",(.61,.38,.15),.79,.34)
graphite=material("Foam duct seal",(.041,.049,.058),.08,.68)
ink=material("Pale torque index",(.64,.70,.74),.21,.51)
CPU=(.038,-.01745,-.054)
FAN=(-.066,-.01668,-.068)
CORNERS=[(.023,-.043),(.053,-.043),(.053,-.065),(.023,-.065)]


def pos(x,y,z):
    return (x,-z,y)


def part(name,at,size,mat,group,parent,bevel=0):
    x,y,z=size
    return box(name,pos(*at),(x,z,y),mat,group,parent,bevel)


def donor_fan(group,root):
    old=set(bpy.data.objects)
    source=OUT.parent/"notebook-cooling"/"realtime-candidate"/"notebook-cooling.glb"
    bpy.ops.import_scene.gltf(filepath=str(source))
    objs={obj.name:obj for obj in set(bpy.data.objects)-old}
    fan=objs["cooling_fan_housing"]
    plug=objs["cooling_fan_plug"]
    plug.parent=root
    plug.name="fit_cooling_connector"
    plug.location=pos(.0735,-.0162,-.039)
    plug.rotation_euler.z=pi/2
    fan.parent=root
    fan.name="fit_cooling_fan_housing"
    fan.location=pos(*FAN)
    # Flip about rear/front (glTF Z), retain negative-Z outlet and place intake below.
    fan.rotation_euler.y=pi
    fan.scale=(.86,.74,.52)
    objs["cooling_fan_rotor"].name="fit_cooling_fan_rotor"
    bpy.data.objects.remove(objs["cooling_fan_cable"],do_unlink=True)
    original_root=objs["notebook_cooling_asset"]
    for obj in reversed(list(original_root.children_recursive)):
        bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.objects.remove(original_root,do_unlink=True)



def build(scene):
    group=scene.collection
    root=empty("mobile_cooling_fit_asset",group)
    donor_fan(group,root)
    heat=empty("fit_cooling_heat_sink",group,parent=root)
    cpu_x,contact,_=CPU
    plate=empty("fit_cooling_cold_plate",group,pos(*CPU),heat)
    part("Flat die contact surface",(0,-.00064,0),(.025,.00128,.019),copper,group,plate,.00024)
    part("Over die nickel leaf",(0,-.00155,0),(.031,.00080,.023),nickel,group,plate,.00024)
    for i,(x,z) in enumerate(CORNERS,1):
        mount=empty(f"fit_cooling_mount_{i}",group,pos(x,-.0163,z),root)
        ring("Conditional CPU mounting post",.00091,.00265,.0031,(0,0,.0018),
             brass,group,mount,18)
        screw=empty(f"fit_cooling_screw_{i}",group,pos(x,-.01905,z),heat)
        cap("Captive shoulder",.0020,.00064,(0,0,-.00031),nickel,group,screw,18)
        cap("Captive core",.00087,.0026,(0,0,.00117),nickel,group,screw,14)
        ring("Spring seat",.0011,.00162,.00070,(0,0,.00043),nickel,group,screw,16)
        part("Head index",(0,-.00065,0),(.0026,.00005,.00027),ink,group,screw)
        ring("Open spring screw ear",.00104,.0030,.0009,pos(x,-.0184,z),
             nickel,group,heat,18)
        part("Stamped cold-plate arm",((x+cpu_x)*.5,-.0184,z),
             (.014,.0008,.0034),nickel,group,heat,.00016)
        part("Fixed spring ear return",(cpu_x,-.0184,(z+CPU[2])*.5),
             (.0048,.0008,.011),nickel,group,heat,.00014)
    pipes=empty("fit_cooling_heat_pipes",group,parent=heat)
    for offset in (-.0035,.0035):
        points=[(.044,-.0196,-.054+offset),(.030,-.0196,-.060+offset),
                (.018,-.0196,-.071+offset),(.008,-.0196,-.082+offset),
                (-.031,-.0196,-.091+offset),(-.050,-.0196,-.093+offset),
                (-.080,-.0196,-.093+offset)]
        # Route the pipes across the rear corridor.
        tubes("Copper thermal path", [[pos(*p) for p in points]],.00143,copper,group,pipes,True)
        # A thin chilled route keeps the contact plate and ports independent.
    duct=empty("fit_cooling_exhaust_duct",group,parent=heat)
    for x in (-.087,-.045):
        part("Channel side gasket",(x,-.0195,-.0920),(.0015,.0040,.018),
             graphite,group,duct,.00015)
    for y in (-.0216,-.0174):
        part("Channel top or bottom web",(-.066,y,-.0920),(.042,.0007,.018),
             graphite,group,duct,.00015)
    fins=empty("fit_cooling_fin_stack",group,pos(-.066,-.0195,-.0940),heat)
    for i in range(42):
        part("Individual exhaust fin",(-.020+i*.00097,0,0),(.00024,.0034,.0102),
             nickel,group,fins,.00004)
    outlet=empty("fit_cooling_rear_outlet",group,pos(-.066,-.0195,-.1043),root)
    for x in (-.0230,.0230):
        part("Open rear duct side frame",(x,0,0),(.0025,.0054,.0070),
             graphite,group,outlet,.0003)
    for y in (-.0025,.0025):
        part("Open rear duct lip",(0,y,0),(.045,.0008,.0070),
             graphite,group,outlet,.0002)
    harness=empty("fit_cooling_harness",group,parent=root)
    for i in range(4):
        shift=(i-1.5)*.0009
        path=[(-.046,-.0184,-.062+shift),(-.038,-.0186,-.050+shift),
              (-.019,-.0188,-.045+shift),(.026,-.0188,-.043+shift),
              (.055,-.0181,-.039+shift),(.071,-.0162,-.039+shift)]
        tubes("Fan four-wire loom",[[pos(*p) for p in path]],.00032,graphite,group,harness,True)
    support=empty("fit_cooling_fan_support",group,parent=root)
    for x,z in [(-.0454,-.0791),(-.0866,-.0790),(-.0478,-.0510)]:
        ring("Fan carrier mounting collar",.00122,.00275,.00175,pos(x,-.01645,z),
             brass,group,support,16)
    anchors=empty("fit_cooling_anchors",group,parent=root)
    for name,p in {"cpu_contact":CPU,"fan_intake":(-.066,-.0214,-.068),
                   "rear_exhaust":(-.066,-.0195,-.1043),
                   "fan_board_header":(.074,-.0139,-.042)}.items():
        empty("fit_cooling_"+name+"_anchor",group,pos(*p),anchors)
    return root


def studio(scene):
    target=Vector((-.014,.072,-.015))
    scene.world=bpy.data.worlds.new("Cooling study")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.19,.24,.31,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.55
    for name,power,at in [("Key",9,(-.16,-.08,-.18)),("Fill",6,(.15,.11,-.15)),
                          ("Rim",5,(-.10,.18,-.12))]:
        light=bpy.data.lights.new(name,"AREA")
        light.energy=power
        light.shape="DISK"
        light.size=.14
        ob=bpy.data.objects.new(name,light)
        scene.collection.objects.link(ob)
        ob.location=at
        ob.rotation_euler=(target-ob.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Cooling assembly underside")
    camera=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(camera)
    camera.location=(.049,.012,-.22)
    camera.rotation_euler=(target-camera.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.192
    optics.clip_start=.001
    scene.camera=camera
    scene.render.engine="CYCLES"
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1300
    scene.render.resolution_y=850
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-cooling-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root=build(scene)
studio(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-cooling-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for obj in [root,*root.children_recursive]:
    obj.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-cooling-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                         export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
with path.open("rb") as stream:
    stream.read(12)
    size,_=struct.unpack("<II",stream.read(8))
    gltf=json.loads(stream.read(size))
result=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
            triangles=sum(gltf["accessors"][p["indices"]]["count"]//3 for m in gltf["meshes"] for p in m["primitives"]),
            nodes=[{k:v for k,v in n.items() if k in ("name","translation","rotation","children","mesh","scale")}
                   for n in gltf["nodes"]])
path.with_name("manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
bpy.ops.render.render(write_still=True)

