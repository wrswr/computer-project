from pathlib import Path
import bpy

out = Path(__file__).resolve().parent
scene = bpy.context.scene
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
baseline = bpy.data.objects['Staged harness V4.2 refined']
candidate = bpy.data.objects['Harness candidate mesh']
bpy.data.collections['Harness baseline'].hide_viewport = False
bpy.data.collections['Harness baseline'].hide_render = False
baseline.hide_viewport = False
for obj in (baseline, candidate):
    for key in obj.data.shape_keys.key_blocks[1:]:
        key.value = 1 if key.name == 'Stage 1' else 0
for label, show_candidate in [('before', False), ('after', True)]:
    baseline.hide_render = show_candidate
    candidate.hide_render = not show_candidate
    for name in ('Overview', 'Connector'):
        scene.camera = bpy.data.objects[name]
        scene.render.filepath = str(out / f'{label}-{name.lower()}.png')
        bpy.ops.render.render(write_still=True)
