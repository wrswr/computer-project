"""Derive Mobile Study GLBs with corrected scene transforms and unchanged mesh buffers."""
from copy import deepcopy
import json
from pathlib import Path
import struct

OUT = Path(__file__).resolve().parent
ART = OUT.parent
CHASSIS_Z_FLIP = [0, 0, 1, 0]
CM_TO_M = [.01, .01, .01]


def read_glb(path):
    data = path.read_bytes()
    header = data[:12]
    size, kind = struct.unpack_from("<II", data, 12)
    magic, version, _ = struct.unpack("<4sII", header)
    if magic != b"glTF" or version != 2 or kind != 0x4E4F534A:
        raise ValueError(f"Expected glTF 2 binary with a JSON first chunk: {path}")
    return json.loads(data[20:20+size]), data[20+size:]


def write_glb(path, scene, remaining_chunks):
    payload = json.dumps(scene, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    payload += b" " * (-len(payload) % 4)
    header = struct.pack("<4sIIII", b"glTF", 2, 20+len(payload)+len(remaining_chunks),
                         len(payload), 0x4E4F534A)
    path.write_bytes(header+payload+remaining_chunks)


def preflip_z(rotation):
    x, y, z, w = rotation
    return [-y, x, w, -z]


def base(nodes):
    for name in ("notebook_mainboard_asset", "notebook_base_cover_asset"):
        nodes[name]["rotation"] = CHASSIS_Z_FLIP
    cover_y = nodes["fit_base_cover_release"]["translation"][1]
    # Original receivers were derived from the unflipped hooks in world space.
    for name, node in nodes.items():
        if name.startswith("fit_receiver_"):
            x, y, z = node["translation"]
            node["translation"] = [-x, 2*cover_y-y, z]
            node["rotation"] = preflip_z(node.get("rotation", [0, 0, 0, 1]))


def cooling(nodes):
    housing = nodes["fit_cooling_fan_housing"]
    housing["rotation"] = CHASSIS_Z_FLIP


def screen(nodes):
    # Imported donor geometry in the previous export was authored at 100x.
    # Its carrier, pivots, adapters and fixture anchors were already in meters.
    for name in ("fit_notebook_lcd_panel_asset", "fit_notebook_webcam_asset"):
        nodes[name]["scale"] = CM_TO_M
    for side in ("left", "right"):
        fixed = nodes[f"fit_{side}_display-hinge_asset"]
        fixed["scale"] = CM_TO_M
        fixed["translation"] = [value*.01 for value in fixed["translation"]]
        moving = nodes[f"fit_{side}_display-hinge_display_leaf"]
        moving["scale"] = CM_TO_M


def main():
    target = OUT/"realtime-candidate"
    target.mkdir(exist_ok=True)
    results = []
    for source, operation in (("notebook-base-fit", base), ("notebook-cooling-fit", cooling),
                              ("notebook-display-fit", screen)):
        donor = ART/source/"realtime-candidate"/f"{source}.glb"
        path = target/f"{source}-transforms.glb"
        gltf, buffers = read_glb(donor)
        nodes = {node["name"]: node for node in gltf["nodes"]}
        before = deepcopy(nodes)
        operation(nodes)
        write_glb(path, gltf, buffers)
        parents = {child:i for i,node in enumerate(gltf["nodes"]) for child in node.get("children", [])}
        indices = {node["name"]:i for i,node in enumerate(gltf["nodes"])}
        changes = []
        for name, node in nodes.items():
            if node == before[name]:
                continue
            parent = parents.get(indices[name])
            keys = ("translation", "rotation", "scale")
            changes.append(dict(node=name, parent=gltf["nodes"][parent]["name"] if parent is not None else None,
                                before={k:before[name][k] for k in keys if k in before[name]},
                                after={k:node[k] for k in keys if k in node}))
        results.append(dict(source=str(donor.relative_to(ART).as_posix()), file=path.name,
                            bytes=path.stat().st_size, adjusted_nodes=changes))
    (target/"manifest.json").write_text(json.dumps(dict(units="meters", up="+Y", assets=results),
                                                  indent=2)+"\n", encoding="utf-8")
    for item in results:
        print(item["file"], item["bytes"], len(item["adjusted_nodes"]))


if __name__ == "__main__":
    main()
