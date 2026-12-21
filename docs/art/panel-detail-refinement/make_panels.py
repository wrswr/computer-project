"""Two independently removable ATX panels in their original local bases."""
from pathlib import Path
from math import sin, cos, tau
import bpy
from mathutils import Vector
out=Path(__file__).resolve().parent
scene=bpy.context.scene
bpy.context.preferences.filepaths.save_version=0
rig=bpy.data.collections.new('Panel studio'); scene.collection.children.link(rig)
groups={}
for name,offset in [('sidePanel',2.94),('backPanel',3.36)]:
    src=bpy.data.collections[name]; originals=list(src.objects)
    base=bpy.data.collections.new(name+' baseline')
    cand=bpy.data.collections.new(name+' candidate')
    for col in (base,cand): scene.collection.children.link(col)
    groups[name]=(base,cand)
    for ob in originals:
        ob.location.x-=offset
        src.objects.unlink(ob); base.objects.link(ob)
        if not ob.name.startswith(('Panel thumbscrew','Thumbscrew slot')):
            dup=ob.copy(); dup.data=ob.data.copy(); cand.objects.link(dup)
for ob in list(bpy.data.objects):
    if not any(ob.name in col.objects for pair in groups.values() for col in pair):
        bpy.data.objects.remove(ob,do_unlink=True)
def mat(name,col,metal,rough):
    m=bpy.data.materials.new(name); m.diffuse_color=(*col,1); m.use_nodes=True
    p=m.node_tree.nodes.get('Principled BSDF')
    p.inputs['Base Color'].default_value=(*col,1)
    p.inputs['Metallic'].default_value=metal; p.inputs['Roughness'].default_value=rough
    return m
steel=mat('Pressed powder coated steel',(.038,.042,.048),.60,.39)
metal=mat('Satin screw steel',(.23,.25,.27),.82,.28)
rubber=mat('Elastomer isolation',(.018,.020,.022),.02,.64)
def mesh(name,verts,faces,m,col):
    me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces)
    me.materials.append(m); me.update()
    ob=bpy.data.objects.new(name,me); col.objects.link(ob); return ob
def bevel(ob,width):
    mod=ob.modifiers.new('Edge radius','BEVEL'); mod.width=width; mod.segments=2
    ob.modifiers.new('Face normals','WEIGHTED_NORMAL')
def ring(name,x,y,z,outer,inner,depth,m,col,knurl=False):
    verts=[]; faces=[]; n=48 if knurl else 24
    for zz,r,outer_ring in ((z-depth/2,outer,True),(z+depth/2,outer,True),
                            (z+depth/2,inner,False),(z-depth/2,inner,False)):
        for i in range(n):
            a=tau*i/n
            rr=r*(.93 if knurl and outer_ring and i%2 else 1)
            verts.append((x+rr*cos(a),y+rr*sin(a),zz))
    for s in range(4):
        faces.extend((s*n+i,s*n+(i+1)%n,((s+1)%4)*n+(i+1)%n,((s+1)%4)*n+i) for i in range(n))
    return mesh(name,verts,faces,m,col)
side=groups['sidePanel'][1]; back=groups['backPanel'][1]
for ob in side.objects:
    if ob.name.startswith('Tempered glass pane'): bevel(ob,.00045)
for x in (-.196,.196):
    for y in (-.220,.220):
        ring('Glass isolation washer',x,y,.0016,.0048,.002,.0012,rubber,side)
        ring('Knurled captive thumbscrew',x,y,.0035,.004,.0011,.003,metal,side,True)
        ring('Screw head rim',x,y,.0051,.0037,.0011,.0004,metal,side)
for ob in back.objects:
    if ob.name.startswith(('Pressed steel rear side panel','Panel return flange','Rear panel pull tab')):
        ob.data.materials.clear(); ob.data.materials.append(steel)
        bevel(ob,.0004)
# Shallow external stiffening beads; the inner cable clearance remains unchanged.
def bead(x,y):
    outline=[(-.003,-.15),(.003,-.15),(.004,-.147),(.004,.147),
             (.003,.15),(-.003,.15),(-.004,.147),(-.004,-.147)]
    n=len(outline)
    verts=[(x+u,v+y,z) for z in (-.0015,-.00065) for u,v in outline]
    faces=[tuple(reversed(range(n))),tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    ob=mesh('Pressed stiffening bead',verts,faces,steel,back); bevel(ob,.0004)
for x in (-.105,.105): bead(x,0)
for y in (-.20,.20):
    ring('Rear captive fastener collar',-.198,y,-.0011,.0032,.0014,.001,metal,back)
    ring('Rear thumbscrew grip',-.198,y,-.0023,.0028,.0009,.0016,metal,back,True)
for x in (-.16,-.08,0,.08,.16):
    for y in (-.227,.227):
        # Retention tabs stay within the existing inward return envelope.
        verts=[(x+dx,y+dy,z) for z in (.001,.0035)
               for dx,dy in ((-.005,-.0015),(.005,-.0015),(.005,.0015),(-.005,.0015))]
        mesh('Folded retention tab',verts,[(0,3,2,1),(4,5,6,7),(0,1,5,4),
             (1,2,6,5),(2,3,7,6),(3,0,4,7)],steel,back)
def aim(ob): ob.rotation_euler=(-ob.location).to_track_quat('-Z','Y').to_euler()
for name,pos,power,size,color in [
    ('Key',(.45,-.35,.70),55,.55,(.92,.96,1)),
    ('Rim',(-.50,.22,.36),40,.40,(1,.86,.72)),
    ('Fill',(.2,.4,-.5),32,.45,(.85,.93,1))]:
    d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size; d.color=color
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
for name,pos,scale in [('Front view',(.42,-.28,.8),.65),('Rear view',(.42,-.28,-.8),.65),
                       ('Edge view',(.55,.12,.35),.35)]:
    d=bpy.data.cameras.new(name); d.type='ORTHO'; d.ortho_scale=scale
    ob=bpy.data.objects.new(name,d); rig.objects.link(ob); ob.location=pos; aim(ob)
scene.camera=bpy.data.objects['Front view']
scene.render.engine='CYCLES'; scene.cycles.device='CPU'; scene.cycles.samples=12
scene.cycles.use_denoising=False; scene.render.threads_mode='FIXED'; scene.render.threads=2
scene.render.resolution_x=900; scene.render.resolution_y=700; scene.render.resolution_percentage=100
scene.view_settings.view_transform='AgX'; scene.view_settings.exposure=-1.5
for base,cand in groups.values(): base.hide_render=True; base.hide_viewport=True
bpy.ops.wm.save_as_mainfile(filepath=str(out/'panels-candidate.blend'))
