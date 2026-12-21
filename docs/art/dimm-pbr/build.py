from pathlib import Path
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
base=bpy.data.collections['DIMM baseline']; cand=bpy.data.collections['DIMM candidate']
for ob in list(cand.objects):
    if ob.name.startswith('Heat spreader ribs'):
        bpy.data.objects.remove(ob,do_unlink=True)
def mat(name,color,metal,rough):
    m=bpy.data.materials.new(name); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
trim=mat('Satin aluminum inset',(.15,.17,.18),.76,.32)
pmic=mat('PMIC molded package',(.025,.028,.03),.04,.48)
for cx in (-.0095,.0095):
    for side in (-1,1):
        bpy.ops.mesh.primitive_cube_add(size=1,location=(cx+side*.0010,0,.0192))
        ob=bpy.context.object; ob.name='Central PMIC'
        ob.dimensions=(.00045,.004,.0022)
        bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
        for col in list(ob.users_collection): col.objects.unlink(ob)
        cand.objects.link(ob); ob.data.materials.append(pmic)
        mod=ob.modifiers.new('Package edge','BEVEL'); mod.width=.00012; mod.segments=2
plates=[o for o in cand.objects if o.name.startswith('Heat spreader plate')]
for plate in plates:
    corners=[plate.matrix_world@Vector(c) for c in plate.bound_box]
    lo=[min(p[i] for p in corners) for i in range(3)]
    hi=[max(p[i] for p in corners) for i in range(3)]
    cx=-.0095 if (lo[0]+hi[0])/2<0 else .0095
    sign=1 if (lo[0]+hi[0])/2>cx else -1
    outer=hi[0] if sign>0 else lo[0]
    for v in plate.data.vertices: v.co.x-=sign*.00025
    plate.data.update()
    # Three angled inset ribs, confined to the original outer face.
    verts=[]; faces=[]
    y0,y1=lo[1]+.004,hi[1]-.004
    z0,z1=lo[2]+.003,hi[2]-.002
    for j in range(3):
        a=y0+(y1-y0)*j/3+.001
        b=y0+(y1-y0)*(j+1)/3-.002
        k=len(verts)
        shape=[(a,z0+.001),(b-.004,z0+.001),(b,z1-.001),
               (b-.007,z1-.001),(a+.006,z0+.003)]
        verts.extend((x,y,z) for x in (outer-sign*.00023,outer-sign*.00004) for y,z in shape)
        n=len(shape)
        faces.extend([tuple(k+i for i in reversed(range(n))),tuple(k+n+i for i in range(n))])
        faces.extend((k+i,k+(i+1)%n,k+(i+1)%n+n,k+i+n) for i in range(n))
    me=bpy.data.meshes.new('Angled spreader inserts'); me.from_pydata(verts,[],faces)
    me.materials.append(trim); me.update()
    ob=bpy.data.objects.new('Angled spreader inserts',me); cand.objects.link(ob)
    bevel=ob.modifiers.new('Inset edge radius','BEVEL'); bevel.width=.00005; bevel.segments=2
    ob.modifiers.new('Inset normals','WEIGHTED_NORMAL')
for m in bpy.data.materials:
    if not m.use_nodes: continue
    name=m.name.lower()
    kind='metal-rough' if any(k in name for k in ('spreader','aluminum','aluminium','brushed','satin')) else None
    if kind:
        tree=m.node_tree; p=tree.nodes.get('Principled BSDF')
        if not p: continue
        image=bpy.data.images.load(str(out/(kind+'.png')),check_existing=True)
        image.colorspace_settings.name='Non-Color'; image.pack()
        node=tree.nodes.new('ShaderNodeTexImage'); node.image=image
        tree.links.new(node.outputs['Color'],p.inputs['Roughness'])
pcb=bpy.data.materials['Dark green PCB']
tree=pcb.node_tree
im=bpy.data.images.load(str(out/'pcb-color.png'),check_existing=True); im.pack()
node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Base Color'])
for ob in cand.objects:
    if ob.type!='MESH': continue
    uv=ob.data.uv_layers.new(name='DIMM surface')
    for loop in ob.data.loops:
        p=ob.matrix_world@ob.data.vertices[loop.vertex_index].co
        uv.data[loop.index].uv=(p.y/.13335+.5,p.z/.035)
base.hide_render=False; cand.hide_render=True
for state in ('before','after'):
    base.hide_render=state!='before'; cand.hide_render=state!='after'
    for view in ('Angle','Edge'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/(state+'-'+view.lower()+'.png'))
        bpy.ops.render.render(write_still=True)
base.hide_render=True; cand.hide_render=False
# Bare board view exposes the DRAM, PMIC and contacts for teaching.
hidden=[o for o in cand.objects if o.name.startswith(('Heat spreader','Spreader crown','Angled spreader'))]
for o in hidden: o.hide_render=True
scene.camera=bpy.data.objects['Angle']; scene.render.filepath=str(out/'bare-board.png')
bpy.ops.render.render(write_still=True)
for o in hidden: o.hide_render=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'dimm-pbr.blend'))
