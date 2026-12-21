"""Run the installed asset QA separately for each editable part."""
import importlib.util
import json
import os
import sys
from pathlib import Path
import bpy

root=Path(__file__).resolve().parents[4]
skill=Path(os.environ['BLENDER_ASSET_QA_SCRIPT'])
sys.path.insert(0,str(skill.parent))
spec=importlib.util.spec_from_file_location('pcworld_parts_qa',skill)
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)
report={'blender':bpy.app.version_string,'profile':'render','spatial_checks':'skipped for memory; inspect each part in render','parts':{}}
for col in bpy.data.collections:
    names=[o.name for o in col.objects if o.type=='MESH']
    if not names: continue
    result=module.run(objects=names,profile='render',eps=.00001,tol=.0001,max_tris=0)
    report['parts'][col.name]={'pass':result['pass'],'errors':result['errors'],
        'warnings':result['warnings'],'mesh_objects':len(names)}
dest=root/'docs/evidence/atx-parts-blender-v4.1/parts-qa.json'
dest.parent.mkdir(parents=True,exist_ok=True)
dest.write_text(json.dumps(report,indent=2,ensure_ascii=False),encoding='utf8')
print('QA',[(k,v['pass'],len(v['errors']),len(v['warnings'])) for k,v in report['parts'].items()])
