"""Rear exhaust shell variant, preserving the Mobile Study 14 cover coordinates."""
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
from make_assets import box, cap, empty

# Center X = -66 mm. Opening covers the nominal frame of the cooling candidate.
LEFT_X,RIGHT_X=-.091,-.041
COVER_Y=-.0232


def definitions(relative, marker):
    source=ART/relative
    body=source.read_text(encoding="utf-8-sig").split(marker,1)[0]
    scope={"__file__":str(source),"__name__":"asset_definitions"}
    exec(compile(body,str(source),"exec"),scope)
    return scope


def add_cover(scene,root):
    donor=definitions("notebook-base-cover/make_cover.py","\ndef export(")
    material_box=donor["box"]
    def cover_box(name,at,dimensions,mat,group,parent=None,bevel=0):
        x,y,z=at
        width,length,height=dimensions
        if name in ("Front or rear wall return","Inner lip return") and y>0:
            # Cover is flipped around the local front/back axis, so X changes sign.
            lo,hi=-width/2,width/2
            for a,b in ((lo,-RIGHT_X*100),(-LEFT_X*100,hi)):
                material_box(name,((a+b)/2,y,z),(b-a,length,height),mat,group,parent,bevel)
            return None
        return material_box(name,at,dimensions,mat,group,parent,bevel)
    donor["box"]=cover_box
    original_clip=donor["clip"]
    def shifted_clip(group,cover,name,point,angle,lod):
        if name=="clip_rear_5":
            point=(9.8,point[1],point[2])
        return original_clip(group,cover,name,point,angle,lod)
    donor["clip"]=shifted_clip
    group=bpy.data.collections.new("Replacement with original fastener axes")
    scene.collection.children.link(group)
    donor["build"](group,True)
    asset=next(obj for obj in group.objects if obj.parent is None)
    asset.name="exhaust_replacement_cover"
    asset.parent=root
    asset.location.z=COVER_Y
    asset.rotation_euler.y=pi
    asset.scale=(.01,.01,.01)
    for node in asset.children_recursive:
        if node.type!="EMPTY":
            continue
        node.name="exhaust_base_"+node.name
        if node.name.startswith(("exhaust_base_screw_","exhaust_base_captive_screw_")):
            cap("Extended screw shank",.091,.245,(0,0,-.392),donor["steel"],group,node,14)
    bpy.context.view_layer.update()
    clip=next(n for n in asset.children_recursive if n.name=="exhaust_base_clip_rear_5")
    # Compute the new receiver from the displaced donor hook without baking its motion.
    seat=clip.matrix_world @ Vector((0,.26,-.51))
    receiver=empty("exhaust_receiver_rear_5",scene.collection,seat,root)
    receiver.rotation_euler=clip.matrix_world.to_euler()
    for x in (-.00375,.00375):
        box("Receiver cheek",(x,-.0003,-.0006),(.0015,.0044,.0038),
            donor["rib"],scene.collection,receiver,.00018)
    box("Hook landing",(0,.00145,.00150),(.0080,.00145,.0010),
        donor["rib"],scene.collection,receiver,.00013)
    return asset


def add_rim(scene,root):
    donor=definitions("notebook-usbc-fit/make_usbc_fit.py","\nscene=bpy.context.scene")
    basic=donor["block"]
    def lowered_rear_return(name,at,dims,mat,group,parent,bevel=0):
        x,y,z=at
        width,height,depth=dims
        if name=="End return" and z<0:
            for lo,hi in ((-width/2,LEFT_X),(RIGHT_X,width/2)):
                basic("Rear return relief side",((lo+hi)/2,y,z),
                      (hi-lo,height,depth),mat,group,parent,bevel)
            return basic("Rear outlet spanning header",((LEFT_X+RIGHT_X)/2,-.0122,z),
                         (RIGHT_X-LEFT_X,.0058,depth),mat,group,parent,.00025)
        return basic(name,at,dims,mat,group,parent,bevel)
    donor["block"]=lowered_rear_return
    rim=donor["build"](scene)
    rim.parent=root
    rim.name="exhaust_usbc_variant"
    return rim


def make_scene(scene):
    group=scene.collection
    root=empty("mobile_exhaust_fit_asset",group)
    add_cover(scene,root)
    add_rim(scene,root)
    empty("exhaust_opening_center",group,(-.066,.1043,-.0195),root)
    for name,x in (("left",LEFT_X),("right",RIGHT_X)):
        empty("exhaust_opening_"+name,group,(x,.1043,-.0195),root)
    return root


def stage(scene):
    scene.world=bpy.data.worlds.new("Rear port photo")
    scene.world.use_nodes=True
    scene.world.node_tree.nodes["Background"].inputs[0].default_value=(.19,.24,.31,1)
    scene.world.node_tree.nodes["Background"].inputs[1].default_value=.60
    target=Vector((-.067,.105,-.019))
    for name,energy,point in [("Rear key",6,(-.05,.27,-.09)),
                               ("Area fill",6,(-.18,.22,.05)),
                               ("Edge",4,(.09,.21,-.08))]:
        lamp=bpy.data.lights.new(name,"AREA")
        lamp.energy=energy
        lamp.size=.10
        obj=bpy.data.objects.new(name,lamp)
        scene.collection.objects.link(obj)
        obj.location=point
        obj.rotation_euler=(target-obj.location).to_track_quat("-Z","Y").to_euler()
    optics=bpy.data.cameras.new("Rear exhaust aperture")
    cam=bpy.data.objects.new(optics.name,optics)
    scene.collection.objects.link(cam)
    cam.location=(-.124,.302,-.079)
    cam.rotation_euler=(target-cam.location).to_track_quat("-Z","Y").to_euler()
    optics.type="ORTHO"
    optics.ortho_scale=.130
    optics.clip_start=.001
    scene.camera=cam
    scene.render.engine="CYCLES"
    scene.cycles.samples=11
    scene.cycles.use_denoising=True
    scene.render.threads_mode="FIXED"
    scene.render.threads=2
    scene.render.resolution_x=1300
    scene.render.resolution_y=790
    scene.render.resolution_percentage=100
    scene.render.filepath="//notebook-exhaust-fit.png"


scene=bpy.context.scene
scene.unit_settings.system="METRIC"
root=make_scene(scene)
stage(scene)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-exhaust-fit.blend"))
bpy.ops.object.select_all(action="DESELECT")
for obj in [root,*root.children_recursive]:
    obj.select_set(True)
folder=OUT/"realtime-candidate"
folder.mkdir(exist_ok=True)
path=folder/"notebook-exhaust-fit.glb"
bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_selection=True,
                         export_yup=True,export_animations=False,export_cameras=False,export_lights=False)
with path.open("rb") as stream:
    stream.read(12)
    size,_=struct.unpack("<II",stream.read(8))
    gltf=json.loads(stream.read(size))
result=dict(file=path.name,units="meters",up="+Y",bytes=path.stat().st_size,
            triangles=sum(gltf["accessors"][p["indices"]]["count"]//3 for m in gltf["meshes"] for p in m["primitives"]),
            nodes=gltf["nodes"])
path.with_name("manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf-8")
# Photograph the real duct behind the relieved chassis; keep it out of the shared GLB.
donor=ART/"notebook-cooling-fit"/"realtime-candidate"/"notebook-cooling-fit.glb"
bpy.ops.import_scene.gltf(filepath=str(donor))
bpy.ops.render.render(write_still=True)
