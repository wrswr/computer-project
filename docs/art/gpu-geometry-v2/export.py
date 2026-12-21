from pathlib import Path
import bpy
from math import pi
from mathutils import Matrix
out=Path(__file__).resolve().parent
script=(out.parent/'gpu-detail-refinement'/'export_gpu.py').read_text().split("bpy.ops.export_scene.gltf(")[0]
script=script.replace("OUT=Path(__file__).resolve().parent","OUT=out")
exec(compile(script,'gpu_batch','exec'))
for obj in objects:
    data=obj.data
    uv=data.uv_layers.new(name='Surface UV')
    for p in data.polygons:
        axis=max(range(3),key=lambda i:abs(p.normal[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=data.vertices[data.loops[li].vertex_index].co
            # Export transform includes 6.35 scale.
            uv.data[li].uv=(co[u]*20/6.35,co[v]*20/6.35)
bpy.ops.export_scene.gltf(filepath=str(out/'gpu-geometry.glb'),export_format='GLB',
    use_selection=True,export_yup=True)
