from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
cpu=bpy.data.collections['CPU candidate']; base=bpy.data.collections['CPU baseline']
scene.render.threads_mode='FIXED'; scene.render.threads=2
def project(mesh):
    uv=mesh.uv_layers.new(name='Package XY')
    for loop in mesh.loops:
        p=mesh.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.x/.04+.5,p.y/.04+.5)
for ob in cpu.objects:
    if ob.type=='MESH': project(ob.data)
for name,filename in [('Brushed nickel IHS','ihs-rough'),('Organic substrate deep green','substrate-rough')]:
    mat=bpy.data.materials[name]; tree=mat.node_tree
    im=bpy.data.images.load(str(out/(filename+'.png')),check_existing=True)
    im.colorspace_settings.name='Non-Color'; im.pack()
    node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
    tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Roughness'])
tree=bpy.data.materials['Brushed nickel IHS'].node_tree
im=bpy.data.images.load(str(out/'ihs-color.png'),check_existing=True); im.pack()
node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
# Exposed substrate perimeter copper lands, below the heat spreader.
verts=[]; faces=[]
for sign in (-1,1):
    for i in range(28):
        x=sign*.0186; y=-.016+i*.00115; k=len(verts)
        verts.extend([(x-.00028,y-.00012,.00062),(x+.00028,y-.00012,.00062),
                      (x+.00028,y+.00012,.00062),(x-.00028,y+.00012,.00062)])
        faces.append((k,k+1,k+2,k+3))
me=bpy.data.meshes.new('Perimeter lands'); me.from_pydata(verts,[],faces)
me.materials.append(bpy.data.materials['LGA plated lands']); me.update()
ob=bpy.data.objects.new('Perimeter lands',me); cpu.objects.link(ob); project(me)
# Laser marking on the heat spreader, generic teaching identification.
ink=bpy.data.materials.new('Laser etched graphite'); ink.use_nodes=True
shader=ink.node_tree.nodes.get('Principled BSDF')
shader.inputs['Base Color'].default_value=(.12,.13,.14,1)
shader.inputs['Metallic'].default_value=.65
shader.inputs['Roughness'].default_value=.48
for label,y,size in [('CPU',.001,.0048),('AM5  /  SAMPLE',-.002,.00145)]:
    curve=bpy.data.curves.new('Laser mark','FONT'); curve.body=label
    curve.size=size; curve.align_x='CENTER'; curve.materials.append(ink)
    obj=bpy.data.objects.new('Laser mark '+label,curve); cpu.objects.link(obj)
    obj.location=(0,y,.003905)
scene.view_settings.exposure=-.8
base.hide_render=False; cpu.hide_render=True
for version in ('before','after'):
    base.hide_render=version!='before'; cpu.hide_render=version!='after'
    for view in ('Top','Angle','Underside'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/(version+'-'+view.lower()+'.png'))
        bpy.ops.render.render(write_still=True)
base.hide_render=True; cpu.hide_render=False

# Separate socket reference, in the CPU package coordinate system.
socket=bpy.data.collections.new('Socket reference'); scene.collection.children.link(socket)
def material(name,color,metal,rough):
    m=bpy.data.materials.new(name); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
housing=material('Socket graphite housing',(.019,.022,.025),.05,.48)
steel=material('Socket retention steel',(.42,.44,.46),.85,.27)
gold=material('Socket spring plating',(.60,.39,.13),.83,.3)
def boxes(name,items,mat):
    verts=[]; faces=[]
    for (x,y,z),(w,h,d) in items:
        k=len(verts); a,b,c=w/2,h/2,d/2
        verts.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                      (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        faces.extend(tuple(k+i for i in f) for f in [(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)])
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces); me.materials.append(mat); me.update()
    ob=bpy.data.objects.new(name,me); socket.objects.link(ob)
boxes('Socket housing rails', [((s*.023,0,-.0027),(.005,.051,.003)) for s in (-1,1)]
      + [((0,s*.023,-.0027),(.041,.005,.003)) for s in (-1,1)],housing)
boxes('Socket contact bed',[((0,0,-.0035),(.041,.041,.001))],housing)
boxes('Retention frame', [((s*.025,0,-.0011),(.0016,.052,.001)) for s in (-1,1)]
      + [((0,s*.025,-.0011),(.048,.0016,.001)) for s in (-1,1)]
      + [((.027,0,-.001),(.001,.041,.001))],steel)
# Slanted contact surfaces, illustrative pitch and count.
verts=[]; faces=[]
for row in range(39):
    for col in range(39):
        if 14<=row<=24 and 14<=col<=24: continue
        x=(col-19)*.00089; y=(row-19)*.00089
        k=len(verts)
        verts.extend([(x-.00022,y-.00024,-.0022),(x+.00022,y-.00024,-.0022),
                      (x+.00022,y+.00020,-.00068),(x-.00022,y+.00020,-.00068)])
        faces.append((k,k+1,k+2,k+3))
me=bpy.data.meshes.new('Angled socket springs'); me.from_pydata(verts,[],faces); me.materials.append(gold); me.update()
ob=bpy.data.objects.new('Angled socket springs',me); socket.objects.link(ob)
cpu.hide_render=True; socket.hide_render=False
scene.camera=bpy.data.objects['Top']
scene.render.filepath=str(out/'socket-top.png')
bpy.ops.render.render(write_still=True)
socket.hide_render=True; cpu.hide_render=False
scene.camera=bpy.data.objects['Angle']
bpy.ops.wm.save_as_mainfile(filepath=str(out/'cpu-socket.blend'))
