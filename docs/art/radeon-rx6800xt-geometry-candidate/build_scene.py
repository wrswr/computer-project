"""Build a photo-reference Radeon RX 6800 XT board sample in Blender 5.2+.

Not a production/certified board model. Images are cropped from CC BY-SA 4.0
Commons source photographs and embedded in the exported GLB.
"""
import argparse
import math
import sys
from pathlib import Path

import bpy
from mathutils import Vector


def parse_args():
    argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    parser = argparse.ArgumentParser()
    parser.add_argument("--outdir", required=True)
    return parser.parse_args(argv)


def clear_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material(name, color, metallic=0.0, roughness=0.5):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1.0)
    m.use_nodes = True
    bsdf = next(n for n in m.node_tree.nodes if n.type == "BSDF_PRINCIPLED")
    bsdf.inputs["Base Color"].default_value = (*color, 1.0)
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    return m


def cube(name, location, scale, mat, bevel=0.0, collection=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=location)
    ob = bpy.context.object
    ob.name = name
    ob.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if mat:
        ob.data.materials.append(mat)
    if bevel:
        mod = ob.modifiers.new("Small manufactured edge radii", "BEVEL")
        mod.width = bevel
        mod.segments = 3
        mod.limit_method = "ANGLE"
        mod.harden_normals = True
        ob.modifiers.new("Weighted face normals", "WEIGHTED_NORMAL")
    if collection:
        for c in list(ob.users_collection):
            c.objects.unlink(ob)
        collection.objects.link(ob)
    return ob


def photo_plane(name, xspan, zspan, y, image_path, reverse=False, collection=None):
    x0, x1 = xspan
    z0, z1 = zspan
    verts = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
    face = (0, 3, 2, 1) if reverse else (0, 1, 2, 3)
    mesh = bpy.data.meshes.new(name + "Mesh")
    mesh.from_pydata(verts, [], [face])
    mesh.update()
    uv = mesh.uv_layers.new(name="PhotoUV")
    for loop in mesh.polygons[0].loop_indices:
        vi = mesh.loops[loop].vertex_index
        co = verts[vi]
        uv.data[loop].uv = ((co[0] - x0) / (x1 - x0), (co[2] - z0) / (z1 - z0))
    ob = bpy.data.objects.new(name, mesh)
    (collection or bpy.context.scene.collection).objects.link(ob)
    img = bpy.data.images.load(str(image_path), check_existing=True)
    img.pack()
    mat = bpy.data.materials.new(name + "PhotoMaterial")
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    nodes.clear()
    output = nodes.new("ShaderNodeOutputMaterial")
    emission = nodes.new("ShaderNodeEmission")
    emission.inputs["Strength"].default_value = 0.85
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = img
    tex.interpolation = "Linear"
    links.new(tex.outputs["Color"], emission.inputs["Color"])
    links.new(emission.outputs["Emission"], output.inputs["Surface"])
    mat.diffuse_color = (0.18, 0.18, 0.18, 1)
    ob.data.materials.append(mat)
    ob["reference_photo"] = image_path.name
    ob["license"] = "CC BY-SA 4.0, Vitaly Zdanevich"
    ob["edit_note"] = "Background cropped; fitted to an approximate planar GPU face."
    return ob


def point_camera(cam, target):
    cam.rotation_euler = (Vector(target) - cam.location).to_track_quat("-Z", "Y").to_euler()


def setup_camera(name, location, target, ortho, scene):
    data = bpy.data.cameras.new(name)
    cam = bpy.data.objects.new(name, data)
    scene.collection.objects.link(cam)
    cam.location = location
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = ortho
    point_camera(cam, target)
    return cam


def setup_lighting(scene):
    world = bpy.data.worlds.new("Neutral grey product studio")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = (0.19, 0.21, 0.24, 1)
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.18
    scene.world = world
    for name, loc, power, size, color in [
        ("Key softbox", (-0.24, -0.34, 0.29), 3.5, 0.34, (1.0, 0.89, 0.75)),
        ("Fill softbox", (0.31, -0.22, 0.10), 2.5, 0.28, (0.73, 0.83, 1.0)),
        ("Rim strip", (0.08, 0.22, 0.29), 4.0, 0.24, (1.0, 1.0, 1.0)),
    ]:
        data = bpy.data.lights.new(name, "AREA")
        data.energy = power
        data.shape = "DISK"
        data.size = size
        data.color = color
        ob = bpy.data.objects.new(name, data)
        scene.collection.objects.link(ob)
        ob.location = loc
        point_camera(ob, (0, 0, 0))


def add_torus(name, location, major_radius, minor_radius, mat, collection):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=48, minor_segments=10,
        major_radius=major_radius, minor_radius=minor_radius,
        location=location, rotation=(math.radians(90), 0, 0),
    )
    ob = bpy.context.object
    ob.name = name
    ob.data.materials.append(mat)
    for c in list(ob.users_collection):
        c.objects.unlink(ob)
    collection.objects.link(ob)
    return ob


def main():
    args = parse_args()
    out = Path(args.outdir).resolve()
    clear_scene()
    scene = bpy.context.scene
    scene.unit_settings.system = "METRIC"
    scene.unit_settings.scale_length = 1.0
    scene.render.engine = "BLENDER_EEVEE"
    scene.eevee.taa_render_samples = 32
    scene.render.resolution_x = 1100
    scene.render.resolution_y = 620
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "AgX"

    model = bpy.data.collections.new("RX6800XT_PhotoReference_Sample")
    scene.collection.children.link(model)
    model["model"] = "AMD Radeon RX 6800 XT reference card (photo-study sample)"
    model["dimensions_note"] = "Teaching proxy approximately 267 x 120 x 50 mm; not a certified product measurement."
    model["license"] = "CC BY-SA 4.0; source photographs by Vitaly Zdanevich."
    scene["not_for"] = "Compatibility, performance, repair diagnosis, scoring, or production asset certification."

    shroud = material("M_Shroud_graphite_approx", (0.018, 0.021, 0.024), 0.0, 0.78)
    edge = material("M_Edge_dark_metal_approx", (0.018, 0.021, 0.024), 0.05, 0.82)
    gold = material("M_PCIe_contact_gold_approx", (0.70, 0.43, 0.12), 0.82, 0.24)
    steel = material("M_IO_bracket_steel_approx", (0.23, 0.25, 0.26), 0.62, 0.39)
    port_dark = material("M_Port_interior_approx", (0.018, 0.021, 0.023), 0.12, 0.34)

    # Approximate body, dimensions in metres. Image planes carry the real
    # photographic appearance on each broad face.
    length, height, thickness = 0.267, 0.120, 0.050
    cube("Card_edge_and_cooling_stack_approx", (0, 0, 0), (length, thickness, height), edge, 0.003, model)
    photo_plane("Photo_front_three_fans", (-length / 2 + .001, length / 2 - .001),
                (-height / 2 + .001, height / 2 - .001), -thickness / 2 - .00025,
                out / "texture-front.jpg", False, model)
    photo_plane("Photo_backplate", (-length / 2 + .001, length / 2 - .001),
                (-height / 2 + .001, height / 2 - .001), thickness / 2 + .00025,
                out / "texture-back.jpg", True, model)

    # Relief approximations align with the photographed three-fan layout. The
    # blades and printed/photographed markings remain in the licensed photo.
    for idx, cx in enumerate((-0.091, 0.004, 0.095), 1):
        add_torus(f"Fan_{idx}_outer_lip_approx", (cx, -thickness / 2 - .0012, 0.001),
                  0.0395, 0.00105, shroud, model)

    # Gold edge fingers are representative blocks, not pin/electrical detail.
    cube("PCIe_contact_rail_approx", (0, 0, -height / 2 - .001), (0.188, 0.014, 0.002), gold, 0.0003, model)
    for i in range(38):
        x = -0.091 + i * (0.182 / 37)
        cube(f"PCIe_contact_{i+1:02d}_approx", (x, -0.008, -height / 2 - .0015),
             (0.0028, 0.0005, 0.0025), gold, 0.00015, model)

    # Approximate two-slot I/O bracket and four visible port recesses. These
    # openings are illustrative and do not assert exact port pin layouts.
    cube("IO_bracket_plate_approx", (-length / 2 - .0015, 0.0, 0),
         (0.0028, 0.046, height * 0.93), steel, 0.0010, model)
    for i, z in enumerate((0.035, 0.010, -0.015, -0.040), 1):
        cube(f"IO_port_recess_{i}_approx", (-length / 2 - .0032, 0.0, z),
             (0.001, 0.024, 0.014), port_dark, 0.001, model)
        cube(f"IO_port_lip_{i}_approx", (-length / 2 - .004, 0.0, z),
             (0.0012, 0.027, 0.017), steel, 0.001, model)

    # Side rail and cooling-edge detail. Fastener locations remain photographic
    # because the source already shows them and added guessed screws would mislead.
    cube("Upper_edge_rail_approx", (0, 0, height / 2 - .002), (length, thickness * .72, .004), shroud, .001, model)
    fin_mat = material("M_Heatsink_fin_aluminum_approx", (0.20, 0.22, 0.23), 0.66, 0.43)
    for i in range(20):
        x = -0.119 + i * (0.238 / 19)
        cube(f"Cooling_fin_edge_{i+1:02d}_approx", (x, 0, height / 2 + .00045),
             (0.0015, thickness * .82, .0010), fin_mat, 0.0002, model)
    # Geometry pass v2: keep licensed fan face graphics unobstructed. Add only
    # a thin perimeter relief behind the photo plane, with no hub or radial bars.
    for idx, cx in enumerate((-0.091, 0.004, 0.095), 1):
        add_torus(f"Fan_{idx}_edge_relief_behind_photo_approx", (cx, -thickness / 2 + .0010, 0.001),
                  0.0395, 0.00055, edge, model)
    # Rear fastener relief omitted: the reference photo already contains the visible screws.
    screw_mat=material("M_Fastener_dark_steel_approx", (.09,.10,.11), .78, .31)
    # A two-slot-height bracket gets visible folded lips and screw ears; exact port geometry is unverified.
    for z in (-.052,.052):
        cube(f"IO_bracket_fold_{'bottom' if z<0 else 'top'}_approx", (-length/2-.0038,0,z), (.002,.048,.003),steel,.0004,model)
    for z in (-.043,.043):
        bpy.ops.mesh.primitive_cylinder_add(vertices=16,radius=.002,depth=.001,location=(-length/2-.0045,-.024,z),rotation=(math.radians(90),0,0))
        fast=bpy.context.object; fast.name=f"IO_bracket_fastener_{z:+.3f}_approx"; fast.data.materials.append(screw_mat)
        for c in list(fast.users_collection): c.objects.unlink(fast)
        model.objects.link(fast)
    # Store the photo-attribution in the editable project as well as README.
    text = bpy.data.texts.new("PHOTO_LICENSE_AND_ATTRIBUTION")
    text.write("AMD Radeon RX 6800 XT photographic reference.\n")
    text.write("Photographer: Vitaly Zdanevich.\nLicense: CC BY-SA 4.0.\n")
    text.write("Front: https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-front.jpg\n")
    text.write("Back: https://commons.wikimedia.org/wiki/File:Amd-radeon-rx6800xt-from2020year-back.jpg\n")
    text.write("The source photos were cropped to remove surrounding background and fitted to approximate planar faces.\n")
    text.write("The model, texture-containing GLB, Blender project, and renders are distributed under CC BY-SA 4.0.\n")

    setup_lighting(scene)
    target = (0, 0, 0)
    cameras = {
        "front": setup_camera("Camera_front", (0, -0.76, 0.025), target, 0.37, scene),
        "back": setup_camera("Camera_back", (0, 0.76, 0.025), target, 0.37, scene),
        "three_quarter": setup_camera("Camera_three_quarter", (0.39, -0.53, 0.28), target, 0.39, scene),
    }
    # Render views are reference illustrations only.
    for name, cam in cameras.items():
        scene.camera = cam
        scene.render.filepath = str(out / f"render-{name}.png")
        bpy.ops.render.render(write_still=True)

    # Remove cameras and lights from the GLB selection, retaining only model.
    bpy.ops.object.select_all(action="DESELECT")
    for ob in model.objects:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = bpy.data.objects["Card_edge_and_cooling_stack_approx"]
    glb = out / "rx6800xt-geometry-candidate.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", use_selection=True,
        export_apply=True, export_image_format="AUTO", export_materials="EXPORT",
        export_texcoords=True, export_normals=True, export_cameras=False,
        export_lights=False, export_yup=True,
    )
    blend = out / "rx6800xt-geometry-candidate.blend"
    bpy.ops.wm.save_as_mainfile(filepath=str(blend))
    print("PHOTO_SAMPLE_FILES", glb, blend)


if __name__ == "__main__":
    main()





