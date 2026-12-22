import bpy
for m in bpy.data.materials:
 if 'Smoked tempered glass' in m.name:
  print('MAT',m.name,'alpha',m.diffuse_color[3],'surface',m.surface_render_method if hasattr(m,'surface_render_method') else 'n/a','blend',m.blend_method if hasattr(m,'blend_method') else 'n/a')
  if m.use_nodes:
   for n in m.node_tree.nodes:
    if n.type=='BSDF_PRINCIPLED':
     print('inputs',[(key,tuple(n.inputs[key].default_value) if hasattr(n.inputs[key].default_value,'__iter__') else n.inputs[key].default_value) for key in ['Base Color','Alpha','Roughness','Metallic','Transmission Weight','IOR'] if key in n.inputs])
