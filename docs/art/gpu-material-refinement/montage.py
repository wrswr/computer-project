from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
p=Path(__file__).resolve().parent
a,b=[Image.open(p/(n+'.png')).convert('RGB') for n in ('before','after')]
canvas=Image.new('RGB',(1280,482),(26,28,31))
canvas.paste(a,(0,42)); canvas.paste(b,(640,42))
d=ImageDraw.Draw(canvas)
font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',20)
d.text((18,8),'原 GPU v2',font=font,fill=(230,230,230))
d.text((658,8),'材质候选 · 相同机位',font=font,fill=(230,230,230))
canvas.save(p/'comparison.jpg',quality=92)
