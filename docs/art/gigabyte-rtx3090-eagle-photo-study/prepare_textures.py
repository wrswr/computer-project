"""Prepare reduced, alpha-masked CC BY 4.0 photos for the GPU study sample."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance

ROOT = Path(__file__).resolve().parent
SRC = ROOT / 'source'
OUT = ROOT / 'textures'
OUT.mkdir(exist_ok=True)

# The front photograph itself carries the shroud details. Remove the photographed
# fan disks so the physically modeled fan rings and blades remain visible.
im = Image.open(SRC / 'front.png').convert('RGBA')
w, h = im.size
mask = Image.new('L', (w, h), 255)
d = ImageDraw.Draw(mask)
for cx, cy, radius in [(285, 259, 143), (641, 253, 147), (1036, 254, 147)]:
    d.ellipse((cx-radius, cy-radius, cx+radius, cy+radius), fill=0)
alpha = im.getchannel('A')
import PIL.ImageChops
im.putalpha(PIL.ImageChops.multiply(alpha, mask))
im = im.resize((1280, 537), Image.Resampling.LANCZOS)
im_rgb = ImageEnhance.Brightness(im.convert('RGB')).enhance(.82)
im.putdata([(*rgb, a) for rgb, a in zip(im_rgb.getdata(), im.getchannel('A').getdata())])
im.save(OUT / 'eagle-front-shroud.png', optimize=True)

# Crop the backplate from the tabletop photograph. A polygon keeps the original
# photographed product silhouette while making the studio/wood background clear.
back = Image.open(SRC / 'back.jpg').convert('RGBA')
poly = [(66, 165), (306, 131), (933, 87), (1216, 126), (1229, 531),
        (1164, 549), (1090, 511), (717, 532), (686, 510), (112, 553)]
alpha = Image.new('L', back.size, 0)
ImageDraw.Draw(alpha).polygon(poly, fill=255)
back.putalpha(alpha)
back = back.crop((60, 80, 1238, 560)).resize((1280, 522), Image.Resampling.LANCZOS)
# The backplate source is photographed with the card rotated 180 degrees from
# the front reference. Rotate the cropped panel so labels/readable features
# face upright and its bracket side aligns with the same physical end.
back = back.rotate(180, expand=False)
back_rgb = ImageEnhance.Brightness(back.convert('RGB')).enhance(.65)
back.putdata([(*rgb, a) for rgb, a in zip(back_rgb.getdata(), back.getchannel('A').getdata())])
back.save(OUT / 'eagle-backplate.png', optimize=True)
for p in OUT.glob('*.png'):
    print(p.name, p.stat().st_size)
