"""Small low-memory static correction/export pass for the existing blend."""
import bpy, bmesh
from pathlib import Path
ROOT=Path('E:/computerstudy/docs/art/hyperx-fury-ddr4-photo-study')
blend=ROOT/'hyperx-fury-ddr4-photo-study.blend'
bpy.ops.wm.open_mainfile(filepath=str(blend))
assembly=bpy.data.collections['HyperX Fury DDR4 HX432C16FB4AK2/32 | photo study']
for name in ('DDR4 UDIMM PCB | notched edge','288-pin DDR4 UDIMM PCB | notched edge'):
    board=bpy.data.objects.get(name)
    if board:
        bm=bmesh.new();bm.from_mesh(board.data)
        bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
        bm.to_mesh(board.data);bm.free();board.data.update()
        if not board.data.uv_layers:
            uv=board.data.uv_layers.new(name='PCB UV')
            for loop in board.data.loops:
                co=board.data.vertices[loop.vertex_index].co
                uv.data[loop.index].uv=((co.x+.066675)/.13335,co.z/.042)
for name in ('DDR4 gold contacts | front face','DDR4 gold contacts | back face'):
    obj=bpy.data.objects.get(name)
    if obj:
        if not obj.data.uv_layers:
            uv=obj.data.uv_layers.new(name='Contact UV')
            for loop in obj.data.loops:
                co=obj.data.vertices[loop.vertex_index].co
                uv.data[loop.index].uv=(co.x,co.z)
        obj.location.y += -0.000003 if 'front' in name else 0.000003
rail=bpy.data.objects.get('Exposed PCB edge side rail')
if rail:
    bpy.data.objects.remove(rail,do_unlink=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(blend))
for obj in bpy.context.selected_objects: obj.select_set(False)
for obj in assembly.objects: obj.select_set(True)
bpy.ops.export_scene.gltf(filepath=str(ROOT/'hyperx-fury-ddr4-photo-study.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_extras=True)
