from pathlib import Path
from math import sin,cos,pi
import bpy,bmesh
from mathutils import Vector
out=Path(__file__).resolve().parent
src=out.parent/'gpu-detail-refinement'
bpy.context.preferences.filepaths.save_version=0
candidate=bpy.data.collections['GPU candidate']
baseline=bpy.data.collections['GPU baseline']
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
def mat(name,c,m,r):
    a=bpy.data.materials.new(name); a.use_nodes=True
    p=a.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*c,1)
    p.inputs['Metallic'].default_value=m; p.inputs['Roughness'].default_value=r
    return a
shell=mat('Graphite molded shroud',(.022,.026,.032),.08,.46)
trim=mat('Satin graphite trim',(.095,.105,.12),.62,.33)
fan=mat('Fan polymer',(.018,.022,.027),.03,.39)
steel=mat('Bracket nickel steel',(.38,.41,.43),.86,.3)
dark=mat('Recess polymer',(.008,.01,.012),.02,.55)
al=mat('Fin aluminum',(.26,.29,.31),.84,.32)
helpers=(src/'make_gpu.py').read_text()
exec(helpers[helpers.index('def mesh('):helpers.index('# Fans face')])
remove=('Shroud edge rail','GPU shroud','Fan inlet','Fan inner','Motor housing','Motor cap',
        'Cap machined','Swept pitched','Stationary motor','Stamped aluminum fin','Bracket long flange','Bracket port divider')
for ob in list(candidate.objects):
    if ob.name.startswith(remove): bpy.data.objects.remove(ob,do_unlink=True)

# Two sculpted shells. Radial rings follow the rectangular perimeter and fan aperture.
for cx,xmin,xmax in [(-.047,-.0995,0),(.047,0,.0995)]:
    verts=[]; faces=[]; n=64
    for layer in range(6):
        for i in range(n):
            a=2*pi*i/n; dx,dz=cos(a),sin(a)
            extent=min(((xmax-cx)/dx if dx>1e-8 else (xmin-cx)/dx if dx< -1e-8 else 1e6),
                       ((.0525)/dz if dz>1e-8 else (-.0465)/dz if dz< -1e-8 else 1e6))
            # Chamfer the outer silhouette and raise a tapered lip around the inlet.
            radius=[.038,.041,.044,extent-.0012,extent,extent][layer]
            y=[-.020,-.026,-.0245,-.023,-.021,-.006][layer]
            if layer in (2,3): y+=.0008*cos(3*a)
            verts.append((cx+radius*dx,y,radius*dz))
    for l in range(5):
        faces.extend((l*n+i,l*n+(i+1)%n,(l+1)*n+(i+1)%n,(l+1)*n+i) for i in range(n))
    mesh('Sculpted inlet housing',verts,faces,shell)
    ring('Inlet bevel trim',cx,-.0255,0,.0405,.0395,.0008,trim,64)
    disk('Fan motor barrel',cx,-.020,0,.010,.008,fan)
    disk('Fan domed cap',cx,-.024,0,.0078,.0018,shell)
    ring('Hub concentric rim',cx,-.025,0,.0077,.0070,.0005,trim,32)
    ring('Hub inner emboss',cx,-.0251,0,.0048,.0044,.00025,dark,32)
    verts=[]; faces=[]
    for b in range(9):
        start=len(verts); radial=6; chord=4
        for side in (-1,1):
            for i in range(radial):
                t=i/(radial-1)
                for j in range(chord):
                    u=j/(chord-1); r=.009+(.0355-.009)*t
                    a=2*pi*b/9+.72*t**1.35+(u-.5)*(.56-.23*t)
                    y=-.020+(u-.5)*(.004-.001*t)-.001*sin(pi*u)+side*.00035
                    verts.append((cx+r*cos(a),y,r*sin(a)))
        k=radial*chord
        for i in range(radial-1):
            for j in range(chord-1):
                v=start+i*chord+j
                faces.extend([(v,v+1,v+1+chord,v+chord),(v+k+chord,v+k+chord+1,v+k+1,v+k)])
        edge=list(range(chord))+[i*chord+chord-1 for i in range(1,radial)]
        edge += [(radial-1)*chord+j for j in range(chord-2,-1,-1)]
        edge += [i*chord for i in range(radial-2,0,-1)]
        faces.extend((start+a,start+b1,start+b1+k,start+a+k) for a,b1 in zip(edge,edge[1:]+edge[:1]))
    mesh('Twisted swept impeller',verts,faces,fan,True)
    ring('Impeller tip band',cx,-.019,0,.0361,.0352,.0015,fan,48)

def panel(name,outline,y,depth,material):
    n=len(outline)
    verts=[(x,yy,z) for yy in (y,y+depth) for x,z in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces.extend((i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n))
    return mesh(name,verts,faces,material)
# Tapered molded shoulders and inset satin accents break the flat front planes.
for cx in (-.047,.047):
    for sign in (-1,1):
        outline=[(cx-.041,sign*.043),(cx-.029,sign*.050),
                 (cx+.031,sign*.050),(cx+.042,sign*.044),
                 (cx+.028,sign*.043),(cx-.025,sign*.045)]
        panel('Angled shroud shoulder',outline,-.0258,.0025,shell)
        panel('Satin shoulder inset',[(cx-.023,sign*.0475),(cx+.024,sign*.0475),
              (cx+.030,sign*.0488),(cx-.018,sign*.0488)],-.0261,.0004,trim)

# Thin folded fin stack, with alternating relief and exposed end faces.
verts=[]; faces=[]
for i in range(68):
    x=-.092+i*.0027
    top=-.0038 if -.030<x<.004 else -.008
    outline=[(-.0165,-.0485),(-.013,-.0485),(-.013,-.044),(top,-.044),
             (top,.044),(-.013,.044),(-.013,.0485),(-.0165,.0485)]
    k=len(verts); n=len(outline)
    verts.extend((xx,y,z) for xx in (x-.00018,x+.00018) for y,z in outline)
    faces.extend([tuple(k+j for j in reversed(range(n))),tuple(k+n+j for j in range(n))])
    faces.extend((k+j,k+(j+1)%n,k+n+(j+1)%n,k+n+j) for j in range(n))
mesh('Folded fin stack',verts,faces,al)

# Slotted I/O bracket, with folded mounting lips and screw heads.
boxes('Folded I/O frame',[
    ((-.111,-.020,0),(.0015,.004,.12)),((-.111,.014,0),(.0015,.004,.12)),
    *[((-.111,-.003,z),(.0015,.030,.005)) for z in (-.058,-.030,-.002,.026,.058)],
    ((-.106,.015,.056),(.012,.004,.004))],steel)
boxes('I/O connector recesses',[
    ((-.108,-.003,z),(.002,.015,.018)) for z in (-.043,-.015,.013,.041)],dark)
boxes('I/O connector tongues',[
    ((-.1095,-.003,z),(.001,.008,.002)) for z in (-.043,-.015,.013,.041)],trim)
for x in (-.095,.095):
    for z in (-.043,.047):
        disk('Recessed screw seat',x,-.0234,z,.0022,.0015,dark,16)
        disk('Steel fixing screw',x,-.0242,z,.0016,.0008,steel,16)
boxes('Screw slots',[((x,-.02465,z),(.0019,.00015,.00035))
    for x in (-.095,.095) for z in (-.043,.047)],dark)
for obj in candidate.objects:
    if obj.name.startswith(('Sculpted inlet','Folded I/O frame','Recessed screw','Steel fixing')):
        mod=obj.modifiers.new('Edge radii','BEVEL'); mod.width=.00035; mod.segments=2
        mod=obj.modifiers.new('Weighted normals','WEIGHTED_NORMAL')
def project(data, transform):
    uv=data.uv_layers.new(name='Surface UV')
    normal=transform.to_3x3().inverted().transposed()
    for p in data.polygons:
        n=normal @ p.normal
        axis=max(range(3),key=lambda i:abs(n[i]))
        u,v=[i for i in range(3) if i!=axis]
        for li in p.loop_indices:
            co=transform @ data.vertices[data.loops[li].vertex_index].co
            uv.data[li].uv=(co[u]*20,co[v]*20)
# Packed, original roughness maps for the new surfaces.
maps=out.parent/'gpu-pbr-pilot'
for ob in candidate.objects:
    if ob.type=='MESH' and ob.data.users==1:
        project(ob.data,ob.matrix_world)
for material,filename in [(shell,'polymer'),(fan,'fan'),(steel,'metal'),(trim,'metal'),(al,'metal')]:
    tree=material.node_tree
    im=bpy.data.images.load(str(maps/(filename+'.png')),check_existing=True)
    im.colorspace_settings.name='Non-Color'; im.pack()
    node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
    tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs['Roughness'])
baseline.hide_viewport=False; baseline.hide_render=True
candidate.hide_render=False
scene.camera=bpy.data.objects['Fan view']
scene.render.filepath=str(out/'after.png')
bpy.ops.render.render(write_still=True)
baseline.hide_render=False; candidate.hide_render=True
scene.render.filepath=str(out/'before.png')
bpy.ops.render.render(write_still=True)
baseline.hide_render=True; candidate.hide_render=False
bpy.ops.wm.save_as_mainfile(filepath=str(out/'gpu-geometry.blend'))
