"""Downsample Commons MP400 photos and reserve the card-edge band for geometry."""
from pathlib import Path
from PIL import Image

ROOT=Path(__file__).resolve().parent
SRC=ROOT/'source'; OUT=ROOT/'textures'; OUT.mkdir(parents=True,exist_ok=True)
for side,name in [('front','corsair-mp400-front.png'),('back','corsair-mp400-back.png')]:
    im=Image.open(SRC/name).convert('RGBA')
    # Keep the image-derived SSD surface but expose the final ~3.5 mm edge band
    # for the independently modeled M.2 contacts and through-board key slot.
    cut=round(im.width*(1-3.5/80.0))
    px=im.load()
    for x in range(cut,im.width):
        for y in range(im.height):
            r,g,b,a=px[x,y]
            px[x,y]=(r,g,b,0)
    im=im.resize((1024,292),Image.Resampling.LANCZOS)
    dest=OUT/f'corsair-mp400-{side}.png'
    im.save(dest,optimize=True)
    print(side,im.size,dest.stat().st_size,'masked edge from source px',cut)
