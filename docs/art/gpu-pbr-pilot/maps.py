from pathlib import Path
from PIL import Image
import numpy as np
out=Path(__file__).resolve().parent
r=np.random.default_rng(17)
n=512
grain=r.normal(0,1,(n,n))
brush=r.normal(0,1,(n,1))
for name,base,variation in [
    ('metal',78,grain*3+brush*7),('polymer',126,grain*8),('fan',108,grain*5)]:
    Image.fromarray(np.uint8(np.clip(base+variation,0,255))).save(out/(name+'.png'),optimize=True)
