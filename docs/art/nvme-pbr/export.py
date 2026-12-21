from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
script=(out.parent/'nvme-detail-refinement'/'export_nvme.py').read_text().split('bpy.ops.export_scene.gltf(')[0]
script=script.replace('out=Path(__file__).resolve().parent','out=out')
exec(compile(script,'ssd_batch','exec'))
for ob in objects:
 me=ob.data; uv=me.uv_layers.new(name='PCB projection')
 for loop in me.loops:
  p=me.vertices[loop.vertex_index].co
  uv.data[loop.index].uv=(p.x/(6.35*.08)+.5,p.z/(6.35*.022)+.5)
bpy.ops.export_scene.gltf(filepath=str(out/'nvme-pbr.glb'),export_format='GLB',use_selection=True,export_yup=True)
