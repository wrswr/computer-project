import bpy,sys,json,os
sys.path.insert(0,r'C:\Users\Admin123\Documents\ChatGPT\电脑挑战\.agents\skills\blender-asset-qa\scripts')
import qa_check
objects=[o.name for o in bpy.context.scene.objects if o.type=='MESH' and o.name!='Studio_Backdrop']
result=qa_check.run(objects=objects,profile='game',eps=0.00002,tol=0.001)
print('GPU_QA='+json.dumps({'pass':result.get('pass'),'errors':result.get('errors'),'warnings':result.get('warnings'),'triangles':sum(v.get('tris',0) for v in result.get('objects',{}).values()),'object_count':len(result.get('objects',{}))},ensure_ascii=False))
