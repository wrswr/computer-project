"""Original SN580-inspired 1 TB M.2 study. Blender 5.x; metres.
Run blender -b -t 2 --python-exit-code 1 -P build.py
"""
from pathlib import Path
from math import pi, sin, cos
import bpy
from mathutils import Matrix, Vector

out = Path(__file__).resolve().parent
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
bpy.context.preferences.filepaths.save_version = 0
scene = bpy.context.scene
asset = bpy.data.collections.new('SN580 components')
studio = bpy.data.collections.new('Studio')
scene.collection.children.link(asset)
scene.collection.children.link(studio)

def mat(name, color, metal, rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    return m

pcb=mat('Black solder mask',(.014,.020,.025),.12,.48)
edge=mat('Fibreglass edge',(.18,.14,.075),.05,.59)
gold=mat('Contact gold',(.70,.43,.13),.86,.25)
trace=mat('Subtle mask traces',(.027,.038,.044),.23,.43)
chip=mat('Moulded epoxy',(.019,.021,.024),.05,.58)
cer=mat('Ceramic passives',(.25,.18,.10),.08,.46)
tin=mat('Tin solder',(.42,.44,.46),.82,.30)
blue=mat('Blue label ink',(.008,.055,.46),.03,.42)
paper=mat('Graphite label',(.025,.032,.046),.04,.48)
ink=mat('Label print',(.72,.80,.87),.04,.50)

def mesh(name,verts,faces,material):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces); data.materials.append(material); data.update()
    ob=bpy.data.objects.new(name,data); asset.objects.link(ob); return ob

def solid(name,outline,z0,z1,material):
    n=len(outline)
    return mesh(name,[(x,y,z) for z in (z0,z1) for x,y in outline],
        [tuple(reversed(range(n))),tuple(range(n,2*n))]+
        [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)],material)

def box(name,x,y,z,sx,sy,sz,material,bevel=0):
    ob=solid(name,[(x-sx/2,y-sy/2),(x+sx/2,y-sy/2),(x+sx/2,y+sy/2),(x-sx/2,y+sy/2)],z-sz/2,z+sz/2,material)
    if bevel:
        b=ob.modifiers.new('Edge chamfer','BEVEL'); b.width=bevel; b.segments=2
        ob.modifiers.new('Face normals','WEIGHTED_NORMAL')
    return ob

# Connector at -X, retention semicircle at +X. Same M.2 basis as V4.2.
outline=[(-.04,-.011),(.0395,-.011),(.04,-.0105),(.04,-.0015)]
outline += [(.04-.0015*sin(pi*i/24),-.0015*cos(pi*i/24)) for i in range(1,25)]
outline += [(.04,.0105),(.0395,.011),(-.04,.011),(-.04,-.0065),(-.0374,-.0065),(-.0374,-.0083),(-.04,-.0083)]
board=solid('2280 PCB',outline,-.0004,.0004,pcb)
board.data.materials.append(edge)
for face in list(board.data.polygons)[2:]: face.material_index=1
b=board.modifiers.new('PCB edge bevel','BEVEL'); b.width=.000035; b.segments=2
board.modifiers.new('PCB normals','WEIGHTED_NORMAL')

# M-key edge contacts, separated by the physical notch.
v=[]; f=[]
for side in (-1,1):
    for i in range(75):
        y=-.0093+i*.00025
        if -.00865<y<-.00615: continue
        k=len(v); z=side*.000414
        v += [(-.03975,y-.000078,z),(-.0368,y-.000078,z),(-.0368,y+.000078,z),(-.03975,y+.000078,z)]
        f.append(tuple(k+j for j in ((0,1,2,3) if side>0 else (3,2,1,0))))
mesh('Gold edge fingers',v,f,gold)
# Plated half-ring around retention cutout.
v=[]; f=[]
for side in (-1,1):
    for i in range(24):
        k=len(v); a=pi*i/24; c=pi*(i+1)/24; z=side*.000417
        v += [( .04-r*sin(t),-r*cos(t),z) for r,t in ((.0015,a),(.0023,a),(.0023,c),(.0015,c))]
        f.append((k,k+1,k+2,k+3) if side>0 else (k+3,k+2,k+1,k))
mesh('Retention plated rim',v,f,gold)

# Single-sided component layout informed by the 1 TB reference photographs.
box('Controller package',-.027,.001,.00108,.010,.012,.00135,chip,.00017)
box('NAND package',.020,.0003,.00118,.014,.017,.00155,chip,.00019)
box('Power management IC',-.022,-.0078,.00085,.0042,.0033,.00085,chip,.00010)
for x0,y0,cols,rows in ((-.033,.008,7,1),(-.030,-.0078,5,2),(.011,.0094,8,1),(.011,-.0094,8,1),(.030,-.0085,4,2)):
    for i in range(cols):
        for j in range(rows):
            x=x0+i*.0011; y=y0+j*.0009
            box('SMD ceramic',x,y,.00064,.00072,.00042,.00040,cer,.000045)
            for dx in (-.00036,.00036):
                box('SMD termination',x+dx,y,.00064,.00016,.00043,.00041,tin,.000025)

# Restrained routed tracks on exposed mask and rear, combined in two meshes.
def routes(name,segments,z):
    v=[]; f=[]
    for x1,y1,x2,y2,w in segments:
        dx=x2-x1; dy=y2-y1; length=(dx*dx+dy*dy)**.5
        if not length: continue
        ox=-dy/length*w/2; oy=dx/length*w/2; k=len(v)
        v += [(x1+ox,y1+oy,z),(x1-ox,y1-oy,z),(x2-ox,y2-oy,z),(x2+ox,y2+oy,z)]
        f.append((k,k+1,k+2,k+3))
    mesh(name,v,f,trace)
segments=[]
for i in range(28):
    y=-.009+i*.00064
    if -.0088<y<-.0060: continue
    segments += [(-.0365,y,-.034,y,.000065),(-.034,y,-.0325,y*.72,.000065)]
routes('Front fanout',segments,.00042)
segments=[]
for i in range(42):
    y=-.0095+i*.00045
    segments += [(-.0365,y,-.028,y,.000060),(-.028,y,-.020,y*.68,.000060),
                 (-.020,y*.68,.028,y*.68,.000060)]
routes('Rear mask routing',segments,-.00042)

# Thin label, with original simplified lettering rather than copied artwork.
box('Label backing',-.0025,0,.00049,.026,.019,.00013,paper,.00035)
box('Blue label strip',-.012,0,.000565,.0065,.0185,.00004,blue,.00010)
def label(text,x,y,z,size,material):
    data=bpy.data.curves.new('Printed type','FONT'); data.body=text; data.size=size
    data.extrude=0; data.materials.append(material)
    ob=bpy.data.objects.new('Label '+text[:14],data); asset.objects.link(ob); ob.location=(x,y,z)
    return ob
label('WD Blue',-.015,-.0002,.00060,.00105,ink)
label('SN580',-.015,-.0017,.00060,.0010,ink)
label('NVMe',-.015,-.0031,.00060,.00075,ink)
label('1TB',-.006,.0036,.00060,.0020,ink)
label('WDS100T3B0E',-.006,.0013,.00060,.0010,ink)
label('PCIe 4.0  NVMe',-.006,-.0005,.00060,.0009,ink)
label('3.3V DC',-.006,-.0022,.00060,.00085,ink)
mark=mat('Subdued package laser marking',(.080,.083,.083),.04,.60)
label('SANDISK',.014,.0018,.001965,.00105,mark)
label('NAND',.014,.0001,.001965,.00085,mark)
label('NVMe',-.030,.0018,.00177,.00085,mark)
for text,y in (('WDS100T3B0E',.004),('M.2  2280',.001),('94V-0',-.002)):
    ob=label(text,.020,y,-.000445,.00135,ink)
    ob.rotation_euler[1]=pi

# Export in the same V4.2 local coordinate basis used by the existing M.2 asset.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for ob in asset.objects:
    ev=ob.evaluated_get(deps); data=ev.to_mesh()
    if data is None: continue
    transform=basis @ ev.matrix_world
    remaps={}
    for p in data.polygons:
        if not data.materials: continue
        m=data.materials[p.material_index]; verts,faces=batches.setdefault(m.name,([],[]))
        remap=remaps.setdefault(m.name,{})
        face=[]
        for i in p.vertices:
            if i not in remap:
                remap[i]=len(verts); verts.append(tuple(transform @ data.vertices[i].co))
            face.append(remap[i])
        faces.append(face)
    ev.to_mesh_clear()
export_col=bpy.data.collections.new('Export batches')
scene.collection.children.link(export_col)
bpy.ops.object.select_all(action='DESELECT')
for name,(verts,faces) in batches.items():
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces); data.materials.append(bpy.data.materials[name]); data.update()
    ob=bpy.data.objects.new(name,data); export_col.objects.link(ob); ob.select_set(True)
    bpy.context.view_layer.objects.active=ob
bpy.ops.export_scene.gltf(filepath=str(out/'storage.glb'),export_format='GLB',use_selection=True,export_yup=True)
for ob in list(export_col.objects): bpy.data.objects.remove(ob,do_unlink=True)
bpy.data.collections.remove(export_col)

def aim(ob,point=(0,0,0)):
    ob.rotation_euler=(Vector(point)-ob.location).to_track_quat('-Z','Y').to_euler()
def area(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); studio.objects.link(ob); ob.location=pos; aim(ob)
def camera(name,pos,scale):
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); studio.objects.link(ob); ob.location=pos; aim(ob); return ob
area('Softbox',(.02,-.065,.10),.12,.07,(.91,.95,1))
area('Rim',(-.06,.03,.065),.075,.05,(1,.88,.72))
area('Fill',(.05,.05,.04),.045,.06,(.85,.93,1))
area('Rear softbox',(.01,.01,-.095),.12,.07,(.94,.97,1))
top=camera('Front', (0,-.0001,.15),.095)
angle=camera('Angle',(.055,-.075,.095),.10)
rear=camera('Rear',(0,.0001,-.15),.095)
scene.camera=angle
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=32
scene.cycles.use_denoising=True
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-0.7
bpy.ops.wm.save_as_mainfile(filepath=str(out/'sn580.blend'))
for cam,name in ((top,'front'),(angle,'angle'),(rear,'back')):
    scene.camera=cam; scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
