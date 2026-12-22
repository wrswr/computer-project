"""Build a low-poly photo-textured Corsair MP400 reference candidate."""
import bpy,bmesh,json
from pathlib import Path
from mathutils import Vector
ROOT=Path('E:/computerstudy/docs/art/corsair-mp400-photo-study'); TEX=ROOT/'textures'
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=16;s.cycles.use_denoising=False
s.render.resolution_x=800;s.render.resolution_y=448;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX';s.view_settings.exposure=-1.2
s.world=bpy.data.worlds.new('MP400 neutral studio');s.world.color=(.12,.12,.12)
col=bpy.data.collections.new('Corsair MP400 4TB photo reference sample');s.collection.children.link(col)
def mat(name,color,metal=0,rough=.5):
 m=bpy.data.materials.new(name);m.use_nodes=True;p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');p.inputs['Base Color'].default_value=(*color,1);p.inputs['Metallic'].default_value=metal;p.inputs['Roughness'].default_value=rough;return m
pcb=mat('MP400 PCB edge',(.012,.02,.022),0,.85);gold=mat('Gold edge contacts',(.62,.40,.11),.72,.29)
def add_mesh(name,verts,faces,material):
 me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);me.update();o=bpy.data.objects.new(name,me);col.objects.link(o);me.materials.append(material);return o
# Nominal 2280 dimensions from the Commons description, shown as an approx.
L,W,T=.080,.022,.003; notchc=.0052; notchw=.0035; notchd=.0012
xlo,xhi=-L/2,L/2; ylo,yhi=-W/2,W/2; nlo,nhi=notchc-notchw/2,notchc+notchw/2
outline=[(xlo,ylo),(xhi,ylo),(xhi,nlo),(xhi-notchd,nlo),(xhi-notchd,nhi),(xhi,nhi),(xhi,yhi),(xlo,yhi)]
v=[(x,y,z) for z in (-T/2,T/2) for x,y in outline];n=len(outline)
f=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]
for i in range(n):j=(i+1)%n;f.append((i,j,n+j,n+i))
body=add_mesh('MP400 PCB body | physical M-key notch',v,f,pcb)
bm=bmesh.new();bm.from_mesh(body.data);bmesh.ops.recalc_face_normals(bm,faces=bm.faces);bm.to_mesh(body.data);bm.free()
uv=body.data.uv_layers.new(name='PCB UV')
for loop in body.data.loops:
 co=body.data.vertices[loop.vertex_index].co;uv.data[loop.index].uv=((co.x-xlo)/L,(co.y-ylo)/W)
def photo_face(side,y,sign):
 im=bpy.data.images.load(str(TEX/f'corsair-mp400-{side}.png'),check_existing=False);im.pack()
 m=bpy.data.materials.new(f'Commons photo {side} | CC BY 4.0');m.use_nodes=True
 p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED');t=m.node_tree.nodes.new('ShaderNodeTexImage');t.image=im
 m.node_tree.links.new(t.outputs['Color'],p.inputs['Base Color']);m.node_tree.links.new(t.outputs['Alpha'],p.inputs['Alpha']);p.inputs['Roughness'].default_value=.7
 m.surface_render_method='DITHERED';m['author']='PantheraLeo1359531';m['license']='CC BY 4.0';m['commons_file']=f'Corsair_MP400_20211221_0{1 if side=="front" else 2}.png'
 verts=[(xlo,ylo,y),(xhi,ylo,y),(xhi,yhi,y),(xlo,yhi,y)]
 faces=[(0,3,2,1)] if sign<0 else [(0,1,2,3)]
 me=bpy.data.meshes.new(f'{side} photo card');me.from_pydata(verts,[],faces);me.materials.append(m);uv=me.uv_layers.new(name='Photo UV')
 for lp in me.loops:uv.data[lp.index].uv=[(0,0),(1,0),(1,1),(0,1)][lp.vertex_index]
 o=bpy.data.objects.new(f'Photo face | {side}',me);col.objects.link(o);o['attribution']='Photograph by PantheraLeo1359531, Wikimedia Commons, CC BY 4.0. Cropped/downsampled; card-edge band alpha-masked.'
 sol=o.modifiers.new('Thin closed photo sheet','SOLIDIFY');sol.thickness=.00002;sol.offset=1
photo_face('front',-T/2-.000006,-1);photo_face('back',T/2+.000006,1)
# Separate geometry for the exposed edge contacts on both board faces.
def contact_mesh(side,face_y,sgn,count):
 verts=[];faces=[];pitch=.00050;padw=.00034;padlen=.0028;depth=.000018;zmid=0
 for i in range(count):
  y=ylo+.0010+i*pitch
  if y+padw/2>nlo and y-padw/2<nhi:continue
  xa=xhi-.0035;xb=xhi-.00012;ya=y-padw/2;yb=y+padw/2
  zc=face_y+sgn*(depth/2+.000006);za=zc-depth/2;zb=zc+depth/2;a=len(verts)
  verts += [(xa,ya,za),(xb,ya,za),(xb,yb,za),(xa,yb,za),(xa,ya,zb),(xb,ya,zb),(xb,yb,zb),(xa,yb,zb)]
  faces += [(a,a+1,a+2,a+3),(a+4,a+7,a+6,a+5),(a,a+4,a+5,a+1),(a+1,a+5,a+6,a+2),(a+2,a+6,a+7,a+3),(a+3,a+7,a+4,a)]
 o=add_mesh(f'Gold contacts | {side}',verts,faces,gold);uv=o.data.uv_layers.new(name='Contact UV')
 for lp in o.data.loops:
  co=o.data.vertices[lp.vertex_index].co;uv.data[lp.index].uv=(co.y,co.z)
 return len(faces)//6
front_count=contact_mesh('front',-T/2,-1,40);back_count=contact_mesh('back',T/2,1,40)

def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('MP400 review camera');cam=bpy.data.objects.new('MP400 review camera',cd);s.collection.objects.link(cam);cd.type='ORTHO';cd.ortho_scale=.105;s.camera=cam
for name,loc,power,size,color in [('Key',(-.07,-.1,.12),2.2,.10,(1,.92,.82)),('Fill',(.07,-.07,.05),1.3,.08,(.76,.86,1)),('Rim',(0,.1,.12),1.8,.09,(1,1,1))]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=loc;aim(o,(0,0,0))
for side,path in [('front','corsair-front.png'),('back','corsair-back.png'),('angle','corsair-angle.png')]:
 cam.location=(0,0,.22) if side=='front' else ((0,0,-.22) if side=='back' else (.12,-.15,.17));aim(cam,(0,0,0));s.render.filepath=str(ROOT/path);bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'corsair-mp400-photo-study.blend'))
for o in bpy.context.selected_objects:o.select_set(False)
for o in col.objects:o.select_set(True)
bpy.context.view_layer.objects.active=body
bpy.ops.export_scene.gltf(filepath=str(ROOT/'corsair-mp400-photo-study.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True,export_extras=True)
deps=bpy.context.evaluated_depsgraph_get();tri=bad=deg=mesh_count=0
for o in col.objects:
 if o.type!='MESH':continue
 mesh_count+=1;me=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);bm=bmesh.new();bm.from_mesh(me);tri+=sum(len(x.verts)-2 for x in bm.faces);bad+=sum(not e.is_manifold for e in bm.edges);deg+=sum(x.calc_area()<1e-14 for x in bm.faces);bm.free();bpy.data.meshes.remove(me)
print(json.dumps({'meshes':mesh_count,'triangles':tri,'nonManifoldEdges':bad,'degenerateFaces':deg,'frontContactPads':front_count,'backContactPads':back_count,'dimensionsMeters':[L,W,T]},indent=2))
