"""PBR derivative of the isolated Kingston study; never overwrites its source."""
from pathlib import Path
import bpy, numpy as np, hashlib
out=Path(__file__).resolve().parent
src=out.parent/'kingston-kf432c16bb1k2'/'dimm.blend'
bpy.ops.wm.open_mainfile(filepath=str(src))
bpy.context.preferences.filepaths.save_version=0
s=bpy.context.scene; s.render.threads_mode='FIXED'; s.render.threads=2
parts=bpy.data.collections['DDR4 module']
# Periodic, restrained surface variation; no photographic textures.
N=512
rng=np.random.default_rng(3200)
def tile(name,base,grain,brush):
    fine=rng.normal(0,1,(N,N))
    rows=rng.normal(0,1,(N,1))
    rows=(rows+np.roll(rows,1,axis=0)+np.roll(rows,-1,axis=0))/3
    field=np.clip(base+grain*fine+brush*rows,0,1).astype('float32')
    im=bpy.data.images.new(name,width=N,height=N,alpha=False)
    im.colorspace_settings.name='Non-Color'
    rgba=np.ones((N,N,4),dtype='float32'); rgba[:,:,:3]=field[:,:,None]
    im.pixels.foreach_set(rgba.ravel()); im.filepath_raw=str(out/(name+'.png'))
    im.file_format='PNG'; im.save(); im.pack()
    return im
roughs={
 'Black anodised aluminium':tile('aluminium-roughness',.37,.018,.065),
 'Machined graphite':tile('graphite-roughness',.31,.014,.045),
 'Black PCB':tile('pcb-roughness',.53,.025,.012),
 'Gold fingers':tile('gold-roughness',.29,.012,.035)}
# World-space planar UVs, including thin edge faces.
for o in parts.objects:
    if o.type!='MESH': continue
    uv=o.data.uv_layers.active or o.data.uv_layers.new(name='Surface')
    for poly in o.data.polygons:
        normal=o.matrix_world.to_3x3()@poly.normal
        axis=max(range(3),key=lambda i:abs(normal[i]))
        for li in poly.loop_indices:
            p=o.matrix_world@o.data.vertices[o.data.loops[li].vertex_index].co
            uv.data[li].uv=((p.x/.03335,p.z/.03335) if axis==1 else
                            (p.x/.03335,p.y/.03335) if axis==2 else
                            (p.y/.03335,p.z/.03335))
for name,im in roughs.items():
    m=bpy.data.materials.get(name)
    if not m: continue
    tree=m.node_tree; p=tree.nodes.get('Principled BSDF')
    tex=tree.nodes.new('ShaderNodeTexImage'); tex.image=im
    tree.links.new(tex.outputs['Color'],p.inputs['Roughness'])
    # Tangent normal derived from the same fine surface variation.
    a=np.empty(N*N*4,dtype='float32'); im.pixels.foreach_get(a)
    h=a.reshape(N,N,4)[:,:,0]
    dx=(np.roll(h,1,1)-np.roll(h,-1,1))*.45
    dy=(np.roll(h,1,0)-np.roll(h,-1,0))*.45
    v=np.stack((dx,dy,np.ones_like(dx)),axis=2)
    v=v/np.linalg.norm(v,axis=2)[:,:,None]
    nm=bpy.data.images.new(name.replace(' ','-')+'-normal',width=N,height=N,alpha=False)
    nm.colorspace_settings.name='Non-Color'
    rgba=np.ones((N,N,4),dtype='float32'); rgba[:,:,:3]=v*.5+.5
    nm.pixels.foreach_set(rgba.ravel()); nm.filepath_raw=str(out/(nm.name+'.png'))
    nm.file_format='PNG'; nm.save(); nm.pack()
    nt=tree.nodes.new('ShaderNodeTexImage'); nt.image=nm
    normal=tree.nodes.new('ShaderNodeNormalMap'); normal.inputs['Strength'].default_value=.35
    tree.links.new(nt.outputs['Color'],normal.inputs['Color'])
    tree.links.new(normal.outputs['Normal'],p.inputs['Normal'])
for o in parts.objects:
    if o.type=='MESH' and not any(m.type=='BEVEL' for m in o.modifiers) and o.name.startswith(('Contact fingers','Keyed DDR4 PCB')):
        b=o.modifiers.new('Fine edge','BEVEL'); b.width=.000025; b.segments=2
s.render.threads=2
bpy.ops.wm.save_as_mainfile(filepath=str(out/'kingston-ddr4-pbr.blend'))
bpy.ops.object.select_all(action='DESELECT')
for o in parts.objects: o.select_set(True)
bpy.context.view_layer.objects.active=next(iter(parts.objects))
bpy.ops.export_scene.gltf(filepath=str(out/'memory-pbr.glb'),export_format='GLB',
                         use_selection=True,export_apply=True)
s.render.filepath=str(out/'after.png'); bpy.ops.render.render(write_still=True)
