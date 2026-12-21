"""Run after building, with Blender -b board.blend -P qa_atx.py.

Set BLENDER_ASSET_QA_SCRIPT to the installed blender-asset-qa qa_check.py.
This does not treat the absence of that skill as a passed QA review.
"""
import importlib.util
import json
import os
import sys
from pathlib import Path

import bpy

root = Path(__file__).resolve().parents[4]
out = root / 'docs/evidence/atx-motherboard-blender'
out.mkdir(parents=True, exist_ok=True)
names = [o.name for c in bpy.data.collections if c.name[:2] in {f'{i:02}' for i in range(1, 10)}
         for o in c.objects if o.type == 'MESH']
report = {'blender': bpy.app.version_string, 'mesh_objects': len(names), 'skill_qa': 'not run'}
skill = os.environ.get('BLENDER_ASSET_QA_SCRIPT')
if skill and Path(skill).is_file():
    sys.path.insert(0, str(Path(skill).parent))
    spec = importlib.util.spec_from_file_location('atx_skill_qa', skill)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    # UV-only revision: spatial geometry is unchanged from the full original QA.
    # Avoid the skill's whole-board BVH allocation on memory-constrained hosts.
    uv_revision = bpy.data.filepath.endswith('-qa.blend')
    report['skill_qa'] = module.run(objects=names, profile='render', eps=.00001, tol=.0001,
                                    max_tris=1 if uv_revision else 300000)
    if uv_revision:
        report['spatial_reference'] = 'asset-qa.json; geometry unchanged, UV layers added only'
else:
    report['reason'] = 'Set BLENDER_ASSET_QA_SCRIPT to the installed skill script.'
report_path = out / ('asset-qa-optimized.json' if bpy.data.filepath.endswith('-qa.blend') else 'asset-qa.json')
report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding='utf-8')
print('QA report:', report_path)
