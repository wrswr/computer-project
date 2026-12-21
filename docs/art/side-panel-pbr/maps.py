from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parent
rng=np.random.default_rng(91)
n=256
fine=rng.normal(0,1,(n,n))
# Periodic coating grain and gently directional brushed bare steel.
coarse=rng.normal(0,1,(n//4,n//4))
coarse=np.asarray(Image.fromarray(coarse.astype('float32')).resize((n,n),Image.Resampling.BICUBIC))
height=fine*.38+coarse*.62
Image.fromarray(np.uint8(np.clip(102+height*15,0,255))).save(out/'coat-rough.png',optimize=True)
brush=rng.normal(0,1,(n,1))*.75+fine*.25
Image.fromarray(np.uint8(np.clip(74+brush*8,0,255))).save(out/'steel-rough.png',optimize=True)
dx=(np.roll(height,1,1)-np.roll(height,-1,1))*.10
dy=(np.roll(height,1,0)-np.roll(height,-1,0))*.10
normal=np.stack((dx,dy,np.ones_like(dx)),axis=-1)
normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
Image.fromarray(np.uint8(np.clip((normal*.5+.5)*255,0,255))).save(out/'coat-normal.png',optimize=True)
