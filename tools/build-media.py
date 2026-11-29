"""Build media/gif and media/poster from Everkinetic SVG frames (CC BY-SA 4.0).

Usage: python3 tools/build-media.py <path to a clone of github.com/everkinetic/data>
Needs Pillow, numpy and Google Chrome. Moving lines are tinted with the accent.
"""
import json, pathlib, subprocess, sys, tempfile, time
import numpy as np
from PIL import Image, ImageFilter

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = pathlib.Path(sys.argv[1]).resolve()
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
MAP = json.loads((ROOT / "tools/media.json").read_text())
CELL, COLS, PAD = 1200, 3, 36  # rendered big, cropped, saved at 480
OUT, INK, ACCENT = 480, (28, 28, 30), (242, 107, 0)

def render(svgs):
    cells = "".join(
        f'<img src="{p.as_uri()}" style="width:{CELL}px;height:{CELL}px;padding:{PAD}px;'
        f'box-sizing:border-box;object-fit:contain;display:block;background:#fff">' for p in svgs)
    h = -(-len(svgs) // COLS) * CELL
    with tempfile.TemporaryDirectory() as t:
        html, png = pathlib.Path(t, "s.html"), pathlib.Path(t, "s.png")
        html.write_text(f'<body style="margin:0;display:grid;grid-template-columns:repeat({COLS},{CELL}px)">{cells}')
        proc = subprocess.Popen([CHROME, "--headless=new", f"--user-data-dir={t}/p", "--hide-scrollbars",
            f"--screenshot={png}", f"--window-size={COLS*CELL},{h}", html.as_uri()],
            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        for _ in range(120):
            time.sleep(.5)
            if png.exists() and png.stat().st_size: break
        time.sleep(1.5)
        proc.kill(); proc.wait()
        sheet = Image.open(png).convert("L"); sheet.load()
    return [sheet.crop((i % COLS * CELL, i // COLS * CELL, (i % COLS + 1) * CELL, (i // COLS + 1) * CELL))
            for i in range(len(svgs))]

def crop_pair(a, b):
    """Same square crop for both frames, around everything drawn in either."""
    ink = np.minimum(np.asarray(a), np.asarray(b)) < 200
    ys, xs = np.where(ink)
    side = int(max(np.ptp(xs), np.ptp(ys)) * 1.1)
    cx, cy = (xs.min() + xs.max()) // 2, (ys.min() + ys.max()) // 2
    box = (cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)
    def cut(im):
        base = Image.new("L", (side // 2 * 2,) * 2, 255)
        base.paste(im, (-box[0], -box[1]))
        return base.resize((960, 960), Image.LANCZOS)
    return cut(a), cut(b)

def colorize(im, other):
    """Ink lines; lines with no counterpart in the other frame get the accent."""
    near = other.filter(ImageFilter.MinFilter(13))
    cover = 1 - np.asarray(im, float)[..., None] / 255
    moving = (np.asarray(near, float)[..., None] > 110)
    mask = Image.fromarray((moving[..., 0] * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(3))
    m = np.asarray(mask, float)[..., None] / 255
    color = np.array(INK) * (1 - m) + np.array(ACCENT) * m
    return Image.fromarray((255 * (1 - cover) + color * cover).astype("uint8")).resize((OUT, OUT), Image.LANCZOS)

names = list(MAP)
svgs = [SRC / f"dist/svg/{MAP[n]}-{s}.svg" for n in names for s in ("relaxation", "tension")]
frames = []
for i in range(0, len(svgs), 9): frames += render(svgs[i:i + 9])
for d in ("gif", "poster"): (ROOT / "media" / d).mkdir(parents=True, exist_ok=True)
for i, n in enumerate(names):
    a, b = crop_pair(frames[2 * i], frames[2 * i + 1])
    ca, cb = colorize(a, b), colorize(b, a)
    mid = [Image.blend(ca, cb, t) for t in (.25, .5, .75)]
    seq = [ca, *mid, cb, *mid[::-1]]
    strip = Image.new("RGB", (OUT * 2, OUT)); strip.paste(ca, (0, 0)); strip.paste(cb, (OUT, 0))
    pal = strip.quantize(32)
    table = pal.getpalette()[:96]   # snap the paper colour to pure white
    table = [255 if min(table[k // 3 * 3:k // 3 * 3 + 3]) > 244 else v for k, v in enumerate(table)]
    pal.putpalette(table)
    q = [f.quantize(palette=pal, dither=Image.Dither.NONE) for f in seq]
    q[0].save(ROOT / f"media/gif/{n}.gif", save_all=True, append_images=q[1:], loop=0,
              duration=[800, 60, 60, 60, 800, 60, 60, 60], optimize=False, disposal=1)
    cb.quantize(palette=pal, dither=Image.Dither.NONE).save(ROOT / f"media/poster/{n}.png", optimize=True)
print(len(names), "exercises")
