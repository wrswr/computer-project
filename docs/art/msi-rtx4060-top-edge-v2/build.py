"""Retune exposed PCB edge material for the MSI RTX 4060 VENTUS candidate."""
from pathlib import Path
from math import pi
import bpy
from mathutils import Vector

out = Path(__file__).resolve().parent
scene = bpy.context.scene
base = bpy.data.collections['Editable graphics card']
base.name = 'VENTUS previous candidate'
candidate = bpy.data.collections.new('VENTUS black PCB candidate')
scene.collection.children.link(candidate)
for source in list(base.objects):
    duplicate = source.copy()
    if source.type == 'MESH':
        duplicate.data = source.data.copy()
    candidate.objects.link(duplicate)

# The current generic teaching material makes the visible board edge read as
# teal. This neutral black solder-mask PBR finish is closer to the official
# product exterior without changing geometry or the V4.2 fit envelope.
pcb_mat = bpy.data.materials.new('Neutral black solder mask V2')
pcb_mat.diffuse_color = (.008, .011, .013, 1)
pcb_bsdf = pcb_mat.node_tree.nodes.get('Principled BSDF')
pcb_bsdf.inputs['Base Color'].default_value = (.008, .011, .013, 1)
pcb_bsdf.inputs['Metallic'].default_value = .03
pcb_bsdf.inputs['Roughness'].default_value = .72
old_pcb = bpy.data.materials['Black solder mask']
for obj in candidate.objects:
    if obj.type != 'MESH':
        continue
    for slot_index, material in enumerate(obj.data.materials):
        if material == old_pcb:
            obj.data.materials[slot_index] = pcb_mat

scene.render.engine = 'CYCLES'
scene.cycles.device = 'CPU'
scene.cycles.samples = 16
scene.cycles.use_denoising = True
scene.render.threads_mode = 'FIXED'
scene.render.threads = 2
scene.render.resolution_x = 900
scene.render.resolution_y = 650
scene.render.resolution_percentage = 100

def aim(obj, point):
    obj.rotation_euler = (Vector(point)-obj.location).to_track_quat('-Z','Y').to_euler()

primary = bpy.data.objects['Product camera']
close_data = bpy.data.cameras.new('Top-edge detail camera')
close_data.type = 'ORTHO'
close_data.ortho_scale = .19
close = bpy.data.objects.new('Top-edge detail camera', close_data)
scene.collection.objects.link(close)
close.location = (.0, -.25, .205)
aim(close, (-.005, -.005, .052))

for state in ('before', 'after'):
    base.hide_render = state != 'before'
    candidate.hide_render = state != 'after'
    for camera, prefix in ((primary, 'same-view'), (close, 'top-edge')):
        scene.camera = camera
        scene.render.filepath = str(out / f'{state}-{prefix}.png')
        bpy.ops.render.render(write_still=True)

base.hide_render = True
candidate.hide_render = False
scene.camera = primary
bpy.context.preferences.filepaths.save_version = 0
bpy.ops.wm.save_as_mainfile(filepath=str(out / 'ventus-top-edge-v2.blend'))
