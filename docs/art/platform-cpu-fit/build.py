"""Calibrate CPU alignment from the runtime GLBs and produce editable scenes."""
import argparse
import hashlib
import json
from math import pi
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Quaternion, Vector
from mathutils.bvhtree import BVHTree

OUTPUT = Path(__file__).resolve().parent
PUBLIC = OUTPUT.parents[2] / "public"
GLTF_TO_BLEND = Matrix.Rotation(pi / 2, 4, "X")
PAIRS = {
    "am5": {
        "boardId": "reference-msi-pro-b650m-a-wifi",
        "cpuId": "cpu-r5-7500f",
        "boardPath": "models/msi-pro-b650m-a-wifi-preview/motherboard-semantic.glb",
        "cpuPath": "models/ryzen-7500f-preview/cpu.glb",
        "socketNodeName": "msi-b650m-cpu-socket-am5",
        "socketContactCenter": (-0.001, 0.00338, -0.035),
        "nominalSeatPosition": (-0.001, 0.00413, -0.035),
        "hoverPosition": (-0.001, 0.025, -0.035),
        "clearanceStop": (-0.001, 0.009, -0.035),
        "cpuScale": 1 / 6.35,
        "rotationAxis": (1, 0, 0),
        "rotationRadians": -pi / 2,
        "rawLidNormal": (0, 0, 1),
        "rawMarkingTop": (0, 1, 0),
        "boardSource": "docs/art/msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend",
        "cpuSource": "docs/art/ryzen-7500f/ryzen-7500f.blend",
    },
    "lga1700": {
        "boardId": "reference-msi-pro-b660m-a-ddr4",
        "cpuId": "cpu-i5-12400",
        "boardPath": "models/msi-pro-b660m-a-ddr4-preview/motherboard-semantic.glb",
        "cpuPath": "models/intel-i5-12400-preview/cpu.glb",
        "socketNodeName": "msi-b660m-cpu-socket-lga1700",
        "socketContactCenter": (0, 0.0034, -0.045),
        "nominalSeatPosition": (0, 0.00443, -0.045),
        "hoverPosition": (0, 0.025, -0.045),
        "clearanceStop": (0, 0.00895, -0.045),
        "cpuScale": 1.0,
        "rotationAxis": (0, 1, 0),
        "rotationRadians": pi / 2,
        "rawLidNormal": (0, 1, 0),
        "rawMarkingTop": (0, 0, -1),
        "boardSource": "docs/art/msi-pro-b660m-a-ddr4/pro-b660m-a-ddr4.blend",
        "cpuSource": "docs/art/intel-i5-12400/intel-i5-12400.blend",
    },
}


def import_asset(path, label):
    existing = set(bpy.context.scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(PUBLIC / path))
    imported = set(bpy.context.scene.objects) - existing
    group = bpy.data.collections.new(label)
    bpy.context.scene.collection.children.link(group)
    root = bpy.data.objects.new(label + " origin", None)
    group.objects.link(root)
    for obj in sorted(imported, key=lambda item: item.name):
        for collection in list(obj.users_collection):
            collection.objects.unlink(obj)
        group.objects.link(obj)
        if obj.parent is None:
            obj.parent = root
    return root, [obj for obj in imported if obj.type == "MESH"]


def triangles(objects):
    vertices = []
    faces = []
    for obj in objects:
        offset = len(vertices)
        vertices.extend(obj.matrix_world @ vertex.co for vertex in obj.data.vertices)
        obj.data.calc_loop_triangles()
        faces.extend(tuple(offset + i for i in tri.vertices) for tri in obj.data.loop_triangles)
    return vertices, faces


def rounded(values):
    return [0 if abs(value) < 1e-8 else round(float(value), 9) for value in values]


def setup_studio(anchor):
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    target = anchor + Vector((0.004, 0, 0.006))
    cam_data = bpy.data.cameras.new("Alignment camera")
    camera = bpy.data.objects.new("Alignment camera", cam_data)
    scene.collection.objects.link(camera)
    camera.location = target + Vector((0.080, -0.124, 0.104))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    cam_data.type = "ORTHO"
    cam_data.ortho_scale = 0.123
    cam_data.clip_start = 0.001
    scene.camera = camera
    for name, offset, power, size in [
        ("Key", (-0.06, -0.12, 0.18), 4.0, 0.15),
        ("Fill", (0.10, -0.03, 0.13), 1.4, 0.12),
        ("Rim", (0.03, 0.10, 0.16), 3.0, 0.12),
    ]:
        light = bpy.data.lights.new(name, "AREA")
        light.energy = power
        light.size = size
        obj = bpy.data.objects.new(name, light)
        scene.collection.objects.link(obj)
        obj.location = target + Vector(offset)
        obj.rotation_euler = (target - obj.location).to_track_quat("-Z", "Y").to_euler()
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 12
    scene.cycles.use_denoising = True
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x = 1000
    scene.render.resolution_y = 850
    scene.render.resolution_percentage = 100


def build_pair(name, pair):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.preferences.filepaths.save_version = 0
    _, board_meshes = import_asset(pair["boardPath"], "Motherboard")
    cpu, cpu_meshes = import_asset(pair["cpuPath"], "CPU")
    bpy.context.view_layer.update()
    board_vertices, board_faces = triangles(board_meshes)
    board_tree = BVHTree.FromPolygons(board_vertices, board_faces, all_triangles=True)
    cpu_vertices, cpu_faces = triangles(cpu_meshes)
    rotation = Quaternion(pair["rotationAxis"], pair["rotationRadians"])
    basis = GLTF_TO_BLEND @ rotation.to_matrix().to_4x4() @ GLTF_TO_BLEND.inverted()
    basis @= Matrix.Scale(pair["cpuScale"], 4)
    cpu_vertices = [basis @ vertex for vertex in cpu_vertices]
    bottom = min(vertex.z for vertex in cpu_vertices)
    seat = Vector(pair["nominalSeatPosition"])
    hover = Vector(pair["hoverPosition"])

    def overlaps(position):
        translation = GLTF_TO_BLEND @ position
        cpu_tree = BVHTree.FromPolygons(
            [vertex + translation for vertex in cpu_vertices], cpu_faces, all_triangles=True
        )
        return len(board_tree.overlap(cpu_tree))

    def sweep(end):
        return [overlaps(hover.lerp(end, index / 40)) for index in range(41)]

    nominal_hits = sweep(seat)
    if any(nominal_hits):
        endpoint = Vector(pair["clearanceStop"])
        mode = "hover-only"
        display_hits = sweep(endpoint)
        if any(display_hits):
            raise RuntimeError(f"{name}: fallback alignment still overlaps")
    else:
        endpoint = seat
        mode = "illustrative-seat"
        display_hits = nominal_hits

    scene = bpy.context.scene
    cpu.rotation_mode = "QUATERNION"
    for frame, position in ((1, hover), (60, endpoint)):
        cpu.matrix_world = Matrix.Translation(GLTF_TO_BLEND @ position) @ basis
        for prop in ("location", "rotation_quaternion", "scale"):
            cpu.keyframe_insert(data_path=prop, frame=frame)
    scene.frame_end = 60
    scene.frame_set(1)
    setup_studio(GLTF_TO_BLEND @ Vector(pair["socketContactCenter"]))
    scene.render.filepath = str(OUTPUT / f"{name}-alignment.png")
    bpy.ops.wm.save_as_mainfile(filepath=str(OUTPUT / f"{name}-alignment.blend"))

    data = {key: value for key, value in pair.items() if not key.startswith(("rotation", "raw", "clearance"))}
    data.update({
        "units": "metres",
        "space": "raw-board-gltf-local",
        "boardOrigin": [0, 0, 0],
        "cpuQuaternionXYZW": rounded((rotation.x, rotation.y, rotation.z, rotation.w)),
        "cpuLidNormalInBoard": rounded(rotation @ Vector(pair["rawLidNormal"])),
        "cpuMarkingTopInBoard": rounded(rotation @ Vector(pair["rawMarkingTop"])),
        "demoStopPosition": rounded(endpoint),
        "mode": mode,
        "demoStopCpuBottomY": round(float(endpoint.y) + bottom, 9),
        "measuredCpuBottomOffsetY": round(bottom, 9),
        "nominalSweepSamplesWithOverlap": sum(count > 0 for count in nominal_hits),
        "nominalSeatTrianglePairs": nominal_hits[-1],
        "demoSweepSamplesWithOverlap": sum(count > 0 for count in display_hits),
        "sweepSamples": len(nominal_hits),
        "assetSha256": {
            pair[key]: hashlib.sha256((PUBLIC / pair[key]).read_bytes()).hexdigest()
            for key in ("boardPath", "cpuPath")
        },
    })
    print(json.dumps(data, ensure_ascii=True), flush=True)
    (OUTPUT / f"{name}-transform.json").write_text(
        json.dumps(data, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("platform", choices=PAIRS)
    args = parser.parse_args(sys.argv[sys.argv.index("--") + 1:])
    build_pair(args.platform, PAIRS[args.platform])
