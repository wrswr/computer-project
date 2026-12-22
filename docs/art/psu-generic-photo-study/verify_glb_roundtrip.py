import bpy, json, os
path=os.path.join(os.path.dirname(bpy.data.filepath),'psu-generic-photo-study.glb')
bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.delete(use_global=False)
bpy.ops.import_scene.gltf(filepath=path)
meshes=[o for o in bpy.context.scene.objects if o.type=='MESH']
verts=sum(len(o.data.vertices) for o in meshes)
tris=sum(sum(max(1,len(p.vertices)-2) for p in o.data.polygons) for o in meshes)
mins=[min((o.matrix_world @ __import__('mathutils').Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)]
maxs=[max((o.matrix_world @ __import__('mathutils').Vector(c))[i] for o in meshes for c in o.bound_box) for i in range(3)]
materials=len({m.name for o in meshes for m in o.data.materials if m})
report={'mesh_objects':len(meshes),'vertices':verts,'triangles':tris,'materials':materials,'bounds_m':[round(maxs[i]-mins[i],6) for i in range(3)],'textures_embedded':sum(1 for i in bpy.data.images if i.source=='FILE')}
out=os.path.join(os.path.dirname(bpy.data.filepath),'glb-roundtrip.json')
# Validate actual exported meshes, including curves converted by glTF.
import sys
sys.path.insert(0,r'C:\Users\Admin123\Documents\ChatGPT\电脑挑战\.agents\skills\blender-asset-qa\scripts')
import qa_check, review_shots
names=[o.name for o in meshes]
qa=qa_check.run(objects=names,profile='game',eps=0.0002,tol=0.001)
with open(os.path.join(os.path.dirname(bpy.data.filepath),'glb-qa.json'),'w',encoding='utf-8') as f: json.dump(qa,f,indent=2,ensure_ascii=False)
report['asset_qa_pass']=qa['pass']; report['asset_qa_errors']=qa['errors']; report['asset_qa_warnings']=qa['warnings']
review_shots.run(objects=names,out=os.path.join(os.path.dirname(bpy.data.filepath),'glb-qa-random.png'),views=['front','right','back','left','top','three_quarter'],mode='random',res=480)
review_shots.run(objects=names,out=os.path.join(os.path.dirname(bpy.data.filepath),'glb-qa-wire.png'),views=['front','right','top','three_quarter'],mode='wire',res=480)
with open(out,'w',encoding='utf-8') as f: json.dump(report,f,indent=2)
print('GLB_FULL_QA',json.dumps({'pass':qa['pass'],'errors':qa['errors'],'warnings':qa['warnings']}))
print('GLB_ROUNDTRIP',json.dumps(report))
