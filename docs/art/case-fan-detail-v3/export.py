from math import pi
from pathlib import Path
import bpy
from mathutils import Matrix

out = Path(__file__).resolve().parent
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
basis = Matrix.Rotation(pi / 2, 4, 'X') @ Matrix.Scale(6.35, 4)
batches = {}
for obj in bpy.data.collections['Case fan detail candidate'].objects:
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

collection = bpy.data.collections.new('Case fan detail runtime export')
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
bpy.ops.export_scene.gltf(filepath=str(out / 'case-fan-detail-v3.glb'),
                          export_format='GLB', use_selection=True, export_yup=True)
