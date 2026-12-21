"""Render both versions with identical cameras, lights and exposure."""
from pathlib import Path
import bpy
import sys

OUT=Path(__file__).resolve().parent
scene=bpy.context.scene
baseline=bpy.data.collections['GPU baseline']
candidate=bpy.data.collections['GPU candidate']
views=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['Fan view','Edge view','Power view','Fin view']
cover_names=('GPU fan', 'Fan inlet', 'Fan inner shroud', 'Motor housing', 'Motor cap', 'Cap machined seam',
             'Swept pitched fan blades', 'Stationary motor supports', 'GPU shroud with fan opening', 'Shroud edge rail')
for version in ('before','after'):
    baseline.hide_viewport=False
    candidate.hide_viewport=False
    baseline.hide_render=version!='before'
    candidate.hide_render=version!='after'
    for name in views:
        covers=[obj for col in (baseline,candidate) for obj in col.objects if obj.name.startswith(cover_names)]
        previous=[obj.hide_render for obj in covers]
        if name == 'Fin view':
            for obj in covers: obj.hide_render=True
        scene.camera=bpy.data.objects[name]
        scene.render.filepath=str(OUT / f'{version}-{name.split()[0].lower()}.png')
        bpy.ops.render.render(write_still=True)
        for obj,hidden in zip(covers,previous): obj.hide_render=hidden
