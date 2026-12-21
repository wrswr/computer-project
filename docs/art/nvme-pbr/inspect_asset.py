import bpy
from mathutils import Vector
for o in bpy.data.collections['SSD candidate'].objects:
 if o.type=='MESH':
  v=[o.matrix_world@Vector(c) for c in o.bound_box]
  print(o.name, [round(min(p[i] for p in v),5) for i in range(3)],[round(max(p[i] for p in v),5) for i in range(3)])
