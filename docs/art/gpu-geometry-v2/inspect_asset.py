import bpy
from mathutils import Vector
for o in bpy.data.collections['GPU candidate'].objects:
 if o.type in ('MESH','CURVE'):
  pts=[o.matrix_world@Vector(c) for c in o.bound_box]
  print(o.name, [round(min(p[i] for p in pts),4) for i in range(3)], [round(max(p[i] for p in pts),4) for i in range(3)])
