"""Export the visible board as material-batched, Y-up glTF geometry."""
import json
from pathlib import Path
import bpy
from math import pi
from mathutils import Matrix

root = Path(__file__).resolve().parents[4]
out = root / 'public/models/real-pc/blender-motherboard/pc-world-am5-atx-v3.glb'
deps = bpy.context.evaluated_depsgraph_get()
rotation = Matrix.Rotation(pi / 2, 4, 'X')
batches = {}
for col in list(bpy.data.collections):
    if col.name[:2] not in {f'{i:02}' for i in range(1, 11)}:
        continue
    for obj in col.objects:
        if obj.type not in {'MESH', 'CURVE', 'FONT'}:
            continue
        evaluated = obj.evaluated_get(deps)
        mesh = evaluated.to_mesh()
        if not mesh:
            continue
        transform = rotation @ evaluated.matrix_world
        by_material = {}
        # Microscopic contacts are printed as surface detail in the game LOD.
        # Keep the full solids in the editable .blend.
        flat = obj.name.startswith(('LGA contact array', 'DIMM spring contacts',
                                    'PCIe contact springs', 'M.2 socket solder tails', 'Rear solder lands',
                                    'SMT tinned end caps', 'SMT resistor and capacitor bodies'))
        direction = -1 if obj.name.startswith('Rear solder lands') else 1
        for poly in mesh.polygons:
            if flat and poly.normal.z * direction < .9:
                continue
            if len(mesh.materials) and mesh.materials[poly.material_index]:
                name = mesh.materials[poly.material_index].name
                batches.setdefault(name, ([], [], []))
                by_material.setdefault(name, []).append(poly)
        for name, polys in by_material.items():
            verts, faces, smooth = batches[name]
            remap = {}
            for poly in polys:
                face = []
                for index in poly.vertices:
                    if index not in remap:
                        remap[index] = len(verts)
                        verts.append(tuple(transform @ mesh.vertices[index].co))
                    face.append(remap[index])
                faces.append(face)
                smooth.append(poly.use_smooth)
        evaluated.to_mesh_clear()

collection = bpy.data.collections.new('GLB export only')
bpy.context.scene.collection.children.link(collection)
bpy.ops.object.select_all(action='DESELECT')
objects = []
for name, (verts, faces, smooth) in batches.items():
    if not faces:
        continue
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(bpy.data.materials[name])
    for poly, flag in zip(mesh.polygons, smooth):
        poly.use_smooth = flag
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.select_set(True)
    objects.append(obj)
if not objects:
    raise RuntimeError('No board geometry exported')
bpy.context.view_layer.objects.active = objects[0]
out.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(filepath=str(out), export_format='GLB', use_selection=True,
                          export_yup=True, export_materials='EXPORT')
print(json.dumps({'asset': str(out), 'material_batches': len(objects), 'bytes': out.stat().st_size}))
