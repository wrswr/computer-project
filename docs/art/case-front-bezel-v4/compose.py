"""Compose the requested same-camera art renders, without changing render pixels."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parent
source = [
    ('before-angle.png', '原版 · 整机斜视'),
    ('after-angle.png', 'V4 · 整机斜视'),
    ('before-front.png', '原版 · 前脸近视'),
    ('after-front.png', 'V4 · 前脸近视'),
]
padding, gap, title_height = 32, 20, 48
images = [(Image.open(out / filename).convert('RGB'), title) for filename, title in source]
cell_w, cell_h = images[0][0].size
canvas = Image.new('RGB', (padding * 2 + cell_w * 2 + gap, padding * 2 + (cell_h + title_height) * 2 + gap), '#111820')
draw = ImageDraw.Draw(canvas)
font_path = Path('C:/Windows/Fonts/msyh.ttc')
font = ImageFont.truetype(str(font_path), 22) if font_path.exists() else ImageFont.load_default()
for index, (image, title) in enumerate(images):
    col, row = index % 2, index // 2
    x = padding + col * (cell_w + gap)
    y = padding + row * (cell_h + title_height + gap)
    draw.text((x + 4, y + 8), title, fill='#e7eef4', font=font)
    canvas.paste(image, (x, y + title_height))
canvas.save(out / 'comparison.jpg', quality=92, optimize=True)
