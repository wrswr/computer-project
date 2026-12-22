from PIL import Image, ImageDraw, ImageFilter
from pathlib import Path
p=Path(r'E:\computerstudy\docs\art\noctua-nh-d14-photo-study\nhd14-02.jpg')
im=Image.open(p).convert('RGB')
# Use original image crop corresponding to fan hub/rotor visible in the high-resolution front-oblique photograph.
# Preview crop center was approximately (365, 505) in 1200x797.
scale=im.width/1200.0
cx,cy=365*scale,505*scale
side=int(480*scale)
box=(int(cx-side/2),int(cy-side/2),int(cx+side/2),int(cy+side/2))
crop=im.crop(box).resize((512,512),Image.Resampling.LANCZOS).convert('RGBA')
mask=Image.new('L',(512,512),0); d=ImageDraw.Draw(mask); d.ellipse((14,14,498,498),fill=255)
mask=mask.filter(ImageFilter.GaussianBlur(1.2)); crop.putalpha(mask)
out=p.parent/'nhd14-02-fan-photo-crop.png'; crop.save(out,optimize=True)
print(out, out.stat().st_size, 'crop=',box)
