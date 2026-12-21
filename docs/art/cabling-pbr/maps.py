from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parent
n=256
u,v=np.meshgrid(np.arange(n)/n,np.arange(n)/n)
# Two diagonal yarn families alternately pass above one another.
a=np.cos(2*np.pi*(u+v)); b=np.cos(2*np.pi*(u-v))
over=np.cos(2*np.pi*u)*np.cos(2*np.pi*v)
h=(a*(.5+.32*over)+b*(.5-.32*over))*.5
color=np.stack([np.clip(c+22*h,0,255) for c in (24,27,31)],axis=-1).astype('uint8')
Image.fromarray(color).save(out/'braid-color.png',optimize=True)
Image.fromarray(np.uint8(np.clip(105-30*h,0,255))).save(out/'braid-rough.png',optimize=True)
dx=(np.roll(h,1,1)-np.roll(h,-1,1))*18
dy=(np.roll(h,1,0)-np.roll(h,-1,0))*18
normal=np.stack((dx,dy,np.ones_like(h)),axis=-1)
normal/=np.linalg.norm(normal,axis=-1,keepdims=True)
Image.fromarray(np.uint8(np.clip((normal*.5+.5)*255,0,255))).save(out/'braid-normal.png',optimize=True)
