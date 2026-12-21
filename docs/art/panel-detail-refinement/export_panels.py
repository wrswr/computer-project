from pathlib import Path
from math import pi
import bpy
from mathutils import Matrix
out=Path(__file__).resolve().parent
bpy.context.view_layer.update()
deps=bpy.context.evaluated_depsgraph_get()
basis=Matrix.Rotation(pi/2,4,'X') @ Matrix.Scale(6.35,4)
for part in ('sidePanel','backPanel'):
    batches={}
    for ob in bpy.data.collections[part+' candidate'].objects:
        ev=ob.evaluated_get(deps); data=ev.to_mesh()
        if not data: continue
        transform=basis @ ev.matrix_world
        remaps={}
        for p in data.polygons:
            name=data.materials[p.material_index].name
            verts,faces,smooth=batches.setdefault(name,([],[],[]))
            remap=remaps.setdefault(name,{})
            face=[]
            for i in p.vertices:
                if i not in remap:
                    remap[i]=len(verts); verts.append(tuple(transform @ data.vertices[i].co))
                face.append(remap[i])
            faces.append(face); smooth.append(p.use_smooth)
        ev.to_mesh_clear()
    col=bpy.data.collections.new(part+' export'); bpy.context.scene.collection.children.link(col)
    bpy.ops.object.select_all(action='DESELECT')
    objects=[]
    for name,(verts,faces,smooth) in batches.items():
        me=bpy.data.meshes.new(name); me.from_pydata(verts,[],faces)
        me.materials.append(bpy.data.materials[name]); me.update()
        for p,s in zip(me.polygons,smooth): p.use_smooth=s
        ob=bpy.data.objects.new(name,me); col.objects.link(ob); ob.select_set(True); objects.append(ob)
    bpy.context.view_layer.objects.active=objects[0]
    bpy.ops.export_scene.gltf(filepath=str(out/(part+'-candidate.glb')),export_format='GLB',use_selection=True,export_yup=True)
    for ob in objects:
        me=ob.data; bpy.data.objects.remove(ob,do_unlink=True); bpy.data.meshes.remove(me)
    bpy.data.collections.remove(col)
