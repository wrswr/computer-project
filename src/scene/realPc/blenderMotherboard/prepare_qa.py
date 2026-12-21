"""Add deterministic box-projected UVs to the editable board; keep the original."""
import bpy
from pathlib import Path

root = Path(__file__).resolve().parents[4]
count = 0
for obj in bpy.data.objects:
    if obj.type != 'MESH' or obj.data.uv_layers:
        continue
    mesh = obj.data
    uv = mesh.uv_layers.new(name='Box projection')
    for poly in mesh.polygons:
        axis = max(range(3), key=lambda i: abs(poly.normal[i]))
        u, v = ((1, 2), (0, 2), (0, 1))[axis]
        for loop_index in poly.loop_indices:
            co = mesh.vertices[mesh.loops[loop_index].vertex_index].co
            uv.data[loop_index].uv = (co[u] * 50, co[v] * 50)
    count += 1
bpy.ops.wm.save_as_mainfile(filepath=str(root / 'public/models/real-pc/blender-motherboard/pc-world-am5-atx-qa.blend'))
print('UV layers created:', count)
