from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

root = Path(__file__).resolve().parent
before = Image.open(root / 'before-rear.png').convert('RGB')
after = Image.open(root / 'after-rear.png').convert('RGB')
canvas = Image.new('RGB', (before.width + after.width, before.height + 40), '#111820')
draw = ImageDraw.Draw(canvas)
draw.text((12, 12), 'CURRENT PSU PBR', fill='#d8e7ed')
draw.text((before.width + 12, 12), 'C14 REAR DETAIL CANDIDATE', fill='#d8e7ed')
canvas.paste(before, (0, 40))
canvas.paste(after, (before.width, 40))
canvas.save(root / 'comparison.jpg', quality=90, optimize=True)
