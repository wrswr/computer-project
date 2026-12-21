from PIL import Image,ImageDraw,ImageFont
from pathlib import Path
p=Path(__file__).resolve().parent
a,b=[Image.open(p/(n+'.png')).convert('RGB') for n in ('before','after')]
im=Image.new('RGB',(1440,724),(26,28,31)); im.paste(a,(0,44)); im.paste(b,(720,44))
d=ImageDraw.Draw(im); f=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',20)
d.text((18,8),'原版 · CPU 与 DIMM 之间',font=f,fill='white')
d.text((738,8),'独立候选 · 同机位',font=f,fill='white')
im.save(p/'comparison.jpg',quality=92)
a=Image.open(p/'overview.png').convert('RGB'); d=ImageDraw.Draw(a)
d.rectangle((445,177,492,239),outline=(255,180,70),width=3)
a.save(p/'location.jpg',quality=92)
