import json
import sys
from pathlib import Path

skill = Path(r'C:/Users/Admin123/Documents/ChatGPT/电脑挑战/.agents/skills/blender-asset-qa/scripts')
sys.path.insert(0, str(skill))
import qa_check
import bpy

objects = [o.name for o in bpy.data.collections['Case fan detail candidate'].objects
           if o.name.lower().startswith(('front fan ', 'intake motor support', 'fan '))]
result = qa_check.run(objects=objects, profile='render', eps=0.0002, tol=0.001, uv=False)
out = Path(__file__).resolve().parent / 'qa-results.json'
out.write_text(json.dumps(result, indent=2), encoding='utf-8')
print(json.dumps({'pass': result['pass'], 'errors': result['errors'],
                  'warnings': result['warnings'], 'objects': result['objects']}, indent=2))
