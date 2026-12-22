"""Kingston FURY Beast DDR4 study, one module of the two-DIMM kit."""
import bpy, math
from pathlib import Path
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version=0
s=bpy.context.scene; s.render.threads_mode='FIXED'; s.render.threads=2
s.unit_settings.system='METRIC'
parts=bpy.data.collections.new('DDR4 module'); s.collection.children.link(parts)
def mat(n,c,m,r):
    a=bpy.data.materials.new(n); a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    return a
pcb=mat('Black PCB',(.018,.024,.023),.1,.55)
gold=mat('Gold fingers',(.65,.40,.12),.82,.29)
alu=mat('Black anodised aluminium',(.026,.029,.033),.72,.36)
trim=mat('Machined graphite',(.064,.069,.075),.72,.33)
chip=mat('DRAM mould compound',(.018,.019,.021),.04,.51)
printmat=mat('Silver print',(.42,.44,.45),.4,.42)
def mesh(n,v,f,m):
    data=bpy.data.meshes.new(n); data.from_pydata([tuple(x*.001 for x in p) for p in v],[],f)
    data.materials.append(m); data.update()
    o=bpy.data.objects.new(n,data); parts.objects.link(o); return o
def bevel(o,r):
    b=o.modifiers.new('Edge radius','BEVEL'); b.width=r*.001; b.segments=2
    o.modifiers.new('Face normals','WEIGHTED_NORMAL')
def profile(n,poly,y0,y1,m,r=0):
    y0,y1=sorted((y0,y1))
    k=len(poly); v=[(x,y,z) for y in (y0,y1) for x,z in poly]
    f=[tuple(range(k)),tuple(reversed(range(k,2*k)))]
    f += [(i,i+k,(i+1)%k+k,(i+1)%k) for i in range(k)]
    o=mesh(n,v,f,m)
    if r: bevel(o,r)
    return o
def rect(n,x,y,z,w,d,h,m):
    return profile(n,[(x-w/2,z-h/2),(x+w/2,z-h/2),(x+w/2,z+h/2),(x-w/2,z+h/2)],y-d/2,y+d/2,m)
# Keyed lower edge and side retention cuts.
outline=[(-66.675,0),(-9.5,0),(-9.5,3.3),(-7.7,3.3),(-7.7,0),(66.675,0),
 (66.675,6),(64.7,6),(64.7,8.5),(66.675,8.5),(66.675,12),(64.7,12),
 (64.7,14.5),(66.675,14.5),(66.675,30),(-66.675,30),(-66.675,14.5),
 (-64.7,14.5),(-64.7,12),(-66.675,12),(-66.675,8.5),(-64.7,8.5),(-64.7,6),(-66.675,6)]
profile('Keyed DDR4 PCB',outline,-.6,.6,pcb,.08)
for side in (-1,1):
    # One mesh per side for the 144 contacts.
    v=[]; f=[]
    for i in range(144):
        x=-63.8+i*.89
        if -10<x<-7: continue
        k=len(v); y=side*.63
        v += [(x-.30,y,.45),(x+.30,y,.45),(x+.30,y,4.0),(x-.30,y,4.0)]
        f.append((k,k+1,k+2,k+3) if side<0 else (k+3,k+2,k+1,k))
    mesh('Contact fingers '+str(side),v,f,gold)
    for x in (-54,-43,-32,-21,14,25,36,47):
        rect('DRAM package',x,side*1.12,15,9.2,1.0,10,chip)
    rect('SPD package',-3,side*.95,12,3,.7,2,chip)
    # Independent aluminium spreader plates; angular crest follows the product silhouette.
    poly=[(-65,5),(65,5),(65,29.5),(51,29.5),(47,34),(-46,34),(-51,31),(-65,31)]
    profile('Heat spreader '+str(side),poly,side*2.0,side*3.15,alu,.32)
    for j in range(3):
        x=1+j*10
        profile('Angled machined relief',[(x,29),(x+3,29),(x+24,8),(x+21,8)],
                side*3.17,side*3.38,trim,.06)
    for j in range(4):
        x=-47+j*7
        profile('Crown rib',[(x,31),(x+3,31),(x+1,34),(x-2,34)],
                side*2.1,side*3.35,trim,.10)
rect('Spreader bridge',0,0,32,90,5.5,2,alu)
def text(body,x,z,size):
    c=bpy.data.curves.new('Print','FONT'); c.body=body; c.size=size*.001
    c.materials.append(printmat)
    o=bpy.data.objects.new(body,c); parts.objects.link(o)
    o.location=(x*.001,-.00319,z*.001); o.rotation_euler=(math.pi/2,0,0)
    bpy.ops.object.select_all(action='DESELECT'); o.select_set(True)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.convert(target='MESH')
text('FURY',-53,13,7)
text('BEAST',33,21,3.5)
text('DDR4',49,28,2.1)
def aim(o): o.rotation_euler=(Vector((0,0,.014))-o.location).to_track_quat('-Z','Y').to_euler()
for pos,power,size in [((.03,-.09,.12),1.5,.13),((-.10,.05,.10),1,.10),((.09,.07,.08),.6,.10)]:
    d=bpy.data.lights.new('Softbox','AREA'); d.energy=power; d.size=size
    o=bpy.data.objects.new('Softbox',d); s.collection.objects.link(o); o.location=pos; aim(o)
d=bpy.data.cameras.new('Camera'); d.type='ORTHO'; d.ortho_scale=.17; d.clip_start=.001
cam=bpy.data.objects.new('Camera',d); s.collection.objects.link(cam); s.camera=cam
cam.location=(.07,-.17,.10); aim(cam)
s.render.engine='CYCLES'; s.cycles.samples=12; s.cycles.use_denoising=True
s.render.resolution_x=1000; s.render.resolution_y=500; s.render.resolution_percentage=100
bpy.ops.wm.save_as_mainfile(filepath=str(out/'dimm.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in parts.objects: o.select_set(True)
bpy.context.view_layer.objects.active=next(iter(parts.objects))
bpy.ops.export_scene.gltf(filepath=str(out/'dimm.glb'),export_format='GLB',use_selection=True,export_apply=True)
for name,pos in [('angle',(.07,-.17,.10)),('front',(0,-.22,.014))]:
    cam.location=pos; aim(cam); s.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
