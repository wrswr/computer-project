from pathlib import Path
from PIL import Image,ImageDraw,ImageFont
p=Path(__file__).resolve().parent
font=ImageFont.truetype('C:/Windows/Fonts/msyh.ttc',20)
for view in ('full','macro'):
    a,b=[Image.open(p/(n+'-'+view+'.png')).convert('RGB') for n in ('before','after')]
    w,h=a.size; im=Image.new('RGB',(2*w,h+44),(26,28,31)); im.paste(a,(0,44)); im.paste(b,(w,44))
    d=ImageDraw.Draw(im); d.text((18,8),'原 PBR 主板',font=font,fill='white')
    d.text((w+18,8),'新增元件候选 · 同机位',font=font,fill='white')
    im.save(p/(view+'-comparison.jpg'),quality=92)
