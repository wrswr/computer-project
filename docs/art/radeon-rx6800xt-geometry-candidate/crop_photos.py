from pathlib import Path
from PIL import Image
root=Path(__file__).resolve().parent
# Tight axis-aligned crop to the visible card body. Reflection and tabletop at the
# perimeter are inseparable in this source, so retain a narrow border rather than inventing a silhouette mask.
for name, box in [("front", (31, 43, 1270, 540)), ("back", (13, 190, 1277, 708))]:
    with Image.open(root/f"rx6800xt-{name}.jpg") as im:
        im.crop(box).convert("RGB").save(root/f"texture-{name}.jpg", quality=94, subsampling=0)
