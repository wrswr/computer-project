from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

out = Path(__file__).resolve().parent
N = 2048
rng = np.random.default_rng(42)
noise = rng.normal(0, 1, (N, N))
# Original artwork, board XY mapped to UV. No product photographs.
mask = Image.new('RGB', (N, N), (28, 32, 34))
d = ImageDraw.Draw(mask)
for _ in range(260):
    x, y = rng.integers(0, N, 2)
    length = int(rng.integers(12, 100))
    sign = int(rng.choice([-1, 1]))
    d.line([(x,y),(x+sign*length//2,y+length//2),(x+sign*length,y+length//2)],
           fill=(33, 38, 39), width=1)
# Sparse teaching artwork at board margins; existing raised labels remain.
for y in range(80, N-80, 160):
    d.line([(12,y),(24,y)],fill=(105,111,110),width=2)
    d.line([(N-24,y),(N-12,y)],fill=(105,111,110),width=2)
arr = np.asarray(mask).astype(float) + noise[:,:,None]*1.4
Image.fromarray(np.uint8(np.clip(arr,0,255))).save(out/'mask-color.png')
rough = np.uint8(np.clip(145 + noise*8, 0, 255))
Image.fromarray(rough).save(out/'mask-rough.png')
metal = np.uint8(np.clip(82 + noise*5 + rng.normal(0,5,(N,1)),0,255))
Image.fromarray(metal).save(out/'metal-rough.png')
