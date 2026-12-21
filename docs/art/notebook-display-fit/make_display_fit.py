"""Display enclosure for the PC WORLD Mobile Study 14 LCD candidate."""
from collections import defaultdict
from math import atan2, cos, sin, pi
from pathlib import Path
import json
import sys

import bpy
from mathutils import Matrix, Vector

OUT = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(OUT.parent / "cooling-power"))
from make_assets import box, cap, empty, material, mesh, ring, shot, tubes

aluminum = material("Fine blasted graphite aluminum", (.17, .20, .23), .81, .33, .09)
polymer = material("Matte molded bezel", (.034, .040, .049), .07, .42, .12)
rib = material("Reinforced screw boss polymer", (.074, .084, .093), .14, .49)
metal = material("Stamped hinge reinforcement", (.37, .41, .45), .84, .34)
brass = material("Threaded brass insert", (.54, .32, .12), .78, .30)
tape = material("Black woven adhesive", (.032, .033, .037), .04, .82, .18)
pcb = material("Antenna flexible circuit substrate", (.25, .13, .061), .12, .55)
copper = material("Antenna copper foil", (.49, .23, .095), .72, .39)
wire = material("Graphite coated antenna lead", (.058, .062, .067), .08, .53)
light_wire = material("Grey coated antenna lead", (.34, .36, .37), .08, .53)


def outline(width, height, radius, steps):
    points = []
    for x, y, start in [(width/2-radius, height/2-radius, 0),
                        (-width/2+radius, height/2-radius, 90),
                        (-width/2+radius, -height/2+radius, 180),
                        (width/2-radius, -height/2+radius, 270)]:
        for i in range(steps+1):
            angle = (start+90*i/steps)*pi/180
            points.append((x+radius*cos(angle), y+radius*sin(angle)))
    return points


def plate(name, center, width, height, radius, depth, mat, group, parent, lod):
    points = outline(width, height, radius, 5 if lod else 12)
    count = len(points)
    vertices = [(x, y, z) for z in (-depth/2, depth/2) for x, y in points]
    faces = [tuple(reversed(range(count))), tuple(range(count, 2*count))]
    faces.extend((i, (i+1)%count, (i+1)%count+count, i+count) for i in range(count))
    part = mesh(name, vertices, faces, mat, group, parent)
    part.location = center
    return part


def cut(part, cutter):
    modifier = part.modifiers.new("Machine opening", "BOOLEAN")
    modifier.operation = "DIFFERENCE"
    modifier.object = cutter
    bpy.context.view_layer.objects.active = part
    bpy.ops.object.modifier_apply(modifier=modifier.name)
    bpy.data.objects.remove(cutter, do_unlink=True)


def soften(part, width):
    bevel = part.modifiers.new("Soft machining radius", "BEVEL")
    bevel.width = width
    bevel.segments = 2
    bevel.harden_normals = True
    normal = part.modifiers.new("Weighted surface normals", "WEIGHTED_NORMAL")
    normal.keep_sharp = True


def build(group, lod):
    root = empty("display_shell", group)
    cover = empty("rear_cover", group, parent=root)
    tray = plate("Anodized closed back", (0,-.275,-.245), 32.4,21.85,.60,.20, aluminum, group,cover,lod)
    soften(tray, .045)
    wall = plate("Rounded raised perimeter", (0,-.275,.12), 32.4,21.85,.60,.72, aluminum,group,cover,lod)
    inside = plate("Pocket cutter", (0,-.275,.12), 32.02,21.47,.40,1.6, aluminum,group,cover,lod)
    cut(wall, inside)
    for x, width in [(4,2.10),(-10.8,2.7),(10.8,2.7)]:
        cut(wall, box("Lower edge cable or hinge exit", (x,-11.14,.12),
                      (width,.75,1.50), aluminum,group,cover))
    soften(wall, .032)

    support = empty("panel_supports", group, parent=cover)
    for x in (-15.47,15.47):
        for y in (-7.6,-3.1,3.1,7.6):
            box("Support pad against panel rear tray", (x,y,-.103), (.36,.79,.085), tape,group,support,.018)
    for x in (-9,9):
        box("Removable adhesive seat", (x,8.91,-.106), (6,.35,.08), tape,group,support,.02)


    for side, x in (("left",-10.8),("right",10.8)):
        reinforcement = empty("hinge_"+side, group, (x,-10.47,0), cover)

        box("Hinge load spreader under rear cover", (0,0,-.08), (2.82,1.06,.18), metal,group,reinforcement,.040)
        for dx in (-.78,.78):
            ring("Raised threaded insert", .090,.19,.25,(dx,0,.12),brass,group,reinforcement,14 if lod else 28)
    guides = empty("edp_cable_guides",group,parent=cover)
    for x in (3.02,4.98):
        box("Strain relief side stop", (x,-10.49,.02), (.12,.96,.30), rib,group,guides,.018)
    box("Cable insulation pad", (4,-10.54,-.113), (1.98,.83,.062), tape,group,guides,.01)

    for side, sign, sheath in (("left",-1,light_wire),("right",1,wire)):
        antenna = empty("antenna_"+side, group, (sign*12,10.18,-.09), cover)
        box("Bonded antenna substrate", (0,0,0), (5.4,.31,.10), pcb,group,antenna,.012)
        for i in range(3):
            box("Antenna foil", (-.44+i*.44,0,.057), (.35,.20,.014), copper,group,antenna,.003)
        # Local routed leads end at the lower service openings. The chassis harness is separate.
        path = [(sign*2.4,0,.02),(sign*3.87,-.35,.02),(sign*3.87,-4,.02),
                (sign*3.87,-15,.02),(sign*3.87,-20.18,.02),(-sign*1.2,-21.21,.02)]
        if lod:
            for a,b in zip(path,path[1:]):
                ob=box("Simplified coax route",tuple((p+q)*.5 for p,q in zip(a,b)),
                       (((b[0]-a[0])**2+(b[1]-a[1])**2)**.5,.072,.072),sheath,group,antenna)

                ob.rotation_euler.z=atan2(b[1]-a[1],b[0]-a[0])
        else:
            tubes("Routed miniature antenna coax", [path], .037, sheath,group,antenna)

    bezel = empty("front_bezel",group,(0,0,.79) if lod else (0,7.0,6.0),root)
    face = plate("Matte front bezel", (0,-.275,0),32.4,21.85,.60,.18,polymer,group,bezel,lod)
    screen_cut = plate("Active display opening", (0,0,0),31.0,17.4,.16,.9,polymer,group,bezel,lod)
    cut(face, screen_cut)
    for name,x,radius in (("Camera opening",0,.219),("Microphone left",-1.70,.060),("Microphone right",1.70,.060)):
        cut(face,cap(name,radius,.9,(x,9.75,0),polymer,group,bezel,16 if lod else 32))
    soften(face,.024)
    for x in (-12,-7,-3,3,7,12):
        for y in (-10.89,10.38):
            box("Molded bezel snap tab", (x,y,-.16), (.42,.13,.24),polymer,group,bezel,.018)
    for x in (-15.94,15.94):
        for y in (-6,-2,2,6):
            box("Side latch", (x,y,-.16), (.13,.41,.24),polymer,group,bezel,.018)


ART = OUT.parent


def imported(folder, filename, parent, prefix):
    before = set(bpy.data.objects)
    path = ART / folder / "realtime-candidate" / filename
    bpy.ops.import_scene.gltf(filepath=str(path))
    additions = set(bpy.data.objects) - before
    masters = [obj for obj in additions if obj.parent is None]
    model = masters[0]
    model.parent = parent
    names = {}
    for obj in additions:
        name = obj.name.removesuffix(".001")
        names[name] = obj
        obj.name = prefix + name
    return model, names


def discard_tree(node):
    for child in list(node.children):
        discard_tree(child)
    bpy.data.objects.remove(node, do_unlink=True)


def bus(name, start, end, mat, group, parent, width, height):
    a, b = Vector(start), Vector(end)
    body = box(name, (a+b)/2, (width,height,(b-a).length), mat, group, parent, .00010)
    body.rotation_euler = (b-a).to_track_quat("Z","Y").to_euler()


def combine(scene):
    # Shell was authored in centimeters. Put the mesh hierarchy in Blender meters
    # before importing original GLBs, whose importer already returns meters.
    work=scene.collection.children[scene.name+" | LOD"]
    work.hide_viewport=False
    lid=next(obj for obj in work.objects if obj.name.startswith("display_shell"))
    holder=empty("fit_shell_centimeter_basis",work)
    lid.parent=holder
    holder.scale=(.01,)*3
    fit=empty("mobile_display_fit_asset",work)
    pivot=empty("fit_lid_pivot",work,(0,-.119,.0027),fit)
    carrier=empty("fit_lid_center",work,(0,.119,-.0027),pivot)
    holder.parent=carrier
    lcd,_=imported("notebook-lcd-panel","notebook-lcd-panel.glb",carrier,"fit_")
    camera,parts=imported("notebook-webcam","notebook-webcam.glb",carrier,"fit_")
    camera.location=(0,.0975,.00315)
    discard_tree(parts["webcam_privacy_bezel"])
    mount=empty("fit_camera_mounts",work,parent=carrier)
    for x in (-.0274,.0274):
        ring("Camera carrier standoff",.00104,.0021,.0059,(x,.1032,.0002),brass,work,mount,14)
    seal=empty("fit_camera_optical_gasket",work,(0,.0975,.0067),carrier)
    ring("Camera light seal",.00205,.00354,.00052,(0,0,0),tape,work,seal,24)
    for sign in (-1,1):
        ring("Microphone acoustic seal",.0006,.0015,.00265,
             (sign*.017,0,-.00059),tape,work,seal,16)
    for side,x in (("left",-.108),("right",.108)):
        # Root translates the stock bearing center to the common display axis.
        stationary=empty("fit_"+side+"_hinge_base",work,(x,-.119,.0027),fit)
        hinge,nodes=imported("notebook-display","display-hinge.glb",stationary,"fit_"+side+"_")
        moving=nodes["display-hinge_display_leaf"]
        static_correction=moving.rotation_euler.to_matrix().to_4x4().inverted() if moving.rotation_mode=="XYZ" else moving.rotation_quaternion.to_matrix().to_4x4().inverted()
        hinge.matrix_basis=static_correction @ Matrix.Translation(-moving.location)
        moving.parent=pivot
        moving.matrix_basis=Matrix.Translation((x,0,0))
        adapter=empty("fit_"+side+"_hinge_adapter",work,(x,0,0),carrier)
        # Eyes align with the original horizontal boss pair and the donor leaf's inline eyes.
        # The rear cover already has brass inserts at +/-7.8 mm, Z=104.7 mm.
        for dx,ly,radius in [(-.0078,-.1047,.00092),(.0078,-.1047,.00092),
                             (0,-.1075,.00135),(0,-.0963,.00135)]:
            ring("Open adapter plate eye",radius,.0028,.00112,(dx,ly,.00078),metal,work,adapter,18)
        for ly in (-.1075,-.0963):
            ring("Leaf seating shoulder",.00135,.00255,.00062,(0,ly,.00165),metal,work,adapter,18)
        for start,end in [((-.0056,-.1047,.00078),(-.0019,-.1068,.00078)),
                          ((.0056,-.1047,.00078),(.0019,-.1068,.00078)),
                          ((0,-.1052,.00078),(0,-.0985,.00078))]:
            bus("Adapter web",start,end,metal,work,adapter,.0028,.00112)

    # Route endpoints use the existing screen-side eDP flex and the two lid leads.
    # Device-side connectors stay independent and attach at chassis-defined anchors.
    routes=[
        ("edp",[(.040,-.1195,.0052),(.040,-.1245,.0052),(.038,-.1320,.0020)],wire,.013,.00065),
        ("main",[(-.108,-.1103,-.0007),(-.108,-.1150,-.0026),(-.108,-.124,-.0026),(-.108,-.129,.0010)],light_wire,.00074,.00074),
        ("aux",[(.108,-.1103,-.0007),(.108,-.1150,-.0026),(.108,-.124,-.0026),(.108,-.129,.0010)],wire,.00074,.00074),
    ]
    for name,points,mat,width,height in routes:
        part=empty("fit_"+name+"_exit_tail",work,parent=carrier)
        for a,b in zip(points,points[1:]):
            if name=="edp":
                # Width remains along the X axis along the lower slot.
                delta=Vector(b)-Vector(a)
                ob=box("Screen flex extension",(Vector(a)+Vector(b))/2,
                       (width,delta.length,height),mat,work,part,.00008)
                ob.rotation_euler.x=atan2(-delta.z,-delta.y)
                ob.rotation_euler.z=atan2(delta.x,-delta.y)
            else:
                bus("Coax service lead",a,b,mat,work,part,width,height)
        empty("fit_"+name+"_base_route_anchor",work,points[-1],carrier)
    empty("fit_display_panel_anchor",work,parent=carrier)
    empty("fit_camera_board_anchor",work,(0,.0975,.00315),carrier)
    empty("fit_edp_panel_connector_anchor",work,(.04,-.095,.0035),carrier)
    return fit, lcd, camera


default=bpy.context.scene
scene=shot("notebook-display-fit",build,(15,-34,42),(0,2.3,2),42,-1.1)
bpy.data.scenes.remove(default)
root,lcd,camera=combine(scene)
hero=scene.collection.children[scene.name+" | HERO"]
hero.hide_viewport=True
hero.hide_render=True
scene.render.threads=2
scene.cycles.samples=10
scene.render.resolution_x=1280
scene.render.resolution_y=960
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"notebook-display-fit.blend"))

bpy.context.view_layer.update()
bpy.ops.object.select_all(action="DESELECT")
for node in [root,*root.children_recursive]:
    node.select_set(True)
output=OUT/"realtime-candidate"
output.mkdir(exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(output/"notebook-display-fit.glb"),export_format="GLB",
                         use_selection=True,export_yup=True,export_animations=False,
                         export_lights=False,export_cameras=False)
# Meter-scale objects share a display-only studio scaled to ten times its physical
# size. Keep the edited transform out of the saved and exported assets.
fixtures=scene.collection.children[scene.name+" | STUDIO"]
camera_source=scene.camera
camera_source.location=(.17,-.37,.37)
target=Vector((0,-.013,.01))
camera_source.rotation_euler=(target-camera_source.location).to_track_quat("-Z","Y").to_euler()
camera_source.data.ortho_scale=.405
camera_source.data.clip_start=.005
for obj in fixtures.objects:
    if obj.type=="LIGHT":
        obj.location*=.01
        obj.data.energy*=.0001
        obj.data.size*=.01
        obj.data.size_y*=.01
    if obj.type=="MESH":
        obj.scale=(.06,.06,.01)
        obj.location.z=-.012
# Show mounting space and internal parts with the front frame and panel translated.
lod=scene.collection.children[scene.name+" | LOD"]
bezel=next(obj for obj in lod.objects if obj.parent and obj.name.startswith("front_bezel") and obj.type=="EMPTY")
bezel.location.y+=4.0
bezel.location.z+=5.2
lcd.location.y-=.075
lcd.location.z+=.045
camera.location.z+=.0025
bpy.ops.render.render(write_still=True)

