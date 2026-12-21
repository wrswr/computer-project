"""Build standalone meter-scale GLBs from the authored low-detail collections."""
from collections import defaultdict
import json
from pathlib import Path
import sys

import bpy
from mathutils import Matrix, Vector


OUT = Path(__file__).resolve().parent
SOURCE = Path(sys.argv[-1]).resolve() if "--" in sys.argv else OUT/"cooling-power.blend"
CANDIDATE = SOURCE.parent/"realtime-candidate"
POS_SCALE = Matrix.Scale(.01, 4)


def fan_ancestor(obj):
    while obj is not None:
        if obj.name.startswith(("Fan frame", "PSU intake fan")):
            return obj
        obj = obj.parent
    return None


def family(obj, name):
    frame = fan_ancestor(obj)
    if frame:
        return ("fan_rotor" if obj.parent.name.startswith("Rotor") else "fan_frame", frame)
    if name == "cooler":
        if "Aluminum" in obj.name or "aluminum fin" in obj.name:
            return "fin_stack", None
        if "heat pipe" in obj.name:
            return "heat_pipes", None
        return "mount", None
    if name == "psu":
        if "grille" in obj.name.lower():
            return "intake_grille", None
        if obj.name.startswith(("Connector", "Polarized", "Modular")):
            return "modular_panel", None
        if obj.name.startswith(("IEC", "AC inlet", "Power rocker", "Mains", "Pressed exhaust")):
            return "ac_panel", None
        return "shell", None
    if name == "dimm-slot":
        pivot = obj.parent
        if pivot.name.startswith("dimm_latch_left"):
            return "latch_left", pivot
        if pivot.name.startswith("dimm_latch_right"):
            return "latch_right", pivot
        if pivot.name.startswith("dimm_module"):
            return "reference_dimm", pivot
        if obj.name.startswith("Slot spring contact"):
            return "spring_contacts", None
        return "socket_housing", None
    if name in {"atx24","eps8"}:
        pivot = obj.parent
        for group_id in ("plug_main","plug_aux","latch_main","latch_aux"):
            if pivot.name.startswith(group_id):
                return group_id,pivot
        if obj.name.startswith("Board terminal"):
            return "board_contacts",None
        return "board_header",None
    if name in {"gpu-pcie-6plus2","gpu-12v-2x6"}:
        if obj.name.startswith("Harness"):
            return "harness_"+obj.parent.name.split("_")[1].split(".")[0],obj.parent
        for group_id in ("plug_main","plug_aux","latch_main"):
            if obj.parent.name.startswith(group_id):
                return group_id,obj.parent
        if obj.name.startswith("GPU terminal"):
            return "gpu_contacts",None
        return "gpu_header",None
    if "pin" in obj.name.lower() or "contact" in obj.name.lower():
        return "contacts", None
    return "front_io_housing", None


def portable_material(src):
    name = src.name+" | realtime"
    mat = bpy.data.materials.get(name)
    if mat:
        return mat
    mat = bpy.data.materials.new(name)
    mat.diffuse_color = src.diffuse_color
    mat.use_nodes = True
    shader = mat.node_tree.nodes["Principled BSDF"]
    reference = src.node_tree.nodes["Principled BSDF"]
    for key in ("Base Color","Metallic","Roughness"):
        shader.inputs[key].default_value = reference.inputs[key].default_value
    return mat


def prepare(name):
    scene = bpy.data.scenes[name]
    bpy.context.window.scene = scene
    source = scene.collection.children[name+" | LOD"]
    source.hide_viewport = False
    # Remove expensive edge modifiers from small repeated moldings in the export copy.
    for obj in source.objects:
        if obj.name.startswith(("Connector divider","Polarized socket wall","Pressed exhaust slot")):
            for modifier in obj.modifiers:
                modifier.show_viewport = False
        if obj.name.startswith("Wire intake grille"):
            for spline in list(obj.data.splines):
                points = [spline.points[i].co.copy() for i in range(0,len(spline.points),3)]
                original_end = spline.points[-1].co
                if (points[-1]-original_end).length > 1e-5:
                    points.append(original_end.copy())
                obj.data.splines.remove(spline)
                reduced = obj.data.splines.new("POLY")
                reduced.points.add(len(points)-1)
                for point,coord in zip(reduced.points,points):
                    point.co = coord
    bpy.context.view_layer.update()
    graph = bpy.context.evaluated_depsgraph_get()
    buckets = defaultdict(list)
    for obj in source.objects:
        if obj.type not in {"MESH","CURVE"}:
            continue
        evaluated = obj.evaluated_get(graph)
        data = bpy.data.meshes.new_from_object(evaluated, depsgraph=graph)
        materials = [portable_material(mat) for mat in data.materials]
        data.materials.clear()
        for mat in materials:
            data.materials.append(mat)
        label, pivot = family(obj,name)
        origin = pivot.matrix_world.copy() if pivot else Matrix.Identity(4)
        data.transform(POS_SCALE @ origin.inverted() @ evaluated.matrix_world)
        buckets[(label,pivot)].append(data)
    return buckets


def export(name):
    buckets = prepare(name)
    target = bpy.data.scenes.new("Export "+name)
    bpy.context.window.scene = target
    root = bpy.data.objects.new(name+"_asset",None)
    target.collection.objects.link(root)
    nodes = []
    bounds = []
    exported_parts = {}
    for (label,pivot), meshes in buckets.items():
        basis = pivot.matrix_world.copy() if pivot else Matrix.Identity(4)
        for obj in list(bpy.context.selected_objects):
            obj.select_set(False)
        pieces = []
        for data in meshes:
            obj = bpy.data.objects.new(label,data)
            target.collection.objects.link(obj)
            obj.select_set(True)
            pieces.append(obj)
        bpy.context.view_layer.objects.active = pieces[0]
        if len(pieces)>1:
            bpy.ops.object.join()
        part = bpy.context.object
        part.name = label
        part.data.name = label
        part.parent = root
        part.matrix_basis = POS_SCALE @ basis @ POS_SCALE.inverted()
        exported_parts[label] = part
        part.data.calc_loop_triangles()
        nodes.append({"id":label,"triangles":len(part.data.loop_triangles),
                      "material_slots":len(part.data.materials)})
        for corner in part.bound_box:
            v = part.matrix_basis @ Vector(corner)
            bounds.append((v.x,v.z,-v.y))
    if name in {"atx24","eps8","gpu-pcie-6plus2","gpu-12v-2x6"}:
        for side in ("main","aux"):
            plug = exported_parts.get("plug_"+side)
            for prefix in ("latch_","harness_"):
                child = exported_parts.get(prefix+side)
                if child is not None and plug is not None:
                    transform = plug.matrix_basis.inverted() @ child.matrix_basis
                    child.parent = plug
                    child.matrix_basis = transform
    file = CANDIDATE/(name+".glb")
    bpy.ops.export_scene.gltf(filepath=str(file),export_format="GLB",export_yup=True,
                              export_animations=False,export_cameras=False,export_lights=False,
                              use_active_scene=True)
    result = {"file":file.name,"bytes":file.stat().st_size,"nodes":nodes,
              "bounds_m_y_up":{"min":[round(min(p[i] for p in bounds),5) for i in range(3)],
                               "max":[round(max(p[i] for p in bounds),5) for i in range(3)]},
              "triangles":sum(node["triangles"] for node in nodes)}
    for obj in list(target.objects):
        bpy.data.objects.remove(obj,do_unlink=True)
    bpy.data.scenes.remove(target)
    return result


CANDIDATE.mkdir(exist_ok=True)
bpy.ops.wm.open_mainfile(filepath=str(SOURCE))
names = [scene.name for scene in bpy.data.scenes if scene.collection.children.get(scene.name+" | LOD")]
manifest = {"units":"meters","up":"+Y","source":SOURCE.name,
            "material":"glTF metallic-roughness, constant factors",
            "assets":{}}
for name in names:
    manifest["assets"][name] = export(name)
(CANDIDATE/"manifest.json").write_text(json.dumps(manifest,indent=2)+"\n",encoding="utf8")
