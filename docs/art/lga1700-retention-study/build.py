"""B660M socket retention study, using the same board and CPU coordinate space."""

import hashlib
import importlib.util
import json
import argparse
from math import radians
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

OUT = Path(__file__).resolve().parent
parser = argparse.ArgumentParser()
parser.add_argument("--skip-render", action="store_true")
args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
sys.dont_write_bytecode = True
alignment = OUT.parent / "platform-cpu-fit"
spec = importlib.util.spec_from_file_location("cpu_fit", alignment / "build.py")
fit_tools = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fit_tools)
fit = json.loads((alignment / "lga1700-transform.json").read_text(encoding="utf-8"))
to_blender = fit_tools.GLTF_TO_BLEND
source = OUT.parent / "msi-pro-b660m-a-ddr4" / "pro-b660m-a-ddr4.blend"
prefix = "msi-b660m-ilm-"
plate_axis = Vector((0, 0.070, 0.00425))
lever_axis = Vector((0.022, 0.070, 0.00425))
plate_open = -95
lever_open = -110

bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.context.preferences.filepaths.save_version = 0
board, board_meshes = fit_tools.import_asset(fit["boardPath"], "Motherboard")
group = board.users_collection[0]
socket_parts = [
    obj for obj in board_meshes
    if obj.name.startswith(fit["socketNodeName"])
    or (obj.parent and obj.parent.name == fit["socketNodeName"])
]
steel_name = "Brushed steel"
steel = bpy.data.materials[steel_name]
deleted = 0
for obj in socket_parts:
    steel_slots = {index for index, mat in enumerate(obj.data.materials) if mat == steel}
    if not steel_slots:
        continue
    mesh = bmesh.new()
    mesh.from_mesh(obj.data)
    faces = [face for face in mesh.faces if face.material_index in steel_slots]
    deleted += len(faces)
    bmesh.ops.delete(mesh, geom=faces, context="FACES")
    mesh.to_mesh(obj.data)
    mesh.free()
if deleted == 0:
    raise RuntimeError("Original combined retention geometry was not found")


def source_part(name, new_name):
    with bpy.data.libraries.load(str(source), link=False) as (available, selected):
        if name not in available.objects:
            raise RuntimeError(f"Source object missing: {name}")
        selected.objects = [name]
    obj = selected.objects[0]
    group.objects.link(obj)
    obj.name = prefix + new_name
    obj.data.materials[0] = steel
    return obj


def move_to_group(obj, name):
    for collection in list(obj.users_collection):
        collection.objects.unlink(obj)
    group.objects.link(obj)
    obj.name = prefix + name
    obj.data.materials.append(steel)
    return obj


def shaft(name, location, length, radius):
    bpy.ops.mesh.primitive_cylinder_add(
        vertices=24, radius=radius, depth=length, location=location, rotation=(0, radians(90), 0)
    )
    obj = move_to_group(bpy.context.object, name)
    for face in obj.data.polygons:
        face.use_smooth = len(face.vertices) == 4
    return obj


def pivot(name, point, children):
    joint = bpy.data.objects.new(prefix + name + "-pivot", None)
    group.objects.link(joint)
    joint.parent = board
    joint.location = point
    joint.empty_display_size = 0.004
    # Keep each child in its original closed world placement without a parent inverse.
    inverse = Matrix.Translation(-point)
    bpy.context.view_layer.update()
    for obj in children:
        transform = obj.matrix_world.copy()
        obj.parent = joint
        obj.matrix_basis = inverse @ transform
    return joint


fasteners = source_part("ILM fasteners", "fixed-fasteners")
for vertex in fasteners.data.vertices:
    # Keep the retention screws in the original regions, with 0.5 mm more
    # edge clearance from the educational CPU outline.
    vertex.co.y += 0.0005 if vertex.co.y > 0.045 else -0.0005
fasteners.parent = board
fixed_shaft = shaft("fixed-hinge-axis", (0.003, 0.070, 0.00425), 0.037, 0.00065)
fixed_shaft.parent = board

plate = source_part("Steel load plate", "load-plate")
plate_barrel = shaft("plate-barrel", (0, 0.070, 0.00425), 0.029, 0.00105)
plate_joint = pivot("load-plate", plate_axis, (plate, plate_barrel))

curve = bpy.data.curves.new("Release lever centreline", "CURVE")
curve.dimensions = "3D"
curve.bevel_depth = 0.00068
curve.bevel_resolution = 3
curve.use_fill_caps = True
path = curve.splines.new("POLY")
points = [
    (0.020, 0.070, 0.00425), (0.022, 0.070, 0.00425),
    (0.0234, 0.0686, 0.0049), (0.0234, 0.026, 0.0049),
    (0.024, 0.0237, 0.0049), (0.0265, 0.022, 0.0049),
    (0.029, 0.022, 0.0049),
]
path.points.add(len(points) - 1)
for vertex, point in zip(path.points, points):
    vertex.co = (*point, 1)
lever = bpy.data.objects.new(prefix + "release-lever", curve)
group.objects.link(lever)
curve.materials.append(steel)
bpy.ops.object.select_all(action="DESELECT")
lever.select_set(True)
bpy.context.view_layer.objects.active = lever
bpy.ops.object.convert(target="MESH")
lever_joint = pivot("release-lever", lever_axis, (lever,))

# Export an empty socket in its closed pose. The two identity-rotation pivots
# are driven by the consumer using the values in retention-transform.json.
bpy.ops.object.select_all(action="DESELECT")
for obj in group.objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = board
board_glb = OUT / "b660m-retention.glb"
bpy.ops.export_scene.gltf(
    filepath=str(board_glb), export_format="GLB", use_selection=True,
    export_yup=True, export_apply=True, export_animations=False,
)

cpu, cpu_meshes = fit_tools.import_asset(fit["cpuPath"], "CPU")
bpy.context.view_layer.update()
rotation = Quaternion((fit["cpuQuaternionXYZW"][3], *fit["cpuQuaternionXYZW"][:3]))
rotation.normalize()
basis = to_blender @ rotation.to_matrix().to_4x4() @ to_blender.inverted()
basis @= Matrix.Scale(fit["cpuScale"], 4)
cpu_vertices, cpu_faces = fit_tools.triangles(cpu_meshes)
cpu_vertices = [basis @ vertex for vertex in cpu_vertices]
hover = Vector(fit["hoverPosition"])
seat = Vector(fit["nominalSeatPosition"])
park = hover.copy()
park.y = 0.065
all_board_meshes = [obj for obj in group.objects if obj.type == "MESH"]


def board_pose(plate_degrees, lever_degrees):
    plate_joint.rotation_euler.x = radians(plate_degrees)
    lever_joint.rotation_euler.x = radians(lever_degrees)
    bpy.context.view_layer.update()


def evaluated_tree(objects):
    depsgraph = bpy.context.evaluated_depsgraph_get()
    vertices, faces = fit_tools.triangles([obj.evaluated_get(depsgraph) for obj in objects])
    return BVHTree.FromPolygons(vertices, faces, all_triangles=True)


def cpu_tree(position):
    offset = to_blender @ position
    return BVHTree.FromPolygons(
        [vertex + offset for vertex in cpu_vertices], cpu_faces, all_triangles=True,
    )


board_pose(plate_open, lever_open)
open_board = evaluated_tree(all_board_meshes)
open_counts = [len(open_board.overlap(cpu_tree(hover.lerp(seat, i / 40)))) for i in range(41)]
park_to_hover_counts = [len(open_board.overlap(cpu_tree(park.lerp(hover, i / 20)))) for i in range(21)]
if any(park_to_hover_counts):
    raise RuntimeError("Open hardware overlaps the CPU approach from its parked position")
seat_tree = cpu_tree(seat)
board_pose(0, 0)
closed_count = len(evaluated_tree(all_board_meshes).overlap(seat_tree))
closed_plate_count = len(evaluated_tree([plate]).overlap(seat_tree))
if any(open_counts):
    safe = next((i for i, count in enumerate(open_counts) if count), 41) - 1
    if safe < 0:
        raise RuntimeError("CPU overlaps even at the initial open alignment pose")
    stop = hover.lerp(seat, max(0, safe - 1) / 40)
else:
    stop = seat

closed_stop_tree = cpu_tree(stop)
closed_stop_count = len(evaluated_tree(all_board_meshes).overlap(closed_stop_tree))
board_pose(plate_open, lever_open)
demo_counts = [len(open_board.overlap(cpu_tree(hover.lerp(stop, i / 40)))) for i in range(41)]
if any(demo_counts):
    raise RuntimeError("The sampled path to the selected demonstration stop overlaps")

scene = bpy.context.scene
cpu.rotation_mode = "QUATERNION"
for frame, plate_degrees, lever_degrees, position in (
    (1, 0, 0, park), (24, 0, lever_open, park),
    (48, plate_open, lever_open, park), (60, plate_open, lever_open, hover),
    (72, plate_open, lever_open, stop),
):
    plate_joint.rotation_euler.x = radians(plate_degrees)
    lever_joint.rotation_euler.x = radians(lever_degrees)
    for joint in (plate_joint, lever_joint):
        joint.keyframe_insert(data_path="rotation_euler", frame=frame)
    cpu.matrix_world = Matrix.Translation(to_blender @ position) @ basis
    for prop in ("location", "rotation_quaternion", "scale"):
        cpu.keyframe_insert(data_path=prop, frame=frame)
scene.frame_end = 72
scene.frame_set(72)
anchor = to_blender @ Vector(fit["socketContactCenter"])
fit_tools.setup_studio(anchor + Vector((0, 0.007, 0.014)))
camera = scene.camera
camera.data.ortho_scale = 0.137
scene.render.filepath = str(OUT / "open-retention.png")
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "b660m-retention.blend"))

result = {
    "units": "metres",
    "space": "raw-board-gltf-local",
    "boardOrigin": [0, 0, 0],
    "boardPath": board_glb.name,
    "boardSource": fit["boardSource"],
    "boardSha256": hashlib.sha256(board_glb.read_bytes()).hexdigest(),
    "cpuPath": fit["cpuPath"],
    "cpuSha256": fit["assetSha256"][fit["cpuPath"]],
    "cpuQuaternionXYZW": fit["cpuQuaternionXYZW"],
    "cpuScale": fit["cpuScale"],
    "cpuParkPosition": fit_tools.rounded(park),
    "cpuHoverPosition": fit["hoverPosition"],
    "cpuNominalSeatPosition": fit["nominalSeatPosition"],
    "cpuDemoStopPosition": fit_tools.rounded(stop),
    "socketNodeName": fit["socketNodeName"],
    "movingNodes": [
        {
            "name": joint.name,
            "pivot": fit_tools.rounded(to_blender.inverted() @ joint.location),
            "axis": [1, 0, 0],
            "closedDegrees": 0,
            "openDegrees": degrees,
            "openRadians": radians(degrees),
        }
        for joint, degrees in ((lever_joint, lever_open), (plate_joint, plate_open))
    ],
    "openSweepTrianglePairs": open_counts,
    "parkToHoverSamplesWithOverlap": sum(count > 0 for count in park_to_hover_counts),
    "demoSweepSamplesWithOverlap": sum(count > 0 for count in demo_counts),
    "closedAtNominalSeatTrianglePairs": closed_count,
    "closedPlateAtNominalSeatTrianglePairs": closed_plate_count,
    "closedAtDemoStopTrianglePairs": closed_stop_count,
    "canDemonstrateClosingOverCpu": False,
}
(OUT / "retention-transform.json").write_text(
    json.dumps(result, ensure_ascii=False, indent=2) + "\n", encoding="utf-8"
)
print(json.dumps(result), flush=True)
if not args.skip_render:
    bpy.ops.render.render(write_still=True)
