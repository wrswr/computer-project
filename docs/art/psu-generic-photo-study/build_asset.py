import bpy, math, os
from mathutils import Vector
from math import sin, cos, pi

OUT = os.path.dirname(os.path.abspath(__file__))
os.makedirs(OUT, exist_ok=True)
# Clean scene
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
for d in bpy.data.materials: bpy.data.materials.remove(d)
scene=bpy.context.scene
scene.unit_settings.system='METRIC'; scene.unit_settings.scale_length=1.0

# Materials

def mat(name, color, metallic=0.0, rough=0.5):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF'); p.inputs['Base Color'].default_value=(*color,1); p.inputs['Metallic'].default_value=metallic; p.inputs['Roughness'].default_value=rough
    return m
shell=mat('M_PowderCoated_PaleGold',(0.29,0.22,0.065),.18,.58)
edge=mat('M_Champagne_Edge',(0.56,.49,.25),.78,.29)
black=mat('M_Black_Polymer',(.018,.022,.026),.06,.36)
fanmat=mat('M_Fan_Blades',(.035,.041,.044),.1,.44)
steel=mat('M_Grille_Steel',(.46,.49,.49),.88,.22)
red=mat('M_Voltage_Tab',(.65,.035,.02),.12,.32)
slot=mat('M_Recess',(.006,.009,.012),.05,.53)
cordred=mat('M_Cable_Red',(.52,.028,.016),.02,.54)
cordyellow=mat('M_Cable_Yellow',(.72,.48,.06),.02,.54)
cordblack=mat('M_Cable_Black',(.018,.02,.023),.02,.56)
cordorange=mat('M_Cable_Orange',(.72,.14,.025),.02,.54)
# Subtle generated roughness texture for the painted shell. It contains no source photograph.
import random
random.seed(308)
rough_img=bpy.data.images.new('T_Powdercoat_Roughness_128',width=128,height=128,alpha=False)
rough_pixels=[]
for _ in range(128*128):
    v=0.58 + random.uniform(-0.035,0.035)
    rough_pixels.extend((v,v,v,1.0))
rough_img.pixels[:]=rough_pixels
rough_img.colorspace_settings.name='Non-Color'
rough_img.pack()
rough_node=shell.node_tree.nodes.new('ShaderNodeTexImage'); rough_node.name='T_Powdercoat_Roughness_128'; rough_node.image=rough_img
shell.node_tree.links.new(rough_node.outputs['Color'],shell.node_tree.nodes.get('Principled BSDF').inputs['Roughness'])

# All meshes use an approximate compact ATX envelope, 150 x 140 x 86 mm.
W,D,H=.150,.140,.086

def cube(name, loc, scale, material, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc); o=bpy.context.object; o.name=name; o.dimensions=scale; bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    if material: o.data.materials.append(material)
    if bevel:
        mod=o.modifiers.new('Small formed-edge radius','BEVEL'); mod.width=min(bevel,min(scale)*.22); mod.segments=3; mod.limit_method='ANGLE'
        mod=o.modifiers.new('Weighted corner normals','WEIGHTED_NORMAL'); mod.keep_sharp=True
    return o

def cyl(name, loc, radius, depth, material, axis='Y', verts=24):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc); o=bpy.context.object; o.name=name
    if axis=='Y': o.rotation_euler[0]=pi/2
    if axis=='X': o.rotation_euler[1]=pi/2
    if material: o.data.materials.append(material)
    return o

def curve(name, pts, bevel, material, cyclic=False):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='3D'; cu.resolution_u=1; cu.bevel_depth=bevel; cu.bevel_resolution=2
    sp=cu.splines.new('POLY'); sp.points.add(len(pts)-1)
    for p,co in zip(sp.points,pts): p.co=(*co,1)
    sp.use_cyclic_u=cyclic
    ob=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(ob); ob.data.materials.append(material); return ob

# Chassis and folded seams
body=cube('PSU_OuterShell_150x140x86mm',(0,0,H/2),(W-.004,D-.004,H-.004),shell,.003)
for y in (-.0685,.0685):
    # perimeter screw heads on both end plates
    for x in (-.063,.063):
      for z in (.010,.076):
        cyl('EndPlate_Screw', (x,y,z),.0027,.0015,steel,'Y',12)

# A restrained rolled seam follows the upper housing lip. Four fastener heads sit just inboard.
curve('TopFold_Seam',[(-.067,-.062,.08405),(.067,-.062,.08405),(.067,.062,.08405),(-.067,.062,.08405)],.00018,mat('M_Fold_Seam',(.16,.12,.035),.32,.62),True)
for sx in (-.063,.063):
    for sy in (-.058,.058):
        cyl('TopPanel_Screw',(sx,sy,.08410),.0017,.0008,steel,'Z',16)

# Top/side ventilation slots as inset dark narrow apertures on +X side
for i in range(5):
    z=.023+i*.010
    cube('SideVent_Recess',(W/2-.0008,-.026,z),(.0015,.036,.0032),slot,.001)

# Shared through-fan visible on each end, approx 80 mm. Rings and radial grille wires.
def fan_face(y, frontsign):
    x0=-.030; z0=.043
    # fan frame square, raised rim
    cube('Fan_Frame',(x0,y,z0),(.083,.003,.083),black,.003)
    # fan visible rotor/backplate at deeper layer
    cyl('Fan_Hub',(x0,y+frontsign*.005,z0),.012,.003,fanmat,'Y',32)
    # approximate seven broad blades as curved polygon patches
    for k in range(7):
        a=2*pi*k/7
        r1=.011; r2=.034
        coords=[]
        for rr,aa in [(r1,a-.19),(r2,a+.08),(r2,a+.38),(r1,a+.30)]:
            coords.append((x0+rr*cos(aa), y+frontsign*.006, z0+rr*sin(aa)))
        me=bpy.data.meshes.new('Fan blade mesh'); me.from_pydata(coords,[],[(0,1,2,3)]); me.materials.append(fanmat)
        uv=me.uv_layers.new(name='UVMap')
        for loop in me.loops:
            vx,vz=coords[loop.vertex_index][0],coords[loop.vertex_index][2]
            uv.data[loop.index].uv=((vx-x0)/.08+.5,(vz-z0)/.08+.5)
        ob=bpy.data.objects.new('Fan_Blade_7Vane',me); bpy.context.collection.objects.link(ob)
    # circular wire rings and orthogonal brace bars in face plane
    for r in (.017,.027,.037):
        pts=[(x0+r*cos(2*pi*j/96),y+frontsign*.009,z0+r*sin(2*pi*j/96)) for j in range(96)]
        curve('Fan_Grille_Ring',pts,.00075,steel,True)
    for ang in (pi/4,3*pi/4):
        pts=[]
        for j in range(25):
            rr=-.0395 + .079*j/24
            pts.append((x0+rr*cos(ang),y+frontsign*.009,z0+rr*sin(ang)))
        curve('Fan_Grille_Crossbar',pts,.00105,steel)
    for dx in (-.036,.036):
      for dz in (-.036,.036):
        cyl('Fan_Grille_Fastener',(x0+dx,y+frontsign*.0002,z0+dz),.0024,.0015,steel,'Y',12)

# Opposite ends show a through fan, matching the reference pair's two angles.
fan_face(-D/2-.0002,-1)
fan_face(D/2+.0002,1)

# AC inlet / rocker / red selector on left end (y=-D/2)
y=-D/2-.002
# bezel
cube('IEC_Inlet_Bezel',(.052,-.0705,.020),(.040,.003,.026),black,.0005)
cube('IEC_Inlet_Inner',(.052,-.0727,.020),(.032,.0012,.015),mat('M_IEC_Inner',(.10,.11,.11),.42,.35),.0003)
# Three dark visual cavities only; no pinout or conductor assignment is implied.
for dx,dz,w,h in ((-.009,0,.003,.008),(.009,0,.003,.008),(0,.004,.003,.003)):
    cube('IEC_Visual_Cavity',(.052+dx,-.07355,.020+dz),(w,.00055,h),slot,.00015)
# three simplified contact slots, no electrical pinout claims
# Pin cavities intentionally omitted to avoid implying connector pin assignment.
# rocker switch bezel on opposite end area
cube('Rocker_Bezel',(.052,-.0705,.058),(.030,.003,.028),black,.0005)
cube('Rocker_Switch',(.052,-.073,.058),(.022,.003,.020),fanmat,.0005)
# voltage selector red recessed panel
cube('VoltageSelector_Bezel',(.052,-.0705,.040),(.020,.003,.010),black,.0005)
cube('VoltageSelector_RedTab',(.052,-.0725,.040),(.011,.002,.005),red,.0004)
# Panel screws are represented by the visible perimeter hardware on the fan frame.

# Cable exit at opposite end with grommet, bundled jacket and individual conductors.
y=D/2+.003
cyl('Cable_Grommet',(0.045,.0695,.039),.016,.004,black,'Y',32)
# common braided sleeve bend
curve('Cable_Bundle_Sleeve',[(.045,y+.003,.039),(.050,.078,.037),(.058,.095,.031),(.067,.110,.020),(.071,.128,.010)],.0075,black)
# conductors fan out; do not imply connector/pin assignment
colors=[cordred,cordyellow,cordblack,cordorange,cordblack,cordred,cordyellow,cordblack]
for i,m in enumerate(colors):
    off=(i-3.5)*.0030
    pts=[(.045+off,.0715,.039+off),(.050+off,.080,.037+off),(.057+off,.096,.029+off),(.066+off,.111,.019+off),(.073+off,.130,.014+off)]
    curve('Insulated_Lead',pts,.0011,m)
# No terminating plugs/pin sequencing are depicted, ends are tucked/neutral.


# Render stage
floor_mat=mat('M_StudioFloor',(.055,.070,.084),.05,.72)
cube('Studio_Ground',(0,0,-.012),(.8,.8,.02),floor_mat,.005)
world=bpy.data.worlds.new('Soft neutral studio') if not bpy.data.worlds else bpy.data.worlds[0]
scene.world=world; world.use_nodes=True; world.node_tree.nodes['Background'].inputs[0].default_value=(.12,.15,.18,1); world.node_tree.nodes['Background'].inputs[1].default_value=.28

def area(name,loc,power,color,size,target):
    data=bpy.data.lights.new(name,'AREA'); ob=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(ob); ob.location=loc; data.energy=power; data.color=color; data.shape='DISK'; data.size=size; ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
area('Key',(0.22,-.20,.30),7,(1,.85,.66),.24,(0,0,.04))
area('Fill',(-.20,-.02,.19),4,(.68,.80,1),.22,(0,0,.04))
area('Rim',(0,.22,.27),8,(1,.90,.72),.19,(0,0,.04))

def camera(name, loc, target, lens=52):
    data=bpy.data.cameras.new(name); ob=bpy.data.objects.new(name,data); bpy.context.collection.objects.link(ob); ob.location=loc; data.lens=lens; ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler(); scene.camera=ob

def render_file(filename, loc, target, resolution=(1200,900)):
    if os.environ.get('SKIP_RENDER') == '1': return
    only=os.environ.get('RENDER_ONLY')
    if only and filename != only: return
    camera('Camera_'+filename,loc,target)
    scene.render.engine='CYCLES'; scene.cycles.samples=16; scene.cycles.use_denoising=True; scene.view_settings.view_transform='AgX'; scene.view_settings.look='AgX - Medium High Contrast'
    scene.render.resolution_x=resolution[0];scene.render.resolution_y=resolution[1];scene.render.resolution_percentage=100
    scene.render.image_settings.file_format='PNG';scene.render.film_transparent=False;scene.render.filepath=os.path.join(OUT,filename)
    bpy.ops.render.render(write_still=True)

# Product hero, cable end, AC end.
render_file('psu-hero.png',(.21,-.22,.19),(0,0,.040))
render_file('psu-cable-fan-face.png',(0,.36,.115),(0,.070,.042))
render_file('psu-ac-fan-face.png',(0,-.36,.115),(0,-.070,.042))

# Save editable source with camera/lights; export only object collection, excluding stage/camera/lights.
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT,'psu-generic-photo-study.blend'))
# select intended model pieces, not presentation ground/cameras/lights
bpy.ops.object.select_all(action='DESELECT')
for ob in bpy.data.objects:
    if ob.type in {'MESH','CURVE'} and not ob.name.startswith('Studio_Ground'):
        ob.select_set(True)
    else: ob.select_set(False)
# Export selected objects as GLB with embedded materials; glTF triangulates on export.
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT,'psu-generic-photo-study.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_cameras=False, export_lights=False)
print('DONE',OUT)
