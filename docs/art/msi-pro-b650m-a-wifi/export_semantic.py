"""Build a named, pickable static observation GLB without changing the source."""
import bpy
import bmesh
from math import radians
from pathlib import Path

out = Path("E:/computerstudy/public/models/msi-pro-b650m-a-wifi-preview")
deps = bpy.context.evaluated_depsgraph_get()
root = bpy.data.collections["B650M-A editable parts"]

def semantic(col, name):
    n = name.lower()
    if col.startswith("01"): return "pcb"
    if col.startswith("02"): return "cpu-socket-am5"
    if col.startswith("03"):
        if "chipset" in n or "pro series" in n: return "chipset"
        if "upper" in n: return "vrm-upper"
        if "left" in n: return "vrm-left"
        return "vrm-components"
    if col.startswith("04"):
        for i in range(1, 5):
            if n.startswith("dimm " + str(i)): return "dimm-" + str(i)
        return "dimm-details"
    if col.startswith("05"):
        for i in range(1, 4):
            if n.startswith("pci_e" + str(i)): return "pcie-e" + str(i)
        return "pcie-details"
    if col.startswith("06"):
        if "shield" in n or "thermal pad" in n or "m2_1" in n: return "m2-1"
        return "m2-2"
    if col.startswith("07"): return "rear-io"
    if col.startswith("08"):
        if "pwr" in n: return "power-cpu" if "cpu" in n else "power-atx"
        if "fan" in n: return "fan-headers"
        if "sata" in n: return "sata"
        if "usb" in n: return "usb-headers"
        return "front-headers"
    if "battery" in n or "cr2032" in n: return "rtc-battery"
    return "board-details"

groups = {}
for col in root.children:
    for obj in col.objects:
        if obj.type != 'MESH': continue
        ev = obj.evaluated_get(deps)
        mesh = bpy.data.meshes.new_from_object(ev, depsgraph=deps)
        mesh.transform(obj.matrix_world)
        copy = bpy.data.objects.new(obj.name + " copy", mesh)
        bpy.context.scene.collection.objects.link(copy)
        groups.setdefault(semantic(col.name, obj.name), []).append(copy)

merged = []
for name, objects in groups.items():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects: obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1: bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "msi-b650m-" + name
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.dissolve_limit(bm, angle_limit=radians(.1), verts=list(bm.verts), edges=list(bm.edges))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.calc_loop_triangles()
    if len(obj.data.loop_triangles) > 12000:
        mod = obj.modifiers.new("Observation LOD", 'DECIMATE')
        mod.ratio = .60
        bpy.ops.object.modifier_apply(modifier=mod.name)
    merged.append(obj)
bpy.ops.object.select_all(action='DESELECT')
for obj in merged: obj.select_set(True)
bpy.context.view_layer.objects.active = merged[0]
bpy.ops.export_scene.gltf(filepath=str(out / "motherboard-semantic.glb"),
                         export_format='GLB', use_selection=True, export_yup=True)
