"""Render comparison views from the saved candidate, in a separate process."""
from pathlib import Path
import bpy
from mathutils import Vector
OUT = Path(__file__).resolve().parent
scene = bpy.context.scene
rig = bpy.data.collections['Candidate studio']
baseline = bpy.data.collections['Baseline VRM and power - comparison only']
vrm = bpy.data.collections['05 VRM and heatsinks']
power = bpy.data.collections['07 Power connectors']
views = [('vrm',bpy.data.objects['VRM close view']),('connectors',bpy.data.objects['Power close view']),('eps',bpy.data.objects['EPS close view'])]
def render_views(prefix):
    for name, cam in views:
        scene.camera = cam
        scene.render.filepath = str(OUT / f'{prefix}-{name}.png')
        bpy.ops.render.render(write_still=True)
# Limit the offline render to the photographed board face. The original source
# and the full exported board remain unchanged by these temporary visibility flags.


for col in bpy.data.collections:
    if col.name[:2] not in {f'{i:02}' for i in range(1, 11)}:
        continue
    for obj in col.objects:
        if obj.type not in {'MESH', 'CURVE', 'FONT'}:
            continue
        corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
        if max(p.z for p in corners) < 0 or min(p.y for p in corners) > .155 or max(p.y for p in corners) < -.005:
            obj.hide_render = True
candidate_objects = list(vrm.objects) + list(power.objects)
for obj in candidate_objects:
    if not obj.name.startswith(('Rear IO armor', 'IO armor')):
        obj.hide_render = True
baseline.hide_viewport = False
baseline.hide_render = False
render_views('before')
baseline.hide_render = True
for obj in candidate_objects:
    if not obj.name.startswith(('Rear IO armor', 'IO armor')):
        obj.hide_render = False
render_views('after')
