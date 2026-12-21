from pathlib import Path
from math import tau, cos, sin, pi
import bpy
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'
scene.render.threads=2
base=bpy.data.collections['Case baseline']
candidate=bpy.data.collections['Case candidate']
base.hide_viewport=False
steel=bpy.data.materials['Powder coated steel']
edge=bpy.data.materials['Exposed folded steel edge']
# The front fan screws attach to the fixed intake frame, not the removable panels.
verts=[]; faces=[]
for cy in (-.125,0,.125):
    for y in (cy-.051,cy+.051):
        for z in (-.051,.051):
            k=len(verts); n=12
            # flange, tapered head and recessed hex socket
            for x,r,hexagon in ((.2121,.0036,False),(.2128,.0036,False),
                                (.214,.0027,False),(.214,.0013,True),
                                (.2131,.0013,True)):
                for i in range(n):
                    a=tau*i/n
                    rr=r*(cos(pi/6)/cos((a+pi/6)%(pi/3)-pi/6)) if hexagon else r
                    verts.append((x,y+rr*cos(a),z+rr*sin(a)))
            for s in range(4):
                faces.extend((k+s*n+i,k+s*n+(i+1)%n,k+(s+1)*n+(i+1)%n,k+(s+1)*n+i) for i in range(n))
            faces.append(tuple(k+4*n+i for i in range(n)))
me=bpy.data.meshes.new('Intake fasteners')
me.from_pydata(verts,[],faces); me.materials.append(edge); me.update()
ob=bpy.data.objects.new('Intake recessed hex fasteners',me); candidate.objects.link(ob)
for material,rough,normal in ((steel,'coat-rough.png',True),(edge,'steel-rough.png',False)):
    tree=material.node_tree
    p=tree.nodes.get('Principled BSDF')
    def image_node(file):
        image=bpy.data.images.load(str(out/file),check_existing=True)
        image.colorspace_settings.name='Non-Color'
        if not image.packed_file: image.pack()
        node=tree.nodes.new('ShaderNodeTexImage'); node.image=image
        return node
    r=image_node(rough)
    tree.links.new(r.outputs['Color'],p.inputs['Roughness'])
    if normal:
        t=image_node('coat-normal.png')
        bump=tree.nodes.new('ShaderNodeNormalMap'); bump.inputs['Strength'].default_value=.24
        tree.links.new(t.outputs['Color'],bump.inputs['Color'])
        tree.links.new(bump.outputs['Normal'],p.inputs['Normal'])
# Dominant-axis UVs on the editable candidate; the export script reprojects evaluated meshes.
for ob in candidate.objects:
    if ob.type!='MESH': continue
    if ob.data.users>1: ob.data=ob.data.copy()
    data=ob.data
    uv=data.uv_layers.active or data.uv_layers.new(name='Surface finish')
    transform=ob.matrix_world
    normal=transform.to_3x3().inverted().transposed()
    for p in data.polygons:
        n=normal@p.normal; axis=max(range(3),key=lambda i:abs(n[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=transform@data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(co[u]*12,co[v]*12)
for state in ('before','after'):
    base.hide_render=state!='before'
    candidate.hide_render=state!='after'
    base.hide_viewport=state!='before'
    candidate.hide_viewport=state!='after'
    for view in ('Angle','Front','Tray'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out/f'{state}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
base.hide_render=True; base.hide_viewport=True
candidate.hide_render=False; candidate.hide_viewport=False
scene.camera=bpy.data.objects['Angle']
bpy.ops.wm.save_as_mainfile(filepath=str(out/'case-pbr.blend'))
