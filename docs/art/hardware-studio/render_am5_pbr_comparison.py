"""Render identical socket close-ups from source and PBR candidate scenes."""
from pathlib import Path
import bpy
R=Path(__file__).resolve().parent
for label,blend in [('before','PC-WORLD-AM5-Studio.blend'),('after','PC-WORLD-AM5-Studio-PBR-candidate.blend')]:
 bpy.ops.wm.open_mainfile(filepath=str(R/blend))
 s=bpy.context.scene
 cam=bpy.data.objects.get('02 | Socket')
 if cam is None: raise RuntimeError('Socket detail camera missing')
 s.camera=cam; s.render.engine='CYCLES'; s.cycles.samples=12; s.cycles.use_denoising=True
 s.render.resolution_x=960; s.render.resolution_y=720; s.render.resolution_percentage=100
 s.render.filepath=str(R/f'AM5-PBR-{label}-closeup.png')
 bpy.ops.render.render(write_still=True)
 print('CLOSEUP',label,s.render.filepath)
