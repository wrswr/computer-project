import bpy, math, os
from mathutils import Vector
from math import sin, cos, pi
ROOT=r'E:\computerstudy\docs\art\noctua-nh-d14-photo-study'
OUT=os.path.join(ROOT,'nh-d14-photo-study.blend')
GLB=os.path.join(ROOT,'noctua-nh-d14-photo-sample.glb')
# Fresh scene
bpy.ops.object.mode_set(mode='OBJECT') if bpy.context.object and bpy.context.object.mode!='OBJECT' else None
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for datablocks in (bpy.data.meshes,bpy.data.curves,bpy.data.materials,bpy.data.cameras,bpy.data.lights):
    for d in list(datablocks):
        if d.users==0: datablocks.remove(d)
sc=bpy.context.scene
sc.unit_settings.system='METRIC'; sc.unit_settings.scale_length=1.0
# materials
def mat(name,color,metal=0,rough=.45):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF'); b.inputs['Base Color'].default_value=(*color,1); b.inputs['Metallic'].default_value=metal; b.inputs['Roughness'].default_value=rough
    return m
al=mat('Aluminium fin and heatpipe',(.62,.65,.68),.83,.27)
beige=mat('Fan frame warm ivory',(.72,.66,.53),.05,.38)
brown=mat('Fan blades dark umber',(.22,.105,.055),.03,.4)
rubber=mat('Anti-vibration rubber',(.045,.05,.052),0,.78)
steel=mat('Spring clip stainless steel',(.73,.76,.78),.88,.22)
black=mat('Hub and cable black polymer',(.025,.03,.032),.02,.48)
base=mat('Nickel plated contact base',(.72,.74,.74),.8,.22)
# Photo mapped fan interior (CC BY 2.0 photo crop)
photo=bpy.data.images.load(os.path.join(ROOT,'nhd14-02-fan-photo-crop.png'), check_existing=True)
photo.pack()
pm=bpy.data.materials.new('CC BY 2.0 NH-D14 real fan photo surface'); pm.use_nodes=True
nt=pm.node_tree; nt.nodes.clear()
tex=nt.nodes.new('ShaderNodeTexImage'); tex.image=photo; tex.interpolation='Linear'
em=nt.nodes.new('ShaderNodeEmission'); em.inputs['Strength'].default_value=.8; nt.links.new(tex.outputs['Color'],em.inputs['Color'])
transparent=nt.nodes.new('ShaderNodeBsdfTransparent')
mix=nt.nodes.new('ShaderNodeMixShader'); nt.links.new(tex.outputs['Alpha'],mix.inputs[0]); nt.links.new(transparent.outputs[0],mix.inputs[1]); nt.links.new(em.outputs[0],mix.inputs[2])
outnode=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(mix.outputs[0],outnode.inputs['Surface'])
pm.surface_render_method='DITHERED'
# helpers
def assign(o,m): o.data.materials.append(m); return o
def bevel(o,w=.0008,seg=2):
    if o.type=='MESH':
        mod=o.modifiers.new('Machined edge radius','BEVEL'); mod.width=w; mod.segments=seg; mod.limit_method='ANGLE'
        mod=o.modifiers.new('Weighted edge normals','WEIGHTED_NORMAL'); mod.keep_sharp=True
    return o
def box(name,loc,scale,m,bev=.0005):
    bpy.ops.mesh.primitive_cube_add(size=1,location=loc); o=bpy.context.object; o.name=name; o.dimensions=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True); assign(o,m); bevel(o,bev); return o
def cyl_y(name,loc,r,depth,m,verts=32):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=depth, location=loc, rotation=(pi/2,0,0)); o=bpy.context.object; o.name=name; assign(o,m); bevel(o,min(.00045,depth*.18),2); return o
def curve(name,pts,r,m,cyclic=False):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.resolution_u=8; cu.bevel_depth=r; cu.bevel_resolution=3; sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
    for p,co in zip(sp.points,pts): p.co=(*co,1)
    sp.use_cyclic_u=cyclic; o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); assign(o,m); return o
# Fin towers, 34 individually modeled thin plates each; two towers centered along depth.
def fin_stack(label,yc,depth=.040):
    objs=[]; count=34; z0=.048; z1=.145
    for i in range(count):
        z=z0+(z1-z0)*i/(count-1)
        objs.append(box(f'{label} fin {i+1:02d}',(0,yc,z),(.136,depth,.00055),al,.00013))
    # thin end-side rail caps for the fin stacks
    for x in (-.0675,.0675): objs.append(box(f'{label} side rail',(x,yc,.0965),(.0018,depth,.098),al,.00025))
    return objs
fin_stack('Front tower',-.045,.039)
fin_stack('Rear tower',.045,.039)
# contact plate and mounting bars
box('Nickel plated CPU contact base',(0,.003,.009),(.070,.070,.006),base,.001)
box('Mount bridge left',(-.022,.003,.015),(.006,.073,.004),steel,.0008)
box('Mount bridge right',(.022,.003,.015),(.006,.073,.004),steel,.0008)
# Six U-shaped heatpipes, staggered and visibly routed through both stacks.
for i in range(6):
    x=-.045+i*.018
    # use sampled rounded U curve in YZ plane
    pts=[(x,-.045,.017),(x,-.045,.135)]
    for j in range(13):
        a=pi-j*pi/12
        pts.append((x,.000+.045*cos(a),.135+.013*sin(a)))
    pts.append((x,.045,.017))
    curve(f'Heatpipe {i+1} copper nickel tube',pts,.0020,al)
# Fan frame bars oriented in X-Z plane, normal along Y.
def fan_frame(prefix,y,span,matframe):
    bar=.010; half=span/2; zc=.090
    # visible square fan frame, four connected-edge bars
    box(prefix+' frame top',(0,y,zc+half-bar/2),(span,.025,bar),matframe,.0013)
    box(prefix+' frame bottom',(0,y,zc-half+bar/2),(span,.025,bar),matframe,.0013)
    box(prefix+' frame left',(-half+bar/2,y,zc),(bar,.025,span-2*bar),matframe,.0013)
    box(prefix+' frame right',(half-bar/2,y,zc),(bar,.025,span-2*bar),matframe,.0013)
    # corner rubber pads and screw bosses
    for x in (-half+.006,half-.006):
        for z in (zc-half+.006,zc+half-.006):
            box(prefix+' anti-vibration corner',(x,y-.003,z),(.012,.003,.012),rubber,.001)
            cyl_y(prefix+' mounting screw',(x,y-.005,z),.0021,.002,steel,16)
# texture disk at the front 120 mm fan aperture
fan_frame('NF-P12 120mm fan',-.0805,.120,beige)
# Photo crop mapped to the front fan rotor aperture. Photo-derived pixels remain on this real 3D fan face.
verts=[(-.050,-.0928,.040),(.050,-.0928,.040),(.050,-.0928,.140),(-.050,-.0928,.140)]
me=bpy.data.meshes.new('Photo fan face quad'); me.from_pydata(verts,[],[(0,1,2,3)]); me.materials.append(pm)
disk=bpy.data.objects.new('Photo-mapped NF-P12 visible rotor face',me); bpy.context.collection.objects.link(disk)
uv=me.uv_layers.new(name='Photo crop UV')
for li,coord in enumerate(((0,0),(1,0),(1,1),(0,1))): uv.data[li].uv=coord
# rear/center 140 mm fan geometry, simple swept 7-blade rotor, entirely modeled
fan_frame('NF-P14 140mm center fan',.000,.140,beige)
zc=.090
cyl_y('NF-P14 rotor hub',(0,.000,zc),.016,.018,brown,48)
# swept paddle blades with extruded perimeter and smooth visual silhouette
for k in range(7):
    a0=2*pi*k/7
    # three angular stations, inner-to-outer trailing/leading edges
    r0,r1=.014,.061
    pts=[]
    for r,aoff in ((r0,-.14),(r1,-.30),(r1,-.16),(r0,.035)):
        a=a0+aoff; pts.append((r*cos(a),r*sin(a)))
    verts=[(x,-.009,z+zc) for x,z in pts]+[(x,.009,z+zc) for x,z in pts]
    faces=[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
    me=bpy.data.meshes.new('Curved fan blade mesh'); me.from_pydata(verts,[],faces); me.materials.append(brown); ob=bpy.data.objects.new(f'NF-P14 swept blade {k+1}',me); bpy.context.collection.objects.link(ob); bevel(ob,.00045,2)
# geometric rear frame supports and hub details
for i in range(4):
    a=2*pi*i/4
    curve('Fan radial support',( ( .017*cos(a),.008,.017*sin(a)),(.063*cos(a),.008,.063*sin(a))),.0012,beige)
# Wire clips over both towers, formed as spring-steel U loops.
for y in (-.065,.065):
    for side in (-1,1):
        x=side*.069
        pts=[(x,y-.019,.133),(x,y-.018,.149),(x,y,.154),(x,y+.018,.149),(x,y+.020,.133),(x,y+.020,.103)]
        curve('Spring steel fan retention clip',pts,.0008,steel)
# fan cables with small 4-pin housings, routing to rear edge
for x in (-.049,.050):
    pts=[(x,-.058,-.040),(x-.006,-.048,-.050),(x-.013,-.020,-.050),(x-.016,.018,-.050),(x-.015,.058,-.046)]
    curve('PWM fan cable',pts,.0012,black)
    box('4-pin PWM connector',(x-.015,.059,-.046),(.009,.008,.006),black,.001)
    # latch/shell detail
    box('PWM connector relief',(x-.015,.062,-.046),(.003,.002,.002),steel,.0003)
# tower top U-pipe caps and mounting tabs
for i in range(6):
    x=-.045+i*.018
    cyl_y('Heatpipe soldered cap',(x,.046,.147),.0022,.003,al,20)
# tiny fin-tip tabs on upper edges at a few points
for y in (-.020,.027):
    for x in (-.055,0,.055): box('Fin stack top bridge',(x,y,.1455),(.007,.044,.001),steel,.0002)
# Set object origins/scale and clear modifiers for exported candidates while preserving source stack.
# Display stage only for source render, all under render-only collection.
scene_coll=bpy.context.scene.collection
render_coll=bpy.data.collections.new('RENDER ONLY - studio backdrop and lights'); scene_coll.children.link(render_coll)
def move_to_render(o):
    for c in list(o.users_collection): c.objects.unlink(o)
    render_coll.objects.link(o)
# stage platform
stage_mat=mat('Render-only graphite cyclorama',(.055,.065,.075),.18,.33)
stage=box('Render-only presentation plinth',(0,0,-.013),(.205,.205,.020),stage_mat,.006); move_to_render(stage)
# camera helper
def aim(o,p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
def add_area(name,loc,power,size,color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size; data.color=color; o=bpy.data.objects.new(name,data); render_coll.objects.link(o); o.location=loc; aim(o,(0,0,.075)); return o
add_area('Large soft key',(.22,-.23,.30),4,.23,(1.0,.84,.68))
add_area('Cool fill',(-.20,-.12,.18),2.5,.20,(.70,.82,1.0))
add_area('Rear rim',(.03,.22,.25),4.5,.16,(1.0,.93,.80))
camd=bpy.data.cameras.new('Studio camera'); cam=bpy.data.objects.new('Studio camera',camd); render_coll.objects.link(cam); sc.camera=cam; camd.lens=58
sc.render.engine='BLENDER_EEVEE'; sc.eevee.taa_render_samples=12
sc.render.resolution_x=1000; sc.render.resolution_y=800; sc.render.resolution_percentage=100
sc.render.image_settings.file_format='PNG'; sc.render.film_transparent=False
sc.world.color=(.06,.06,.06)
sc.view_settings.view_transform='AgX'
# Set renders then hide studio from GLB export
render_outputs=[]
for tag,loc in [('front',(.08,-.42,.15)),('three-quarter',(.30,-.34,.22)),('rear',(-.08,.42,.15))]:
    cam.location=loc; aim(cam,(0,0,.078)); sc.render.filepath=os.path.join(ROOT,f'nhd14-{tag}.png'); bpy.ops.render.render(write_still=True); render_outputs.append(sc.render.filepath)
# Save editable source with render rig present and original/full source photo packed
bpy.ops.wm.save_as_mainfile(filepath=OUT)
# Export GLB only actual cooler meshes, excluding plinth/render rig. Mesh and curve objects are converted via GLB exporter.
export_obs=[o for o in bpy.context.scene.objects if o.type in {'MESH','CURVE'} and o not in render_coll.objects[:]]
# Export selection
bpy.ops.object.select_all(action='DESELECT')
for o in export_obs: o.select_set(True)
bpy.context.view_layer.objects.active=export_obs[0]
bpy.ops.export_scene.gltf(filepath=GLB,export_format='GLB',use_selection=True,export_apply=True,export_texcoords=True,export_normals=True,export_materials='EXPORT',export_cameras=False,export_lights=False)
print('SAVED',OUT,GLB,'render',render_outputs)
