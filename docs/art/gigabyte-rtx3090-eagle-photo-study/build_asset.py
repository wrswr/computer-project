"""Build an independent, photo-textured RTX 3090 Eagle OC teaching sample.

Run with Blender 5.2.6 background. Geometry is intentionally a physical card
volume with modeled fans, PCIe edge, connector housings, and I/O bracket. The
CC BY photographs are confined to front shroud and backplate-facing surfaces.
"""
import bpy, bmesh, json, math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parent
TEX = ROOT / 'textures'
bpy.ops.wm.read_factory_settings(use_empty=True)
s = bpy.context.scene
s.render.engine = 'CYCLES'
s.cycles.device = 'CPU'
s.cycles.samples = 16
s.cycles.use_denoising = True
s.render.resolution_x = 800
s.render.resolution_y = 448
s.render.resolution_percentage = 100
s.view_settings.view_transform = 'AgX'
s.view_settings.exposure = -1.25
s.render.image_settings.file_format = 'PNG'
s.world = bpy.data.worlds.new('Neutral product studio')
s.world.color = (.12, .12, .12)
col = bpy.data.collections.new('RTX 3090 Eagle OC | independent photo study')
s.collection.children.link(col)

def link_obj(obj):
    for c in list(obj.users_collection): c.objects.unlink(obj)
    col.objects.link(obj)
    return obj

def mat(name, color, metallic=0.0, rough=.55):
    m = bpy.data.materials.new(name); m.diffuse_color = (*color, 1); m.use_nodes = True
    p = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    p.inputs['Base Color'].default_value = (*color, 1)
    p.inputs['Metallic'].default_value = metallic; p.inputs['Roughness'].default_value = rough
    return m

def textured(name, path, rough=.72):
    m = bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; p = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    img = bpy.data.images.load(str(path), check_existing=False); img.pack()
    tex = nt.nodes.new('ShaderNodeTexImage'); tex.image = img; tex.interpolation = 'Linear'
    nt.links.new(tex.outputs['Color'], p.inputs['Base Color'])
    nt.links.new(tex.outputs['Alpha'], p.inputs['Alpha']); p.inputs['Roughness'].default_value = rough
    m.surface_render_method = 'DITHERED'
    m['attribution'] = 'PantheraLeo1359531, Wikimedia Commons, CC BY 4.0'
    m['modified'] = 'Downsampled and alpha-masked to expose modeled fan or isolate photographed backplate.'
    return m

def cube(name, loc, scale, material, bevel=0):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = link_obj(bpy.context.object); o.name = name; o.dimensions = scale
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    if material: o.data.materials.append(material)
    if bevel:
        mod = o.modifiers.new('Small edge radii', 'BEVEL'); mod.width = bevel; mod.segments = 2
        mod2 = o.modifiers.new('Weighted normals', 'WEIGHTED_NORMAL')
    return o

def mesh(name, verts, faces, material):
    me = bpy.data.meshes.new(name); me.from_pydata(verts, [], faces); me.update()
    o = bpy.data.objects.new(name, me); col.objects.link(o)
    if material: me.materials.append(material)
    bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    return o

def uv_plane(name, z, material, reverse=False):
    # Rectangle matched to the official card size. Photo silhouette remains alpha.
    verts = [(-.160, -.064, z), (.160, -.064, z), (.160, .064, z), (-.160, .064, z)]
    faces = [(0, 3, 2, 1)] if reverse else [(0, 1, 2, 3)]
    o = mesh(name, verts, faces, material); uv = o.data.uv_layers.new(name='Product photo UV')
    for lp in o.data.loops:
        uv.data[lp.index].uv = [(0,0),(1,0),(1,1),(0,1)][lp.vertex_index]
    return o

shell = mat('Dark graphite cooler and frame', (.035,.043,.05), .56, .36)
edge = mat('Black PCB edge and rubber', (.012,.017,.019), .08, .62)
blade = mat('Fan blades | satin graphite', (.012,.016,.018), .08, .42)
hub = mat('Fan hub | matte polymer', (.008,.011,.013), .04, .48)
rim = mat('Fan ring | dark brushed alloy', (.075,.085,.09), .46, .4)
gold = mat('PCIe contacts | plated gold', (.65,.39,.11), .72, .27)
steel = mat('Bracket | zinc plated steel', (.38,.41,.43), .78, .32)
black = mat('Port cavity', (.006,.009,.01), .05, .55)

L, W, H = .320, .128, .056
card_volume = cube('Card volume | cooler and PCB thickness', (0,0,0), (L,W,H), shell, .002)
front = textured('Front shroud photograph | masked for modeled fans', TEX/'eagle-front-shroud.png')
back = textured('Backplate photograph | isolated product silhouette', TEX/'eagle-backplate.png')
front_face = uv_plane('Photo surface | triple-fan shroud', H/2+.00025, front)
back_face = uv_plane('Photo surface | metal backplate', -H/2-.00025, back, True)
front_face['role'] = 'Photographic surface only. Physical fan assemblies, edge thickness, PCIe edge, and I/O bracket are modeled separately.'
back_face['role'] = 'Photographic backplate appearance on physical card volume. Source was a perspective tabletop photo, isolated by polygon mask.'

# Fan assemblies are geometry layered above transparent circular cut-outs in the front photo.
centers_px = [(285,259),(641,253),(1036,254)]
for i,(px,py) in enumerate(centers_px,1):
    x = (px/1280-.5)*L; y = (.5-py/537)*W; z = H/2+.00065
    radius = .0358
    bpy.ops.mesh.primitive_torus_add(major_radius=radius-.0022, minor_radius=.0017, major_segments=48, minor_segments=8, location=(x,y,z))
    ring = link_obj(bpy.context.object); ring.name = f'Fan {i} | outer structural ring'; ring.data.materials.append(rim)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.0080, depth=.0020, location=(x,y,z+.0012))
    center = link_obj(bpy.context.object); center.name = f'Fan {i} | hub'; center.data.materials.append(hub)
    # 11 broad swept blades, each as a shallow, curved solid ribbon.
    for b in range(11):
        a0 = 2*math.pi*b/11 + i*.19
        pts = []
        for r, da in [(.0085,-.26),(.031,-.11),(.034,.015),(.016,.12)]:
            a = a0 + da
            pts.append((x+r*math.cos(a), y+r*math.sin(a), z+.0008 + .00035*(r/.034)))
        pts2 = [(a,b,c+.0007) for a,b,c in pts]
        faces = [(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]
        o = mesh(f'Fan {i} | swept blade {b+1:02d}', pts+pts2, faces, blade)
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=.0041, depth=.0010, location=(x,y,z+.0024))
    cap = link_obj(bpy.context.object); cap.name=f'Fan {i} | hub cap'; cap.data.materials.append(rim)

# Narrow edge surfaces show the 56 mm card thickness independent from photographs.
for nm,loc,dim in [
    ('Top edge | dual 8-pin power side',(0,W/2,H/2),(L,.0015,.003)),
    ('Bottom edge | PCIe side',(0,-W/2,H/2),(L,.0015,.003)),
    ('Rear edge',(L/2,0,0),(.002,W,H)),
    ('Front edge',( -L/2,0,0),(.002,W,H))]: cube(nm,loc,dim,edge,.0004)

# PCIe edge connector and repeated contact pads along the lower card edge.
cube('PCIe x16 edge | substrate tongue',(-.004,-W/2-.002,0),(.128,.004,.008),edge,.0005)
for j in range(30):
    x=-.065+j*.0042
    cube(f'PCIe gold finger {j+1:02d}',(x,-W/2-.0042,.0005),(.0028,.0007,.005),gold,.00015)

# Two generic 8-pin housings match the official connector count; no pinout is implied.
for i,x in enumerate((.071,.103),1):
    c=cube(f'8-pin auxiliary power housing {i}',(x,W/2+.003,H/2-.001),(.024,.010,.009),black,.001)
    for j in range(8):
        xx=x-.0084+(j%4)*.0056; zz=H/2-.004+(j//4)*.0045
        cube(f'8-pin socket aperture {i}-{j+1}',(xx,W/2+.0082,zz),(.0034,.0004,.003),edge,.0004)

# Realistic enough bracket silhouette and separated dark port openings, not a complete port CAD model.
bx=-L/2-.002
cube('I/O bracket | mounting flange',(bx,0,0),(.0018,W*.92,H*.91),steel,.0006)
for name,y,z,sy,sz in [
    ('DP 1',.041,-.008,.018,.007),('DP 2',.019,-.008,.018,.007),('DP 3',-.003,-.008,.018,.007),
    ('HDMI 1',-.027,-.008,.018,.007),('HDMI 2',-.048,-.008,.018,.007)]:
    cube(f'{name} | dark port cavity',(bx-.0012,y,z),(.0008,sy,sz),black,.0015)
    cube(f'{name} | inner lip',(bx-.0018,y,z),(.0007,sy+.002,sz+.002),steel,.001)

def aim(o, p): o.rotation_euler=(Vector(p)-o.location).to_track_quat('-Z','Y').to_euler()
camdata=bpy.data.cameras.new('GPU study camera'); cam=bpy.data.objects.new('GPU study camera',camdata); s.collection.objects.link(cam); camdata.type='ORTHO'; camdata.ortho_scale=.40; s.camera=cam
for name, loc, energy, size, color in [
    ('Key softbox',(-.20,-.18,.30),12,.22,(1,.91,.80)),
    ('Cool fill',(.18,-.12,.18),7,.18,(.72,.84,1)),
    ('Rim strip',(0,.22,.27),15,.20,(1,1,1)),
    ('Backplate fill',(0,.12,-.28),18,.24,(.88,.92,1))]:
    d=bpy.data.lights.new(name,'AREA'); d.energy=energy; d.shape='DISK'; d.size=size; d.color=color
    o=bpy.data.objects.new(name,d); s.collection.objects.link(o); o.location=loc; aim(o,(0,0,0))

for label, loc, target in [
    ('front', (0,0,.72),(0,0,0)),
    ('back', (0,0,-.72),(0,0,0)),
    ('angle', (.38,-.42,.55),(0,0,0))]:
    cam.location=loc; aim(cam,target)
    s.render.filepath=str(ROOT/f'rtx3090-eagle-{label}.png')
    bpy.ops.render.render(write_still=True)

bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(ROOT/'gigabyte-rtx3090-eagle-photo-study.blend'))
for o in bpy.context.selected_objects: o.select_set(False)
for o in col.objects: o.select_set(True)
bpy.context.view_layer.objects.active=card_volume
bpy.ops.export_scene.gltf(filepath=str(ROOT/'gigabyte-rtx3090-eagle-photo-study.glb'), export_format='GLB', use_selection=True, export_apply=True, export_yup=True, export_extras=True)

deps=bpy.context.evaluated_depsgraph_get(); tris=nonmanifold=degenerate=mesh_count=0
for o in col.objects:
    if o.type!='MESH': continue
    mesh_count+=1; me=bpy.data.meshes.new_from_object(o.evaluated_get(deps),depsgraph=deps)
    bm=bmesh.new(); bm.from_mesh(me); tris+=sum(len(f.verts)-2 for f in bm.faces)
    nonmanifold+=sum(not e.is_manifold for e in bm.edges); degenerate+=sum(f.calc_area()<1e-12 for f in bm.faces)
    bm.free(); bpy.data.meshes.remove(me)
print(json.dumps({'meshObjects':mesh_count,'triangles':tris,'nonManifoldEdges':nonmanifold,'degenerateFaces':degenerate,
                  'dimensionsMeters':[L,W,H],'fanCount':3,'modeledBladeCount':33,'officialDimensionsMm':[320,128,56]},indent=2))
