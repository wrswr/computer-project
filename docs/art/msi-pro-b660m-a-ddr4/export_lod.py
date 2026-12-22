"""Export independent static preview LOD from the editable source blend."""
import bpy
import bmesh
from pathlib import Path
from math import radians

out = Path("E:/computerstudy/public/models/msi-pro-b660m-a-ddr4-preview")
out.mkdir(parents=True, exist_ok=True)
root = bpy.data.collections["B660M-A editable parts"]
deps = bpy.context.evaluated_depsgraph_get()
groups = {}
for col in root.children:
    for obj in col.objects:
        if obj.type != 'MESH':
            continue
        ev = obj.evaluated_get(deps)
        mesh = bpy.data.meshes.new_from_object(ev, depsgraph=deps)
        mesh.transform(obj.matrix_world)
        # Source parts use one material per mesh.
        mat = mesh.materials[0] if mesh.materials else None
        key = (col.name, mat.name if mat else "")
        copy = bpy.data.objects.new(obj.name + " LOD", mesh)
        bpy.context.scene.collection.objects.link(copy)
        groups.setdefault(key, []).append(copy)

# Only the new, world-space copies enter the export.
bpy.ops.object.select_all(action='DESELECT')
merged = []
for (col, mat), objects in groups.items():
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = col + " | " + mat
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bmesh.ops.dissolve_limit(bm, angle_limit=radians(0.1),
                            verts=list(bm.verts), edges=list(bm.edges))
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.calc_loop_triangles()
    tris = len(obj.data.loop_triangles)
    # Contact fields dominate the budget; preserve the overall field footprint.
    if tris > 12000:
        mod = obj.modifiers.new("Contact field LOD", 'DECIMATE')
        mod.ratio = 0.60
        bpy.ops.object.modifier_apply(modifier=mod.name)
    merged.append(obj)
    bpy.ops.object.select_all(action='DESELECT')
by_material = {}
for obj in merged:
    key = obj.data.materials[0].name if obj.data.materials else "Unassigned"
    by_material.setdefault(key, []).append(obj)
batched = []
for mat, objects in by_material.items():
    bpy.ops.object.select_all(action='DESELECT')
    for obj in objects:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = objects[0]
    if len(objects) > 1:
        bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active
    obj.name = "Board batch | " + mat
    batched.append(obj)
bpy.ops.object.select_all(action='DESELECT')
for obj in batched:
    obj.select_set(True)
bpy.context.view_layer.objects.active = batched[0]
bpy.ops.export_scene.gltf(filepath=str(out / "motherboard.glb"),
                         export_format='GLB', use_selection=True, export_yup=True)
