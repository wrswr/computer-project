from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
glass=next(ob for ob in bpy.data.collections['sidePanel candidate'].objects if ob.name.startswith('Tempered glass pane'))
glass_mat=glass.data.materials[0]
old_glass=bpy.data.materials.get('Smoked tempered glass')
if old_glass and old_glass != glass_mat: old_glass.name='Previous smoked glass'
glass_mat.name='Smoked tempered glass'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'side-panel-pbr.blend'))
exec(compile((out/'export.py').read_text(encoding='utf-8-sig'),'panel_export','exec'))
