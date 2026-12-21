"""Create the cooling and power studio scenes with editable LOD collections."""
from pathlib import Path
from math import cos, sin, pi, sqrt

import bpy
from mathutils import Vector


OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)


def collection(name, parent):
    result = bpy.data.collections.new(name)
    parent.children.link(result)
    return result


def material(name, rgb, metallic, roughness, texture=0):
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = (*rgb, 1)
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    shader = nodes.get("Principled BSDF")
    shader.inputs["Base Color"].default_value = (*rgb, 1)
    shader.inputs["Metallic"].default_value = metallic
    shader.inputs["Roughness"].default_value = roughness
    if texture:
        mapping = nodes.new("ShaderNodeVectorMath")
        mapping.operation = "MULTIPLY"
        mapping.inputs[1].default_value = (1, 12, 8)
        tex = nodes.new("ShaderNodeTexCoord")
        noise = nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 36
        bump = nodes.new("ShaderNodeBump")
        bump.inputs["Distance"].default_value = .013
        bump.inputs["Strength"].default_value = texture
        links = mat.node_tree.links
        links.new(tex.outputs["Object"], mapping.inputs[0])
        links.new(mapping.outputs["Vector"], noise.inputs["Vector"])
        links.new(noise.outputs["Fac"], bump.inputs["Height"])
        links.new(bump.outputs["Normal"], shader.inputs["Normal"])
    return mat


aluminum = material("Brushed aluminum", (.51,.55,.60), .87,.32,.17)
nickel = material("Nickel-plated steel", (.37,.42,.48), .90,.26,.10)
copper = material("Copper heat pipe", (.54,.22,.091), .84,.26,.11)
paint = material("Graphite powder coat", (.038,.052,.068), .27,.49,.19)
polymer = material("Glass-filled charcoal nylon", (.027,.035,.043), .07,.47,.12)
rotor = material("Satin graphite impeller", (.067,.081,.097), .12,.35)
rubber = material("Anti-vibration elastomer", (.017,.022,.026), .01,.78,.17)
ink = material("Off-white industrial marking", (.64,.69,.69), .13,.56)
floor_mat = material("Slate studio sweep", (.075,.095,.122), .15,.57)


def mesh(name, coords, faces, mat, group, root=None, bevel=0, smooth=False):
    data = bpy.data.meshes.new(name)
    data.from_pydata(coords, [], faces)
    data.update()
    data.materials.append(mat)
    obj = bpy.data.objects.new(name,data)
    group.objects.link(obj)
    obj.parent = root
    if smooth:
        for face in data.polygons:
            face.use_smooth = True
    if bevel:
        edge = obj.modifiers.new("Machined edge radius", "BEVEL")
        edge.width = bevel
        edge.segments = 2
        edge.harden_normals = True
        normals = obj.modifiers.new("Weighted corners", "WEIGHTED_NORMAL")
        normals.keep_sharp = True
    return obj


def empty(name, group, pos=(0,0,0), parent=None):
    obj = bpy.data.objects.new(name,None)
    group.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    return obj


def box(name, pos, dims, mat, group, parent=None, bevel=0):
    a,b,c = (v*.5 for v in dims)
    coords = [(x,y,z) for z in (-c,c) for x,y in ((-a,-b),(a,-b),(a,b),(-a,b))]
    obj = mesh(name,coords,[(3,2,1,0),(4,5,6,7),(0,1,5,4),
                            (1,2,6,5),(2,3,7,6),(3,0,4,7)],mat,group,parent,bevel)
    obj.location = pos
    return obj


def ring(name, inner, outer, height, pos, mat, group, parent=None, segments=48, square=False):
    coords = []
    for z,radius in ((-height/2,outer),(height/2,outer),(height/2,inner),(-height/2,inner)):
        for i in range(segments):
            theta = (i+.5)*2*pi/segments if square else i*2*pi/segments
            u,v = cos(theta),sin(theta)
            factor = 1/max(abs(u),abs(v)) if square and radius == outer else 1
            coords.append((u*radius*factor,v*radius*factor,z))
    faces = [(q*segments+i,q*segments+(i+1)%segments,
              ((q+1)%4)*segments+(i+1)%segments,((q+1)%4)*segments+i)
             for q in range(4) for i in range(segments)]
    obj = mesh(name,coords,faces,mat,group,parent,smooth=not square)
    obj.location = pos
    return obj


def cap(name, radius, depth, pos, mat, group, parent=None, segments=32):
    coords = [(radius*cos(i*2*pi/segments),radius*sin(i*2*pi/segments),z)
              for z in (-depth/2,depth/2) for i in range(segments)]
    faces = [tuple(reversed(range(segments))),tuple(range(segments,2*segments))]
    faces += [(i,(i+1)%segments,(i+1)%segments+segments,i+segments) for i in range(segments)]
    obj = mesh(name,coords,faces,mat,group,parent,min(.045,depth*.15))
    obj.location = pos
    return obj


def tubes(name, lines, radius, mat, group, parent=None, lod=False):
    data = bpy.data.curves.new(name,"CURVE")
    data.dimensions = "3D"
    data.bevel_depth = radius
    data.bevel_resolution = 0 if lod else 3
    data.use_fill_caps = True
    data.materials.append(mat)
    for points in lines:
        spline = data.splines.new("POLY")
        spline.points.add(len(points)-1)
        for point,xyz in zip(spline.points,points):
            point.co = (*xyz,1)
    obj = bpy.data.objects.new(name,data)
    group.objects.link(obj)
    obj.parent = parent
    return obj


def legend(name, pos, size, group, parent):
    data = bpy.data.curves.new(name,"FONT")
    data.body = name
    data.size = size
    data.materials.append(ink)
    obj = bpy.data.objects.new(name,data)
    group.objects.link(obj)
    obj.parent = parent
    obj.location = pos
    return obj


def make_fan(group, parent, lod, pos=(0,0,0), size=12):
    frame = empty("Fan frame · independent assembly",group,pos,parent)
    frame.scale = (size/12,)*3
    segments = 20 if lod else 64
    ring("Front aperture",5.42,6,.29,(0,0,1.10),polymer,group,frame,segments,True)
    ring("Rear aperture",5.42,6,.28,(0,0,-1.10),polymer,group,frame,segments,True)
    ring("Bell-mouth air duct",5.38,5.67,2.04,(0,0,0),polymer,group,frame,segments)
    for x in (-5.25,5.25):
        for y in (-5.25,5.25):
            box("Frame corner pillar",(x,y,0),(1.43,1.43,2.48),polymer,group,frame,.16)
            if not lod:
                ring("Elastomer screw seat",.24,.57,.12,(x,y,1.29),rubber,group,frame,36)
                cap("Recessed screw bore",.237,.018,(x,y,1.30),rubber,group,frame,20)
    hub = empty("Rotor · rotate around local Z",group,parent=frame)
    cap("Motor rotor cap",2.02,1.52,(0,0,.24),rotor,group,hub,segments)
    if not lod:
        cap("Brushed motor badge",1.56,.035,(0,0,1.02),paint,group,hub,48)
        legend("120 / PWM",(-.89,-.13,1.047),.29,group,hub)
        for k in range(4):
            angle = pi/4+k*pi/2
            tubes("Stationary rear motor strut", [[(r*cos(angle+.11*r),r*sin(angle+.11*r),-1.09)
                  for r in (1.75,2.5,3.8,5.6)]],.21,polymer,group,frame)
    rings = 4 if lod else 10
    chord = 3 if lod else 8
    for blade in range(7):
        coords, faces = [], []
        for i in range(rings):
            u = i/(rings-1)
            radius = 1.83 + u*3.40
            for j in range(chord):
                v = j/(chord-1)
                yaw = blade*2*pi/7 + .57*u**1.5 + (v-.5)*(.57-.16*u**3)
                z = .52*(1-2*v)*(1-.25*u)+.30*sin(pi*v)-.38*u
                coords.append((radius*cos(yaw),radius*sin(yaw),z))
        for i in range(rings-1):
            for j in range(chord-1):
                p = i*chord+j
                faces.append((p,p+chord,p+chord+1,p+1))
        obj = mesh(f"Swept impeller blade {blade+1}",coords,faces,rotor,group,hub,smooth=True)
        shell = obj.modifiers.new("Molded blade thickness","SOLIDIFY")
        shell.thickness = .063 if lod else .077
    return frame


def make_tower(group,lod):
    root = empty("CPU tower cooler",group)
    box("Nickel contact cold plate",(0,0,.26),(4.4,4.2,.52),nickel,group,root,.13)
    box("Crossbar clamp",(0,0,.73),(7.45,1.06,.33),nickel,group,root,.08)
    if not lod:
        for x in (-3.25,3.25):
            cap("Spring-loaded fastener",.42,.62,(x,0,1.04),nickel,group,root)
            box("Fastener slot",(x,0,1.36),(.56,.11,.022),polymer,group,root)
    for n in range(16 if lod else 53):
        step = (14.75-2.98)/(15 if lod else 52)
        z = 2.98+n*step
        box("Stamped aluminum fin",(0,.73,z),(12.15,5.87,.11 if lod else .083),
            aluminum,group,root,.0 if lod else .024)
    for i in range(2 if lod else 5):
        y = -1.27+i*(1.55 if lod else .94)
        path = [(-4.8,y,15),(-4.8,y,3.1),(-4.52,y,2.33),(-3.93,y,1.6),
                (-3.13,y*.61,1.13),(-2.11,y*.43,.75),(2.11,y*.43,.75),
                (3.13,y*.61,1.13),(3.93,y,1.6),(4.52,y,2.33),(4.8,y,3.1),(4.8,y,15)]
        tubes(f"Sealed U heat pipe {i+1}",[path],.275,copper,group,root,lod)
        if not lod:
            for x in (-4.8,4.8):
                cap("Closed heat-pipe end",.292,.25,(x,y,15),nickel,group,root)
    fan = make_fan(group,root,lod,(0,-3.44,8.87))
    fan.rotation_euler.x = pi/2
    if not lod:
        for side in (-1,1):
            for z in (4.6,13.1):
                tubes("Spring wire retention clip", [[(side*5.6,-4.17,z),
                      (side*6.17,-3.86,z-.22),(side*6.24,-2,z-.22),
                      (side*6.06,-.44,z),(side*5.85,-.39,z)]],.054,nickel,group,root)
        tubes("Fan lead", [[(-5.8,-3.2,4.7),(-6.2,-2.8,3.8),(-6.4,-1.6,2.65),
                            (-5.93,-.5,1.47),(-5.4,.4,.65)]],.115,rubber,group,root)
        box("Four-pin PWM plug",(-5.1,.58,.48),(.64,1.1,.47),polymer,group,root,.08)


def socket(group,root,x,z,cols,rows,lod):
    pitch = .38
    w,h = cols*pitch,rows*pitch
    box("Connector cavity back",(x,-7.07,z),(w+.12,.15,h+.13),polymer,group,root,.04)
    for i in range(cols+1):
        box("Connector divider",(x-w/2+i*pitch,-7.35,z),(.065,.55,h+.08),polymer,group,root,.012)
    for j in range(rows+1):
        box("Polarized socket wall",(x,-7.35,z-h/2+j*pitch),(w+.11,.55,.066),polymer,group,root,.014)
    if not lod:
        for i in range(cols):
            for j in range(rows):
                px = x+(i-(cols-1)/2)*pitch
                pz = z+(j-(rows-1)/2)*pitch
                box("Recessed terminal",(px,-7.32,pz),(.092,.32,.08),nickel,group,root,.007)
                if (i+j)%2 == 0:
                    key = box("Polarizing rib",(px+.125,-7.38,pz+.11),(.11,.39,.083),polymer,group,root,.012)
                    key.rotation_euler.y = pi/4
        box("Harness latch catch",(x,-7.39,z+h/2+.096),(.42,.35,.105),polymer,group,root,.019)


def make_psu(group,lod):
    root = empty("ATX modular PSU · 150 × 140 × 86 mm",group)
    box("Folded base",(0,0,.16),(15,14,.32),paint,group,root,.13)
    for side in (-1,1):
        box("Painted steel side",(side*7.37,0,4.22),(.26,14,8.4),paint,group,root,.11)
        box("Cover flange",(side*7.12,0,8.42),(.70,14,.34),paint,group,root,.10)
    box("Modular connector face",(0,-6.92,4.2),(14.5,.23,8.0),paint,group,root,.11)
    box("Mains rear face",(0,6.87,4.2),(14.5,.22,8.1),paint,group,root,.11)
    for x in (-5.12,5.12):
        for z in (1.35,7.13):
            screw = cap("Recessed chassis screw",.20,.091,(x,-7.12,z),nickel,group,root,16)
            screw.rotation_euler.x = pi/2
    for x,z,cols,rows in [(-3.3,5.62,9,2),(.55,5.62,5,2),(3.68,5.62,4,2),
                          (-4.16,3.34,4,2),(-1.53,3.34,4,2),(1.22,3.34,4,2),
                          (4.05,3.34,3,2),(-3.7,1.63,3,2),(-1.35,1.63,3,2)]:
        socket(group,root,x,z,cols,rows,lod)
    if not lod:
        for name,x,z in (("MAINBOARD",-4.95,6.35),("CPU / PCIe",-4.98,4.19),("PERIPHERAL",-4.4,2.18)):
            legend(name,(x,-7.057,z),.255,group,root).rotation_euler.x = pi/2
    fan = make_fan(group,root,lod,(0,0,6.96),12)
    fan.name = "PSU intake fan · separate assembly"
    ring("Top cover with circular intake",5.94,7,.26,(0,0,8.53),paint,group,root,40 if lod else 80,True)
    for x in (-7.17,7.17):
        box("Top cover return",(x,0,8.54),(.65,14,.24),paint,group,root,.068)
    rows = (1.8,3.2,4.6,5.77) if lod else (1.65,2.14,2.63,3.12,3.61,4.1,4.59,5.08,5.57,5.87)
    loops = [[(r*cos(i*2*pi/80),r*sin(i*2*pi/80),8.75) for i in range(81)] for r in rows]
    tubes("Wire intake grille · concentric rings",loops,.056,nickel,group,root,lod)
    tubes("Grille cross braces", [[(-5.04,-3.28,8.69),(5.04,3.28,8.69)],
          [(5.04,-3.28,8.69),(-5.04,3.28,8.69)]],.094,paint,group,root,lod)
    for x in (-4.85,4.85):
        for y in (-3.21,3.21):
            cap("Grille mounting screw",.206,.12,(x,y,8.74),nickel,group,root,20)
    # Rear AC socket, rocker and an inset exhaust stamping away from the modular panel.
    box("IEC inlet bezel",(4.85,7.03,3.08),(3.25,.29,2.32),polymer,group,root,.14)
    box("IEC inlet well",(4.85,7.186,3.08),(2.71,.023,1.68),rubber,group,root,.16)
    for x,z in ((4.21,2.78),(5.48,2.78),(4.85,3.53)):
        box("AC inlet terminal",(x,7.31,z),(.22,.39,.108),nickel,group,root,.027)
    box("Power rocker bezel",(4.85,7.05,5.51),(2.12,.38,1.45),polymer,group,root,.16)
    box("Power rocker",(4.85,7.27,5.51),(1.63,.23,1.10),rotor,group,root,.15)
    for z in (1.65,2.35,3.05,3.75,4.45,5.15,5.85,6.55):
        for x in (-5.9,-4.5,-3.1,-1.7,-.3,1.1):
            box("Pressed exhaust slot",(x,7.006,z),(1.12,.045,.21),rubber,group,root,.065)


def shot(name, build, camera_position, target, lens_width, ground):
    scene = bpy.data.scenes.new(name)
    bpy.context.window.scene = scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = .01
    scene.unit_settings.length_unit = "CENTIMETERS"
    hero = collection(name+" | HERO",scene.collection)
    lod = collection(name+" | LOD",scene.collection)
    fixtures = collection(name+" | STUDIO",scene.collection)
    build(hero,False)
    build(lod,True)
    lod.hide_render = True
    lod.hide_viewport = True
    box("Studio sweep",(0,0,ground-.2),(260,260,.38),floor_mat,fixtures)
    lamp_target = Vector(target)
    for label,pos,power,tint,w,h in (
        ("Key softbox",(-14,-16,24),7200,(1,.87,.74),19,10),
        ("Cool edge strip",(6,14,24),9400,(.60,.76,1),17,6),
        ("Front fill",(16,-10,15),4150,(.81,.90,1),12,10),
    ):
        data = bpy.data.lights.new(label,"AREA")
        data.shape = "RECTANGLE"
        data.energy = power
        data.color = tint
        data.size,data.size_y = w,h
        obj = bpy.data.objects.new(label,data)
        fixtures.objects.link(obj)
        obj.location = pos
        obj.rotation_euler = (lamp_target-obj.location).to_track_quat("-Z","Y").to_euler()
    world = bpy.data.worlds.new(name+" ambient")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (.24,.31,.46,1)
    world.node_tree.nodes["Background"].inputs[1].default_value = .44
    scene.world = world
    data = bpy.data.cameras.new(name+" camera")
    camera = bpy.data.objects.new(name+" camera",data)
    fixtures.objects.link(camera)
    camera.location = camera_position
    camera.rotation_euler = (lamp_target-camera.location).to_track_quat("-Z","Y").to_euler()
    data.type = "ORTHO"
    data.ortho_scale = lens_width
    scene.camera = camera
    scene.render.engine = "CYCLES"
    scene.cycles.samples = 16
    scene.cycles.adaptive_threshold = .10
    scene.cycles.use_denoising = True
    scene.cycles.max_bounces = 5
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 4
    scene.render.resolution_x = 1200
    scene.render.resolution_y = 1000
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = "//"+name+".png"
    scene.view_settings.view_transform = "AgX"
    return scene


if __name__ == "__main__":
    default_scene = bpy.context.scene
    shots = [
        shot("cooler",make_tower,(20,-27,19),(0,0,7.45),21.8,0),
        shot("fan",lambda group,lod: make_fan(group,None,lod),(11,-17,23),(0,0,0),17.9,-1.36),
        shot("psu",make_psu,(23,-31,28),(0,0,4.5),24.3,0),
    ]
    bpy.context.window.scene = shots[0]
    bpy.data.scenes.remove(default_scene)
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT/"cooling-power.blend"))
    for scene in shots:
        bpy.context.window.scene = scene
        bpy.ops.render.render(write_still=True)
