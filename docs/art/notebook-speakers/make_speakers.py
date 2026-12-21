"""Notebook stereo speaker pair with vibration mounts and miniature SPK connector."""
from collections import defaultdict
from pathlib import Path
from math import pi, cos, sin
import json
import sys

import bpy
from mathutils import Matrix, Vector

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

black=material("Molded acoustic enclosure ABS",(.025,.031,.039),.04,.52,.16)
rubber=material("Elastomer vibration isolation",(.038,.046,.052),.02,.74,.18)
diaphragm=material("Speaker diaphragm composite",(.091,.102,.125),.15,.45,.17)
steel=material("Stamped speaker frame steel",(.43,.49,.57),.83,.29,.13)
gold=material("Plated signal terminals",(.75,.46,.13),.85,.27)
connector=material("Ivory connector housing",(.59,.64,.61),.04,.47,.11)
wire_dark=material("Dark wire PVC",(.022,.027,.034),.02,.55,.15)
wire_red=material("Deep red wire PVC",(.28,.026,.031),.03,.52,.12)
ink=material("Muted white identification printing",(.58,.64,.64),.02,.70)
pcb=material("Notebook I/O board mask",(.018,.073,.051),.19,.45,.12)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def oval_surface(name,spec,group,parent,mat,lod,solid=False):
    count=24 if lod else 64
    coords=[(a*cos(i*2*pi/count),b*sin(i*2*pi/count),z)
            for a,b,z in spec for i in range(count)]
    faces=[(q*count+i,q*count+(i+1)%count,(q+1)*count+(i+1)%count,(q+1)*count+i)
           for q in range(len(spec)-1) for i in range(count)]
    if solid:
        faces.append(tuple(range((len(spec)-1)*count,len(spec)*count)))
    mesh(name,coords,faces,mat,group,parent,smooth=True)


def speaker(group,root,name,x,lod):
    sign=-1 if x<0 else 1
    speaker=empty(name,group,(x,0,.13),root)
    box("Sealed molded speaker enclosure",(0,0,.22),(4.45,2.22,.44),black,group,speaker,.18)
    for y in (-.99,.99):
        box("Welded enclosure seam",(0,y,.34),(4.18,.06,.08),rubber,group,speaker,.02)
    frame=empty(name+"_driver",group,(-sign*.58,-.08,.48),speaker)
    oval_surface("Stamped oval driver perimeter",[(1.26,.78,0),(1.26,.78,.07),
         (1.13,.64,.07),(1.13,.64,0)],group,frame,steel,lod)
    oval_surface("Flexible rolled surround",[(1.13,.64,.05),(1.04,.58,.14),
         (.94,.50,.15),(.83,.42,.06)],group,frame,rubber,lod)
    oval_surface("Composite speaker diaphragm",[(.83,.42,.065),(.60,.32,.045),
         (.30,.17,.015),(.16,.10,.01)],group,frame,diaphragm,lod,True)
    oval_surface("Voice-coil center dust cap",[(.30,.18,.045),(.23,.14,.10),
         (.12,.075,.145),(.025,.017,.16)],group,frame,diaphragm,lod,True)
    # Acoustic duct and port at the outer end of the sealed enclosure.
    box("Molded side duct",(sign*1.76,0,.30),(.84,1.50,.41),black,group,speaker,.10)
    for z in (.19,.34,.49):
        box("Port slat",(sign*2.18,0,z),(.09,1.18,.055),black,group,speaker,.019)
    for y in (-.61,.61):
        box("Port wall",(sign*2.18,y,.34),(.09,.06,.37),black,group,speaker,.016)
    for i,(ox,oy) in enumerate(((-1.72,1.21),(1.72,-1.21)),1):
        box("Molded mounting ear",(ox,oy*.90,.09),(.70,.55,.19),black,group,speaker,.10)
        grommet=empty(name+"_grommet_"+str(i),group,(ox,oy,.19),speaker)
        ring("Vibration isolating grommet",.126,.31,.18,(0,0,0),
             rubber,group,grommet,16 if lod else 48)
        ring("Soft top washer lip",.126,.35,.055,(0,0,.11),
             rubber,group,grommet,16 if lod else 40)
        # Chassis-side screw remains separate from the module.
        screw=empty(name+"_screw_"+str(i),group,(x+ox,oy,.45 if lod else .72),root)
        cap("Screw stem",.075,.30,(0,0,-.10),steel,group,screw,12 if lod else 32)
        cap("Small pan screw head",.179,.08,(0,0,.05),steel,group,screw,16 if lod else 36)
        for angle in (0,pi/2):
            mark=box("Cross-driver recess",(0,0,.094),(.216,.039,.006),black,group,screw,.005)
            mark.rotation_euler.z=angle
    if not lod:
        label("L" if sign<0 else "R",(sign*1.49,.52,.447),.24,group,speaker)
    return speaker


def build(group,lod):
    root=empty("Notebook stereo assembly",group)
    speaker(group,root,"speaker_left",-9.1,lod)
    speaker(group,root,"speaker_right",9.1,lod)
    header=empty("board_header",group,(6.48,2.22,.055),root)
    box("Miniature SPK connector floor",(0,0,.065),(.65,.43,.13),
        connector,group,header,.026)
    box("Connector rear wall",(0,.155,.16),(.65,.10,.22),connector,group,header,.018)
    for x in (-.293,.293):
        box("Keyed end guide",(x,0,.16),(.067,.41,.22),connector,group,header,.017)
    for i in range(4):
        x=(i-1.5)*.125
        box("Four signal pins",(x,-.025,.157),(.043,.29,.039),gold,group,header,.006)
    plug=empty("speaker_plug",group,(6.48,2.00,.20) if lod else (6.48,1.65,.32),root)
    for i in range(5):
        box("Plug cavity divider",((i-2)*.125,.035,0),(.032,.32,.22),connector,group,plug,.009)
    for z in (-.105,.105):
        box("Plug cavity outer wall",(0,.035,z),(.54,.32,.042),connector,group,plug,.013)
    box("Plug rear overmold",(0,-.18,0),(.56,.18,.26),connector,group,plug,.025)
    for i in range(4):
        box("Female recessed terminal",((i-1.5)*.125,.03,0),(.044,.14,.029),
            steel,group,plug,.006)
    latch=empty("plug_latch",group,(0,-.15,.14),plug)
    box("Small locking arm",(0,.09,0),(.24,.28,.049),connector,group,latch,.016)
    box("Thumb release tab",(0,-.04,.032),(.28,.12,.062),connector,group,latch,.021)
    cable=empty("routed_harness",group,parent=root)
    endpoint=2.00 if lod else 1.65
    for i,mat in enumerate((wire_red,wire_dark)):
        y=-.04+i*.12
        # Paired left channel travels along the front routing path.
        points=[(-7.02,y,.31),(-6.77,-.65+y,.27),(-5.9,-2.2+y,.21),
                (-3.7,-2.62+y,.22),(0,-2.61+y,.22),(3.9,-2.6+y,.22),
                (5.9,-2.25+y,.22),(6.23,-1.08+y,.24),(6.31,.36+y,.29),
                (6.48+(i-1.5)*.125,endpoint-.30,.20 if lod else .32)]
        tubes("Left channel conductor",[points],.045,mat,group,cable,lod)
        points=[(7.02,y,.31),(6.92,.35+y,.28),(6.74,.72+y,.24),
                (6.48+(i+.5)*.125,endpoint-.30,.20 if lod else .32)]
        tubes("Right channel conductor",[points],.045,mat,group,cable,lod)
    if not lod:
        for x in (-3.4,.0,3.4):
            box("Harness tape bridge",(x,-2.56,.245),(.70,.44,.035),rubber,group,cable,.03)
        ref=empty("Reference I/O patch",group,parent=root)
        box("Notebook I/O patch",(6.48,2.45,-.035),(2.15,1.22,.12),pcb,group,ref,.06)
        label("SPK",(6.15,2.91,.027),.16,group,ref)


def export(scene):
    lod=scene.collection.children["notebook-speakers | LOD"]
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
    target=bpy.data.scenes.new("Export stereo speaker pair")
    bpy.context.window.scene=target
    asset=empty("notebook_speakers_asset",target.collection)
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
        part.name="spk_"+parent.name.split(".")[0]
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
    path=folder/"notebook-speakers.glb"
    bpy.ops.export_scene.gltf(filepath=str(path),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=path.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-speakers",build,(12,-18,24),(0,-.4,.22),25.4,-.14)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=11
scene.render.resolution_x=1400
scene.render.resolution_y=760
overall=scene.camera
detail_data=bpy.data.cameras.new("Speaker and SPK connector macro")
detail=bpy.data.objects.new("Speaker and SPK connector macro",detail_data)
scene.collection.children["notebook-speakers | STUDIO"].objects.link(detail)
detail.location=(13.0,-4.5,9.5)
detail.rotation_euler=(Vector((8.0,.65,.38))-detail.location).to_track_quat("-Z","Y").to_euler()
detail_data.type="ORTHO"
detail_data.ortho_scale=7.8
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-speakers.blend"))
bpy.ops.render.render(write_still=True)
scene.camera=detail
scene.render.filepath="//speaker-connector.png"
scene.render.resolution_x=1150
scene.render.resolution_y=850
bpy.ops.render.render(write_still=True)
scene.camera=overall
export(scene)
