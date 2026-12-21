from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parent
r=np.random.default_rng(37); n=512
grain=r.normal(0,1,(n,n)); brush=r.normal(0,1,(n,1))
for name,v in [('metal',75+grain*3+brush*8),('polymer',119+grain*7),('copper',69+grain*4+brush*5)]:
 Image.fromarray(np.uint8(np.clip(v,0,255))).save(out/(name+'.png'),optimize=True)
