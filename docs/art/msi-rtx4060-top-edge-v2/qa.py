import json
import sys
from pathlib import Path
import bpy

skill = Path(r'C:/Users/Admin123/Documents/ChatGPT/电脑挑战/.agents/skills/blender-asset-qa/scripts')
sys.path.insert(0, str(skill))
import qa_check

candidate = bpy.data.collections['VENTUS black PCB candidate']
names = [o.name for o in candidate.objects if o.type == 'MESH' and
         o.name.startswith('Black PCB laminate')]
result = qa_check.run(objects=names, profile='render', eps=0.0002, tol=0.001, uv=False)
out = Path(__file__).resolve().parent / 'qa-results.json'
out.write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps({'pass': result['pass'], 'errors': result['errors'],
                  'warnings': result['warnings']}, indent=2))
