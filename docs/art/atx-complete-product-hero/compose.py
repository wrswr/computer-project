"""Build a labeled side-by-side discussion board from the two product renders."""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

out = Path(__file__).resolve().parent
before = Image.open(out / 'current-assembled-pc.png').convert('RGB')
after = Image.open(out / 'improved-assembled-pc.png').convert('RGB')
padding, gap, title_height = 32, 24, 52
font_path = Path('C:/Windows/Fonts/msyh.ttc')
font = ImageFont.truetype(str(font_path), 24) if font_path.exists() else ImageFont.load_default()
canvas = Image.new('RGB', (padding * 2 + before.width * 2 + gap, padding * 2 + before.height + title_height), '#111820')
draw = ImageDraw.Draw(canvas)
draw.text((padding + 4, padding + 8), '当前工作台资产 · 灯光近似', fill='#e7eef4', font=font)
draw.text((padding + before.width + gap + 4, padding + 8), '完整装机 · 产品柔光候选', fill='#e7eef4', font=font)
canvas.paste(before, (padding, padding + title_height))
canvas.paste(after, (padding + before.width + gap, padding + title_height))
canvas.save(out / 'current-vs-product-hero.jpg', quality=92, optimize=True)
