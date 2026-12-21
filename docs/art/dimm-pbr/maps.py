from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw
out=Path(__file__).resolve().parent
r=np.random.default_rng(19); n=512
grain=r.normal(0,1,(n,n)); brush=r.normal(0,1,(n,1))
Image.fromarray(np.uint8(np.clip(83+grain*3+brush*8,0,255))).save(out/'metal-rough.png',optimize=True)
im=Image.new('RGB',(n,n),(25,43,36)); d=ImageDraw.Draw(im)
for i in range(160):
 x,y=r.integers(0,n,2); l=int(r.integers(6,38))
 d.line([(x,y),(x+l//2,y-l//2),(x+l,y-l//2)],fill=(39,59,46),width=1)
im.save(out/'pcb-color.png',optimize=True)
