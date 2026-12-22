"""Kingston NV3 1TB M.2 2280 visual teaching candidate (layout is illustrative)."""
import bpy, bmesh, json
from pathlib import Path
from mathutils import Vector
OUT=Path('E:/computerstudy/docs/art/kingston-nv3-1tb');OUT.mkdir(parents=True,exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
s=bpy.context.scene;s.render.engine='CYCLES';s.cycles.device='CPU';s.cycles.samples=16;s.cycles.use_denoising=True;s.render.resolution_x=1100;s.render.resolution_y=700;s.render.resolution_percentage=100;s.view_settings.view_transform='AgX';s.view_settings.exposure=-2.0
s.world=bpy.data.worlds.new('Soft SSD studio');s.world.color=(.16,.16,.16)
col=bpy.data.collections.new('Kingston NV3 1TB M.2 2280 teaching parts');s.collection.children.link(col)
def mat(n,c,m=0,r=.5):
 a=bpy.data.materials.new(n);a.diffuse_color=(*c,1);a.use_nodes=True;p=a.node_tree.nodes.get('Principled BSDF');p.inputs['Base Color'].default_value=(*c,1);p.inputs['Metallic'].default_value=m;p.inputs['Roughness'].default_value=r;return a
pcb=mat('Matte midnight solder mask',(.0035,.009,.019),0,.86);mask=mat('PCB edge laminate core',(.005,.008,.011),0,.9);gold=mat('Flush gold plated edge contacts',(.48,.285,.062),.72,.29);black=mat('Matte IC molding compound',(.008,.010,.013),0,.78);mold=mat('Package substrate',(.018,.023,.029),.02,.72);silk=mat('Pale gray silkscreen',(.36,.41,.45),0,.92);label=mat('Small matte identification label',(.025,.033,.041),0,.9);metal=mat('Controller exposed package lid',(.105,.12,.13),.52,.4);trace=mat('Illustrative muted copper trace',(.055,.071,.079),.52,.63);solder=mat('Solder mask component pad',(.31,.255,.105),.58,.42)
def link(o,n,m):
 o.name=n
 for c in list(o.users_collection):c.objects.unlink(o)
 col.objects.link(o);o.data.materials.append(m);return o
def cube(n,loc,dims,m,b=.12):
 bpy.ops.mesh.primitive_cube_add(size=1,location=loc);o=bpy.context.object;o.dimensions=dims;bpy.ops.object.transform_apply(location=False,rotation=False,scale=True);link(o,n,m)
 if b:
  mod=o.modifiers.new('Micro edge bevel','BEVEL');mod.width=min(b/1000,min(o.dimensions)*.18);mod.segments=2;o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
 return o
# 80 x 22 x 2.3 mm M.2 2280 board. The insertion edge is x=0 and board
# width is y=0..22 mm. M.2 M-key detail is represented as a centered-width
# 3.5 mm edge slot, 1.2 mm into the board. The key axis is offset 6.125 mm
# from the card centerline toward the y=22 side. The small radii are visual
# approximation. This removes board material and contact area on both faces.
key_center_y=17.125
key_width=3.5
key_depth=1.2
key_low=key_center_y-key_width/2
key_high=key_center_y+key_width/2
corner=.18
outline=[(0,0),(80,0),(80,22),(0,22),
 (0,key_high),(.84,key_high),(key_depth-corner,key_high-corner),
 (key_depth,key_center_y+corner),(key_depth,key_center_y-corner),
 (key_depth-corner,key_low+corner),(.84,key_low),(0,key_low),(0,0)]
verts=[(x/1000,y/1000,z/1000) for z in (-.55,.55) for x,y in outline];n=len(outline);faces=[tuple(range(n-1,-1,-1)),tuple(range(n,2*n))]
for i in range(n):j=(i+1)%n;faces.append((i,j,n+j,n+i))
mesh=bpy.data.meshes.new('M2 2280 PCB mesh');mesh.from_pydata(verts,[],faces);mesh.materials.append(pcb);ob=bpy.data.objects.new('M2 2280 single-sided PCB | M-key notch',mesh);col.objects.link(ob)
# Drill the nominal retention clearance through the PCB, separate from its visual ring.
bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=.00155,depth=.004,location=(.076,.011,0));cutter=bpy.context.object
mod=ob.modifiers.new('2280 mounting clearance','BOOLEAN');mod.operation='DIFFERENCE';mod.solver='EXACT';mod.object=cutter
bpy.context.view_layer.objects.active=ob;bpy.ops.object.modifier_apply(modifier=mod.name);bpy.data.objects.remove(cutter,do_unlink=True)
# Thin plated contact islands run in two groups around the through-board M-key
# slot. Keep front/back geometry on opposite faces and slightly staggered. The
# pad pattern is a visual teaching approximation, not a numbered pinout.
contact_groups={
 'front':([.85+.5*i for i in range(29)],[19.2+.5*i for i in range(5)]),
 'back': ([1.10+.5*i for i in range(28)],[19.45+.5*i for i in range(5)]),
}
for side,(lower_group,upper_group) in contact_groups.items():
 z=.558 if side=='front' else -.558
 for i,y_mm in enumerate(lower_group+upper_group,1):
  cube(f'Gold contact pad {side} {i:02d}',(1.75/1000,y_mm/1000,z/1000),(3.5/1000,.35/1000,.016/1000),gold,.018)
# One controller and two representative NAND package blocks. Manufacturer may change layouts by revision.
cube('Controller package substrate',(.027,.011,.00072),(.011,.010,.00032),mold,.08)
cube('NVMe controller package',(.027,.011,.00118),(.0092,.0084,.00072),black,.16)
cube('Controller exposed top mark',(.027,.011,.00155),(.0058,.0048,.000035),metal,.12)
for i,x in enumerate((.045,.060),1):
 cube(f'NAND package {i} substrate', (x,.011,.00072),(.012,.010,.00030),mold,.08)
 cube(f'NAND package {i} molded body',(x,.011,.00115),(.0108,.0088,.00062),black,.12)
 cube(f'NAND package {i} recessed top field',(x,.011,.00147),(.0078,.0058,.000035),mold,.1)
# Small passives and power-management components are generic SMD geometry.
for i,(x,y) in enumerate(((.018,.004),(.018,.018),(.036,.004),(.036,.018),(.070,.004),(.070,.018)),1):
 cube(f'Generic SMD component {i}',(x,y,.00072),(.003,.002,.00030),metal,.08)
 for dx in (-.0014,.0014):cube(f'SMD solder termination {i}',(x+dx,y,.00065),(.0005,.0017,.00016),solder,.06)
# Thin, compact generic ID label occupies otherwise open PCB at the connector
# end. It no longer bridges or hides the controller/NAND packages.
cube('Small generic ID label stock',(.013,.011,.00059),(.012,.011,.000055),label,.12)
cube('Generic ID silk line 1',(.0125,.0127,.000626),(.007,.00032,.000018),silk,.08)
cube('Generic ID silk line 2',(.0125,.0116,.000626),(.009,.00028,.000018),silk,.08)
cube('Generic ID silk line 3',(.0125,.0105,.000626),(.006,.00028,.000018),silk,.08)
cube('Generic small compliance mark',(.0168,.0091,.000626),(.0013,.0012,.000018),silk,.08)
# Subtle, deliberately non-netlist copper traces. They are illustrative visual
# routing and stop before package footprints rather than asserting real routing.
def board_trace(name, points, radius=.000075):
 cu=bpy.data.curves.new(name,'CURVE');cu.dimensions='3D';cu.resolution_u=1;cu.bevel_depth=radius;cu.bevel_resolution=1
 sp=cu.splines.new('POLY');sp.points.add(len(points)-1)
 for p,xy in zip(sp.points,points):p.co=(xy[0],xy[1],.00059,1)
 o=bpy.data.objects.new(name,cu);col.objects.link(o);o.data.materials.append(trace)
for i in range(5):
 y=.0025+i*.00135
 board_trace(f'Illustrative PCB trace A{i+1}',[(.018,y),(.023,y),(.0245,y+.0006),(.0255,y+.0006)])
for i in range(4):
 y=.0185-i*.0014
 board_trace(f'Illustrative PCB trace B{i+1}',[(.018,y),(.022,y),(.0235,y-.0005),(.025,y-.0005)])
for i in range(3):
 y=.0035+i*.0017
 board_trace(f'Illustrative PCB trace C{i+1}',[(.037,y),(.040,y),(.0415,y+.0005),(.043,y+.0005)])
# Fine silkscreen reference marks sit near, not over, the package edges.
for i,x in enumerate((.022,.032,.040,.052,.067),1):
 cube(f'PCB silkscreen reference {i}',(x,.0188,.00059),(.0017,.00022,.000015),silk,.06)
# Keep the actual clearance hole visible without implying a fitted screw or standoff.

def aim(o,p):o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
cd=bpy.data.cameras.new('NV3 product camera');cam=bpy.data.objects.new('NV3 product camera',cd);s.collection.objects.link(cam);cd.type='ORTHO';cd.ortho_scale=.117;cam.location=(-.20,-.14,.16);aim(cam,(.04,.011,0));s.camera=cam
for name,loc,power,size,color in [('Key',(-.12,-.1,.16),1.8,.13,(1,.97,.9)),('Fill',(-.08,.1,.09),1.1,.12,(.78,.88,1)),('Rim',(.12,.02,.13),1.4,.1,(1,1,1))]:
 d=bpy.data.lights.new(name,'AREA');d.energy=power;d.shape='DISK';d.size=size;d.color=color;o=bpy.data.objects.new(name,d);s.collection.objects.link(o);o.location=loc;aim(o,(.04,.011,0))
s.render.filepath=str(OUT/'nv3-angle.png');bpy.ops.render.render(write_still=True)
cam.location=(.04,.011,.28);aim(cam,(.04,.011,0));s.render.filepath=str(OUT/'nv3-top.png');bpy.ops.render.render(write_still=True)
bpy.context.preferences.filepaths.save_version=0;bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'nv3-1tb.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in col.objects:o.select_set(True)
bpy.context.view_layer.objects.active=ob
bpy.ops.export_scene.gltf(filepath=str(OUT/'nv3-1tb.glb'),export_format='GLB',use_selection=True,export_apply=True,export_yup=True)
deps=bpy.context.evaluated_depsgraph_get();tri=0;bad=0;deg=0;count=0
for o in col.objects:
 if o.type!='MESH':continue
 count+=1;me=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps);bm=bmesh.new();bm.from_mesh(me);tri+=sum(len(f.verts)-2 for f in bm.faces);bad+=sum(not e.is_manifold for e in bm.edges);deg+=sum(f.calc_area()<1e-14 for f in bm.faces);bm.free();bpy.data.meshes.remove(me)
print(json.dumps({'meshObjects':count,'triangles':tri,'nonManifoldEdges':bad,'degenerateFaces':deg},indent=2))
