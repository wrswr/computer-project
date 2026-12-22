from pathlib import Path
from math import pi
import bpy
from mathutils import Matrix

out = Path(__file__).resolve().parent
candidate = bpy.data.collections['VENTUS black PCB candidate']
bpy.context.view_layer.update()
deps = bpy.context.evaluated_depsgraph_get()
basis = Matrix.Rotation(pi/2, 4, 'X') @ Matrix.Scale(6.35, 4)
batches = {}
for obj in candidate.objects:
    if obj.type not in {'MESH','CURVE','FONT'}:
        continue
    evaluated = obj.evaluated_get(deps)
    data = evaluated.to_mesh()
    if data is None:
        continue
    transform = basis @ evaluated.matrix_world
    remaps = {}
    materials = data.materials if len(data.materials) else obj.data.materials
    for polygon in data.polygons:
        if not materials:
            continue
        material = materials[min(polygon.material_index, len(materials)-1)]
        if material is None:
            continue
        verts, faces, smooth = batches.setdefault(material.name, ([], [], []))
        remap = remaps.setdefault(material.name, {})
        face = []
        for index in polygon.vertices:
            if index not in remap:
                remap[index] = len(verts)
                verts.append(tuple(transform @ data.vertices[index].co))
            face.append(remap[index])
        faces.append(face)
        smooth.append(polygon.use_smooth)
    evaluated.to_mesh_clear()

export = bpy.data.collections.new('RTX 4060 top-edge runtime export')
bpy.context.scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects = []
for name, (verts, faces, smooth) in batches.items():
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.materials.append(bpy.data.materials[name])
    for poly, use_smooth in zip(mesh.polygons, smooth):
        poly.use_smooth = use_smooth
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    export.objects.link(obj)
    obj.select_set(True)
    objects.append(obj)
bpy.context.view_layer.objects.active = objects[0]
bpy.ops.export_scene.gltf(filepath=str(out / 'ventus-top-edge-v2.glb'),
                          export_format='GLB', use_selection=True, export_yup=True)
