import bpy,bmesh,json
from pathlib import Path
from mathutils import Vector
root=Path(__file__).resolve().parent; bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.samples=16;s.cycles.use_denoising=True;s.render.resolution_x=960;s.render.resolution_y=768;s.view_settings.view_transform='AgX'
s.world=bpy.data.worlds.new('Neutral board studio');s.world.color=(.12,.12,.12)
col=bpy.data.collections.new('ASUS ROG Strix Z390-F | photo study');s.collection.children.link(col)
def link(o):
 for c in list(o.users_collection):c.objects.unlink(o)
 col.objects.link(o);return o
def mat(name,color,metal=0,rough=.5):
 m=bpy.data.materials.new(name);m.diffuse_color=(*color,1);m.use_nodes=True;p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough;return m
def cube(name,loc,dim,ma,bev=.0006):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=link(bpy.context.object);o.name=name;o.dimensions=dim;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);o.data.materials.append(ma)
 if bev:md=o.modifiers.new('Edge radius','BEVEL');md.width=bev;md.segments=2;o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o
pcb=mat('PCB edge | dark substrate',(.012,.025,.022),.15,.7);metal=mat('Slot metal contacts',(.48,.39,.22),.65,.32);black=mat('Connector polymer',(.016,.02,.024),.05,.55);sink=mat('Heatsink anodized graphite',(.10,.12,.14),.72,.34);silver=mat('Socket retention steel',(.48,.5,.52),.78,.28)
W,H,T=.305,.244,.003
photo=bpy.data.images.load(str(root/'textures'/'z390f-board-photo.png'),check_existing=False);photo.pack()
pm=bpy.data.materials.new('PantheraLeo1359531 photo | CC BY 4.0');pm.use_nodes=True;p=next(n for n in pm.node_tree.nodes if n.type=='BSDF_PRINCIPLED');tex=pm.node_tree.nodes.new('ShaderNodeTexImage');tex.image=photo;p.inputs['Roughness'].default_value=.82;pm.node_tree.links.new(tex.outputs['Color'],p.inputs['Base Color']);pm.node_tree.links.new(tex.outputs['Alpha'],p.inputs['Alpha']);pm.surface_render_method='DITHERED';pm['author']='PantheraLeo1359531';pm['license']='CC BY 4.0'
# Real substrate thickness, photo finish face. Coordinate axes: X=305mm, Y=244mm, Z thickness.
board=cube('ATX PCB substrate | 305 x 244 x 3 mm',(0,0,0),(W,H,T),pcb,.001)
board.data.materials.append(pm)
# Replace Cube's default UV layer so render and export cannot accidentally use
# its unit-cube unwrap for the photographic PCB face.
for layer in list(board.data.uv_layers):
 board.data.uv_layers.remove(layer)
uv=board.data.uv_layers.new(name='Board photo UV')
uv.active=True
uv.active_render=True
for poly in board.data.polygons:
 if poly.normal.z > .9:
  poly.material_index=1
  for li in poly.loop_indices:
   v=board.data.vertices[board.data.loops[li].vertex_index].co
   uv.data[li].uv=(v.x/W+.5,v.y/H+.5)
def px(x,y,z=.002):return (((x-90)/1110-.5)*W,(.5-(y-80)/850)*H,z)
# Positions traced approximately from this photograph and corroborating manual diagrams.
# LGA1151 socket plate and retention frame.
sx,sy=px(456,504)[0:2];cube('LGA1151 package/socket frame',(sx,sy,.0038),(.052,.052,.003),silver,.001)
cube('LGA1151 socket dark bed',(sx,sy,.0053),(.041,.041,.002),black,.0004)
for nm,dx,dy,dim in [('top',0,.0255,(.049,.003,.002)),('bottom',0,-.0255,(.049,.003,.002)),('left',-.0255,0,(.003,.052,.002)),('right',.0255,0,(.003,.052,.002))]:cube('LGA1151 retention '+nm,(sx+dx,sy+dy,.0063),dim,silver,.0004)
# Four DDR4 DIMM sockets, longitudinal position and 4-slot identity from the Commons caption/manual.
for i in range(4):
 x,y=px(395,210+i*28)[:2];cube(f'DDR4 DIMM socket {i+1} | 288-pin form',(x,y,.006),(.155,.005,.006),black,.0005)
 for side in (-1,1):cube(f'DIMM {i+1} latch {side}',(x+side*.078,y,.009),(.004,.0045,.009),silver,.0005)
# Main PCIe slots as separate long connectors.
# In the photographed board the long expansion slots run vertically in image
# space, to the right of the CPU socket. Keep connector length on board Y.
for i,(xp,yp,length) in enumerate([(850,565,.112),(1015,565,.112)],1):
 x,y=px(xp,yp)[:2];cube(f'PCIe slot {i} | physical connector',(x,y,.006),(.008,length,.006),black,.0006)
 cube(f'PCIe slot {i} | contact line',(x,y,.009),(.001,length*.72,.001),metal,.0001)
# Two M.2 edge connectors and retaining points.
for i,yy in enumerate((455,615),1):
 x,y=px(735,yy)[:2];cube(f'M.2 socket {i} | connector',(x,y,.0037),(.038,.004,.004),black,.0004)
 bpy.ops.mesh.primitive_cylinder_add(vertices=24,radius=.002,depth=.002,location=(x+.035,y,.0025));st=link(bpy.context.object);st.name=f'M.2 {i} standoff';st.data.materials.append(silver)
# Heatsinks and I/O shroud are already clearly visible in the reference photo.
# Keep them photo-derived to avoid duplicate block geometry obscuring the source.
# Rear-I/O block indication. Physical socket openings are not individually reconstructed.
x,y=px(1130,505)[:2];cube('Rear I/O cluster | generic metal shield',(x,y,.0055),(.012,.115,.008),silver,.001)
# Board mounting openings remain photographic details; no raised rings are added
# because rings would penetrate the substrate and recreate the source holes inaccurately.
def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('Z390F camera');cam=bpy.data.objects.new('Z390F camera',cd);s.collection.objects.link(cam);cd.type='ORTHO';cd.ortho_scale=.34;s.camera=cam;cam.location=(0,0,.65);aim(cam,(0,0,0))
for name,loc,power,size,color in [('Key',(-.22,-.20,.35),5.5,.25,(1,.93,.84)),('Fill',(.2,-.1,.28),3.2,.2,(.78,.86,1)),('Rim',(0,.25,.32),4.8,.2,(1,1,1))]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;ob=bpy.data.objects.new(name,d);s.collection.objects.link(ob);ob.location=loc;aim(ob,(0,0,0))
for view,loc in [('top',(0,0,.65)),('angle',(.34,-.36,.42)),('reverse',(0,0,-.65))]:
 cam.location=loc;aim(cam,(0,0,0));s.render.filepath=str(root/f'z390f-{view}.png');bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(root/'asus-rog-z390f-photo-study.blend'))
for ob in bpy.context.selected_objects:ob.select_set(False)
for ob in col.objects:ob.select_set(True)
bpy.context.view_layer.objects.active=col.objects.get('ATX PCB substrate | 305 x 244 x 3 mm')
bpy.ops.export_scene.gltf(filepath=str(root/'asus-rog-z390f-photo-study.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_extras=True)
print(json.dumps({'objects':len(col.objects),'meters':[W,H,T],'socket':'LGA1151','memory':'DDR4','note':'overlay parts approximate photo/manual positions'},indent=2))
