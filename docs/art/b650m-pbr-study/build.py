"""Independent PBR study from the editable B650M source."""
from pathlib import Path
import bpy, numpy as np
out=Path(__file__).resolve().parent
src=out.parent/'msi-pro-b650m-a-wifi'/'pro-b650m-a-wifi.blend'
bpy.ops.wm.open_mainfile(filepath=str(src))
bpy.context.preferences.filepaths.save_version=0
s=bpy.context.scene; s.render.threads_mode='FIXED'; s.render.threads=2
root=bpy.data.collections['B650M-A editable parts']
N=256
rng=np.random.default_rng(650)
def surface(name,base,grain):
    fine=rng.normal(0,1,(N,N))
    soft=rng.normal(0,1,(N,N))
    for _ in range(5):
        soft=(soft+np.roll(soft,1,0)+np.roll(soft,-1,0)+np.roll(soft,1,1)+np.roll(soft,-1,1))/5
    h=np.clip(base+grain*(fine*.65+soft*2),0,1).astype('float32')
    def image(n,rgb):
        im=bpy.data.images.new(n,width=N,height=N,alpha=False)
        im.colorspace_settings.name='Non-Color'
        a=np.ones((N,N,4),dtype='float32'); a[:,:,:3]=rgb
        im.pixels.foreach_set(a.ravel()); im.filepath_raw=str(out/(n+'.png'))
        im.file_format='PNG'; im.save(); im.pack(); return im
    rough=image(name+'-roughness',h[:,:,None])
    dx=(np.roll(h,1,1)-np.roll(h,-1,1))*.3
    dy=(np.roll(h,1,0)-np.roll(h,-1,0))*.3
    v=np.stack((dx,dy,np.ones_like(dx)),axis=2)
    v=v/np.linalg.norm(v,axis=2)[:,:,None]
    return rough,image(name+'-normal',v*.5+.5)
targets=[('Black solder mask','mask',.59,.025),
         ('Mask covered tracks','covered-copper',.60,.018),
         ('Brushed steel','steel',.32,.025),
         ('Graphite anodised aluminium','anodised',.40,.022),
         ('Heatsink machined ridges','ridges',.35,.018)]
for material,name,base,grain in targets:
    m=bpy.data.materials.get(material)
    if not m: continue
    rough,norm=surface(name,base,grain)
    t=m.node_tree; p=t.nodes.get('Principled BSDF')
    tex=t.nodes.new('ShaderNodeTexImage'); tex.image=rough
    t.links.new(tex.outputs['Color'],p.inputs['Roughness'])
    nt=t.nodes.new('ShaderNodeTexImage'); nt.image=norm
    nm=t.nodes.new('ShaderNodeNormalMap'); nm.inputs['Strength'].default_value=.3
    t.links.new(nt.outputs['Color'],nm.inputs['Color'])
    t.links.new(nm.outputs['Normal'],p.inputs['Normal'])
# Box projection at a consistent physical scale; original geometry stays intact.
for o in root.all_objects:
    if o.type!='MESH': continue
    if not any(m and m.name in {a[0] for a in targets} for m in o.data.materials): continue
    uv=o.data.uv_layers.active or o.data.uv_layers.new(name='Surface UV')
    for p in o.data.polygons:
        n=o.matrix_world.to_3x3()@p.normal
        axis=max(range(3),key=lambda i:abs(n[i]))
        for li in p.loop_indices:
            v=o.matrix_world@o.data.vertices[o.data.loops[li].vertex_index].co
            uv.data[li].uv=((v.x/.032,v.y/.032) if axis==2 else
                            (v.x/.032,v.z/.032) if axis==1 else (v.y/.032,v.z/.032))
bpy.ops.wm.save_as_mainfile(filepath=str(out/'b650m-pbr.blend'))
s.render.filepath=str(out/'after.png')
bpy.ops.render.render(write_still=True)
# Reuse the semantic grouping pipeline with an isolated output path.
export=src.parent/'export_semantic.py'
code=export.read_text(encoding='utf8').replace(
    'Path("E:/computerstudy/public/models/msi-pro-b650m-a-wifi-preview")','Path('+repr(str(out))+')')
code=code.replace('"motherboard-semantic.glb"','"b650m-pbr-semantic.glb"')
exec(compile(code,str(export),'exec'),{'__name__':'__main__'})
