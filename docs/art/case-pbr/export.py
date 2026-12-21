from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
script=(out.parent/'case-detail-optimized'/'export_case.py').read_text(encoding='utf-8-sig').split('bpy.ops.export_scene.gltf(')[0]
script=script.replace('out=Path(__file__).resolve().parent','out=out')
exec(compile(script,'case_batch','exec'))
for ob in objects:
    data=ob.data
    uv=data.uv_layers.new(name='Surface finish')
    for p in data.polygons:
        axis=max(range(3),key=lambda i:abs(p.normal[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(co[u]*12/6.35,co[v]*12/6.35)
bpy.ops.export_scene.gltf(filepath=str(out/'case-pbr.glb'),export_format='GLB',use_selection=True,export_yup=True)
