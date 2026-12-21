from pathlib import Path
import json, struct, hashlib

out = Path(__file__).resolve().parent
root = out.parents[2]
source = root / 'public/models/real-pc-gpu-v2-candidate/gpu.glb'
data = source.read_bytes()
magic, version, total = struct.unpack_from('<4sII', data)
length, kind = struct.unpack_from('<II', data, 12)
if magic != b'glTF' or version != 2 or kind != 0x4E4F534A or total != len(data):
    raise ValueError('Expected a complete GLB 2.0 with a JSON first chunk')
doc = json.loads(data[20:20+length])
# Factors are linear RGB in glTF. Retain the binary geometry chunk verbatim.
changes = {
    'Dark green PCB': ((0.009, 0.016, 0.012), 0.05, 0.68),
    'Fan polymer': ((0.012, 0.014, 0.017), 0.0, 0.64),
    'Graphite molded shroud': ((0.014, 0.017, 0.022), 0.02, 0.72),
    'Fin aluminum': ((0.35, 0.39, 0.42), 0.92, 0.29),
    'Dark aluminum fins': ((0.10, 0.12, 0.13), 0.85, 0.37),
    'Satin anodized aluminum': ((0.035, 0.043, 0.052), 0.68, 0.43),
    'Satin graphite trim': ((0.035, 0.040, 0.048), 0.30, 0.52),
}
seen = set()
for mat in doc['materials']:
    if mat.get('name') not in changes:
        continue
    color, metal, rough = changes[mat['name']]
    pbr = mat.setdefault('pbrMetallicRoughness', {})
    # These materials use constant factors to keep the candidate compact.
    pbr.pop('baseColorTexture', None)
    pbr.pop('metallicRoughnessTexture', None)
    pbr.update(baseColorFactor=[*color, 1.0], metallicFactor=metal, roughnessFactor=rough)
    seen.add(mat['name'])
if seen != set(changes):
    raise ValueError(f'Missing expected materials: {set(changes)-seen}')
raw = json.dumps(doc, ensure_ascii=False, separators=(',', ':')).encode('utf-8')
raw += b' ' * (-len(raw) % 4)
tail = data[20+length:]
result = struct.pack('<4sIIII', b'glTF', 2, 20+len(raw)+len(tail), len(raw), 0x4E4F534A) + raw + tail
target = out / 'gpu-matte.glb'
target.write_bytes(result)
for p in (source, target):
    b = p.read_bytes()
    print(p.name, len(b), hashlib.sha256(b).hexdigest())
