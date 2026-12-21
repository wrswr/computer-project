from pathlib import Path
from math import tau,cos,sin
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.cycles.samples=24; scene.cycles.use_denoising=True
candidate=bpy.data.collections['sidePanel candidate']
for name in ('sidePanel baseline','backPanel baseline','backPanel candidate'):
    col=bpy.data.collections[name]
    for ob in list(col.objects): bpy.data.objects.remove(ob,do_unlink=True)
    bpy.data.collections.remove(col)
previous=bpy.data.collections.new('Side previous'); scene.collection.children.link(previous)
for ob in list(candidate.objects):
    dup=ob.copy(); dup.data=ob.data.copy(); previous.objects.link(dup)
# Isolate the candidate materials from the previous version.
materials={}
for ob in candidate.objects:
    if ob.type!='MESH': continue
    for i,mat in enumerate(ob.data.materials):
        if mat.name not in materials:
            materials[mat.name]=mat.copy()
            materials[mat.name].name=mat.name+' PBR'
        ob.data.materials[i]=materials[mat.name]
bpy.context.view_layer.update()
glass=next(ob for ob in candidate.objects if ob.name.startswith('Tempered glass pane'))
points=[glass.matrix_world@v.co for v in glass.data.vertices]
lo=Vector(tuple(min(p[i] for p in points) for i in range(3)))
hi=Vector(tuple(max(p[i] for p in points) for i in range(3)))
print('GLASS BOUNDS',tuple(lo),tuple(hi), 'MATERIALS',list(materials),flush=True)
def mat(name,c,metal,rough):
    m=bpy.data.materials.new(name); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
edge=mat('Tinted glass cut edge',(.045,.083,.075),.15,.22)
socket=mat('Recess shadow steel',(.018,.021,.024),.64,.42)
def mesh(name,verts,faces,material):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces)
    data.materials.append(material); data.update()
    ob=bpy.data.objects.new(name,data); candidate.objects.link(ob)
    return ob
# Edge strips sit on the glass perimeter only, outside the broad optical faces.
verts=[]; faces=[]
for axis in (0,1):
    other=1-axis
    for side in (0,1):
        k=len(verts)
        for z in (lo.z,hi.z):
            for a,b in ((lo[axis],0),(hi[axis],0),(hi[axis],1),(lo[axis],1)):
                q=[0,0,z]; q[axis]=a
                boundary=lo[other] if side==0 else hi[other]
                q[other]=boundary+(-1 if side==0 else 1)*(.00006+b*.00020)
                verts.append(q)
        faces.extend(tuple(k+i for i in f) for f in [(0,1,2,3),(4,7,6,5),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)])
mesh('Glass polished cut edges',verts,faces,edge)
verts=[]; faces=[]
for x in (-.196,.196):
    for y in (-.220,.220):
        k=len(verts)
        for z in (.00415,.00435):
            verts.extend((x+.00108*cos(tau*i/6),y+.00108*sin(tau*i/6),z) for i in range(6))
        faces.append(tuple(k+6+i for i in range(6)))
        faces.extend((k+i,k+(i+1)%6,k+6+(i+1)%6,k+6+i) for i in range(6))
mesh('Captive screw recessed sockets',verts,faces,socket)
for old,m in materials.items():
    p=m.node_tree.nodes.get('Principled BSDF'); tree=m.node_tree
    # Keep the transparent pane's original alpha and transmission unchanged.
    if 'glass' in old.lower():
        p.inputs['Roughness'].default_value=.12
        m.name=old
        continue
    if 'Satin screw steel' in old:
        rough='steel-rough.png'
    elif 'powder' in old.lower() or 'border' in old.lower() or old=='Graphite polymer':
        rough='coat-rough.png'
    else:
        continue
    def texture(file):
        im=bpy.data.images.load(str(out/file),check_existing=True)
        im.colorspace_settings.name='Non-Color'
        if not im.packed_file: im.pack()
        node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
        return node
    t=texture(rough); tree.links.new(t.outputs['Color'],p.inputs['Roughness'])
    if rough=='coat-rough.png':
        t=texture('coat-normal.png'); n=tree.nodes.new('ShaderNodeNormalMap')
        n.inputs['Strength'].default_value=.18
        tree.links.new(t.outputs['Color'],n.inputs['Color'])
        tree.links.new(n.outputs['Normal'],p.inputs['Normal'])
bpy.context.view_layer.update()
for ob in candidate.objects:
    if ob.type!='MESH': continue
    data=ob.data; uv=data.uv_layers.active or data.uv_layers.new(name='Finish UV')
    transform=ob.matrix_world; normal=transform.to_3x3().inverted().transposed()
    for p in data.polygons:
        n=normal@p.normal; axis=max(range(3),key=lambda i:abs(n[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=transform@data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(co[u]*12,co[v]*12)
# Preserve the runtime glass material name used by forceSinglePass.
glass_mat=glass.data.materials[0]
old_glass=bpy.data.materials.get('Smoked tempered glass')
if old_glass and old_glass != glass_mat: old_glass.name='Previous smoked glass'
glass_mat.name='Smoked tempered glass'
previous.hide_render=True; previous.hide_viewport=True
candidate.hide_render=False; candidate.hide_viewport=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'side-panel-pbr.blend'))
for state in ('before','after'):
    previous.hide_render=state!='before'
    candidate.hide_render=state!='after'
    for view in ('Front view','Edge view'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/(state+'-'+view.split()[0].lower()+'.png'))
        bpy.ops.render.render(write_still=True)
