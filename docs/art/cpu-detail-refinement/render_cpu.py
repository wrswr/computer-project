"""Render baseline and candidate using identical cameras and lights."""
from pathlib import Path
import bpy

out=Path(__file__).resolve().parent
scene=bpy.context.scene
baseline=bpy.data.collections['CPU baseline']
candidate=bpy.data.collections['CPU candidate']
for version in ('before','after'):
    baseline.hide_render=version!='before'
    candidate.hide_render=version!='after'
    for view in ('Top','Angle','Underside'):
        scene.camera=bpy.data.objects[view]
        scene.render.filepath=str(out / f'{version}-{view.lower()}.png')
        bpy.ops.render.render(write_still=True)
