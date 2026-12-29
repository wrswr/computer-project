"""Run in Blender with the sibling photo-reference .blend open."""
import math
from pathlib import Path

import bmesh
import bpy

OUT = Path(__file__).resolve().parent
SCENE = bpy.context.scene
SOURCE = bpy.data.collections["RX6800XT_PhotoReference_Sample"]
FRONT = bpy.data.objects["Photo_front_three_fans"]
BODY = bpy.data.objects["Card_edge_and_cooling_stack_approx"]
PHOTO = FRONT.data.materials[0]
IMAGE = next(node.image for node in PHOTO.node_tree.nodes if node.type == "TEX_IMAGE")
WIDTH, HEIGHT = IMAGE.size
FACE_Y = FRONT.data.vertices[0].co.y
CANDIDATE = bpy.data.collections.new("RX6800XT_Fan_Geometry_Candidate")
SCENE.collection.children.link(CANDIDATE)

# Coordinates are traced on the existing 1243 x 512 front texture, in pixels
# from the upper left. Radii deliberately follow the projected openings.
FANS = (
    ((211, 253), (192, 194), ((26, 13), (414, 14), (414, 483), (9, 494), (1, 403), (11, 88))),
    ((620, 248), (190, 193), ((414, 14), (452, 26), (737, 25), (815, 10), (815, 483), (414, 483))),
    ((1028, 244), (191, 194), ((815, 10), (1205, 5), (1217, 71), (1234, 390), (1233, 479), (815, 483))),
)
if (WIDTH, HEIGHT) != (1243, 512):
    raise ValueError(f"Front image changed from the traced reference: {WIDTH} x {HEIGHT}")


def material(name, color, metal, roughness):
    result = bpy.data.materials.new(name)
    result.diffuse_color = (*color, 1)
    shader = next(node for node in result.node_tree.nodes if node.type == "BSDF_PRINCIPLED")
    shader.inputs["Base Color"].default_value = (*color, 1)
    shader.inputs["Metallic"].default_value = metal
    shader.inputs["Roughness"].default_value = roughness
    return result


rim = material("Fan mouth · satin machined trim", (.21, .23, .25), .72, .37)
lining = material("Fan well · molded dark polymer", (.025, .029, .034), .05, .51)
rotor = material("Fan rotor · graphite glass-filled polymer", (.085, .089, .093), .1, .38)
fin = material("Recessed cooling fins · dark aluminum", (.10, .106, .11), .62, .44)
hub_photo = material("Hub face · front photo crop", (.15, .15, .15), .15, .44)
hub_nodes = hub_photo.node_tree.nodes
hub_texture = hub_nodes.new("ShaderNodeTexImage")
hub_texture.image = IMAGE
hub_photo.node_tree.links.new(
    hub_texture.outputs["Color"],
    next(node for node in hub_nodes if node.type == "BSDF_PRINCIPLED").inputs["Base Color"],
)


def xyz(pixel, y):
    return ((pixel[0] / WIDTH - .5) * .265, y, (.5 - pixel[1] / HEIGHT) * .118)


def mesh_object(name, vertices, faces, surface, *, pixels=None, closed=False, smooth=False):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    if closed:
        edit = bmesh.new()
        edit.from_mesh(mesh)
        bmesh.ops.recalc_face_normals(edit, faces=list(edit.faces))
        edit.to_mesh(mesh)
        edit.free()
    if pixels is not None:
        uv = mesh.uv_layers.new(name="PhotoUV")
        for loop in mesh.loops:
            x, y = pixels[loop.vertex_index]
            uv.data[loop.index].uv = (x / WIDTH, 1 - y / HEIGHT)
    for face in mesh.polygons:
        face.use_smooth = smooth
    mesh.materials.append(surface)
    obj = bpy.data.objects.new(name, mesh)
    CANDIDATE.objects.link(obj)
    return obj


def point(center, radii, angle, scale=1.0):
    return (
        center[0] + radii[0] * math.cos(angle) * scale,
        center[1] + radii[1] * math.sin(angle) * scale,
    )


def cross(a, b):
    return a[0] * b[1] - a[1] * b[0]


def exterior_point(center, polygon, angle):
    direction = math.cos(angle), math.sin(angle)
    for start, end in zip(polygon, polygon[1:] + polygon[:1]):
        edge = end[0] - start[0], end[1] - start[1]
        offset = start[0] - center[0], start[1] - center[1]
        divisor = cross(direction, edge)
        if abs(divisor) < 1e-8:
            continue
        distance = cross(offset, edge) / divisor
        edge_position = cross(offset, direction) / divisor
        if distance >= 0 and -1e-8 <= edge_position <= 1 + 1e-8:
            return center[0] + distance * direction[0], center[1] + distance * direction[1]
    raise ValueError(f"No intersection for traced shroud segment at {angle}")


def add_shroud_segment(name, center, radii, polygon):
    # Sample the ellipse by direction so the spokes hit the polygon's exact
    # corners. The textured mesh stops at the opening, including at grazing angles.
    angles = {math.tau * i / 96 for i in range(96)}
    angles.update(math.atan2(y - center[1], x - center[0]) % math.tau for x, y in polygon)
    angles = sorted(angles)
    vertices = []
    for angle in angles:
        dx, dy = math.cos(angle), math.sin(angle)
        distance = 1 / math.hypot(dx / radii[0], dy / radii[1])
        inner = center[0] + dx * distance, center[1] + dy * distance
        vertices.extend((inner, exterior_point(center, polygon, angle)))
    faces = []
    for i in range(len(angles)):
        j = (i + 1) % len(angles)
        faces.append((2 * i, 2 * j, 2 * j + 1, 2 * i + 1))
    mesh_object(name, [xyz(p, FACE_Y) for p in vertices], faces, PHOTO, pixels=vertices)


def ring(name, center, radii, profile, surface):
    sides = 96
    vertices = [
        xyz(point(center, radii, math.tau * i / sides, radius), FACE_Y + depth)
        for radius, depth in profile for i in range(sides)
    ]
    faces = []
    for row in range(len(profile)):
        next_row = (row + 1) % len(profile)
        for i in range(sides):
            j = (i + 1) % sides
            faces.append((row * sides + i, row * sides + j, next_row * sides + j, next_row * sides + i))
    return mesh_object(name, vertices, faces, surface, closed=True, smooth=True)


def add_hub(name, center, radii):
    sides = 64
    profile = ((.31, .0038), (.337, .0042), (.354, .0054), (.354, .0090), (.32, .0096))
    vertices = [
        xyz(point(center, radii, math.tau * i / sides, radius), FACE_Y + depth)
        for radius, depth in profile for i in range(sides)
    ]
    faces = [(i, (i + 1) % sides, sides + (i + 1) % sides, sides + i) for i in range(sides)]
    for row in range(1, len(profile) - 1):
        faces.extend(tuple(vertex + row * sides for vertex in face) for face in faces[:sides])
    faces.extend((tuple(reversed(range(sides))), tuple(range((len(profile) - 1) * sides, len(profile) * sides))))
    hub = mesh_object(name, vertices, faces, rotor, closed=True, smooth=True)
    for face in (hub.data.polygons[-2], hub.data.polygons[-1]):
        face.use_smooth = False
    pixels = [point(center, radii, math.tau * i / sides, .31) for i in range(sides)]
    mesh_object(
        f"{name} · photographed medallion",
        [xyz(p, FACE_Y + .00372) for p in pixels],
        [tuple(reversed(range(sides)))],
        hub_photo,
        pixels=pixels,
    )


def add_rotor_blades(name, center, radii, phase):
    vertices, faces = [], []
    radial, chord = 12, 6
    surface_count = (radial + 1) * (chord + 1)
    for blade in range(9):
        base = len(vertices)
        for layer in (0, 1):
            for r in range(radial + 1):
                span = r / radial
                radius = .315 + .605 * span
                sweep = phase + math.tau * blade / 9 - .72 * span ** 1.18
                width = .25 + .23 * math.sin(math.pi * span * .86) - .17 * span ** 9
                for c in range(chord + 1):
                    section = c / chord
                    angle = sweep + width * (section - .5)
                    radius_at_tip = radius - .032 * span ** 8 * (2 * section - 1) ** 2
                    pitch = .004 + .0062 * section + .0014 * span - .0015 * math.sin(math.pi * section)
                    thickness = .00026 + .00042 * math.sin(math.pi * section)
                    vertices.append(xyz(point(center, radii, angle, radius_at_tip), FACE_Y + pitch + layer * thickness))
        for r in range(radial):
            for c in range(chord):
                a = base + r * (chord + 1) + c
                grid = (a, a + 1, a + chord + 2, a + chord + 1)
                faces.extend((grid, tuple(i + surface_count for i in reversed(grid))))
        perimeter = list(range(chord + 1))
        perimeter += [r * (chord + 1) + chord for r in range(1, radial + 1)]
        perimeter += [radial * (chord + 1) + c for c in range(chord - 1, -1, -1)]
        perimeter += [r * (chord + 1) for r in range(radial - 1, 0, -1)]
        for i, j in zip(perimeter, perimeter[1:] + perimeter[:1]):
            faces.append((base + i, base + j, base + j + surface_count, base + i + surface_count))
    mesh_object(name, vertices, faces, rotor, closed=True, smooth=True)


def add_fins(name, center, radii):
    # Shorten each fin to a chord of the local well, behind the blade tips.
    vertices, faces = [], []
    for i in range(-10, 11):
        across = i * .08
        x = center[0] + radii[0] * across
        height = radii[1] * math.sqrt(.87 ** 2 - across ** 2)
        base = len(vertices)
        for depth in (.0125, .015):
            for dx, dz in ((-1.2, -height), (1.2, -height), (1.2, height), (-1.2, height)):
                vertices.append(xyz((x + dx, center[1] + dz), FACE_Y + depth))
        faces.extend(tuple(base + k for k in face) for face in (
            (0, 1, 2, 3), (4, 7, 6, 5), (0, 4, 5, 1),
            (1, 5, 6, 2), (2, 6, 7, 3), (3, 7, 4, 0),
        ))
    mesh_object(name, vertices, faces, fin, closed=True)


def cube_shell_copy():
    # Pull the original solid proxy behind the rotor wells while retaining
    # the back edge. No cutout is painted or hidden behind the blades.
    shell = BODY.copy()
    shell.data = BODY.data.copy()
    shell.name = "Card proxy · recessed front behind rotors"
    CANDIDATE.objects.link(shell)
    for vertex in shell.data.vertices:
        if vertex.co.y < 0:
            vertex.co.y = FACE_Y + .0155


def render_preview(path):
    SCENE.render.filepath = str(path)
    bpy.ops.render.render(write_still=True)


def main():
    baseline = [BODY, FRONT]
    baseline.extend(o for o in SOURCE.objects if o.name.endswith("_outer_lip_approx"))
    cube_shell_copy()
    for index, (center, radii, polygon) in enumerate(FANS, 1):
        label = f"Fan {index}"
        add_shroud_segment(f"{label} · traced shroud photo surround", center, radii, polygon)
        ring(f"{label} · beveled trim ring", center, radii,
             ((1.009, .0006), (1.002, -.0008), (.980, -.0014), (.953, -.0005), (.948, .0014), (1.009, .0022)), rim)
        ring(f"{label} · recessed duct wall", center, radii,
             ((.965, .0009), (.939, .0016), (.936, .0138), (.970, .0154), (.992, .0138), (.991, .0010)), lining)
        add_fins(f"{label} · recessed fin-bank proxy", center, radii)
        add_rotor_blades(f"{label} · nine swept solid blades", center, radii, (index - 2) * .24)
        add_hub(f"{label} · molded hub", center, radii)

    for obj in baseline:
        obj.hide_render = True
        obj.hide_set(True)
    attribution = bpy.data.texts["PHOTO_LICENSE_AND_ATTRIBUTION"]
    attribution.write(
        "\nFan-geometry study: traced and removed the photographed fan wells from the front UV mesh. "
        "Retained front surround, hub medallions and back photo. Added approximate solid rotors, trim, "
        "recessed wells and fins. This derivative is CC BY-SA 4.0.\n"
    )
    SCENE.camera = bpy.data.objects["Camera_three_quarter"]
    SCENE.camera.data.ortho_scale = .335
    SCENE.render.engine = "CYCLES"
    SCENE.cycles.device = "CPU"
    SCENE.cycles.samples = 10
    SCENE.cycles.use_denoising = False
    SCENE.render.threads_mode = "FIXED"
    SCENE.render.threads = 2
    SCENE.render.resolution_x = 720
    SCENE.render.resolution_y = 440
    SCENE.render.resolution_percentage = 100
    SCENE.render.image_settings.file_format = "PNG"
    SCENE.render.filepath = str(OUT / "candidate-oblique.png")

    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(OUT / "rx6800xt-fan-geometry-study.blend"))
    bpy.ops.object.select_all(action="DESELECT")
    for obj in list(CANDIDATE.objects) + [obj for obj in SOURCE.objects if obj not in baseline]:
        obj.select_set(True)
    bpy.context.view_layer.objects.active = next(iter(CANDIDATE.objects))
    bpy.ops.export_scene.gltf(
        filepath=str(OUT / "rx6800xt-fan-geometry-study.glb"),
        export_format="GLB", use_selection=True, export_apply=True, export_yup=True,
        export_cameras=False, export_lights=False,
    )
    render_preview(OUT / "candidate-oblique.png")
    for obj in CANDIDATE.objects:
        obj.hide_render = True
    for obj in baseline:
        obj.hide_render = False
    render_preview(OUT / "original-oblique.png")


if __name__ == "__main__":
    main()
