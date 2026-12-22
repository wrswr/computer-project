"""Offline container check for the exported GLB. No game runtime is used."""
import hashlib, json, struct
from pathlib import Path

root = Path(__file__).resolve().parent
path = root / 'gigabyte-rtx3090-eagle-photo-study.glb'
raw = path.read_bytes()
magic, version, total = struct.unpack_from('<4sII', raw, 0)
length, kind = struct.unpack_from('<I4s', raw, 12)
assert magic == b'glTF' and version == 2 and total == len(raw)
assert kind == b'JSON' and 20 + length <= len(raw)
doc = json.loads(raw[20:20+length].decode('utf-8').rstrip(' \t\r\n\0'))
result = {
    'validGlb2Header': True,
    'fileBytes': len(raw),
    'sha256': hashlib.sha256(raw).hexdigest(),
    'meshDefinitions': len(doc.get('meshes', [])),
    'nodes': len(doc.get('nodes', [])),
    'embeddedImages': len(doc.get('images', [])),
    'materials': len(doc.get('materials', [])),
    'embeddedImageMimeTypes': sorted({image.get('mimeType', 'bufferView') for image in doc.get('images', [])}),
}
print(json.dumps(result, indent=2))
