from pathlib import Path
import numpy as np
from PIL import Image
out=Path(__file__).resolve().parent
r=np.random.default_rng(42)
v=r.normal(0,1,(512,512))
Image.fromarray(np.uint8(np.clip(105+v*12,0,255))).save(out/'powder-rough.png',optimize=True)
Image.fromarray(np.uint8(np.clip(78+v*5,0,255))).save(out/'steel-rough.png',optimize=True)
