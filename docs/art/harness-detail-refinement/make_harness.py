"""Detail the existing six-pose harness without changing its motion basis."""
from pathlib import Path
import json
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
source=bpy.data.objects['Staged harness V4.2 refined']
for ob in list(bpy.data.objects):
    if ob != source: bpy.data.objects.remove(ob,do_unlink=True)
base=bpy.data.collections.new('Harness baseline'); cand=bpy.data.collections.new('Harness candidate')
rig=bpy.data.collections.new('Harness studio')
for col in (base,cand,rig): scene.collection.children.link(col)
for col in list(source.users_collection): col.objects.unlink(source)
base.objects.link(source)
old=source.data
keys=list(old.shape_keys.key_blocks)
poses=[[v.co.copy() for v in key.data] for key in keys]
names=list(source['section_names'])
sections=old.attributes['harness_section'].data
faces=[tuple(p.vertices) for p in old.polygons]
mi=[p.material_index for p in old.polygons]
smooth=[p.use_smooth for p in old.polygons]
materials=list(old.materials)
def material(name,color,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*color,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*color,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    materials.append(m); return len(materials)-1
plastic=material('Molded connector nylon',(.021,.024,.028),.03,.46)
terminal=material('Recessed terminal alloy',(.45,.46,.44),.83,.28)
rubber=material('Strain relief elastomer',(.013,.016,.019),.01,.58)
wire_dark=material('Satin black PVC insulation',(.012,.015,.019),.01,.38)
wire_soft=material('Black PVC alternate strand',(.018,.020,.023),.01,.43)
# Separate insulation from molded nylon without changing the routed tubes.
for p in old.polygons:
    section_name=names[sections[p.index].value]
    if ' wire ' in section_name:
        mi[p.index]=wire_soft if int(section_name.rsplit(' ',1)[-1]) % 3 == 0 else wire_dark
ids=[set() for _ in names]
for p in old.polygons:
    ids[sections[p.index].value].update(p.vertices)
plugs=[]
for name,indices in zip(names,ids):
    if 'plug' not in name: continue
    body=sorted(indices)[:8]
    plugs.append((name,body))
# Recess the body face in every pose. All six poses share the same connector axes.
for coords in poses:
    for name,body in plugs:
        axis=0 if 'PSU' in name else 2
        low=min(coords[i][axis] for i in body)
        for i in body:
            if abs(coords[i][axis]-low)<1e-6: coords[i][axis]+=.0014
# Add socket walls and latch ridges to each pose with identical topology.
def add_face(face,mat,sh=False):
    faces.append(tuple(face)); mi.append(mat); smooth.append(sh)
def add_ring(pose,axis,center,half_u,half_v,depth,mat):
    k=len(poses[pose])
    u,v=[i for i in range(3) if i!=axis]
    corners=((-1,-.75),(-.75,-1),(.75,-1),(1,-.75),(1,.75),(.75,1),(-.75,1),(-1,.75))
    for d,scale in ((0,1),(0,.69),(depth,.69),(depth,1)):
        for a,b in corners:
            p=center.copy(); p[axis]+=d; p[u]+=a*half_u*scale; p[v]+=b*half_v*scale
            poses[pose].append(p)
    if pose==0:
        for s in range(4):
            for i in range(8):
                add_face((k+s*8+i,k+s*8+(i+1)%8,k+((s+1)%4)*8+(i+1)%8,
                          k+((s+1)%4)*8+i),mat)
def add_box(pose,center,size,mat):
    k=len(poses[pose]); a,b,c=[d/2 for d in size]; x,y,z=center
    poses[pose].extend(Vector(p) for p in [(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),
        (x-a,y+b,z-c),(x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
    if pose==0:
        for f in ((0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)):
            add_face((k+i for i in f),mat)
for pose in range(len(poses)):
    for name,body in plugs:
        coords=poses[pose]
        # Restore original front plane from the recessed body.
        axis=0 if 'PSU' in name else 2
        u,v=[i for i in range(3) if i!=axis]
        lo=[min(coords[i][a] for i in body) for a in range(3)]
        hi=[max(coords[i][a] for i in body) for a in range(3)]
        front=lo[axis]-.0014
        rows,cols=(2,12) if name=='ATX plug' else (2,4)
        pitch_u=(hi[u]-lo[u])*.84/rows
        pitch_v=(hi[v]-lo[v])*.88/cols
        for r in range(rows):
            for c in range(cols):
                p=Vector([(a+b)/2 for a,b in zip(lo,hi)])
                p[axis]=front
                p[u]=lo[u]+(hi[u]-lo[u])*.08+(r+.5)*pitch_u
                p[v]=lo[v]+(hi[v]-lo[v])*.06+(c+.5)*pitch_v
                add_ring(pose,axis,p,pitch_u*.47,pitch_v*.47,.0014,plastic)
                p[axis]+=.00125
                size=[0,0,0]; size[axis]=.00018; size[u]=pitch_u*.35; size[v]=pitch_v*.35
                add_box(pose,p,size,terminal)
        center=Vector([(a+b)/2 for a,b in zip(lo,hi)])
        # Small strain relief ribs sit at the cable exit of each housing.
        for j in range(3):
            p=center.copy(); p[axis]=hi[axis]-.0008-j*.0014
            size=[(hi[a]-lo[a])*.70 for a in range(3)]; size[axis]=.00055
            add_box(pose,p,size,rubber)
        # Retaining latch lip and guide ribs on the existing molded tab.
        side=0 if name=='ATX plug' else 1
        across=1 if side==0 else 0
        tab_offset=.0018 if side==0 else (.0012 if 'PSU' not in name else .0006)
        for j in (-1,0,1):
            p=center.copy()
            p[side]=hi[side]+tab_offset
            p[across]+=j*(hi[across]-lo[across])*.15
            size=[.00065,.00065,.0022 if j else .0008]
            size[across]=(hi[across]-lo[across])*(.055 if j else .38)
            add_box(pose,p,size,plastic)
source_stages=[0,.18,.4,.65,.82,1]
runtime_stages=json.loads((out.parents[2]/'src/scene/realPcV42/motion-paths.json').read_text())['stages']
# The refined source has six poses. The current runtime expects every stage
# in motion-paths.json, including the intermediate linear subdivisions.
sampled=[]
for t in runtime_stages:
    upper=1
    while upper<len(source_stages)-1 and t>source_stages[upper]: upper+=1
    lower=upper-1
    alpha=(t-source_stages[lower])/(source_stages[upper]-source_stages[lower])
    sampled.append([a.lerp(b,alpha) for a,b in zip(poses[lower],poses[upper])])
me=bpy.data.meshes.new('Detailed staged harness')
me.from_pydata(sampled[0],[],faces)
for m in materials: me.materials.append(m)
for p,m,s in zip(me.polygons,mi,smooth): p.material_index=m; p.use_smooth=s
me.update()
obj=bpy.data.objects.new('Harness candidate mesh',me); cand.objects.link(obj)
for t,coords in zip(runtime_stages,sampled):
    name='Basis' if t==0 else f'Stage {t:g}'
    key=obj.shape_key_add(name=name)
    for v,co in zip(key.data,coords): v.co=co
    if name!='Basis': key.value=0
base.hide_render=True; base.hide_viewport=True
# Frame the installed pose for consistent before/after views.
last=poses[-1][:len(old.vertices)]
center=Vector([(min(p[i] for p in last)+max(p[i] for p in last))/2 for i in range(3)])
front=next(body for name,body in plugs if name=='ATX plug')
detail=sum((poses[-1][i] for i in front),Vector())/len(front)
def aim(ob,p): ob.rotation_euler=(p-ob.location).to_track_quat('-Z','Y').to_euler()
for name,offset,power,size in [('Key',(.25,-.3,.45),18,.32),('Rim',(-.3,.1,.2),12,.24),('Fill',(.2,.25,-.1),8,.25)]:
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=center+Vector(offset); aim(ob,center)
for name,target,offset,scale in [('Overview',center,(.4,-.5,-.6),.75),('Connector',detail,(.06,-.045,-.10),.09)]:
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=target+Vector(offset); aim(ob,target)
scene.camera=bpy.data.objects['Overview']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=True; scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=700; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.5
bpy.ops.wm.save_as_mainfile(filepath=str(out/'harness-candidate.blend'))
