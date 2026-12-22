"""Run the shared blender-asset-qa skill against every mesh in the saved scene."""
import sys, json
from pathlib import Path
import bpy
skill = Path(r'C:/Users/Admin123/Documents/ChatGPT/电脑挑战/.agents/skills/blender-asset-qa/scripts')
sys.path.insert(0, str(skill))
import qa_check
objects = [o.name for o in bpy.context.scene.objects if o.type == 'MESH']
result = qa_check.run(objects=objects, profile='render', eps=.0002, tol=.001)
print('@@FULL_SCENE_QA@@' + json.dumps(result, ensure_ascii=False))
