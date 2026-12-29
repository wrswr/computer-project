"""Export only visible board geometry. Keep one mesh per editable collection."""
from pathlib import Path
import bpy
folder=Path(__file__).resolve().parent
assert Path(bpy.data.filepath).resolve()==folder/'gallery.blend'
root=bpy.data.collections['B650M-A editable parts']
deps=bpy.context.evaluated_depsgraph_get()
copies=[]
for col in root.children:
 parts=[]
 for obj in col.objects:
  if obj.type!='MESH':continue
  mesh=bpy.data.meshes.new_from_object(obj.evaluated_get(deps),depsgraph=deps)
  mesh.transform(obj.matrix_world)
  parts.append(bpy.data.objects.new('Part',mesh))
 if not parts:continue
 bpy.ops.object.select_all(action='DESELECT')
 for part in parts:
  bpy.context.scene.collection.objects.link(part)
  part.select_set(True)
 bpy.context.view_layer.objects.active=parts[0]
 if len(parts)>1:bpy.ops.object.join()
 parts[0].name='Gallery_'+col.name[:2]
 copies.append(parts[0])
bpy.ops.object.select_all(action='DESELECT')
for ob in copies:ob.select_set(True)
dest=folder.parents[2]/'public/models/msi-pro-b650m-a-wifi-preview/gallery-front.glb'
bpy.ops.export_scene.gltf(filepath=str(dest),export_format='GLB',use_selection=True,export_yup=True,export_animations=False)
print(dest)
