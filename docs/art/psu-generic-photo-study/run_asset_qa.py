import bpy, os, sys, json
SKILL=r'C:\Users\Admin123\Documents\ChatGPT\电脑挑战\.agents\skills\blender-asset-qa\scripts'
sys.path.insert(0,SKILL)
import qa_check, review_shots
out=os.path.dirname(bpy.data.filepath)
objs=[o.name for o in bpy.context.scene.objects if o.type=='MESH' and o.name!='Studio_Ground']
report=qa_check.run(objects=objs,profile='game',eps=0.0002,tol=0.001)
with open(os.path.join(out,'qa-all-mesh.json'),'w',encoding='utf-8') as f: json.dump(report,f,indent=2,ensure_ascii=False)
print('QA_RESULT',json.dumps({k:report[k] for k in ('pass','errors','warnings','ground_z','zfighting','floating','back_to_back','enclosed')},ensure_ascii=False))
# review selected product meshes from six standard directions, random colors and topology wire
review_shots.run(objects=objs,out=os.path.join(out,'qa-random.png'),views=['front','right','back','left','top','three_quarter'],mode='random',res=480)
review_shots.run(objects=objs,out=os.path.join(out,'qa-wire.png'),views=['front','right','top','three_quarter'],mode='wire',res=480)
print('REVIEW_DONE')
