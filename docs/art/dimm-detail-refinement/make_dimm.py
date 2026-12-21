"""Create a two-DIMM candidate from the V4.2 source, preserving local axes."""
from pathlib import Path
import bpy, bmesh
from mathutils import Vector

out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=bpy.data.collections['memory']
originals=list(src.objects)
for ob in list(bpy.data.objects):
    if ob not in originals: bpy.data.objects.remove(ob,do_unlink=True)
for ob in originals:
    ob.location.x-=.42
    if ob.name.startswith(('Heat spreader plate','Heat spreader ribs','Spreader crown')):
        for v in ob.data.vertices:
            v.co.y*=.94
            if v.co.z<.0085:
                v.co.z+=.0012*max(0,min(1,(.0085-v.co.z)/.004))
        ob.data.update()
    if ob.name.startswith('DDR5 PCB'):
        x=sum(v.co.x for v in ob.data.vertices)/len(ob.data.vertices)
        yz=[(-.066675,0),(.0048,0),(.0048,.0052),(.0072,.0052),
            (.0072,0),(.066675,0),(.066675,.026),(-.066675,.026)]
        n=len(yz)
        old=ob.data
        me=bpy.data.meshes.new('Keyed PCB')
        me.from_pydata([(xx,y,z) for xx in (x-.00065,x+.00065) for y,z in yz],[],
            [tuple(reversed(range(n))),tuple(range(n,2*n))]+
            [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)])
        for m in old.materials: me.materials.append(m)
        bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces)); bm.to_mesh(me); bm.free()
        ob.data=me

base=bpy.data.collections.new('DIMM baseline')
candidate=bpy.data.collections.new('DIMM candidate')
rig=bpy.data.collections.new('DIMM studio')
for c in (base,candidate,rig): scene.collection.children.link(c)
for ob in originals:
    src.objects.unlink(ob); base.objects.link(ob)
    if not ob.name.startswith('DIMM edge fingers'):
        dup=ob.copy(); dup.data=ob.data.copy(); candidate.objects.link(dup)
base.hide_render=True; base.hide_viewport=True

def mat(name,col,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*col,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
gold=mat('Hard gold contacts',(.67,.42,.14),.86,.27)
chip=mat('Black epoxy packages',(.018,.022,.025),.03,.53)
cer=mat('Ceramic passives',(.24,.19,.12),.05,.48)
tin=mat('Tin solder',(.48,.51,.52),.82,.29)
def batch(name,items,material):
    verts=[]; faces=[]
    f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for (x,y,z),(w,h,d) in items:
        a,b,c=w/2,h/2,d/2; k=len(verts)
        verts.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                      (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        faces.extend(tuple(k+i for i in face) for face in f)
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(material); me.update()
    ob=bpy.data.objects.new(name,me); candidate.objects.link(ob)

fingers=[]; chips=[]; passives=[]; solder=[]
for x in (-.0095,.0095):
    for side in (-1,1):
        for i in range(144):
            y=-.0608+i*.00085
            if .0044<y<.0076: continue
            h=.0030 if i not in (0,143) else .0025
            fingers.append(((x+side*.00069,y,.00165),(.00006,.00052,h)))
        for i in range(8):
            y=-.0525+i*.015
            chips.append(((x+side*.00093,y,.0135),(.00050,.012,.008)))
        for i in range(15):
            y=-.056+i*.008
            passives.append(((x+side*.00090,y,.0069),(.00038,.0012,.00065)))
            solder.append(((x+side*.00085,y,.0069),(.00025,.0015,.0007)))
# Flat plated pads on the two PCB faces, with outward winding.
verts=[]; faces=[]
for (x,y,z),(_,h,d) in fingers:
    center=-.0095 if x<0 else .0095
    side=1 if x>center else -1
    k=len(verts)
    verts.extend([(x,y-h/2,z-d/2),(x,y+h/2,z-d/2),
                  (x,y+h/2,z+d/2),(x,y-h/2,z+d/2)])
    faces.append(tuple(k+i for i in ((0,1,2,3) if side>0 else (3,2,1,0))))
me=bpy.data.meshes.new('Keyed gold edge fingers'); me.from_pydata(verts,[],faces)
me.materials.append(gold); me.update()
ob=bpy.data.objects.new('Keyed gold edge fingers',me); candidate.objects.link(ob)
batch('DDR5 package bodies',chips,chip)
batch('Decoupling capacitors',passives,cer)
batch('Solder joints',solder,tin)
# Fine brushed finish in the editable render material. GLB retains PBR base values.
finish={}
for ob in candidate.objects:
    if ob.name.startswith(('Heat spreader plate','Heat spreader ribs')):
        for slot in ob.material_slots:
            old=slot.material
            if old.name not in finish:
                m=old.copy(); m.name=old.name+' brushed'
                finish[old.name]=m
                m.use_nodes=True
                nodes=m.node_tree.nodes; links=m.node_tree.links
                p=nodes.get('Principled BSDF')
                noise=nodes.new('ShaderNodeTexNoise'); noise.inputs['Scale'].default_value=180
                noise.inputs['Detail'].default_value=2
                bump=nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.12
                bump.inputs['Distance'].default_value=.000012
                links.new(noise.outputs['Fac'],bump.inputs['Height'])
                links.new(bump.outputs['Normal'],p.inputs['Normal'])
            slot.material=finish[old.name]
        if ob.name.startswith('Heat spreader plate'):
            # Relieve the inside face for the package bodies and thermal pad.
            center=sum(v.co.x for v in ob.data.vertices)/len(ob.data.vertices)
            dimm=-.0095 if center<0 else .0095
            side=1 if center>dimm else -1
            for v in ob.data.vertices:
                if abs(v.co.x-dimm)<.0009:
                    v.co.x+=side*.00065
            ob.data.update()
        bevel=ob.modifiers.new('Fine machined edge', 'BEVEL'); bevel.width=.00012; bevel.segments=2
        ob.modifiers.new('Weighted surface normals','WEIGHTED_NORMAL')

def aim(ob,p): ob.rotation_euler=(Vector(p)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    data=bpy.data.lights.new(name,'AREA'); data.energy=power; data.shape='DISK'; data.size=size; data.color=color
    ob=bpy.data.objects.new(name,data); rig.objects.link(ob); ob.location=pos; aim(ob,(0,0,.012))
def camera(name,pos,scale):
    data=bpy.data.cameras.new(name); data.type='ORTHO'; data.ortho_scale=scale
    ob=bpy.data.objects.new(name,data); rig.objects.link(ob); ob.location=pos; aim(ob,(0,0,.012))
light('Key',(.09,-.08,.16),6,.12,(.93,.96,1))
light('Rim',(-.08,.08,.10),4,.09,(1,.85,.68))
light('Fill',(.08,.10,.05),2,.10,(.85,.93,1))
camera('Angle',(.15,-.17,.12),.21)
camera('Edge',(.14,-.12,.045),.18)
camera('Top',(.001,0,.22),.19)
scene.camera=bpy.data.objects['Angle']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=650; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'
bpy.ops.wm.save_as_mainfile(filepath=str(out/'dimm-candidate.blend'))
