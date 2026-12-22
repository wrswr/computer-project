from pathlib import Path
import bpy
from mathutils import Matrix

out = Path(__file__).resolve().parent
bpy.context.view_layer.update()
depsgraph = bpy.context.evaluated_depsgraph_get()
basis = Matrix.Rotation(1.5707963267948966, 4, 'X') @ Matrix.Scale(6.35, 4)
batches = {}
for obj in bpy.data.collections['Cooler candidate'].objects:
    evaluated = obj.evaluated_get(depsgraph)
    mesh = evaluated.to_mesh()
    if mesh is None:
        continue
    transform = basis @ evaluated.matrix_world
    remaps = {}
    for polygon in mesh.polygons:
        material_name = mesh.materials[polygon.material_index].name
        vertices, faces, smooth = batches.setdefault(material_name, ([], [], []))
        remap = remaps.setdefault(material_name, {})
        face = []
        for index in polygon.vertices:
            if index not in remap:
                remap[index] = len(vertices)
                vertices.append(tuple(transform @ mesh.vertices[index].co))
            face.append(remap[index])
        faces.append(face)
        smooth.append(polygon.use_smooth)
    evaluated.to_mesh_clear()

collection = bpy.data.collections.new('Cooler NF-F12 structural study export')
bpy.context.scene.collection.children.link(collection)
bpy.ops.object.select_all(action='DESELECT')
export_objects = []
for material_name, (vertices, faces, smooth) in batches.items():
    mesh = bpy.data.meshes.new(material_name)
    mesh.from_pydata(vertices, [], faces)
    mesh.materials.append(bpy.data.materials[material_name])
    mesh.update()
    for polygon, use_smooth in zip(mesh.polygons, smooth):
        polygon.use_smooth = use_smooth
    obj = bpy.data.objects.new(material_name, mesh)
    collection.objects.link(obj)
    obj.select_set(True)
    export_objects.append(obj)
bpy.context.view_layer.objects.active = export_objects[0]
bpy.ops.export_scene.gltf(filepath=str(out / 'cooler-nff12-structural-v2.glb'),
                          export_format='GLB', use_selection=True, export_yup=True)
