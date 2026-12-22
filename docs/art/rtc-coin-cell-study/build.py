import bpy, math, json, os, hashlib
from mathutils import Vector
from math import sin, cos, pi
OUT = r'E:\computerstudy\docs\art\rtc-coin-cell-study'
os.makedirs(OUT, exist_ok=True)
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.meshes, bpy.data.curves, bpy.data.materials, bpy.data.cameras, bpy.data.lights):
    pass
scene=bpy.context.scene
scene.unit_settings.system='METRIC'; scene.unit_settings.scale_length=1.0
scene.render.resolution_x=1200; scene.render.resolution_y=900; scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'; scene.render.film_transparent=False
scene.render.engine='CYCLES'; scene.cycles.samples=24; scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.view_settings.view_transform='AgX'
scene.world.color=(0.045,0.055,0.07)
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(0.018,0.024,0.032,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.22
scene.view_settings.exposure=-0.6

def mat(name, color, metallic=0, rough=.35):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=rough
    return m
pcb=mat('M_PCB_dark_green',(0.035,.12,.075),.15,.35); solder=mat('M_Tin',(0.55,.62,.65),.82,.24)
plastic=mat('M_Holder_black_PBT',(.018,.023,.025),.05,.31); steel=mat('M_Spring_stainless',(.63,.69,.73),.83,.23)
nickel=mat('M_Cell_nickel',(0.65,.68,.7),.88,.2); label=mat('M_Cell_top',(0.78,.79,.77),.75,.25)
ink=mat('M_Silkscreen',(.74,.82,.73),.05,.5); gold=mat('M_Contact_gold',(.78,.48,.1),.76,.22); dark=mat('M_Gasket',(.08,.09,.1),.05,.46)

def bevel(obj,w=.00018,segments=2):
    if obj.type=='MESH':
        mod=obj.modifiers.new('Micro edge radius','BEVEL'); mod.width=w; mod.segments=segments
        mod=obj.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL'); mod.keep_sharp=True
    return obj

def cube(name, loc, scale, material, bevelw=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name; o.dimensions=scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True); o.data.materials.append(material)
    if bevelw: bevel(o,bevelw)
    return o

def cyl(name,loc,r,depth,material,verts=64,axis='Z',bevelw=0):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc); o=bpy.context.object; o.name=name
    if axis=='X': o.rotation_euler[1]=pi/2
    elif axis=='Y': o.rotation_euler[0]=pi/2
    o.data.materials.append(material)
    if bevelw: bevel(o,bevelw)
    return o

def mesh_obj(name, verts, faces, material):
    me=bpy.data.meshes.new(name+'_mesh'); me.from_pydata(verts,[],faces); me.update(); ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); ob.data.materials.append(material); return ob

def curve_strip(name, pts, radius, material, cyclic=False):
    cu=bpy.data.curves.new(name+'_curve','CURVE'); cu.dimensions='3D'; cu.resolution_u=12; cu.bevel_depth=radius; cu.bevel_resolution=3
    sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
    for p,co in zip(sp.points,pts): p.co=(*co,1)
    sp.use_cyclic_u=cyclic; ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); ob.data.materials.append(material); return ob

def txt(name,body,loc,size,material,rot=(0,0,0)):
    cu=bpy.data.curves.new(name+'_font','FONT'); cu.body=body; cu.size=size; cu.extrude=.000015; cu.align_x='CENTER'; cu.align_y='CENTER'
    ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); ob.location=loc; ob.rotation_euler=rot; ob.data.materials.append(material); return ob

# Teaching-scale board insert, 42 x 36 x 1.6 mm
board=cube('rtc-board-reference', (0,0,0),(.042,.036,.0016),pcb,.00025)
# Layers on PCB edges; subtle plated holes around board
for x in (-.018,.018):
  for y in (-.015,.015):
    cyl('board-mount-ring', (x,y,.00085),.00125,.00012,gold,24)
    cyl('board-mount-hole', (x,y,.00093),.00055,.00015,plastic,20)
# holder orientation axis: battery lies flat, + face toward +Z. Base circular seat under cell.
cyl('holder-base-seat',(0,0,.0014),.01035,.0007,plastic,72,bevelw=.00012)
# radial three small supports and perimeter retention walls (3-point clamped holder)
for a in (20,140,260):
    ang=math.radians(a)
    x=.0097*cos(ang); y=.0097*sin(ang)
    # uprights at rim
    cube('holder-retaining-wall',(x,y,.00325),(.0020,.0033,.0036),plastic,.00022).rotation_euler[2]=ang+pi/2
    # contact pad under cell
# broad lower cathode contact and small positive contact disk
gold_pad=cyl('holder-negative-contact',(0,0,.00204),.0079,.00018,gold,64)
cyl('holder-positive-contact',(.0082,0,.00570),.0010,.00012,gold,32)
# stamped spring tongue, integrated on right rim: path from board up and over edge
pts=[(.0115,-.005,.0020),(.013,-.005,.0021),(.0142,-.004,.0030),(.0138,-.003,.0042),(.0125,-.002,.00475),(.0105,-.001,.00475),(.0093,0,.00548)]
curve_strip('holder-spring-contact',pts,.00048,steel)
# visible small bent tab on opposite edge to demonstrate lift direction
pts2=[(-.0105,.002,.0037),(-.0113,.002,.00425),(-.0107,.002,.00485),(-.0092,.002,.00485),(-.0084,.002,.0044)]
curve_strip('holder-release-lip',pts2,.00042,steel)
# battery can: precise nominal dimensions diameter 20, thickness 3.2; orientation + face up
cyl('cr2032-negative-can',(0,0,.00375),.010,.0032,nickel,96,bevelw=.00011)
# top disc slightly offset layers
cyl('cr2032-positive-cap',(0,0,.00548),.00972,.00018,label,96,bevelw=.00007)
# gasket seam ring

# Fine insulating edge ring. Its inner radius clears the can rather than overlapping it.
verts=[]; faces=[]; rings=96
for z in (.00463,.00481):
    for radius in (.01008,.01024):
        for i in range(rings):
            a=2*pi*i/rings; verts.append((radius*cos(a),radius*sin(a),z))
for i in range(rings):
    j=(i+1)%rings
    faces.extend([(i,j,rings+j,rings+i),(2*rings+i,3*rings+i,3*rings+j,2*rings+j),(i,2*rings+i,2*rings+j,j),(rings+i,rings+j,3*rings+j,3*rings+i)])
gasket=mesh_obj('cr2032-insulating-gasket',verts,faces,dark)
uv=gasket.data.uv_layers.new(name='UVMap')
for poly in gasket.data.polygons:
    zs=[gasket.data.vertices[gasket.data.loops[li].vertex_index].co.z for li in poly.loop_indices]
    planar=(max(zs)-min(zs))<1e-8
    for li in poly.loop_indices:
        vi=gasket.data.loops[li].vertex_index; vx,vy,vz=gasket.data.vertices[vi].co
        ang=(math.atan2(vy,vx)/(2*pi))%1.0; rad=(math.hypot(vx,vy)-.01008)/.00016
        uv.data[li].uv=(ang, rad if planar else ((vz-.00463)/.00018))
# positive marking + CR2032, flat text placed on cap facing up
plus=txt('cell-positive-mark','+', (0,.0036,.00562),.0028,ink)
model=txt('cell-size-mark','CR 2032', (0,-.0033,.00562),.00165,ink)
# PCB silkscreen and polarity mark
silk=txt('board-silkscreen','RTC  /  CR2032', (0,-.014,.00086),.0020,ink)
# small directional arrow on PCB (line & arrow head), away from spring lip
curve_strip('battery-lift-direction', [(-.014,.008,.00095),(-.011,.008,.00095),(-.009,.008,.00095)],.00015,ink)
curve_strip('lift-arrow-head',[(-.0102,.009,.00095),(-.009,.008,.00095),(-.0102,.007,.00095)],.00015,ink)
# two rear solder tails/anchor feet for realistic seat
for x in (-.006,.006):
    cube('holder-anchor-foot',(x,.011,.00185),(.0026,.004,.0005),solder,.0001)
# Add clean top label leader objects (not floating text) as names convey semantics. Render one scene with camera.
# camera and studio lighting
bpy.ops.object.camera_add(location=(.061,-.075,.083)); cam=bpy.context.object; cam.name='Camera_Product'; scene.camera=cam
cam.data.type='ORTHO'; cam.data.ortho_scale=.073
cam.rotation_euler=(Vector((0,0,.002))-cam.location).to_track_quat('-Z','Y').to_euler()
for name,loc,power,size,color in [('Key',(.025,-.025,.09),.00012,.065,(1,.84,.68)),('Fill',(-.06,-.01,.045),.00006,.055,(.69,.82,1)),('Rim',(.0,.065,.05),.00018,.045,(1,1,1))]:
    bpy.ops.object.light_add(type='AREA', location=loc); l=bpy.context.object; l.name='Studio_'+name; l.data.energy=power*1000; l.data.shape='DISK'; l.data.size=size; l.data.color=color; l.rotation_euler=(Vector((0,0,.002))-l.location).to_track_quat('-Z','Y').to_euler()
# ground plane
floor_mat=mat('M_Backdrop',(.025,.035,.045),.0,.5); cube('Studio_Backdrop',(0,0,-.0022),(.25,.25,.001),floor_mat,.0002)
scene.render.filepath=os.path.join(OUT,'rtc-holder.png')
# Render and save editable source
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'rtc-holder.blend'))
bpy.ops.render.render(write_still=True)
# Export all asset geometry and text curves as GLB, excluding camera/lights/backdrop
# convert text curves by evaluated mesh copies into export collection
col=bpy.data.collections.new('RTC_Coin_Cell_Assembly'); scene.collection.children.link(col)
export_objs=[]
for o in list(scene.objects):
    if o.type in {'MESH','CURVE'} and o.name!='Studio_Backdrop':
        # make font curve to mesh in place for glTF compatibility
        if o.type=='CURVE' and hasattr(o.data,'body'):
            bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o=bpy.context.object; o.select_set(False)
        for c in list(o.users_collection): c.objects.unlink(o)
        col.objects.link(o); export_objs.append(o)
# select only export
bpy.ops.object.select_all(action='DESELECT')
for o in export_objs: o.select_set(True)
bpy.context.view_layer.objects.active=export_objs[0]
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'rtc-holder.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True)
# Asset stats based on evaluated meshes
tri=0
for o in export_objs:
    if o.type=='MESH':
        dg=bpy.context.evaluated_depsgraph_get(); ev=o.evaluated_get(dg); me=ev.to_mesh(); tri+=sum(max(0,len(p.vertices)-2) for p in me.polygons); ev.to_mesh_clear()
# transformed dimensions from board nominal and asset bbox
coords=[]
for o in export_objs:
    if o.type=='MESH':
        coords.extend([o.matrix_world @ Vector(corner) for corner in o.bound_box])
mins=[min(v[i] for v in coords) for i in range(3)]; maxs=[max(v[i] for v in coords) for i in range(3)]
meta={'asset':'CR2032 RTC coin-cell and replaceable holder teaching sample','units':'metres (Blender scene metric)','axis':{'up':'Z','positive_cell_face':'+Z','battery_lift_direction':'toward +X / exposed spring side'},'nominal_cell_mm':{'diameter':20.0,'height':3.2},'model_dimensions_mm':[round((maxs[i]-mins[i])*1000,3) for i in range(3)],'triangles':tri,'meshes':sum(o.type=='MESH' for o in export_objs),'semantic_nodes':{'board':'rtc-board-reference','battery':'cr2032-negative-can / cr2032-positive-cap','holder':'holder-base-seat','negative_contact':'holder-negative-contact','positive_contact':'holder-positive-contact','spring':'holder-spring-contact','release_lip':'holder-release-lip','lift_direction':'battery-lift-direction'},'placement':'standalone teaching sample, not a fit-verified placement on MSI PRO B660M-A DDR4','caveat':'Generic three-point holder geometry. Board layouts, holder styles, polarity orientation, clearance and service steps vary by motherboard. Does not represent an exact MSI board battery holder.'}
with open(os.path.join(OUT,'mapping.json'),'w',encoding='utf-8') as f: json.dump(meta,f,ensure_ascii=False,indent=2)
# hashes and stats
for fn in ('rtc-holder.glb','rtc-holder.blend','rtc-holder.png'):
 p=os.path.join(OUT,fn)
 with open(p,'rb') as f: meta.setdefault('sha256',{})[fn]=hashlib.sha256(f.read()).hexdigest()
with open(os.path.join(OUT,'mapping.json'),'w',encoding='utf-8') as f: json.dump(meta,f,ensure_ascii=False,indent=2)
print('RTC_ASSET_META='+json.dumps(meta,ensure_ascii=False))
