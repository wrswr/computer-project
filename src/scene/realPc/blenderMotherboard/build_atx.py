"""Build an editable AM5 ATX board in Blender. Run with blender -b -P this_file.

All dimensions are metres. The layout is an original interpretation of the
public B650-PLUS layout. No external assets or add-ons are required.
"""
import argparse
import json
import math
import random
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def arguments():
    parser = argparse.ArgumentParser()
    parser.add_argument('--no-render', action='store_true')
    parser.add_argument('--engine', choices=('CYCLES', 'BLENDER_EEVEE_NEXT'), default='CYCLES')
    return parser.parse_args(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else [])


args = arguments()
root = Path(__file__).resolve().parents[4]
out = root / 'public/models/real-pc/blender-motherboard'
evidence = root / 'docs/evidence/atx-motherboard-blender'
out.mkdir(parents=True, exist_ok=True)
evidence.mkdir(parents=True, exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
for col in list(bpy.data.collections):
    bpy.data.collections.remove(col)


def collection(name):
    col = bpy.data.collections.new(name)
    bpy.context.scene.collection.children.link(col)
    return col


pcb_col = collection('01 PCB and solder mask')
socket_col = collection('02 AM5 LGA socket')
dimm_col = collection('03 DDR5 DIMM slots')
pcie_col = collection('04 PCIe slots')
vrm_col = collection('05 VRM and heatsinks')
storage_col = collection('06 M.2 and chipset')
power_col = collection('07 Power connectors')
io_col = collection('08 Rear IO and headers')
smd_col = collection('09 SMD and routing')
silk_col = collection('10 Silkscreen')
tool_col = collection('11 PCB hole cutters')
studio_col = collection('12 Studio')


def mat(name, color, metallic=0.0, rough=0.45, noise=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['Roughness'].default_value = rough
    if noise:
        nodes, links = m.node_tree.nodes, m.node_tree.links
        tex = nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = 1800
        tex.inputs['Detail'].default_value = 2
        bump = nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = noise
        bump.inputs['Distance'].default_value = 0.000012
        links.new(tex.outputs['Fac'], bump.inputs['Height'])
        links.new(bump.outputs['Normal'], bs.inputs['Normal'])
    return m


mask = mat('Satin black solder mask', (0.013, 0.019, 0.022), 0.18, 0.38, 0.12)
edge = mat('Dark FR4 laminate edge', (0.095, 0.105, 0.063), 0.05, 0.66)
copper = mat('Copper foil', (0.48, 0.235, 0.075), 0.82, 0.3)
trace = mat('Trace under mask', (0.035, 0.046, 0.046), 0.35, 0.42)
gold = mat('ENIG contact gold', (0.64, 0.40, 0.12), 0.88, 0.23)
steel = mat('Brushed nickel steel', (0.50, 0.53, 0.54), 0.91, 0.28, 0.06)
alu = mat('Anodized graphite aluminum', (0.057, 0.068, 0.073), 0.74, 0.32, 0.1)
plastic = mat('Molded graphite polymer', (0.019, 0.023, 0.026), 0.03, 0.51, 0.08)
dark = mat('Recess shadow', (0.006, 0.008, 0.009), 0.08, 0.64)
ceramic = mat('Ferrite and ceramic', (0.075, 0.084, 0.088), 0.22, 0.56)
silver = mat('Tin solder', (0.50, 0.54, 0.55), 0.83, 0.27)
ink = mat('Muted silkscreen ink', (0.38, 0.40, 0.38), 0.0, 0.68)
amber = mat('Muted amber ink', (0.42, 0.24, 0.045), 0.12, 0.53)


def mesh_object(name, verts, faces, material, col, location=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.location = location
    if material:
        mesh.materials.append(material)
    return obj


BOX_FACES = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4),
             (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def box_vertices(center, size):
    x, y, z = center
    a, b, c = (v / 2 for v in size)
    return [(x-a, y-b, z-c), (x+a, y-b, z-c), (x+a, y+b, z-c), (x-a, y+b, z-c),
            (x-a, y-b, z+c), (x+a, y-b, z+c), (x+a, y+b, z+c), (x-a, y+b, z+c)]


def bevel(obj, amount, segments=2):
    if amount <= 0:
        return obj
    mod = obj.modifiers.new('Machined edge radius', 'BEVEL')
    mod.width = amount
    mod.segments = segments
    mod.harden_normals = True
    norm = obj.modifiers.new('Face weighted normals', 'WEIGHTED_NORMAL')
    norm.keep_sharp = True
    return obj


def box(name, center, size, material, col, radius=0):
    obj = mesh_object(name, box_vertices((0, 0, 0), size), BOX_FACES, material, col, center)
    return bevel(obj, radius)


def batch_boxes(name, items, material, col):
    verts, faces = [], []
    for center, size in items:
        offset = len(verts)
        verts.extend(box_vertices(center, size))
        faces.extend(tuple(offset + i for i in face) for face in BOX_FACES)
    return mesh_object(name, verts, faces, material, col) if verts else None


def cylinder(name, center, radius, depth, material, col, sides=24):
    verts = [(radius * math.cos(2*math.pi*i/sides), radius * math.sin(2*math.pi*i/sides), z)
             for z in (-depth/2, depth/2) for i in range(sides)]
    faces = [tuple(reversed(range(sides))), tuple(range(sides, 2*sides))]
    faces += [(i, (i+1) % sides, (i+1) % sides + sides, i+sides) for i in range(sides)]
    obj = mesh_object(name, verts, faces, material, col, center)
    for p in obj.data.polygons[2:]:
        p.use_smooth = True
    return obj


def ring(name, center, outer, inner, depth, material, col, sides=32):
    verts = []
    for z, r in ((-depth/2, outer), (-depth/2, inner), (depth/2, outer), (depth/2, inner)):
        verts.extend((r*math.cos(2*math.pi*i/sides), r*math.sin(2*math.pi*i/sides), z) for i in range(sides))
    faces = []
    for i in range(sides):
        j = (i+1) % sides
        faces.extend(((i, j, 2*sides+j, 2*sides+i),
                      (sides+j, sides+i, 3*sides+i, 3*sides+j),
                      (2*sides+i, 2*sides+j, 3*sides+j, 3*sides+i),
                      (j, i, sides+i, sides+j)))
    return mesh_object(name, verts, faces, material, col, center)


def wire(name, points, radius, material, col):
    curve = bpy.data.curves.new(name, 'CURVE')
    curve.dimensions = '3D'
    curve.resolution_u = 12
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    spline = curve.splines.new('BEZIER')
    spline.bezier_points.add(len(points)-1)
    for p, co in zip(spline.bezier_points, points):
        p.co = co
        p.handle_left_type = p.handle_right_type = 'AUTO'
    obj = bpy.data.objects.new(name, curve)
    col.objects.link(obj)
    curve.materials.append(material)
    return obj


def frame(name, x, y, z, w, h, rail, depth, material, col, radius=0):
    for suffix, center, size in (
        ('L', (x-w/2+rail/2, y, z), (rail, h, depth)),
        ('R', (x+w/2-rail/2, y, z), (rail, h, depth)),
        ('T', (x, y+h/2-rail/2, z), (w-2*rail, rail, depth)),
        ('B', (x, y-h/2+rail/2, z), (w-2*rail, rail, depth))):
        box(name+' '+suffix, center, size, material, col, radius)


# The board is 244 x 305 mm, with a 1.6 mm laminate. The hole cutters remain
# editable and are hidden from rendering. Foil layers are visible at the edge.
board = box('ATX PCB | 244 x 305 x 1.6 mm', (0, 0, 0), (.244, .305, .0016), mask, pcb_col)
holes = [(-.090, .146), (.044, .146), (.116, .146), (-.113, -.011), (.116, -.011),
         (-.113, -.136), (.044, -.136), (.116, -.136)]
verts, faces = [], []
for x, y in holes:
    n, start, r = 32, len(verts), .0018
    verts += [(x+r*math.cos(2*math.pi*i/n), y+r*math.sin(2*math.pi*i/n), z)
              for z in (-.004, .004) for i in range(n)]
    faces += [tuple(start+i for i in reversed(range(n))), tuple(start+n+i for i in range(n))]
    faces += [(start+i, start+(i+1) % n, start+(i+1) % n+n, start+i+n) for i in range(n)]
cutter = mesh_object('Mounting hole cutters', verts, faces, None, tool_col)
cutter.hide_render = True
cutter.display_type = 'WIRE'
cut = board.modifiers.new('Through mounting holes', 'BOOLEAN')
cut.operation, cut.solver, cut.object = 'DIFFERENCE', 'EXACT', cutter
bevel(board, .00012, 2)
cutter.hide_set(True)
for x, y in holes:
    ring('Mounting hole plated annulus', (x, y, .00084), .00245, .0018, .00008, gold, pcb_col)
for z, material in ((-.00055, edge), (-.00020, copper), (.00018, edge), (.00048, copper)):
    for x in (-.12202, .12202):
        box('Exposed laminate edge', (x, 0, z), (.00005, .3048, .00007), material, pcb_col)
    for y in (-.15252, .15252):
        box('Exposed laminate edge', (0, y, z), (.2438, .00005, .00007), material, pcb_col)

# AM5 socket. The LGA contacts live in the socket, with a recessed field and
# an open metal retention frame. Contacts are batched to keep the scene usable.
cx, cy = .006, .062
box('AM5 socket substrate', (cx, cy, .0027), (.057, .061, .0038), plastic, socket_col, .0007)
box('LGA contact bed', (cx, cy, .0050), (.0395, .0395, .0010), dark, socket_col, .0004)
contacts = []
for row in range(42):
    for col in range(46):
        if (14 <= row <= 27 and 15 <= col <= 28) or (row in (13, 28) and 17 <= col <= 21):
            continue
        if row in (0, 41) and col in (0, 1, 44, 45):
            continue
        contacts.append(((cx+(col-22.5)*.00088, cy+(row-20.5)*.00088, .00565),
                         (.00039, .00053, .00040)))
batch_boxes('LGA contact array | schematic pitch', contacts, gold, socket_col)
frame('Nickel retention frame', cx, cy, .0064, .053, .055, .0042, .0012, steel, socket_col, .00035)
for x in (cx-.023, cx+.023):
    for y in (cy-.025, cy+.025):
        cylinder('Socket frame fastener', (x, y, .0073), .0017, .001, steel, socket_col)
        box('Fastener slot', (x, y, .00785), (.0022, .00035, .00008), dark, socket_col)
wire('AM5 retention lever', [(cx+.025, cy+.019, .0075), (cx+.030, cy+.016, .008),
     (cx+.030, cy-.024, .008), (cx+.024, cy-.027, .0075)], .00085, steel, socket_col)
for y in (cy-.037, cy+.037):
    box('Cooler mounting bracket', (cx, y, .0031), (.050, .0058, .0045), plastic, socket_col, .0009)
    for x in (cx-.021, cx+.021):
        cylinder('Bracket screw', (x, y, .0057), .0017, .0010, steel, socket_col)

# Four DDR5 sockets with a recessed contact channel, key and moving end latch.
for slot, x in enumerate((.064, .0735, .083, .0925)):
    y, length = .063, .126
    box(f'DIMM {slot+1} base', (x, y, .0023), (.0067, length, .0030), plastic, dimm_col, .00045)
    for dx in (-.0025, .0025):
        box('DIMM molded side rail', (x+dx, y, .0060), (.0013, length-.003, .006), plastic, dimm_col, .0003)
    box('DIMM channel floor', (x, y, .0040), (.0033, length-.006, .0006), dark, dimm_col)
    box('DDR5 key bridge', (x, y+.006, .0064), (.0038, .0017, .0048), plastic, dimm_col, .0002)
    pins = [((x+dx, y-length/2+.004+i*.0010, .0044), (.00055, .00040, .00050))
            for dx in (-.0013, .0013) for i in range(118) if abs((-length/2+.004+i*.0010)-.006) > .0016]
    batch_boxes('DIMM spring contacts', pins, gold, dimm_col)
    for yend in (y-length/2, y+length/2):
        box('DIMM end latch', (x, yend, .0061), (.0065, .0035, .0065), plastic, dimm_col, .00045)


def pcie_slot(x, y, length, primary=False):
    box('PCIe socket base', (x, y, .0026), (length, .008, .0036), plastic, pcie_col, .0005)
    for dy in (-.0031, .0031):
        box('PCIe channel wall', (x, y+dy, .0060), (length-.002, .0014, .005), plastic, pcie_col, .00025)
        if primary:
            box('PCIe steel reinforcement', (x, y+dy*1.22, .0060), (length-.003, .00055, .0038), steel, pcie_col, .00015)
    box('PCIe key', (x-length/2+.013, y, .006), (.0017, .005, .004), plastic, pcie_col)
    count = int((length-.007)/.001)
    batch_boxes('PCIe contact springs', [((x-length/2+.0035+i*.001, y+dy, .0046), (.00040, .0006, .0005))
               for dy in (-.0019, .0019) for i in range(count) if abs((.0035+i*.001)-.013) > .0015], gold, pcie_col)
    if length > .06:
        box('PCIe retention latch', (x+length/2+.002, y, .0053), (.006, .008, .0058), plastic, pcie_col, .0007)


pcie_slot(-.029, -.030, .090, True)
pcie_slot(-.069, -.072, .026)
pcie_slot(-.029, -.091, .090)
pcie_slot(-.069, -.132, .026)

# VRM heatsinks, power stages and capacitors. Exposed side ribs give the
# machined blocks a readable profile from the oblique camera.
box('Left VRM heatsink base', (-.088, .073, .007), (.032, .112, .012), alu, vrm_col, .0013)
box('Top VRM heatsink base', (-.018, .130, .0065), (.105, .019, .011), alu, vrm_col, .0012)
box('Rear IO armor shroud', (-.111, .076, .0122), (.022, .144, .0196), alu, vrm_col, .0016)
box('IO armor inset top plate', (-.111, .076, .0223), (.018, .135, .0012), plastic, vrm_col, .0005)
for i in range(8):
    box('IO armor milled groove', (-.111, .022+i*.015, .0230), (.014, .00045, .0002), dark, vrm_col)
for i in range(7):
    box('VRM left fin segment', (-.087, .025+i*.015, .014), (.031, .0125, .005), alu, vrm_col, .0006)
for i in range(6):
    box('VRM top fin segment', (-.060+i*.016, .130, .013), (.0135, .019, .004), alu, vrm_col, .0005)
for i in range(12):
    y = .014+i*.009
    box('VRM choke', (-.063, y, .0025), (.0062, .0062, .0034), ceramic, vrm_col, .00045)
    cylinder('VRM capacitor body', (-.053, y, .0037), .0022, .0058, plastic, vrm_col, 16)
    cylinder('VRM capacitor top', (-.053, y, .0067), .0019, .00035, steel, vrm_col, 16)

# M.2 sockets are exposed on the sample. A separate optional cover collection
# can be enabled in Blender to inspect how the heatsinks sit over the sockets.
for idx, (x, y) in enumerate(((-.019, -.007), (-.019, -.111), (-.019, -.126))):
    box(f'M.2 {idx+1} footprint', (x, y, .0010), (.079, .009, .00025), trace, storage_col)
    box('M.2 edge socket', (x-.038, y, .0027), (.0045, .009, .0035), plastic, storage_col, .0004)
    ring('M.2 retention standoff', (x+.038, y, .0023), .0018, .0008, .0025, steel, storage_col, 20)
    batch_boxes('M.2 socket solder tails', [((x-.041+i*.00017, y+side*.0035, .00125), (.00010, .0008, .00012))
                for side in (-1, 1) for i in range(36)], gold, storage_col)
box('B650 chipset heatsink', (.073, -.071, .0065), (.029, .051, .011), alu, storage_col, .0016)
for i in range(5):
    box('Chipset heatsink rib', (.061+i*.006, -.071, .0124), (.001, .044, .0008), alu, storage_col, .0003)
bx, by = -.038, -.074
cylinder('CR2032 holder', (bx, by, .0021), .0113, .0028, plastic, storage_col, 48)
cylinder('CR2032 cell', (bx, by, .0037), .010, .0026, steel, storage_col, 48)
ring('Battery rolled rim', (bx, by, .00515), .0103, .0095, .00025, steel, storage_col, 48)
box('Battery spring clip', (bx+.0095, by, .0052), (.0023, .005, .001), steel, storage_col, .0003)

# Optional removable covers. Kept hidden for the exposed-socket study.
cover_col = collection('13 Optional M.2 covers')
box('Upper M.2 heatsink cover', (-.019, -.007, .0075), (.087, .011, .004), alu, cover_col, .0007)
box('Lower M.2 shared heatsink cover', (-.019, -.1185, .0075), (.087, .029, .004), alu, cover_col, .0008)
for y in (-.007, -.1185):
    for x in (-.057, .019):
        cylinder('Heatsink captive screw', (x, y, .0097), .0013, .0006, steel, cover_col)
cover_col.hide_render = True
cover_col.hide_viewport = True

# Rear backplate and solder lands remain visible when the board is turned over.
frame('AM5 backplate', cx, cy, -.0025, .060, .078, .009, .002, steel, pcb_col, .0006)
rear_pads = []
rear_rng = random.Random(83)
rear_positions = [(i*.001, j*.001) for i in range(-117, 118) for j in range(-147, 148)]
for x, y in rear_rng.sample(rear_positions, 2300):
    if abs(x-cx) < .032 and abs(y-cy) < .040:
        continue
    if any((x-hx)**2+(y-hy)**2 < .0035**2 for hx,hy in holes):
        continue
    rear_pads.append(((x, y, -.00087), (.00048, .00048, .00012)))
batch_boxes('Rear solder lands', rear_pads, silver, pcb_col)


def power_socket(name, x, y, columns, rows, pitch, col):
    w, h = columns*pitch+.0018, rows*pitch+.0018
    box(name+' base', (x, y, .0039), (w, h, .0062), plastic, col, .0005)
    frame(name+' lip', x, y, .0073, w, h, .00065, .0014, plastic, col, .0002)
    wells, pins = [], []
    for row in range(rows):
        for column in range(columns):
            xx, yy = x+(column-(columns-1)/2)*pitch, y+(row-(rows-1)/2)*pitch
            wells.append(((xx, yy, .0071), (pitch*.72, pitch*.72, .0005)))
            pins.append(((xx, yy, .0074), (pitch*.24, pitch*.27, .0003)))
    batch_boxes(name+' keyed wells', wells, dark, col)
    batch_boxes(name+' terminals', pins, steel, col)
    box(name+' latch', (x+w/2+.0007, y, .0055), (.0016, h*.38, .003), plastic, col, .00025)


power_socket('ATX 24-pin', .113, .055, 2, 12, .0042, power_col)
power_socket('EPS 8-pin', -.050, .145, 4, 2, .0042, power_col)
power_socket('EPS 4-pin', -.066, .145, 2, 2, .0042, power_col)

# Rear I/O connector housings face -X. A hollow rim and recessed inserts
# distinguish the mouths from the top surfaces.
def io_port(name, y, z, width, height, tongue=False):
    x = -.123
    box(name+' body', (x+.0035, y, z), (.009, width, height), steel, io_col, .0004)
    box(name+' mouth', (x-.0012, y, z), (.0006, width-.0014, height-.0014), dark, io_col)
    if tongue:
        box(name+' tongue', (x-.0016, y, z-.0005), (.00055, width*.67, .0011), plastic, io_col)


# Two rows on the rear-facing edge. Names describe connector families; exact
# grouping and dimensions remain approximate until the first visual review.
for name, y, z, w, h, tongue in (
        ('DisplayPort', .138, .006, .016, .008, True), ('HDMI', .138, .015, .015, .006, True),
        ('USB A 1', .119, .006, .013, .006, True), ('USB A 2', .119, .015, .013, .006, True),
        ('USB C 1', .104, .006, .009, .005, True), ('USB C 2', .104, .015, .009, .005, True),
        ('USB A 3', .090, .006, .013, .006, True), ('USB A 4', .090, .015, .013, .006, True),
        ('USB A 5', .075, .006, .013, .006, True), ('USB A 6', .075, .015, .013, .006, True),
        ('Ethernet', .057, .010, .014, .014, False)):
    io_port(name, y, z, w, h, tongue)
for z in (.0012, .019):
    box('Integrated IO shield folded rail', (-.123, .077, z), (.004, .151, .0012), steel, io_col, .00025)
for i in range(5):
    # Ring in YZ plane, with its face toward the case rear.
    y, z = .027 - (i//2)*.008, .006 + (i % 2)*.008
    obj = ring('Audio jack collar', (-.125, y, z), .0031, .0019, .002, steel, io_col, 24)
    obj.rotation_euler[1] = math.pi/2
    body = cylinder('Audio jack body', (-.120, y, z), .0028, .008, plastic, io_col, 24)
    body.rotation_euler[1] = math.pi/2
for i in range(4):
    box('Right angle SATA connector', (.117, -.031-i*.012, .0045), (.010, .010, .007), plastic, io_col, .0005)
    box('SATA recessed mouth', (.1221, -.031-i*.012, .0045), (.0003, .007, .004), dark, io_col)

for name, x, y, count, rows in (('Front panel', .089, -.144, 10, 2), ('USB 2', .040, -.144, 5, 2),
        ('USB 2 aux', .022, -.144, 5, 2), ('Audio header', -.092, -.144, 5, 2),
        ('CPU fan', .032, .142, 4, 1), ('Chassis fan', .092, .143, 4, 1)):
    box(name+' shroud', (x, y, .0023), (count*.0025+.001, rows*.0025+.001, .003), plastic, io_col, .00035)
    batch_boxes(name+' pins', [((x+(i-(count-1)/2)*.0025, y+(j-(rows-1)/2)*.0025, .0044),
                (.00065, .00065, .0034)) for i in range(count) for j in range(rows)], gold, io_col)

# Fine routing and SMT parts. Keep the main component footprints clear.
reserved = [(-.124, -.047, .012, .151), (-.070, .042, .112, .152),
            (-.035, .041, .018, .109), (.056, .100, -.008, .132), (.103, .124, .025, .088),
            (-.077, .025, -.036, -.024), (-.077, -.053, -.077, -.066),
            (-.077, .025, -.097, -.085), (-.077, -.053, -.138, -.126),
            (-.063, .026, -.014, 0), (-.063, .026, -.119, -.105),
            (-.063, .026, -.132, -.120),
            (.055, .090, -.100, -.042), (-.051, -.025, -.087, -.061)]
reserved.extend([(.065, .115, -.151, -.137), (.015, .055, -.151, -.137),
                 (-.105, -.079, -.151, -.137), (.020, .105, .135, .151)])

for name, x, y, w, h in (('Controller IC', .005, -.060, .012, .012),
        ('Audio codec', -.092, -.099, .008, .008), ('BIOS flash', -.088, -.117, .009, .006),
        ('Network controller', -.092, -.049, .009, .009)):
    reserved.append((x-w/2-.002, x+w/2+.002, y-h/2-.002, y+h/2+.002))
    box(name+' package', (x, y, .0019), (w, h, .0021), plastic, smd_col, .00035)
    leads = []
    for i in range(10):
        t = (i-4.5)/10
        for sign in (-1, 1):
            leads.append(((x+t*w, y+sign*(h/2+.0005), .0011), (w*.045, .0014, .00025)))
            leads.append(((x+sign*(w/2+.0005), y+t*h, .0011), (.0014, h*.045, .00025)))
    batch_boxes(name+' gullwing leads', leads, silver, smd_col)


def clear(x, y, margin=.001):
    return (abs(x) < .119-margin and abs(y) < .149-margin
            and not any(a-margin < x < b+margin and c-margin < y < d+margin for a,b,c,d in reserved)
            and all((x-hx)**2+(y-hy)**2 > (.003+margin)**2 for hx,hy in holes))


rng = random.Random(47)
body_items, solder_items = [], []
occupied = []
for _ in range(240):
    ax, ay = rng.uniform(-.117, .117), rng.uniform(-.147, .147)
    horizontal = rng.random() > .35
    w, h = (.0013, .00065) if horizontal else (.00065, .0013)
    for row in range(rng.randint(1, 3)):
        for column in range(rng.randint(2, 5)):
            x, y = ax+column*.0025, ay+row*.0018
            if not clear(x, y, .0012):
                continue
            if any(abs(x-ox) < (w+ow)/2+.0008 and abs(y-oy) < (h+oh)/2+.0008
                   for ox, oy, ow, oh in occupied):
                continue
            occupied.append((x, y, w, h))
            body_items.append(((x, y, .00125), (w, h, .0008)))
            if horizontal:
                solder_items.extend([((x+s*w*.56, y, .00110), (.00035, h*.80, .00060)) for s in (-1, 1)])
            else:
                solder_items.extend([((x, y+s*h*.56, .00110), (w*.80, .00035, .00060)) for s in (-1, 1)])
batch_boxes('SMT resistor and capacitor bodies', body_items, ceramic, smd_col)
batch_boxes('SMT tinned end caps', solder_items, silver, smd_col)

trace_verts, trace_faces = [], []
trace_bounds = []
for _ in range(650):
    x, y = rng.uniform(-.117, .117), rng.uniform(-.148, .148)
    dx, dy = rng.uniform(.002, .012)*rng.choice((-1, 1)), rng.uniform(.0005, .003)*rng.choice((-1, 1))
    if not all(clear(x+dx*t, y+dy*t, .0003) for t in (0, .5, 1)):
        continue
    bounds = (min(x, x+dx)-.0001, max(x, x+dx)+.0001,
              min(y, y+dy)-.0002, max(y, y+dy)+.0002)
    if any(bounds[0] < b[1] and bounds[1] > b[0] and bounds[2] < b[3] and bounds[3] > b[2]
           for b in trace_bounds):
        continue
    trace_bounds.append(bounds)
    w, start = .000065, len(trace_verts)
    trace_verts.extend(((x, y-w, .00087), (x+dx, y+dy-w, .00087),
                        (x+dx, y+dy+w, .00087), (x, y+w, .00087)))
    trace_faces.append((start, start+1, start+2, start+3))
mesh_object('Fine masked copper routing', trace_verts, trace_faces, trace, smd_col)


def label(body, x, y, size, material=ink):
    data = bpy.data.curves.new('Printed '+body, 'FONT')
    data.body, data.size, data.extrude = body, size, .000001
    obj = bpy.data.objects.new('Silk '+body, data)
    silk_col.objects.link(obj)
    obj.location = (x, y, .00092)
    data.materials.append(material)


for body, x, y in (('AM5', .031, .036), ('DIMM', .063, -.004), ('PCIEX16', -.071, -.039),
                   ('M.2', -.060, -.015), ('B650', .059, -.103), ('ATX', .101, .094),
                   ('CPU PWR', -.071, .150), ('PANEL', .077, -.150)):
    label(body, x, y, .0020)
label('PC WORLD / ATX', -.107, -.121, .0022, amber)

# Studio and four saved camera positions. Macro renders hide all text.
box('Studio backdrop', (0, 0, -.015), (1.4, 1.4, .012), mat('Studio charcoal', (.025, .032, .039), 0, .72), studio_col)
scene = bpy.context.scene
if args.engine == 'BLENDER_EEVEE_NEXT':
    try:
        scene.render.engine = 'BLENDER_EEVEE_NEXT'
    except TypeError:
        scene.render.engine = 'BLENDER_EEVEE'
else:
    scene.render.engine = args.engine
if args.engine == 'CYCLES':
    scene.cycles.samples = 48
    scene.cycles.use_denoising = True
scene.world.color = (.18, .18, .18)
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -2.5
scene.render.image_settings.file_format = 'PNG'
scene.render.resolution_percentage = 100


def aim(obj, target):
    obj.rotation_euler = (Vector(target)-obj.location).to_track_quat('-Z', 'Y').to_euler()


def light(name, pos, target, energy, size, color):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.shape, data.size, data.color = energy, 'DISK', size, color
    obj = bpy.data.objects.new(name, data)
    studio_col.objects.link(obj)
    obj.location = pos
    aim(obj, target)


light('Large softbox', (-.22, .18, .35), (0, .02, 0), 12, .24, (0.84, 0.91, 1.0))
light('Warm fill', (.24, -.10, .28), (0, 0, 0), 7, .20, (1.0, .87, .72))
light('Edge strip', (.04, .29, .22), (0, .03, 0), 8, .16, (.80, .88, 1.0))


def camera(name, pos, target, scale):
    data = bpy.data.cameras.new(name)
    data.type, data.ortho_scale = 'ORTHO', scale
    obj = bpy.data.objects.new(name, data)
    studio_col.objects.link(obj)
    obj.location = pos
    aim(obj, target)
    return obj


views = [
    ('01-front', camera('Front orthographic', (0, 0, .65), (0, 0, 0), .365), 1400, 1680, False),
    ('02-oblique', camera('Oblique 45 degrees', (-.31, -.25, .40), (0, 0, 0), .39), 1600, 1200, False),
    ('03-cpu-dimm', camera('CPU and DIMM macro', (.035, .065, .28), (.032, .063, 0), .19), 1600, 1050, True),
    ('04-pcie', camera('PCIe macro', (.040, -.080, .30), (-.012, -.043, 0), .16), 1600, 1050, True),
    ('05-power', camera('ATX power macro', (.18, .085, .28), (.093, .057, 0), .12), 1600, 1050, True),
]
scene.camera = views[0][1]
scene.render.resolution_x, scene.render.resolution_y = views[0][2:4]
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'pc-world-am5-atx-study.blend'))

if not args.no_render:
    for name, cam, width, height, no_labels in views:
        silk_col.hide_render = no_labels
        scene.camera = cam
        scene.render.resolution_x, scene.render.resolution_y = width, height
        scene.render.filepath = str(evidence / (name + '.png'))
        bpy.ops.render.render(write_still=True)
    silk_col.hide_render = False

report = {'blender': bpy.app.version_string, 'board_mm': [244, 305, 1.6],
          'objects': len(bpy.data.objects), 'collections': len(bpy.data.collections),
          'socket_contacts': len(contacts), 'rendered': not args.no_render,
          'note': 'Procedural visual study; verify mechanical details and shading in Blender.'}
(evidence / 'build-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps(report, indent=2))
