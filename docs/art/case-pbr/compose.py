from pathlib import Path
from PIL import Image, ImageDraw
out=Path(__file__).resolve().parent
canvas=Image.new('RGB',(1200,1560),(23,25,28))
draw=ImageDraw.Draw(canvas)
for row,view in enumerate(('angle','front','tray')):
    for col,state in enumerate(('before','after')):
        image=Image.open(out/f'{state}-{view}.png').convert('RGB')
        image.thumbnail((600,490))
        canvas.paste(image,(col*600,row*520+24))
        draw.text((col*600+12,row*520+5),f'{state} / {view}',fill='white')
canvas.save(out/'comparison.jpg',quality=91)
