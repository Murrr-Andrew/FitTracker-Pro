"""Draw media/icon.png: a dumbbell on the accent colour. Needs Pillow."""
import pathlib
from PIL import Image, ImageDraw

S, INK = 2048, "#1b0e00"
im = Image.new("RGB", (S, S), "#ff8a00")
d = ImageDraw.Draw(im)
d.rounded_rectangle((560, 970, 1490, 1078), 40, fill=INK)
for x, h in ((440, 620), (620, 900)):
    for left in (x, S - x - 150):
        d.rounded_rectangle((left, S // 2 - h // 2, left + 150, S // 2 + h // 2), 66, fill=INK)
im.resize((512, 512), Image.LANCZOS).save(pathlib.Path(__file__).resolve().parent.parent / "media/icon.png")
