"""Export the B660M observation groups and render a matched socket/DIMM pair."""

from pathlib import Path
from math import radians

import bmesh
import bpy
from mathutils import Vector

ART = Path(__file__).resolve().parent
PUBLIC = ART.parents[2] / "public" / "models" / "msi-pro-b660m-a-ddr4-preview"
B660 = ART / "pro-b660m-a-ddr4.blend"
B650 = ART.parent / "msi-pro-b650m-a-wifi" / "pro-b650m-a-wifi.blend"


def region(collection, name):
    if collection == "01":
        return "pcb"
    if collection == "02":
        return "cpu-socket-lga1700"
    if collection == "03":
        if name.startswith(("B660 chipset", "Legend PRO SERIES")):
            return "chipset"
        if name.startswith(("Left VRM", "VRM left")):
            return "vrm-left"
        if name.startswith(("Upper VRM", "VRM upper")):
            return "vrm-upper"
        return "vrm-components"
    if collection == "04":
        return f"dimm-{name.split()[1]}" if name.startswith("DIMM ") else None
    if collection == "05":
        return f"pcie-{name.split()[0][4:].lower()}"
    if collection == "06":
        return "m2-1" if name.startswith("M2_1") or "shield" in name else "m2-2"
    if collection == "07":
        return "rear-io"
    if collection == "08":
        if name.startswith("ATX_PWR"):
            return "power-atx"
        if name.startswith("CPU_PWR"):
            return "power-cpu"
        if "FAN" in name:
            return "fan-headers"
        if name.startswith("SATA"):
            return "sata"
        if name.startswith(("JUSB", "Type-C")):
            return "usb-headers"
        return "front-headers"
    if collection == "09":
        return "rtc-battery" if name.startswith(("CR2032", "Legend +")) else "board-details"
    raise ValueError(f"Unmapped source collection {collection} for {name}")


def export_groups():
    bpy.ops.wm.open_mainfile(filepath=str(B660))
    depsgraph = bpy.context.evaluated_depsgraph_get()
    root = bpy.data.collections["B660M-A editable parts"]
    groups = {}
    for collection in root.children:
        for source in collection.objects:
            if source.type != "MESH":
                continue
            group = region(collection.name[:2], source.name)
            if group is None:
                # The source DIMM legends use illustrative names. IDs represent positions.
                continue
            geometry = bpy.data.meshes.new_from_object(
                source.evaluated_get(depsgraph), depsgraph=depsgraph
            )
            geometry.transform(source.matrix_world)
            duplicate = bpy.data.objects.new(source.name + " observation", geometry)
            bpy.context.scene.collection.objects.link(duplicate)
            groups.setdefault(group, []).append(duplicate)

    export_objects = []
    for name, objects in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for obj in objects:
            obj.select_set(True)
        bpy.context.view_layer.objects.active = objects[0]
        if len(objects) > 1:
            bpy.ops.object.join()
        obj = bpy.context.view_layer.objects.active
        obj.name = f"msi-b660m-{name}"
        mesh = bmesh.new()
        mesh.from_mesh(obj.data)
        bmesh.ops.dissolve_limit(
            mesh, angle_limit=radians(0.1), verts=list(mesh.verts), edges=list(mesh.edges),
            delimit={"MATERIAL"},
        )
        mesh.to_mesh(obj.data)
        mesh.free()
        obj.data.calc_loop_triangles()
        if len(obj.data.loop_triangles) > 12_000:
            reduction = obj.modifiers.new("Dense detail simplification", "DECIMATE")
            reduction.ratio = 0.6
            bpy.ops.object.modifier_apply(modifier=reduction.name)
        export_objects.append(obj)

    bpy.ops.object.select_all(action="DESELECT")
    triangles = 0
    for obj in export_objects:
        obj.select_set(True)
        obj.data.calc_loop_triangles()
        triangles += len(obj.data.loop_triangles)
    if triangles >= 100_000:
        raise RuntimeError(f"Observation mesh exceeds budget: {triangles:,} triangles")
    bpy.context.view_layer.objects.active = export_objects[0]
    PUBLIC.mkdir(parents=True, exist_ok=True)
    bpy.ops.export_scene.gltf(
        filepath=str(PUBLIC / "motherboard-semantic.glb"), export_format="GLB",
        use_selection=True, export_yup=True,
    )


def render_closeup(source, filename):
    bpy.ops.wm.open_mainfile(filepath=str(source))
    scene = bpy.context.scene
    scene.render.threads_mode = "FIXED"
    scene.render.threads = 2
    scene.render.resolution_x = 1120
    scene.render.resolution_y = 1080
    scene.render.resolution_percentage = 100
    scene.cycles.samples = 12
    for obj in scene.objects:
        if obj.name.startswith("Legend DIMM"):
            obj.hide_render = True
    target = Vector((0.034, 0.033, 0.004))
    camera = scene.camera
    camera.location = target + Vector((0.050, -0.090, 0.350))
    camera.rotation_euler = (target - camera.location).to_track_quat("-Z", "Y").to_euler()
    camera.data.ortho_scale = 0.168
    scene.render.filepath = str(ART / filename)
    bpy.ops.render.render(write_still=True)


export_groups()
render_closeup(B660, "b660m-lga1700-ddr4-closeup.png")
render_closeup(B650, "b650m-am5-ddr5-closeup.png")
