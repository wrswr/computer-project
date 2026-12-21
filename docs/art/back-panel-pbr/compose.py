from pathlib import Path
from PIL import Image,ImageDraw
out=Path(__file__).resolve().parent
canvas=Image.new('RGB',(1200,1000),(23,25,28))
draw=ImageDraw.Draw(canvas)
for row,view in enumerate(('rear','corner')):
    for col,state in enumerate(('before','after')):
        image=Image.open(out/f'{state}-{view}.png').convert('RGB')
        image.thumbnail((600,470))
        canvas.paste(image,(col*600,row*500+24))
        draw.text((col*600+12,row*500+5),f'{state} / {view}',fill='white')
canvas.save(out/'comparison.jpg',quality=92)
