"""Export the selected side-panel candidate while preserving its V2 axis and scale."""
from pathlib import Path
import bpy
from mathutils import Matrix
from math import pi

out = Path(__file__).resolve().parent
runtime = out.parents[2] / 'public' / 'models' / 'real-pc-side-panel-metal-glass-v3'
runtime.mkdir(parents=True, exist_ok=True)
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
basis = Matrix.Rotation(pi / 2, 4, 'X') @ Matrix.Scale(6.35, 4)
batches = {}
for obj in bpy.data.collections['sidePanel candidate'].objects:
    evaluated = obj.evaluated_get(deps)
    data = evaluated.to_mesh()
    if data is None:
        continue
    transform = basis @ evaluated.matrix_world
    remaps = {}
    for polygon in data.polygons:
        material = data.materials[polygon.material_index].name
        vertices, faces = batches.setdefault(material, ([], []))
        remap = remaps.setdefault(material, {})
        face = []
        for index in polygon.vertices:
            if index not in remap:
                remap[index] = len(vertices)
                vertices.append(tuple(transform @ data.vertices[index].co))
            face.append(remap[index])
        faces.append(face)
    evaluated.to_mesh_clear()

collection = bpy.data.collections.new('Side panel metal glass V3 export')
bpy.context.scene.collection.children.link(collection)
bpy.ops.object.select_all(action='DESELECT')
objects = []
for name, (vertices, faces) in batches.items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(bpy.data.materials[name])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    collection.objects.link(obj)
    obj.select_set(True)
    objects.append(obj)
bpy.context.view_layer.objects.active = objects[0]
for path in (out / 'sidePanel-metal-glass-v3.glb', runtime / 'sidePanel.glb'):
    bpy.ops.export_scene.gltf(filepath=str(path), export_format='GLB', use_selection=True, export_yup=True)
