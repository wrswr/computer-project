import bpy
from pathlib import Path
bpy.ops.wm.open_mainfile(filepath=r'E:/computerstudy/docs/art/msi-pro-b650m-a-wifi/pro-b650m-a-wifi.blend')
root=bpy.data.collections['B650M-A editable parts']
for c in root.children:
 if c.name.startswith('07'):
  print('COL',c.name)
  for o in c.objects:
   if o.type!='MESH': continue
   b=[o.matrix_world @ v.co for v in o.data.vertices]
   if not b: continue
   print(o.name, round(min(v.y for v in b)*1000,2),round(max(v.y for v in b)*1000,2),round(min(v.z for v in b)*1000,2),round(max(v.z for v in b)*1000,2))
