from pathlib import Path
import bpy
out=Path(__file__).resolve().parent
bpy.context.preferences.filepaths.save_version=0
scene=bpy.context.scene
scene.render.threads_mode='FIXED'; scene.render.threads=2
base=bpy.data.collections['SSD baseline']; cand=bpy.data.collections['SSD candidate']
def texture(mat,file,socket,noncolor=False):
 tree=bpy.data.materials[mat].node_tree
 im=bpy.data.images.load(str(out/file),check_existing=True)
 if noncolor: im.colorspace_settings.name='Non-Color'
 im.pack()
 node=tree.nodes.new('ShaderNodeTexImage'); node.image=im
 tree.links.new(node.outputs['Color'],tree.nodes.get('Principled BSDF').inputs[socket])
texture('Dark green solder mask','mask.png','Base Color')
texture('Molded black epoxy','epoxy-rough.png','Roughness',True)
ink=bpy.data.materials.new('Laser marking'); ink.use_nodes=True
bs=ink.node_tree.nodes.get('Principled BSDF')
bs.inputs['Base Color'].default_value=(.15,.17,.16,1)
bs.inputs['Roughness'].default_value=.55
for label,x,y,z in [('CTRL',-.020,0,.00221),('NAND',.002,0,.00201),('NAND',.019,0,.00201)]:
 curve=bpy.data.curves.new('Package marking','FONT'); curve.body=label
 curve.size=.0018; curve.align_x='CENTER'; curve.align_y='CENTER'
 curve.materials.append(ink)
 ob=bpy.data.objects.new('Laser '+label,curve); cand.objects.link(ob); ob.location=(x,y,z)
for ob in cand.objects:
 if ob.type!='MESH': continue
 uv=ob.data.uv_layers.new(name='PCB projection')
 for loop in ob.data.loops:
  p=ob.matrix_world@ob.data.vertices[loop.vertex_index].co
  uv.data[loop.index].uv=(p.x/.08+.5,p.y/.022+.5)
for version in ('before','after'):
 base.hide_render=version!='before'; cand.hide_render=version!='after'
 for view in ('Angle','Top','Connector'):
  scene.camera=bpy.data.objects[view]
  scene.render.filepath=str(out/f'{version}-{view.lower()}.png')
  bpy.ops.render.render(write_still=True)
base.hide_render=True; cand.hide_render=False
scene.camera=bpy.data.objects['Angle']
bpy.ops.wm.save_as_mainfile(filepath=str(out/'nvme-pbr.blend'))
