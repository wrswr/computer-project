"""Bolt-in teaching variant for the Mobile Study 14 chassis USB-C sidewall."""
from math import cos, pi, sin
from pathlib import Path
import json
import struct
import sys

import bpy
from mathutils import Vector

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(OUT.parent / "cooling-power"))
from make_assets import box, empty, material, mesh, ring

frame = material("Graphite anodized sidewall", (.12,.15,.18), .73,.40)
nickel = material("Connector shield", (.52,.54,.56), .85,.27)
black = material("Connector dielectric", (.03,.038,.044), .04,.48)
board = material("Daughterboard solder mask", (.031,.12,.072), .10,.50)
gold = material("Gold plated contacts", (.55,.32,.10), .77,.24)
flex = material("Shielded flexible harness", (.20,.115,.061), .22,.54)

PORTS = (-.060,-.039)
PORT_Y = -.0145


def pos(x,y,z):
    return (x,-z,y)


def block(name, at, dimensions, mat, group, parent, bevel=0):
    x,y,z = dimensions
    return box(name,pos(*at),(x,z,y),mat,group,parent,bevel)


def capsule(width,height):
    c=(width-height)*.5
    return [(sign*c+cos(a)*height*.5,sin(a)*height*.5)
            for sign,start in [(1,-pi/2),(-1,pi/2)]
            for a in [start+i*pi/12 for i in range(13)]]


def tube(name, at, w,h,depth,mat,group,parent,wall=None):
    outer=capsule(w,h)
    sections=[(-depth/2,outer),(depth/2,outer)]
    if wall:
        inner=capsule(w-wall*2,h-wall*2)
        sections.extend([(depth/2,inner),(-depth/2,inner)])
    n=len(outer)
    vertices=[(x,z,y) for x, profile in sections for z,y in profile]
    if wall:
        faces=[(a*n+i,((a+1)%4)*n+i,((a+1)%4)*n+(i+1)%n,a*n+(i+1)%n)
               for a in range(4) for i in range(n)]
    else:
        faces=[tuple(range(n)),tuple(reversed(range(n,2*n)))]
        faces.extend((i,n+i,n+(i+1)%n,(i+1)%n) for i in range(n))
    obj=mesh(name,vertices,[tuple(reversed(face)) for face in faces],mat,group,parent)
    obj.location=pos(*at)
    return obj


def open_slot(rail,cutter):
    modifier=rail.modifiers.new("Through sidewall USB-C opening","BOOLEAN")
    modifier.operation="DIFFERENCE"
    modifier.object=cutter
    bpy.context.view_layer.objects.active=rail
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter,do_unlink=True)


def build(scene):
    group=scene.collection
    root=empty("mobile_usbc_fit_asset",group)
    rails=empty("usbc_replacement_rim",group,parent=root)
    # Reproduce the original end walls. The add-on replaces the rim mesh only.
    for z in (-.1043,.1043):
        block("End return",(0,-.0135,z),(.3116,.0084,.0022),frame,group,rails,.00055)
    for side,label in [(-1,"left"),(1,"right")]:
        edge=empty("usbc_"+label+"_rail",group,parent=rails)
        rail=block("Sidewall rail",(side*.1563,-.0135,0),(.0020,.0084,.2038),frame,group,edge)
        for z in PORTS:
            open_slot(rail,tube("Capsule window cutter",(side*.1563,PORT_Y,z),.0105,.0046,
                               .007,frame,group,edge))
        bevel=rail.modifiers.new("Soft sidewall edge","BEVEL")
        bevel.width=.00024
        bevel.segments=2
        for z in (-.102,.102):
            block("Corner return",(side*.154,-.0135,z),(.0042,.0084,.0040),frame,group,edge,.0006)
        module=empty("usbc_"+label+"_module",group,parent=root)
        block("Two-port daughterboard",(side*.1481,-.01745,-.0495),
              (.0116,.0008,.039),board,group,module,.00035)
        for z in (-.066,-.032):
            ring("Board fixing eye",.0009,.00172,.00055,pos(side*.144,-.0169,z),
                 nickel,group,module,16)
        for index,z in enumerate(PORTS,1):
            port=empty(f"usbc_{label}_port_{index}",group,pos(side*.1574,PORT_Y,z),module)
            tube("Nickel receptacle mouth",(-side*.00365,0,0),.0090,.00335,.0077,nickel,group,port,.00029)
            block("Recessed socket floor",(-side*.00715,0,0),(.00095,.00277,.0080),black,group,port,.0002)
            block("Reversible dielectric tongue",(-side*.0041,0,0),(.0050,.00066,.00645),black,group,port,.00020)
            for i in range(12):
                for sy in (-1,1):
                    block("Gold contact",(-side*.00385,sy*.00035,(i-5.5)*.00049),
                          (.0038,.00008,.00019),gold,group,port)
            empty("usbc_"+label+f"_external_anchor_{index}",group,
                  pos(side*.00025,0,0),port)
            harness=empty("usbc_"+label+f"_harness_{index}",group,parent=module)
            # Board-end terminal is a symbolic adapter aligned with the stock port face.
            block("Shielded extension span",(side*.13585,-.0169,z),(.0189,.0007,.0044),flex,group,harness,.00018)
            block("Board-end adapter housing",(side*.1274,-.0164,z),(.0038,.00245,.0072),black,group,harness,.00028)
            empty("usbc_"+label+f"_board_anchor_{index}",group,pos(side*.12605,-.0164,z),harness)
    return root


def studio(scene):
    scene.world=bpy.data.worlds.new("USB sidewall studio")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.19,.24,.30,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.55
    target=Vector((.149,.05,-.013))
    for name,at,power,size in [
            ("Main softbox",(.24,-.04,.14),7,.13),
            ("Fill",(.068,.11,.094),4,.11),
            ("Rim",(.17,.15,.04),3,.08)]:
        data=bpy.data.lights.new(name,"AREA")
        data.energy=power
        data.shape="DISK"
        data.size=size
        light=bpy.data.objects.new(name,data)
        scene.collection.objects.link(light)
        light.location=at
        light.rotation_euler=(target-light.location).to_track_quat("-Z","Y").to_euler()
    optic=bpy.data.cameras.new("Dual USB-C close-up")
    cam=bpy.data.objects.new(optic.name,optic)
    scene.collection.objects.link(cam)
    cam.location=(.245,-.015,.036)
    cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler()
    optic.type="ORTHO"
    optic.ortho_scale=.087
    optic.clip_start=.001
    scene.camera=cam
    scene.render.engine="CYCLES"
    scene.cycles.samples=12
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1240
    scene.render.resolution_y=870
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-usbc-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root=build(scene)
studio(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-usbc-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for obj in [root,*root.children_recursive]:
    obj.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-usbc-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                         export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
with path.open("rb") as stream:
    stream.read(12)
    size,_=struct.unpack("<II",stream.read(8))
    gltf=json.loads(stream.read(size))
m=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
       triangles=sum(gltf["accessors"][p["indices"]]["count"]//3 for v in gltf["meshes"] for p in v["primitives"]),
       nodes=[{k:v for k,v in n.items() if k in ("name","translation","children","mesh")} for n in gltf["nodes"]])
path.with_name("manifest.json").write_text(json.dumps(m,indent=2)+"\n",encoding="utf-8")
bpy.ops.render.render(write_still=True)

