"""Original AM5 8600G teaching package, in metres. Blender -b -t 2."""
from pathlib import Path
from math import pi, sin, cos, hypot
import random, struct, zlib
import bpy
from mathutils import Vector, Matrix

out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)
scene=bpy.context.scene
scene.render.threads_mode='FIXED'
scene.render.threads=2
parts=bpy.data.collections.new('Editable 8600G package')
scene.collection.children.link(parts)

def mat(name, color, metal, rough):
    m=bpy.data.materials.new(name); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal
    p.inputs['Roughness'].default_value=rough
    return m

substrate=mat('Dark teal organic laminate',(.016,.043,.043),.08,.46)
laminate=mat('Laminate edge',(.10,.095,.061),.12,.56)
seal=mat('IHS adhesive',(.025,.026,.024),.02,.62)
nickel=mat('Nickel plated copper',(.40,.41,.40),.83,.47)
gold=mat('Gold LGA lands',(.62,.40,.14),.82,.30)
ceramic=mat('SMD ceramic',(.28,.21,.12),.03,.49)
tin=mat('Solder ends',(.46,.48,.47),.76,.32)
ink=mat('Laser etched marking',(.045,.048,.048),.22,.55)

# Original, portable roughness texture with fine directional machining grain.
rng=random.Random(8600)
n=512
rows=[]
for y in range(n):
    streak=rng.uniform(-8,8)
    rows.append(b'\0'+bytes(max(0,min(255,int(120+streak+rng.gauss(0,2)))) for _ in range(n)))
def chunk(kind, data):
    return struct.pack('!I',len(data))+kind+data+struct.pack('!I',zlib.crc32(kind+data)&0xffffffff)
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!2I5B',n,n,8,0,0,0,0))
png+=chunk(b'IDAT',zlib.compress(b''.join(rows),9))+chunk(b'IEND',b'')
(out/'nickel-roughness.png').write_bytes(png)
image=bpy.data.images.load(str(out/'nickel-roughness.png'),check_existing=True)
image.colorspace_settings.name='Non-Color'; image.pack()
tree=nickel.node_tree
tex=tree.nodes.new('ShaderNodeTexImage'); tex.image=image
tree.links.new(tex.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Roughness'])

def mesh(name, vertices, faces, material, bevel=0):
    data=bpy.data.meshes.new(name); data.from_pydata(vertices,[],faces)
    data.materials.append(material); data.update()
    uv=data.uv_layers.new(name='Package XY')
    for loop in data.loops:
        p=data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.x/.04+.5,p.y/.04+.5)
    obj=bpy.data.objects.new(name,data); parts.objects.link(obj)
    if bevel:
        b=obj.modifiers.new('Machined radius','BEVEL'); b.width=bevel; b.segments=3
        obj.modifiers.new('Surface normals','WEIGHTED_NORMAL')
    return obj

def rounded(poly, radius):
    result=[]
    for i,(x,y) in enumerate(poly):
        a=poly[i-1]; b=poly[(i+1)%len(poly)]
        da=hypot(a[0]-x,a[1]-y); db=hypot(b[0]-x,b[1]-y)
        d=min(radius,da*.35,db*.35)
        p=(x+(a[0]-x)*d/da,y+(a[1]-y)*d/da)
        q=(x+(b[0]-x)*d/db,y+(b[1]-y)*d/db)
        for j in range(5):
            t=j/4; u=1-t
            result.append((u*u*p[0]+2*u*t*x+t*t*q[0],u*u*p[1]+2*u*t*y+t*t*q[1]))
    return result

def prism(name, outline, z0, z1, material, bevel=0):
    area=sum(outline[i-1][0]*p[1]-p[0]*outline[i-1][1] for i,p in enumerate(outline))
    if area<0: outline=list(reversed(outline))
    count=len(outline)
    vertices=[(x*.001,y*.001,z) for z in (z0,z1) for x,y in outline]
    faces=[tuple(reversed(range(count))),tuple(range(count,2*count))]
    faces += [(i,(i+1)%count,(i+1)%count+count,i+count) for i in range(count)]
    return mesh(name,vertices,faces,material,bevel)

# 40 mm AM5 package with the small edge alignment recesses.
board=[(-20,-20),(-3.7,-20),(-3.5,-19.35),(-3,-19),(-2.4,-19.15),(-2,-20),
       (20,-20),(20,20),(-2,20),(-2.4,19.15),(-3,19),(-3.5,19.35),
       (-3.7,20),(-20,20)]
prism('Organic substrate',board,-.0006,.0006,substrate,.00006)
prism('Laminate edge layer',board,-.00049,-.00039,laminate)
# AM5-style lid, with exposed component windows along all four sides.
lid=[(-18.7,-18.7),(-12,-18.7),(-12,-15),(-2,-15),(-2,-18.7),(2,-18.7),
     (2,-15),(12,-15),(12,-18.7),(18.7,-18.7),(18.7,-12),(14.6,-12),
     (14.6,-4),(18.7,-4),(18.7,4),(14.6,4),(14.6,12),(18.7,12),
     (18.7,18.7),(12,18.7),(12,15),(2,15),(2,18.7),(-2,18.7),
     (-2,15),(-12,15),(-12,18.7),(-18.7,18.7),(-18.7,12),(-14.6,12),
     (-14.6,4),(-18.7,4),(-18.7,-4),(-14.6,-4),(-14.6,-12),(-18.7,-12)]
lid=rounded(lid,1.25)
prism('Lid adhesive seam',lid,.0006,.00077,seal,.000035)
prism('Machined nickel IHS',lid,.00077,.0039,nickel,.00032)

def boxes(name, items, material):
    v=[]; f=[]
    faces=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for (x,y,z),(w,h,d) in items:
        k=len(v); a,b,c=w/2,h/2,d/2
        v += [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
              (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)]
        f += [tuple(k+i for i in face) for face in faces]
    return mesh(name,v,f,material)

caps=[]; ends=[]
for side in (-1,1):
    for band in (-1,1):
        for row in range(4):
            for col in range(5):
                x=side*(.0157+col*.00074)
                y=band*(.0051+row*.00165)
                caps.append(((x,y,.00083),(.00043,.00105,.00038)))
                ends.append(((x,y,.00077),(.00048,.00122,.00024)))
    for row in range(3):
        for col in range(5):
            x=side*(.0032+col*.0017); y=-.0158-row*.00085
            caps.append(((x,y,.00083),(.00075,.00042,.00038)))
            ends.append(((x,y,.00077),(.00091,.00047,.00024)))
boxes('Exposed SMD capacitors',caps,ceramic)
boxes('SMD solder terminations',ends,tin)

# Flat underside lands, with a central keepout. The pattern is illustrative.
v=[]; f=[]
for row in range(42):
    for col in range(42):
        if row==20 or (row in (0,41) and col in (0,41)): continue
        x=(col-20.5)*.00090; y=(row-20.5)*.00090; z=-.00063
        k=len(v); d=.00025
        v += [(x-d,y-d,z),(x-d,y+d,z),(x+d,y+d,z),(x+d,y-d,z)]
        f.append((k,k+1,k+2,k+3))
mesh('Flat LGA lands',v,f,gold)
prism('Pin one triangle',[(-19.3,19.3),(-17.2,19.3),(-19.3,17.2)],.00060,.00064,gold)
prism('Underside orientation triangle',[(-19.8,19.8),(-18.9,19.8),(-19.8,18.9)],-.00067,-.00064,gold)

def label(body,x,y,size):
    data=bpy.data.curves.new('Laser text','FONT'); data.body=body
    data.size=size; data.align_x='CENTER'; data.materials.append(ink)
    obj=bpy.data.objects.new('Laser '+body,data); parts.objects.link(obj)
    obj.location=(x,y,.003905)
label('AMD',0,.006,.0030)
label('RYZEN',0,.001,.0045)
label('AMD Ryzen 5 8600G',0,-.0030,.00155)
label('100-000001237',0,-.0060,.00125)
label('TEACHING SAMPLE',0,-.0081,.00095)

def aim(obj,p):
    obj.rotation_euler=(Vector(p)-obj.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power
    data.size=size; data.color=color
    obj=bpy.data.objects.new(name,data); scene.collection.objects.link(obj)
    obj.location=pos; aim(obj,(0,0,0))
light('Soft key',(.025,-.065,.10),.9,.065,(.94,.97,1))
light('Rim',(-.06,.03,.065),.6,.045,(1,.88,.72))
light('Bottom fill',(.045,.04,-.07),.7,.055,(.85,.93,1))
camdata=bpy.data.cameras.new('Product camera'); camdata.type='ORTHO'
cam=bpy.data.objects.new('Product camera',camdata); scene.collection.objects.link(cam)
cam.location=(.065,-.075,.10); camdata.ortho_scale=.068; aim(cam,(0,0,0))
scene.camera=cam
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=16
scene.render.resolution_x=800; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-.7
bpy.ops.wm.save_as_mainfile(filepath=str(out/'ryzen-8600g.blend'))

# The runtime uses the same local axes and 6.35 scale as the V4.2 CPU.
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
batches={}
for obj in parts.objects:
    ev=obj.evaluated_get(deps); data=ev.to_mesh()
    if not data: continue
    transform=basis @ ev.matrix_world
    remaps={}
    for p in data.polygons:
        name=data.materials[p.material_index].name
        vertices,faces=batches.setdefault(name,([],[]))
        remap=remaps.setdefault(name,{})
        face=[]
        for i in p.vertices:
            if i not in remap:
                remap[i]=len(vertices); vertices.append(tuple(transform @ data.vertices[i].co))
            face.append(remap[i])
        faces.append(face)
    ev.to_mesh_clear()
export=bpy.data.collections.new('Runtime export'); scene.collection.children.link(export)
bpy.ops.object.select_all(action='DESELECT')
objects=[]
for name,(vertices,faces) in batches.items():
    data=bpy.data.meshes.new(name); data.from_pydata(vertices,[],faces)
    data.materials.append(bpy.data.materials[name]); data.update()
    uv=data.uv_layers.new(name='Package XY')
    for loop in data.loops:
        p=data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.x/(.04*6.35)+.5,p.z/(.04*6.35)+.5)
    obj=bpy.data.objects.new(name,data); export.objects.link(obj)
    obj.select_set(True); objects.append(obj)
bpy.context.view_layer.objects.active=objects[0]
bpy.ops.export_scene.gltf(filepath=str(out/'ryzen-8600g.glb'),export_format='GLB',use_selection=True,export_yup=True)
export.hide_render=True
for name,pos,scale in [('angle',(.065,-.075,.10),.068),('top',(0,0,.13),.060),
                       ('underside',(0,0,-.13),.060)]:
    cam.location=pos; camdata.ortho_scale=scale; aim(cam,(0,0,0))
    if name=='top': cam.rotation_euler=(0,0,0)
    if name=='underside': cam.rotation_euler=(pi,0,0)
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
