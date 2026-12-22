"""Make lightweight, attributed photo cutouts for the isolated HyperX study."""
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent
SOURCE = ROOT / "source"
TEXTURES = ROOT / "textures"
TEXTURES.mkdir(parents=True, exist_ok=True)

# These cut lines end the photograph immediately above the real gold-finger
# band, leaving the contact area to low-poly, separately modeled geometry.
inputs = [
    ("front", "hyperx-hx432c16fb4ak2-32-front-1280.png", 360),
    ("back", "hyperx-hx432c16fb4ak2-32-back-1280.png", 338),
]
for side, filename, finger_cut_y in inputs:
    image = Image.open(SOURCE / filename).convert("RGBA")
    alpha = image.getchannel("A")
    pixels = image.load()
    for y in range(finger_cut_y, image.height):
        for x in range(image.width):
            r, g, b, a = pixels[x, y]
            if a:
                pixels[x, y] = (r, g, b, 0)

    bbox = image.getchannel("A").getbbox()
    if not bbox:
        raise RuntimeError(f"No visible source pixels in {filename}")
    pad = 4
    l, t, r, b = bbox
    l, t = max(0, l-pad), max(0, t-pad)
    r, b = min(image.width, r+pad), min(image.height, b+pad)
    crop = image.crop((l, t, r, b))
    # Keep both sides at the same final aspect and pixel budget for a coherent
    # physical face size. These are already 1280px review thumbnails from Commons.
    crop = crop.resize((1024, 292), Image.Resampling.LANCZOS)
    target = TEXTURES / f"hyperx-hx432c16fb4ak2-32-{side}.png"
    crop.save(target, optimize=True)
    print(f"{side}: {filename} crop={bbox} => {target.name} {crop.size} bytes={target.stat().st_size}")
