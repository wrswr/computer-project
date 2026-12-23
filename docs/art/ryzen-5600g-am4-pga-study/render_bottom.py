import bpy
from pathlib import Path
from mathutils import Vector
R=Path(__file__).resolve().parent
bpy.ops.wm.open_mainfile(filepath=str(R/'ryzen-5-5600g-am4-pga.blend'))
s=bpy.context.scene
s.render.engine='CYCLES'; s.cycles.samples=16; s.cycles.use_denoising=True
s.render.resolution_x=1200; s.render.resolution_y=900; s.render.resolution_percentage=100
s.view_settings.exposure=.6
back=bpy.data.objects.get('Studio_Backdrop')
if back: back.hide_render=True
df=bpy.data.lights.new('Underside fill','AREA'); df.energy=.12; df.shape='DISK'; df.size=.06
lf=bpy.data.objects.new('Underside fill',df); s.collection.objects.link(lf); lf.location=(.03,-.03,-.035)
lf.rotation_euler=(Vector((0,0,-.002))-lf.location).to_track_quat('-Z','Y').to_euler()
d=bpy.data.cameras.new('Camera_bottom_final'); d.type='ORTHO'; d.ortho_scale=.066
o=bpy.data.objects.new('Camera_bottom_final',d); s.collection.objects.link(o); o.location=(0,-.085,-.105)
o.rotation_euler=(Vector((0,0,-.0003))-o.location).to_track_quat('-Z','Y').to_euler(); s.camera=o
s.render.filepath=str(R/'5600g-bottom.png'); bpy.ops.render.render(write_still=True)

