"""Offline Blender geometry audit for the independent shield study."""
import bpy
import bmesh
import json
from pathlib import Path

blend = Path("E:/computerstudy/docs/art/msi-pro-b650m-a-wifi-io-shield-study/b650m-io-shield-study.blend")
bpy.ops.wm.open_mainfile(filepath=str(blend))
collection = bpy.data.collections["Independent rear I-O shield study"]
deps = bpy.context.evaluated_depsgraph_get()
rows = []
for ob in collection.objects:
    if ob.type != 'MESH': continue
    ev = ob.evaluated_get(deps)
    me = bpy.data.meshes.new_from_object(ev, depsgraph=deps)
    bm = bmesh.new(); bm.from_mesh(me)
    boundary = sum(1 for edge in bm.edges if not edge.is_manifold)
    degenerate = sum(1 for face in bm.faces if face.calc_area() < 1e-14)
    rows.append({"object": ob.name, "vertices": len(bm.verts), "faces": len(bm.faces),
                 "triangles": sum(len(f.verts)-2 for f in bm.faces),
                 "nonManifoldEdges": boundary, "degenerateFaces": degenerate})
    bm.free(); bpy.data.meshes.remove(me)
print(json.dumps({"meshObjects": len(rows), "rows": rows}, indent=2))
