"""Notebook centrifugal blower, twin heat pipes and spring-loaded cold plate."""
from collections import defaultdict
from pathlib import Path
from math import pi, cos, sin, sqrt
import json
import sys

import bpy
from mathutils import Matrix

OUT=Path(__file__).resolve().parent
sys.dont_write_bytecode=True
sys.path.insert(0,str(OUT.parent/"cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

copper=material("Copper heat pipe with subtle brushed grain",(.57,.24,.09),.86,.28,.14)
aluminum=material("Aluminum cooling fins",(.52,.57,.63),.86,.31,.16)
steel=material("Stainless spring retainers",(.42,.48,.55),.84,.30,.12)
black=material("Graphite blower nylon",(.024,.031,.039),.07,.47,.16)
rotor_mat=material("Satin polymer centrifugal impeller",(.067,.077,.091),.08,.39,.12)
rubber=material("Black wire insulation",(.017,.022,.028),.04,.57,.11)
ink=material("Mechanical identification marking",(.62,.67,.68),.03,.65)


def label(body,pos,size,group,parent):
    data=bpy.data.curves.new(body,"FONT")
    data.body=body
    data.size=size
    data.materials.append(ink)
    obj=bpy.data.objects.new(body,data)
    group.objects.link(obj)
    obj.parent=parent
    obj.location=pos


def flattened_pipe(name,points,group,root,lod,width=.30,height=.13):
    # Sweep an elliptical section along the flat route.
    sides=8 if lod else 20
    vertices=[]
    for i,(x,y,z) in enumerate(points):
        p=points[max(0,i-1)]
        q=points[min(len(points)-1,i+1)]
        dx,dy=q[0]-p[0],q[1]-p[1]
        length=sqrt(dx*dx+dy*dy)
        normal=(-dy/length,dx/length)
        for k in range(sides):
            a=k*2*pi/sides
            vertices.append((x+normal[0]*width*cos(a),y+normal[1]*width*cos(a),z+height*sin(a)))
    faces=[tuple(reversed(range(sides)))]
    for i in range(len(points)-1):
        faces.extend((i*sides+k,i*sides+(k+1)%sides,(i+1)*sides+(k+1)%sides,(i+1)*sides+k) for k in range(sides))
    faces.append(tuple(range((len(points)-1)*sides,len(points)*sides)))
    mesh(name,vertices,faces,copper,group,root,.016 if not lod else 0,smooth=True)


def fan(group,root,lod):
    housing=empty("fan_housing",group,(-5.10,-.10,.11),root)
    spin=empty("fan_rotor",group,(0,0,.40),housing)
    radius=2.50
    cap("Blower bottom plate",radius,.14,(0,0,.05),black,group,housing,32 if lod else 72)
    # Scroll wall has a genuine opening facing the fin stack along +Y.
    count=26 if lod else 70
    angles=[(pi*.69)+(i/(count-1))*pi*1.62 for i in range(count)]
    vertices=[]
    for z,r in ((.12,2.53),(.84,2.53),(.84,2.39),(.12,2.39)):
        vertices += [(r*cos(a),r*sin(a),z) for a in angles]
    faces=[(q*count+i,q*count+i+1,((q+1)%4)*count+i+1,((q+1)%4)*count+i)
           for q in range(4) for i in range(count-1)]
    faces.extend([(0,count,2*count,3*count),(count-1,2*count-1,3*count-1,4*count-1)])
    mesh("Scroll housing wall",vertices,faces,black,group,housing,.023,smooth=True)
    ring("Stamped intake lid",2.11,2.53,.105,(0,0,.84),steel,group,housing,32 if lod else 72)
    box("Discharge transition floor",(0,2.53,.10),(4.20,1.34,.19),black,group,housing,.039)
    for x in (-2.09,2.09):
        box("Outlet side return",(x,2.50,.47),(.16,1.35,.73),black,group,housing,.035)
    box("Outlet roof flange",(0,2.69,.83),(4.24,.88,.12),steel,group,housing,.030)
    for x,y in ((-2.40,-1.50),(2.40,-1.48),(-2.12,2.30)):
        ring("Blower attachment ear",.12,.36,.13,(x,y,.14),black,group,housing,16 if lod else 40)
    cap("Impeller motor hub",.75,.50,(0,0,.02),rotor_mat,group,spin,24 if lod else 64)
    cap("Motor hub face",.55,.035,(0,0,.291),steel,group,spin,24 if lod else 52)
    count_blades=29 if lod else 47
    radial_segments=4 if lod else 9
    for k in range(count_blades):
        theta=k*2*pi/count_blades
        points=[]
        for i in range(radial_segments):
            t=i/(radial_segments-1)
            r=.77+1.42*t
            angle=theta+.42*t
            for z in (-.19,.31-.07*t):
                points.append((r*cos(angle),r*sin(angle),z))
        faces=[(i*2,i*2+2,i*2+3,i*2+1) for i in range(radial_segments-1)]
        blade=mesh("Backward swept blower vane",points,faces,rotor_mat,group,spin,smooth=True)
        thickness=blade.modifiers.new("Molded vane thickness","SOLIDIFY")
        thickness.thickness=.039 if lod else .048
    cable=empty("fan_cable",group,parent=housing)
    for i in range(4):
        y=-.68+i*.105
        tubes("Fan harness conductor",[[(2.25,y,.29),(2.60,y,.28),(2.94,y+.09,.26),
              (3.22,y+.24,.22),(3.53,y+.40,.21)]],.043,rubber,group,cable,lod)
    plug=empty("fan_plug",group,(3.53,-.13,.21),housing)
    box("Four contact keyed miniature plug",(0,0,.0),(.51,.58,.31),black,group,plug,.05)
    for i in range(4):
        box("Fan plug contact",(0,-.215+i*.14,.17),(.18,.051,.037),
            steel,group,plug,.009)


def build(group,lod):
    root=empty("Notebook cooling assembly",group)
    fan(group,root,lod)
    sink=empty("heat_sink",group,parent=root)
    cold=empty("cold_plate",group,parent=sink)
    # Cold plate sits over processor; two flattened sealed heat pipes fan out to the exhaust.
    box("Copper processor contact plate",(4.72,-.73,.145),(3.55,3.36,.29),copper,group,cold,.12)
    box("Steel pressure plate",(4.72,-.73,.325),(3.78,3.58,.125),steel,group,cold,.12)
    for sign in (-1,1):
        for other in (-1,1):
            x=4.72+sign*2.14
            y=-.73+other*2.01
            box("Pressure arm",(4.72+sign*1.78,-.73+other*1.64,.31),(.83,.76,.11),steel,group,cold,.075)
            ring("Captive screw washer seat",.109,.298,.13,(x,y,.31),steel,group,cold,16 if lod else 40)
    pipe=empty("heat_pipes",group,parent=sink)
    def route(offset):
        return [(6.19,-.95+offset,.48),(5.55,-.95+offset,.48),(4.90,-.94+offset,.48),
                (3.62,-.87+offset,.48),(2.71,-.52+offset,.48),(1.85,.13+offset,.49),
                (1.09,.90+offset,.51),(.35,1.73+offset,.60),(-.32,2.45+offset,.72),
                (-1.09,3.10+offset,.83),(-2.08,3.45+offset,.89),(-3.29,3.59+offset,.89),
                (-4.72,3.61+offset,.89),(-6.64,3.60+offset,.89)]
    for i,offset in enumerate((-.38,.36),1):
        flattened_pipe("Flattened copper heat pipe "+str(i),route(offset),group,pipe,lod,width=.278,height=.105)
    fins=empty("fin_stack",group,(-5.08,3.77,.13),sink)
    box("Fin block lower solder strip",(0,0,.045),(4.37,1.33,.09),copper,group,fins,.026)
    count=28 if lod else 61
    for i in range(count):
        x=-2.13+i*4.26/(count-1)
        box("Thin aluminum exhaust fin",(x,0,.416),(.048 if lod else .027,1.30,.70),
            aluminum,group,fins,.007 if not lod else 0)
    for x in (-2.18,2.18):
        box("Fin block end flange",(x,0,.416),(.085,1.33,.74),steel,group,fins,.022)
    for index,(sign,other) in enumerate(((-1,-1),(1,1),(1,-1),(-1,1)),1):
        x=4.72+sign*2.14
        y=-.73+other*2.01
        screw=empty("screw_"+str(index),group,(x,y,.44 if lod else .60),sink)
        cap("Captive screw stem",.095,.25,(0,0,-.105),steel,group,screw,14 if lod else 32)
        cap("Spring washer screw head",.215,.10,(0,0,.063),steel,group,screw,16 if lod else 48)
        for angle in (0,pi/2):
            mark=box("Screw driver recess",(0,0,.116),(.255,.049,.005),black,group,screw,.004)
            mark.rotation_euler.z=angle
        if not lod:
            points=[(.128*cos(i*pi/8),.128*sin(i*pi/8),-.20+i*.0048) for i in range(49)]
            tubes("Captive spring coil",[points],.021,steel,group,screw)
            label(str(index),(x-sign*.47,y-other*.22,.377),.20,group,cold)
    if not lod:
        label("CPU THERMAL MODULE",(3.25,-1.68,.393),.16,group,cold)


def export(scene):
    lod=scene.collection.children["notebook-cooling | LOD"]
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
    target=bpy.data.scenes.new("Export notebook cooling")
    bpy.context.window.scene=target
    asset=empty("notebook_cooling_asset",target.collection)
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
        part.name="cooling_"+parent.name.split(".")[0]
        part.parent=asset
        part.matrix_basis=scale @ parent.matrix_world @ scale.inverted()
        part.data.calc_loop_triangles()
        nodes[parent]=part
        result["nodes"].append({"name":part.name,"triangles":len(part.data.loop_triangles)})
    # A common empty makes the cold plate, pipes, fins and captive screws move together.
    sink_source=next(source for source in lod.objects if source.name.startswith("heat_sink"))
    sink=empty("cooling_heat_sink",target.collection,parent=asset)
    sink.matrix_basis=scale @ sink_source.matrix_world @ scale.inverted()
    nodes[sink_source]=sink
    transforms={source:part.matrix_basis.copy() for source,part in nodes.items()}
    for source,part in nodes.items():
        if source.parent in nodes:
            part.parent=nodes[source.parent]
            part.matrix_basis=transforms[source.parent].inverted() @ transforms[source]
    folder=OUT/"realtime-candidate"
    folder.mkdir(exist_ok=True)
    file=folder/"notebook-cooling.glb"
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",use_active_scene=True,
                             export_yup=True,export_animations=False,export_lights=False,export_cameras=False)
    result["triangles"]=sum(node["triangles"] for node in result["nodes"])
    result["bytes"]=file.stat().st_size
    (folder/"manifest.json").write_text(json.dumps(result,indent=2)+"\n",encoding="utf8")


default=bpy.context.scene
scene=shot("notebook-cooling",build,(9,-14,19),(0,.6,.35),17.5,-.10)
bpy.data.scenes.remove(default)
scene.render.threads=2
scene.cycles.samples=15
scene.render.resolution_x=1440
scene.render.resolution_y=950
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-cooling.blend"))
bpy.ops.render.render(write_still=True)
export(scene)
