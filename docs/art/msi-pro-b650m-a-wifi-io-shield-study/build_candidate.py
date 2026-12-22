"""Build an independent, model-aligned rear I/O shield study from the editable board scene."""
import bpy
import bmesh
import json
import shutil
from pathlib import Path
from mathutils import Vector

ROOT = Path("E:/computerstudy")
ART = ROOT / "docs/art/msi-pro-b650m-a-wifi-io-shield-study"
BASE = ROOT / "docs/art/msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend"
ART.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(BASE))

scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 12
scene.cycles.use_denoising = True
scene.render.resolution_x = 1000
scene.render.resolution_y = 850
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'AgX'
scene.view_settings.exposure = -1.2

# The supplied editable scene stores the board in metres while the source script
# expresses dimensions in millimetres. Shield geometry below is authored in mm.
def mm(v): return v * 0.001

mat = bpy.data.materials.new("Satin zinc-plated steel | study")
mat.diffuse_color = (0.42, 0.44, 0.46, 1)
mat.use_nodes = True
bsdf = mat.node_tree.nodes.get('Principled BSDF')
bsdf.inputs['Base Color'].default_value = (0.42, 0.44, 0.46, 1)
bsdf.inputs['Metallic'].default_value = 0.78
bsdf.inputs['Roughness'].default_value = 0.34

col = bpy.data.collections.new("Independent rear I-O shield study")
scene.collection.children.link(col)

def box_obj(name, center_mm, size_mm, bevel_mm=0.0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=tuple(mm(x) for x in center_mm))
    ob = bpy.context.object
    ob.name = name
    ob.dimensions = tuple(mm(x) for x in size_mm)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    for c in list(ob.users_collection): c.objects.unlink(ob)
    col.objects.link(ob)
    ob.data.materials.clear(); ob.data.materials.append(mat)
    if bevel_mm:
        mod = ob.modifiers.new("Small stamped edge radius", 'BEVEL')
        mod.width = mm(bevel_mm); mod.segments = 2
        mod.affect = 'EDGES'
        mod.profile = 0.5
        mod2 = ob.modifiers.new("Weighted face normals", 'WEIGHTED_NORMAL')
        mod2.keep_sharp = True
    return ob

# Model-relative dimensions derived from current port extents. This is an
# alignment prop for the teaching model, not a claim of real chassis fit.
plate = box_obj("B650M-A aligned shield blank", (-124.65, 14.5, 15.5), (0.65, 205.0, 35.0))

# Cutout helpers. The plate lies in the Y/Z plane with its normal along X.
cutters = []
def rect_cut(name, y, z, w, h, radius=0.0):
    cutters.append(box_obj("CUT | " + name, (-124.65, y, z), (3.0, w, h), radius))
def round_cut(name, y, z, r):
    bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=mm(r), depth=mm(3.0),
                                        location=(mm(-124.65), mm(y), mm(z)))
    ob = bpy.context.object; ob.name = "CUT | " + name
    # Cylinder axis is Z. Rotate to X so its circular face cuts through shield.
    ob.rotation_euler[1] = 1.57079632679
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)
    for c in list(ob.users_collection): c.objects.unlink(ob)
    col.objects.link(ob); cutters.append(ob)

rect_cut("Flash BIOS control", 110, 3.7, 5.3, 5.0, .6)
rect_cut("DisplayPort", 96, 4.6, 17.5, 8.5, .7)
rect_cut("HDMI", 79, 4.6, 16.5, 8.5, .7)
for z in (5, 11.6): rect_cut("USB-A upper pair", 62, z, 14.0, 7.5, .5)
for z in (5, 11.6, 18.2, 24.8): rect_cut("USB-A stack", 45, z, 14.0, 7.5, .5)
rect_cut("2.5G LAN", 11, 12, 18.0, 17.0, .8)
for z in (4.8, 11.4): rect_cut("USB-A chipset pair", -6, z, 14.0, 7.5, .5)
for y in (-23, -33): round_cut("Wi-Fi antenna barrel", y, 4.5, 3.45)
for y in (-52, -66, -80): round_cut("Audio jack", y, 6.5, 4.8)

# Sequential applied boolean cuts keep the runtime asset self-contained.
for cutter in cutters:
    bpy.context.view_layer.objects.active = plate
    plate.select_set(True); cutter.select_set(False)
    mod = plate.modifiers.new("Pierced port window", 'BOOLEAN')
    mod.operation = 'DIFFERENCE'; mod.solver = 'EXACT'; mod.object = cutter
    bpy.ops.object.modifier_apply(modifier=mod.name)
    bpy.data.objects.remove(cutter, do_unlink=True)

# Folded perimeter returns and shallow lanced spring contacts. These are
# illustrative tabs, kept clear of the modelled port openings.
tabs = [
    ("Upper return flange", (-124.0, 14.5, 33.05), (1.2, 205.0, .65)),
    ("Lower return flange", (-124.0, 14.5, -2.05), (1.2, 205.0, .65)),
    ("Short end flange A", (-124.0, 117.0, 15.5), (1.2, .65, 35.0)),
    ("Short end flange B", (-124.0, -88.0, 15.5), (1.2, .65, 35.0)),
]
for name, pos, size in tabs: box_obj(name, pos, size, .18)

# Lanced contacts are separate simple bent strips, intentionally schematic.
for idx, (y, z) in enumerate(((87, 29.8), (54, 29.8), (25, 29.8), (-16, 29.8), (-42, 29.8), (-72, 29.8))):
    t = box_obj(f"Stamped spring finger {idx+1:02d}", (-123.95, y, z), (1.0, 5.5, .45), .12)
    t.rotation_euler[0] = 0.13
    bpy.context.view_layer.objects.active = t
    bpy.ops.object.transform_apply(location=False, rotation=True, scale=False)

# Parent the shield pieces as a single selectable assembly. Keep component names.
root = bpy.data.objects.new("msi-b650m-io-shield-study", None)
col.objects.link(root)
for ob in list(col.objects):
    if ob is root: continue
    ob.parent = root

# Restore a deterministic inspection view matching the source io.png camera.
cam = scene.camera
cam.location = (-.40, .10, .16)
cam.data.type = 'ORTHO'; cam.data.ortho_scale = .34
cam.rotation_euler = (Vector((0, 0, 0)) - cam.location).to_track_quat('-Z', 'Y').to_euler()
scene.render.filepath = str(ART / "io-after.png")
bpy.ops.render.render(write_still=True)

# Save an editable full-scene copy and a selected-only shield GLB.
bpy.ops.wm.save_as_mainfile(filepath=str(ART / "b650m-io-shield-study.blend"))
bpy.ops.object.select_all(action='DESELECT')
export_objects = [root] + [ob for ob in col.objects if ob is not root]
for ob in export_objects: ob.select_set(True)
bpy.context.view_layer.objects.active = root
bpy.ops.export_scene.gltf(filepath=str(ART / "b650m-io-shield-study.glb"),
                          export_format='GLB', use_selection=True, export_apply=True,
                          export_yup=True)

# Numeric geometry summary after transforms and before export.
tris = 0
verts = 0
for ob in export_objects:
    if ob.type != 'MESH': continue
    ev = ob.evaluated_get(bpy.context.evaluated_depsgraph_get())
    me = bpy.data.meshes.new_from_object(ev, depsgraph=bpy.context.evaluated_depsgraph_get())
    me.calc_loop_triangles(); tris += len(me.loop_triangles); verts += len(me.vertices)
    bpy.data.meshes.remove(me)
print(json.dumps({"asset":"b650m-io-shield-study","objects":len(export_objects),
                  "meshObjects":sum(1 for o in export_objects if o.type=='MESH'),
                  "vertices":verts,"triangles":tris}, indent=2))
