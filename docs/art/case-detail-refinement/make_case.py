"""ATX chassis candidate; side and rear panels remain separate resources."""
from pathlib import Path
from math import pi, sin, cos, tau
import bpy, math
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
src=bpy.data.collections['case']; originals=list(src.objects)
for ob in list(bpy.data.objects):
    if ob not in originals: bpy.data.objects.remove(ob,do_unlink=True)
# Reproduce the case-only V4.2 corrections on the editable baseline.
for ob in originals:
    if ob.name.startswith('Rubber routing grommet lip'):
        for v in ob.data.vertices: v.co.z-=.0004
    if ob.name.startswith('Front fan blade'):
        cy=min((-.125,0,.125),key=lambda y:abs(y-sum(v.co.y for v in ob.data.vertices)/len(ob.data.vertices)))
        for v in ob.data.vertices:
            dy,dz=v.co.y-cy,v.co.z; r=math.hypot(dy,dz)
            if 0<r<.020: v.co.y=cy+dy*(r-.0025)/r; v.co.z=dz*(r-.0025)/r
    if ob.name.startswith('Cross frame return'):
        for v in ob.data.vertices: v.co.y+=.0002 if v.co.y>0 else -.0002
    if ob.name=='PSU shroud top':
        for v in ob.data.vertices:
            if v.co.z<-.068: v.co.z+=.009
    if ob.name=='Rear stamped wall':
        for v in ob.data.vertices:
            if abs(v.co.y+.232)<.00002: v.co.y=-.236
            if abs(v.co.y+.224)<.00002: v.co.y=-.234
            if abs(v.co.y+.145)<.00002: v.co.y=-.1395
            if abs(v.co.y+.141)<.00002: v.co.y=-.1365
    if ob.name=='Stamped motherboard tray':
        for v in ob.data.vertices:
            if abs(v.co.x-.115)<.00002: v.co.x=.132
            elif abs(v.co.x-.122)<.00002: v.co.x=.140
            if abs(v.co.y-.184)<.00002: v.co.y=.168
    if ob.name.startswith(('Expansion slot cover','Slot cover perforations')):
        ys=[v.co.y for v in ob.data.vertices]
        if ys and abs((min(ys)+max(ys))/2+.134)<.0001:
            for v in ob.data.vertices: v.co.y+=.006
    ob.data.update()
base=bpy.data.collections.new('Case baseline')
candidate=bpy.data.collections.new('Case candidate')
rig=bpy.data.collections.new('Case studio')
for col in (base,candidate,rig): scene.collection.children.link(col)
for ob in originals:
    ob.location.x-=2.52
    src.objects.unlink(ob); base.objects.link(ob)
    if not ob.name.startswith(('Front mesh vertical bars','Front mesh horizontal bars')):
        dup=ob.copy(); dup.data=ob.data.copy(); candidate.objects.link(dup)
base.hide_render=True; base.hide_viewport=True
def mat(name,col,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*col,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
steel=mat('Powder coated steel',(.042,.046,.052),.62,.39)
edge=mat('Exposed folded steel edge',(.21,.23,.25),.84,.30)
def mesh(name,verts,faces,m):
    data=bpy.data.meshes.new(name); data.from_pydata(verts,[],faces)
    data.materials.append(m); data.update()
    ob=bpy.data.objects.new(name,data); candidate.objects.link(ob); return ob
def boxes(name,items,m,bevel=0):
    verts=[]; faces=[]
    f=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    for (x,y,z),(w,h,d) in items:
        a,b,c=w/2,h/2,d/2; k=len(verts)
        verts.extend([(x-a,y-b,z-c),(x+a,y-b,z-c),(x+a,y+b,z-c),(x-a,y+b,z-c),
                      (x-a,y-b,z+c),(x+a,y-b,z+c),(x+a,y+b,z+c),(x-a,y+b,z+c)])
        faces.extend(tuple(k+i for i in face) for face in f)
    ob=mesh(name,verts,faces,m)
    if bevel:
        mod=ob.modifiers.new('Sheet edge radius','BEVEL'); mod.width=bevel; mod.segments=2
        ob.modifiers.new('Face normals','WEIGHTED_NORMAL')
    return ob
# Punched front sheet. Each cell has a real opening and a thin cut edge.
verts=[]; faces=[]
ny,nz=36,18
dy,dz=.452/ny,.225/nz
for row in range(ny):
    for col in range(nz):
        y=-.226+(row+.5)*dy; z=-.1125+(col+.5)*dz; k=len(verts)
        for x,outer in ((.212,True),(.212,False),(.2113,False),(.2113,True)):
            for i in range(8):
                a=tau*i/8; u,v=cos(a),sin(a)
                r=min(dy/2/max(abs(u),1e-9),dz/2/max(abs(v),1e-9)) if outer else .0046
                verts.append((x,y+r*u,z+r*v))
        for s in range(3):
            faces.extend((k+s*8+i,k+s*8+(i+1)%8,k+(s+1)*8+(i+1)%8,k+(s+1)*8+i) for i in range(8))
mesh('Punched front intake sheet',verts,faces,steel)
# Rolled returns remain outside the board mounting plane.
boxes('Rail folded return lips',[
    ((0,y,z),(.414,.0012,.006)) for y in (-.232,.232) for z in (-.118,.118)
]+[((x,0,z),(.0012,.46,.006)) for x in (-.207,.207) for z in (-.118,.118)],steel,.00035)
boxes('Tray stamped reinforcement ribs',[
    ((x,y,-.081),(.006,.11,.0015)) for x in (-.175,-.08,.015,.11) for y in (-.06,.105)
],steel,.0005)
boxes('Cable routing flange returns',[
    ((x,y,-.081),(.0015,.045,.002)) for x in (.061,.067) for y in (-.07,.085)
],edge,.0003)
def bore(name,center,radius,wall,depth,axis,material):
    verts=[]; faces=[]; n=12
    for d,r in ((-depth/2,radius),(-depth/2,radius-wall),(depth/2,radius-wall),(depth/2,radius)):
        for i in range(n):
            a=tau*i/n; u,v=r*cos(a),r*sin(a)
            q=(d,u,v) if axis=='X' else (u,v,d)
            verts.append(tuple(center[j]+q[j] for j in range(3)))
    for s in range(4):
        faces.extend((s*n+i,s*n+(i+1)%n,((s+1)%4)*n+(i+1)%n,((s+1)%4)*n+i) for i in range(n))
    mesh(name,verts,faces,material)
for x in (-.201,.201):
    for y in (-.225,.225):
        bore('Panel screw mounting boss',(x,y,.119),.003,.0015,.002,'Z',edge)
for cy in (-.125,0,.125):
    for i in range(3):
        a=i*tau/3+.25
        radial=Vector((0,cos(a),sin(a)))
        tangent=Vector((0,-sin(a),cos(a)))
        center=Vector((.1825,cy,0))+radial*.032
        u=Vector((.001,0,0)); v=tangent*.0018; w=radial*.023
        pts=[center-u-v-w,center+u-v-w,center+u+v-w,center-u+v-w,
             center-u-v+w,center+u-v+w,center+u+v+w,center-u+v+w]
        mesh('Intake motor support',pts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),
             (1,2,6,5),(2,3,7,6),(3,0,4,7)],steel)
def aim(ob,p): ob.rotation_euler=(Vector(p)-ob.location).to_track_quat('-Z','Y').to_euler()
def light(name,pos,power,size,color):
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob,(0,0,0))
def camera(name,pos,p,scale):
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob,p)
light('Key',(.5,.45,.8),85,.65,(.92,.96,1))
light('Rim',(-.55,.15,-.4),60,.5,(1,.86,.72))
light('Fill',(.35,-.3,-.35),35,.5,(.85,.93,1))
camera('Angle',(.72,.48,.76),(0,0,0),.78)
camera('Tray',(.15,.10,.85),(0,0,-.03),.55)
camera('Front',(.85,.18,.3),(.18,0,0),.53)
scene.camera=bpy.data.objects['Angle']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False
scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=750; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.5
bpy.ops.wm.save_as_mainfile(filepath=str(out/'case-candidate.blend'))
