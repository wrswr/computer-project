"""Compose matched views and matched detail crops from existing renders."""
from pathlib import Path

from PIL import Image, ImageDraw, ImageFont

candidate = Path(__file__).resolve().parent
baseline = candidate.parent / "dell-7490-battery"
font = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 28)
small = ImageFont.truetype("C:/Windows/Fonts/msyh.ttc", 22)
before = Image.open(baseline / "angle.png").convert("RGB")
after = Image.open(candidate / "angle-candidate.png").convert("RGB")
if before.size != after.size:
    raise ValueError("Render sizes must match")

margin, gap, heading = 32, 20, 52
width, height = before.size
crop_box = (490, 250, 850, 560)
crop_size = ((crop_box[2] - crop_box[0]) * 2, (crop_box[3] - crop_box[1]) * 2)
detail_y = margin + heading + height + gap
canvas = Image.new("RGB", (margin * 2 + width * 2 + gap, detail_y + heading + crop_size[1] + margin), (19, 24, 29))
draw = ImageDraw.Draw(canvas)
for index, (label, image) in enumerate((("原版 Before", before), ("候选 Candidate", after))):
    x = margin + index * (width + gap)
    draw.text((x, margin), label, font=font, fill="white")
    canvas.paste(image, (x, margin + heading))
    draw.text((x, detail_y), f"{label} · 插头与壳体边缘局部 ×2", font=small, fill=(210, 220, 225))
    crop = image.crop(crop_box).resize(crop_size, Image.Resampling.LANCZOS)
    canvas.paste(crop, (x, detail_y + heading))
canvas.save(candidate / "comparison-same-view.png")
