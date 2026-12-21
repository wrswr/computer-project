from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parent
r=np.random.default_rng(30); n=1024
y,x=np.mgrid[-1:1:complex(n),-1:1:complex(n)]
rad=np.sqrt((x+.8)**2+(y+.4)**2)
grain=r.normal(0,1,(n,n))
cut=np.sin(rad*800)*3+np.sin(y*1700+x*3)*2+grain*2
Image.fromarray(np.uint8(np.clip(76+cut,0,255))).save(out/'ihs-rough.png',optimize=True)
Image.fromarray(np.uint8(np.clip(126+grain*7,0,255))).save(out/'substrate-rough.png',optimize=True)
tone=np.clip(190+cut*1.7,0,255)
Image.fromarray(np.uint8(np.stack((tone*.98,tone,tone*1.015),axis=2))).save(out/'ihs-color.png',optimize=True)
