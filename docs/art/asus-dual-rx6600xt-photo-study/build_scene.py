"""Build a reference-only ASUS Dual RX 6600 XT photo study in Blender 5.2+.

Front photograph is licensed CC BY 2.0 by Chi Ho Chan. The back is modeled
geometry only and must not be represented as a photograph of this SKU.
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    p = argparse.ArgumentParser()
    p.add_argument("--outdir", required=True)
    return p.parse_args(argv)


def mat(name, color, metallic=0.0, rough=0.5):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    bs = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    bs.inputs['Base Color'].default_value = (*color, 1)
    bs.inputs['Metallic'].default_value = metallic
    bs.inputs['Roughness'].default_value = rough
    return m


def box(name, loc, dims, material, bevel=0, col=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    ob = bpy.context.object
    ob.name = name
    ob.dimensions = dims
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material: ob.data.materials.append(material)
    if bevel:
        b = ob.modifiers.new('Manufactured edge radius', 'BEVEL')
        b.width, b.segments = bevel, 3
        ob.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    if col:
        for c in list(ob.users_collection): c.objects.unlink(ob)
        col.objects.link(ob)
    return ob


def photo_face(path, x0, x1, z0, z1, y, col):
    verts=[(x0,y,z0),(x1,y,z0),(x1,y,z1),(x0,y,z1)]
    mesh=bpy.data.meshes.new('PhotoFrontMesh')
    mesh.from_pydata(verts,[],[(0,1,2,3)]); mesh.update()
    uv=mesh.uv_layers.new(name='PhotoUV')
    for li in mesh.polygons[0].loop_indices:
        v=verts[mesh.loops[li].vertex_index]
        uv.data[li].uv=((v[0]-x0)/(x1-x0),(v[2]-z0)/(z1-z0))
    ob=bpy.data.objects.new('Licensed_photo_front_projection',mesh); col.objects.link(ob)
    image=bpy.data.images.load(str(path),check_existing=True); image.pack()
    m=bpy.data.materials.new('M_CC_BY2_front_photo'); m.use_nodes=True
    nodes=m.node_tree.nodes; links=m.node_tree.links; nodes.clear()
    out=nodes.new('ShaderNodeOutputMaterial'); emit=nodes.new('ShaderNodeEmission')
    emit.inputs['Strength'].default_value=.85
    tex=nodes.new('ShaderNodeTexImage'); tex.image=image
    links.new(tex.outputs['Color'],emit.inputs['Color']); links.new(emit.outputs[0],out.inputs['Surface'])
    ob.data.materials.append(m)
    ob['source']='Chi Ho Chan, CC BY 2.0; cropped/scaled projection'; ob['backside_photo']=False
    return ob


def camera(name, loc, target, scale, scene):
    d=bpy.data.cameras.new(name); o=bpy.data.objects.new(name,d); scene.collection.objects.link(o)
    o.location=loc; d.type='ORTHO'; d.ortho_scale=scale
    o.rotation_euler=(Vector(target)-o.location).to_track_quat('-Z','Y').to_euler()
    return o


def main():
    a=args(); root=Path(a.outdir).resolve()
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.unit_settings.system='METRIC'; s.unit_settings.scale_length=1
    s.render.engine='BLENDER_EEVEE'; s.eevee.taa_render_samples=32
    s.render.resolution_x=1100; s.render.resolution_y=680; s.render.resolution_percentage=100
    s.render.image_settings.file_format='PNG'; s.view_settings.view_transform='AgX'
    c=bpy.data.collections.new('ASUS_Dual_RX6600XT_reference_sample'); s.collection.children.link(c)
    c['model']='ASUS Dual Radeon RX 6600 XT OC 8GB (Dual-RX6600XT-O8G)'
    c['official_dimensions_mm']='243 x 134 x 49; dimensions refer to the product including its 2.5-slot cooler'
    c['back']='Approximate modeled backplate. No same-SKU back photograph was verified.'
    c['limits']='Visual sample only; not CAD, compatibility, electrical, performance, or scoring asset.'
    dark=mat('M_dark_shroud',(0.025,.029,.032),.08,.62)
    metal=mat('M_anodized_edge',(.12,.14,.15),.62,.36)
    fin=mat('M_aluminum_fins',(.27,.29,.30),.72,.37)
    gold=mat('M_contact_gold',(.72,.47,.13),.78,.27)
    back=mat('M_approx_backplate',(.055,.062,.067),.38,.44)
    steel=mat('M_io_bracket',(.34,.37,.38),.74,.29)
    port=mat('M_port_dark',(.012,.014,.016),.08,.4)
    # official outer dimensions in metres, with photo-matched aspect preserved.
    L,H,T=.243,.134,.049
    box('GPU_body_and_heatsink_proxy',(0,0,0),(L,T,H),metal,.003,c)
    photo_face(root/'reference-front.jpg',-L/2+.001,L/2-.001,-H/2+.001,H/2-.001,-T/2-.0003,c)
    box('Modeled_backplate_approximation',(0,T/2+.0005,0),(L-.003,.001,H-.003),back,.002,c)
    # two fan rings and hubs follow the photographic centres, remaining slightly raised.
    for i,x in enumerate((-.053,.053),1):
        bpy.ops.mesh.primitive_torus_add(major_segments=48,minor_segments=10,major_radius=.040,minor_radius=.0012,
            location=(x,-T/2-.0012,.002),rotation=(math.radians(90),0,0))
        ob=bpy.context.object; ob.name=f'Fan_{i}_rim_proxy'; ob.data.materials.append(dark)
        for old in list(ob.users_collection): old.objects.unlink(ob)
        c.objects.link(ob)
        bpy.ops.mesh.primitive_cylinder_add(vertices=32,radius=.010,depth=.002,location=(x,-T/2-.0016,.002),rotation=(math.radians(90),0,0))
        ob=bpy.context.object; ob.name=f'Fan_{i}_hub_proxy'; ob.data.materials.append(dark)
        for old in list(ob.users_collection): old.objects.unlink(ob)
        c.objects.link(ob)
    for i in range(18):
        x=-.111+i*(.222/17)
        box(f'Heatsink_fin_{i+1:02d}_proxy',(x,0,H/2+.0004),(.0012,T*.74,.0012),fin,.0002,c)
    box('PCIe_contact_rail_proxy',(.005,0,-H/2-.001),(.164,.012,.002),gold,.0002,c)
    for i in range(33):
        x=-.076+i*.00475
        box(f'PCIe_contact_{i+1:02d}_proxy',(x,-.006,-H/2-.0018),(.0024,.0005,.0025),gold,.00012,c)
    # Approximate 2-slot I/O bracket and dark port openings. Exact layout not asserted.
    box('IO_bracket_proxy',(-L/2-.001,0,0),(.002,.046,H*.94),steel,.0008,c)
    for i,z in enumerate((.035,.012,-.012,-.035),1):
        box(f'IO_opening_{i}_proxy',(-L/2-.0022,0,z),(.001,.024,.012),port,.0006,c)
    for i,x in enumerate((-.105,-.075,.075,.105),1):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.0018,depth=.0008,location=(x,T/2+.001,H/2-.008),rotation=(math.radians(90),0,0))
        ob=bpy.context.object; ob.name=f'Backplate_fastener_{i}_proxy'; ob.data.materials.append(steel)
        for old in list(ob.users_collection): old.objects.unlink(ob)
        c.objects.link(ob)
    text=bpy.data.texts.new('PHOTO_ATTRIBUTION')
    text.write('Photo: ASUS AMD RX 6600 XT - Dual fan (52000061780), Chi Ho Chan, CC BY 2.0.\n')
    text.write('Source: https://commons.wikimedia.org/wiki/File:ASUS_AMD_RX_6600_XT_-_Dual_fan_(52000061780).jpg\n')
    text.write('Edit: cropped/scaled and projected to front plane. Back has modeled approximation only; no matching photo.\n')
    world=bpy.data.worlds.new('Neutral studio'); world.use_nodes=True
    world.node_tree.nodes['Background'].inputs['Color'].default_value=(.12,.14,.16,1)
    world.node_tree.nodes['Background'].inputs['Strength'].default_value=.2; s.world=world
    for name,loc,power,size in [('Key',(-.23,-.3,.25),25,.3),('Fill',(.25,-.2,.06),15,.25),('Rim',(.1,.2,.24),20,.22)]:
        d=bpy.data.lights.new(name,'AREA'); d.energy=power; d.shape='DISK'; d.size=size
        o=bpy.data.objects.new(name,d); s.collection.objects.link(o); o.location=loc
        o.rotation_euler=(Vector((0,0,0))-o.location).to_track_quat('-Z','Y').to_euler()
    cams={
      'front':camera('Camera_front',(0,-.68,.02),(0,0,0),.34,s),
      'back':camera('Camera_back',(0,.68,.02),(0,0,0),.34,s),
      'three_quarter':camera('Camera_three_quarter',(.34,-.50,.24),(0,0,0),.37,s),
    }
    for name,cam in cams.items():
        s.camera=cam; s.render.filepath=str(root/f'render-{name}.png'); bpy.ops.render.render(write_still=True)
    bpy.ops.object.select_all(action='DESELECT')
    for ob in c.objects: ob.select_set(True)
    bpy.context.view_layer.objects.active=bpy.data.objects['GPU_body_and_heatsink_proxy']
    bpy.ops.export_scene.gltf(filepath=str(root/'asus-dual-rx6600xt-photo-study.glb'),export_format='GLB',
        use_selection=True,export_apply=True,export_image_format='AUTO',export_materials='EXPORT',export_texcoords=True,export_normals=True)
    bpy.ops.wm.save_as_mainfile(filepath=str(root/'asus-dual-rx6600xt-photo-study.blend'))
    print('ASUS6600XT_OUTPUT',root)


if __name__=='__main__': main()
