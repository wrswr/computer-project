from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
out=Path(__file__).resolve().parent
r=np.random.default_rng(22); n=512
im=Image.new('RGB',(n,n),(21,43,32)); d=ImageDraw.Draw(im)
for i in range(220):
 x,y=r.integers(0,n,2); l=int(r.integers(8,65))
 d.line([(x,y),(x+l//2,y-l//2),(x+l,y-l//2)],fill=(33,62,42),width=1)
im.save(out/'mask.png',optimize=True)
grain=r.normal(0,1,(n,n))
Image.fromarray(np.uint8(np.clip(124+grain*7,0,255))).save(out/'epoxy-rough.png',optimize=True)
