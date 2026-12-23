"""Independent illustrative Dell Latitude 7490 60 Wh battery."""
import bpy, math
from pathlib import Path
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version=0
s=bpy.context.scene; s.render.threads_mode='FIXED'; s.render.threads=2
s.unit_settings.system='METRIC'
parts=bpy.data.collections.new('Battery parts'); s.collection.children.link(parts)
def material(n,c,metal=0,r=.5):
    m=bpy.data.materials.new(n); m.diffuse_color=(*c,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1); p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=r
    return m
case=material('Black moulded polymer',(.018,.020,.023))
rim=material('Shell seam',(.007,.008,.009))
foil=material('Pouch laminate',(.34,.37,.39),.78,.32)
board=material('Protection PCB',(.016,.066,.044))
wire=material('Cable insulation',(.023,.026,.029))
red=material('Red insulation',(.22,.022,.014))
gold=material('Contact metal',(.55,.36,.13),.8,.3)
label=material('Printed label',(.035,.038,.040))
ink=material('Label print',(.61,.63,.62))
def box(n,loc,dim,m,bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1,location=tuple(x*.001 for x in loc))
    o=bpy.context.object; o.name=n; o.dimensions=tuple(x*.001 for x in dim)
    bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
    for c in list(o.users_collection): c.objects.unlink(o)
    parts.objects.link(o); o.data.materials.append(m)
    if bevel:
        b=o.modifiers.new('Mould radius','BEVEL'); b.width=bevel*.001; b.segments=3
        o.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
    return o
box('Lower enclosure',(0,0,-2.2),(238,95.9,1.4),case,.65)
box('Perimeter seam',(0,0,-1.25),(237,95,.55),rim,.25)
lid=box('Removable illustration lid',(0,0,1.35),(238,95.9,3.1),case,1.2)
for x in (-111,111):
    box('Mounting ear',(x,46,-1.5),(13,12,2),case,.7)
    bpy.ops.mesh.primitive_torus_add(major_radius=.0025,minor_radius=.0007,
        location=(x*.001,.049,-.0003),major_segments=24,minor_segments=8)
    o=bpy.context.object; o.name='Mounting eyelet'; o.data.materials.append(foil)
    for c in list(o.users_collection): c.objects.unlink(o)
    parts.objects.link(o)
for i in range(4):
    x=-85.5+i*57
    box('Illustrative pouch '+str(i+1),(x,0,-.45),(55,88,1.6),foil,.7)
box('Protection board',(0,43,-.35),(70,7,1.4),board,.4)
def cable(name,points,m,r=.45):
    c=bpy.data.curves.new(name,'CURVE'); c.dimensions='3D'; c.resolution_u=12
    c.bevel_depth=r*.001; c.bevel_resolution=2
    sp=c.splines.new('BEZIER'); sp.bezier_points.add(len(points)-1)
    for p,co in zip(sp.bezier_points,points):
        p.co=tuple(v*.001 for v in co); p.handle_left_type='AUTO'; p.handle_right_type='AUTO'
    o=bpy.data.objects.new(name,c); parts.objects.link(o); c.materials.append(m)
for i in range(6):
    y=42+i*1.1
    cable('Illustrative harness '+str(i),[(25,y,-.2),(35,y+4,0),(43,55+i*.9,0),(48,62+i*.9,0)],red if i==0 else wire)
box('Harness plug',(52,65,0),(10,8,3.6),case,.6)
box('Plug latch',(52,65,2),(5,5,.8),rim,.25)
for i in range(6): box('Illustrative contact',(57,62.5+i,0),(.3,.6,1.2),gold)
for o in list(parts.objects):
    if o.type=='CURVE':
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
        bpy.context.view_layer.objects.active=o
        bpy.ops.object.convert(target='MESH')
# Candidate shell refinement: stepped perimeter seam, thin folded lip and shallow retention tabs.
box('Lid seam shadow front',(0,-47.75,-.35),(222,.55,1.1),rim,.18)
box('Lid seam shadow rear',(0,47.75,-.35),(222,.55,1.1),rim,.18)
for x in (-117,117): box('Lid seam shadow end',(x,0,-.35),(.55,88,1.1),rim,.18)
# Moulded perimeter returns suggest a two-shell enclosure without claiming exact internal ribs.
for x in (-113,113):
    box('Folded side return',(x,0,-.15),(1.0,82,1.0),case,.28)
for y in (-43,43):
    box('Folded end return',(0,y,-.15),(218,1.0,1.0),case,.28)
# Small retaining tabs and screw-boss collars remain illustrative and do not encode thread geometry.
for x in (-111,111):
    box('Mount ear shoulder',(x,46,-.7),(15,13,1.1),rim,.45)
    box('Mount ear top lip',(x,46,.15),(12,10,.65),case,.32)
# Cable strain relief, separate from the unverified connector contact assignment.
box('Harness strain relief',(47,59,-.1),(8,11,4.2),wire,1.1)
box('Connector shell collar',(53,65,-.1),(8.5,9,4.4),rim,.65)
box('Label field',(-10,0,2.96),(118,55,.12),label,.05)
def mark(body,x,y,size):
    c=bpy.data.curves.new('Print','FONT'); c.body=body; c.size=size*.001; c.materials.append(ink)
    o=bpy.data.objects.new(body,c); parts.objects.link(o); o.location=(x*.001,y*.001,.00306)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target='MESH')
mark('60 Wh  |  4 cell',-62,13,5)
mark('7.6 V  /  Li-ion',-62,4,3.3)
mark('LATITUDE 7490  -  STUDY',-62,-5,2.7)
mark('Do not puncture',-62,-14,2.5)
def aim(o): o.rotation_euler=(-o.location).to_track_quat('-Z','Y').to_euler()
for pos,power,size in [((.04,-.12,.20),1.5,.18),((-.14,.08,.12),1,.13),((.1,.12,.10),.5,.12)]:
    d=bpy.data.lights.new('Softbox','AREA'); d.energy=power; d.size=size
    o=bpy.data.objects.new('Softbox',d); s.collection.objects.link(o); o.location=pos; aim(o)
d=bpy.data.cameras.new('Camera'); d.type='ORTHO'; d.ortho_scale=.33; d.clip_start=.001
cam=bpy.data.objects.new('Camera',d); s.collection.objects.link(cam); s.camera=cam
cam.location=(.10,-.17,.29); aim(cam)
s.render.engine='CYCLES'; s.cycles.samples=12; s.cycles.use_denoising=True
s.render.resolution_x=900; s.render.resolution_y=650; s.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=str(out/'battery-kg7vf-detail.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in parts.objects: o.select_set(True)
bpy.context.view_layer.objects.active=lid
bpy.ops.export_scene.gltf(filepath=str(out/'battery-kg7vf-detail.glb'),export_format='GLB',use_selection=True,export_apply=True)
for name,pos in [('angle',(.10,-.17,.29)),('top',(0,0,.4)),('cutaway',(.10,-.17,.29))]:
    cam.location=pos
    if name=='top': cam.rotation_euler=(0,0,0)
    else: aim(cam)
    if name=='cutaway':
        for o in parts.objects:
            if o.name.startswith(('Removable illustration lid','Label field')) or o.type=='MESH' and o.name.startswith(('60 Wh','7.6 V','LATITUDE','Do not')): o.hide_render=True
    s.render.filepath=str(out/(name+'-candidate.png')); bpy.ops.render.render(write_still=True)
