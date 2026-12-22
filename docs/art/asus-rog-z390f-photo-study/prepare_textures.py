from pathlib import Path
from PIL import Image, ImageDraw
root=Path(__file__).resolve().parent
(root/'textures').mkdir(exist_ok=True)
im=Image.open(root/'source'/'z390f.jpg').convert('RGBA')
# Board boundary is visible; polygon keeps most carpet outside the board out of the UV.
poly=[(164,95),(1188,91),(1190,899),(1090,915),(105,900),(101,365),(145,305)]
mask=Image.new('L',im.size,0); ImageDraw.Draw(mask).polygon(poly,fill=255); im.putalpha(mask)
im=im.crop((90,80,1200,930)).resize((1024,784),Image.Resampling.LANCZOS)
im.save(root/'textures'/'z390f-board-photo.png',optimize=True)
