import bpy, os
from mathutils import Vector
ROOT=r'E:\computerstudy\docs\art\noctua-nh-d14-photo-study'
bpy.ops.wm.open_mainfile(filepath=os.path.join(ROOT,'nh-d14-photo-study.blend'))
sc=bpy.context.scene; sc.eevee.taa_render_samples=48
cam=sc.camera
for tag,loc in [('front',(.08,-.42,.15)),('three-quarter',(.30,-.34,.22)),('rear',(-.08,.42,.15))]:
    cam.location=loc; cam.rotation_euler=(Vector((0,0,.078))-cam.location).to_track_quat('-Z','Y').to_euler(); sc.render.filepath=os.path.join(ROOT,f'nhd14-{tag}.png'); bpy.ops.render.render(write_still=True)
