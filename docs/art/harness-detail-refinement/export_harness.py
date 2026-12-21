from pathlib import Path
from math import pi
import bpy
from mathutils import Matrix

out = Path(__file__).resolve().parent
mesh = bpy.data.objects['Harness candidate mesh'].data.copy()
mesh.transform(Matrix.Rotation(pi / 2, 4, 'X') @ Matrix.Scale(6.35, 4), shape_keys=True)
obj = bpy.data.objects.new('Power cabling candidate', mesh)
bpy.context.scene.collection.objects.link(obj)
bpy.ops.object.select_all(action='DESELECT')
obj.select_set(True)
bpy.context.view_layer.objects.active = obj
bpy.ops.export_scene.gltf(filepath=str(out / 'harness-candidate.glb'), export_format='GLB',
    use_selection=True, export_yup=True, export_morph=True, export_morph_normal=True,
    export_animations=False)
