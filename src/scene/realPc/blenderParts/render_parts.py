"""Render selected editable parts in Blender without changing the source file."""
import bpy
from pathlib import Path
from mathutils import Vector

root=Path(__file__).resolve().parents[4]
out=root/'docs/evidence/atx-parts-blender-v4.1'
out.mkdir(parents=True,exist_ok=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=24
scene.cycles.use_denoising=True
scene.render.resolution_x=1000
scene.render.resolution_y=720
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs['Color'].default_value=(.16,.20,.24,1)
scene.world.node_tree.nodes['Background'].inputs['Strength'].default_value=.35
scene.view_settings.view_transform='AgX'
scene.view_settings.exposure=-.5
collections={c.name:c for c in bpy.data.collections}
for col in collections.values():
    for ob in col.objects: ob.hide_render=True

def area(name,loc,target,power,size,color):
    data=bpy.data.lights.new(name,'AREA')
    data.energy=power
    data.shape='DISK'
    data.size=size
    data.color=color
    ob=bpy.data.objects.new(name,data)
    scene.collection.objects.link(ob)
    ob.location=loc
    ob.rotation_euler=(Vector(target)-ob.location).to_track_quat('-Z','Y').to_euler()
    return ob

cam_data=bpy.data.cameras.new('Review camera')
cam=bpy.data.objects.new('Review camera',cam_data)
scene.collection.objects.link(cam)
scene.camera=cam
cam_data.type='ORTHO'

def render(name,parts,origin,eye,scale):
    for col in collections.values():
        for ob in col.objects: ob.hide_render=True
    for part in parts:
        for ob in collections[part].objects:
            ob.hide_render=False
    target=Vector(origin)
    cam.location=target+Vector(eye)
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    cam_data.ortho_scale=scale
    lights=[area('Key',target+Vector((scale*.5,-scale*.4,scale*1.1)),target,scale**2*80,scale*.85,(1,.91,.80)),
            area('Fill',target+Vector((-scale*.7,scale*.5,scale*.6)),target,scale**2*45,scale*.8,(.72,.84,1)),
            area('Rim',target+Vector((0,scale*.8,-scale*.6)),target,scale**2*60,scale*.65,(.8,.9,1))]
    scene.render.filepath=str(out/(name+'.png'))
    bpy.ops.render.render(write_still=True)
    for light in lights:
        data=light.data
        bpy.data.objects.remove(light,do_unlink=True)
        bpy.data.lights.remove(data)

render('01-cpu-top',['cpu'],(0,0,0),(.07,-.08,.13),.075)
render('02-cpu-lands',['cpu'],(0,0,0),(.04,-.05,-.13),.075)
render('03-gpu-fans',['gpu'],(1.68,0,0),(.17,-.36,.22),.29)
render('04-cooler',['cooler'],(1.26,0,.075),(.30,-.28,.22),.28)
render('05-memory',['memory'],(.42,0,.014),(.13,-.13,.11),.18)
for ob in collections['powerCabling'].objects:
    ob.location.x -= 3.78-2.52
render('06-case-rear-loom',['case','powerCabling'],(2.52,0,0),(.15,.14,-.95),.62)
