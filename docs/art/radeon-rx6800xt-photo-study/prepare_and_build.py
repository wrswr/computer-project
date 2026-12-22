"""Prepare licensed reference crops and run the local Blender build script.

Photographs remain in their original files. Crops only remove surrounding
background so the two photographed GPU faces can be mapped to the sample.
"""
from pathlib import Path
import subprocess
from PIL import Image

ROOT = Path(__file__).resolve().parent
BLENDER = Path(r"E:\Apps\Blender-PCWORLD\blender-5.2.6-windows-x64\blender.exe")
SOURCES = {
    "rx6800xt-front.jpg": ("front", (32, 40, 1275, 552)),
    "rx6800xt-back.jpg": ("back", (12, 148, 1278, 725)),
}

for filename, (side, crop) in SOURCES.items():
    source = ROOT / filename
    output = ROOT / f"texture-{side}.jpg"
    with Image.open(source) as im:
        im.crop(crop).convert("RGB").save(output, quality=94, subsampling=0)

env = dict(__import__("os").environ)
env.pop("SSLKEYLOGFILE", None)
cmd = [
    str(BLENDER), "-b", "--python-exit-code", "1",
    "--python", str(ROOT / "build_scene.py"), "--", "--outdir", str(ROOT),
]
subprocess.run(cmd, check=True, env=env)
