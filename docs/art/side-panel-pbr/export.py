from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
source=(out.parent/'panel-detail-refinement'/'export_panels.py').read_text(encoding='utf-8-sig')
source=source.replace("('sidePanel','backPanel')","('sidePanel',)")
source=source.replace("out=Path(__file__).resolve().parent","out=out")
source=source.replace("    bpy.ops.export_scene.gltf(","""    for ob in objects:
        data=ob.data; uv=data.uv_layers.new(name='Finish UV')
        for p in data.polygons:
            axis=max(range(3),key=lambda i:abs(p.normal[i]))
            u,v=[i for i in range(3) if i!=axis]
            for li in p.loop_indices:
                co=data.vertices[data.loops[li].vertex_index].co
                uv.data[li].uv=(co[u]*12/6.35,co[v]*12/6.35)
    bpy.ops.export_scene.gltf(""")
source=source.replace("part+'-candidate.glb'","part+'-pbr.glb'")
exec(compile(source,'panel_export','exec'))
