"""Prepare an overview and a cautious board-area crop from the Commons photo."""
from pathlib import Path
from PIL import Image, ImageEnhance

root = Path(__file__).resolve().parent
src = Image.open(root/'source'/'motherboard-1280.jpg').convert('RGB')
out = root/'textures'; out.mkdir(exist_ok=True)
src.save(out/'trident-x9-system-overview.jpg', quality=92, optimize=True)
# This crop intentionally retains surrounding cables and chassis because the
# motherboard edges are not fully visible and cannot be confidently isolated.
crop = src.crop((510, 175, 1110, 720))
crop = ImageEnhance.Contrast(crop).enhance(1.04)
crop.save(out/'trident-x9-board-context.jpg', quality=92, optimize=True)
for p in out.glob('*.jpg'):
    print(p.name, p.size if hasattr(p, 'size') else '', p.stat().st_size)
