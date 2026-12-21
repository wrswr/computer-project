from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
script=(out.parent/'dimm-detail-refinement'/'export_dimm.py').read_text().split('bpy.ops.export_scene.gltf(')[0]
script=script.replace('out=Path(__file__).resolve().parent','out=out')
exec(compile(script,'dimm_batch','exec'))
for ob in objects:
    me=ob.data; uv=me.uv_layers.new(name='DIMM surface')
    for loop in me.loops:
        p=me.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.z/(6.35*.13335)+.5,-p.y/(6.35*.035))
bpy.ops.export_scene.gltf(filepath=str(out/'dimm-pbr.glb'),export_format='GLB',use_selection=True,export_yup=True)
