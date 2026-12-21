from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
p=Path(__file__).resolve().parent
a,b=[Image.open(p/(n+'.png')).convert('RGB') for n in ('before','after')]
im=Image.new('RGB',(1440,864),(26,28,31)); im.paste(a,(0,44)); im.paste(b,(720,44))
d=ImageDraw.Draw(im); f=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',20)
d.text((18,8),'原 PBR 主板',font=f,fill='white'); d.text((738,8),'整板表面候选 · 同机位',font=f,fill='white')
im.save(p/'comparison.jpg',quality=92)
