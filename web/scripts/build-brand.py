"""Cut every brand image from the SolanaSpender banner (web/brand/solanaspender-banner.png).

Usage, from web/:  pip install pillow numpy scipy && python3 scripts/build-brand.py
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

WEB = Path(__file__).resolve().parent.parent
APP, PUBLIC = WEB / "src/app", WEB / "public"
INK = (0, 0, 10)  # the banner's own near-black
banner = Image.open(WEB / "brand/solanaspender-banner.png").convert("RGB")
W, H = banner.size
rgb = np.asarray(banner)

# Corners of the three bars, in banner pixels.
BARS = [
    [(254.7, 288.7), (337.3, 223.3), (632.3, 224), (555, 288.7)],
    [(255.3, 313.3), (516.7, 313.3), (569.3, 366), (315, 366)],
    [(157.3, 467.3), (251.7, 391), (559.3, 391.7), (470.7, 467.7)],
]


def bars_mask(scale=4):
    m = Image.new("L", (W * scale, H * scale))
    d = ImageDraw.Draw(m)
    for bar in BARS:
        d.polygon([(x * scale, y * scale) for x, y in bar], fill=255)
    return m.resize((W, H), Image.LANCZOS)


def letters_mask():
    """The letters are the big bright shapes in the wordmark strip; splashes there are thinner or dimmer."""
    light = rgb.max(axis=2).astype(float)
    x0, y0, x1, y1 = 615, 268, 2115, 442
    strip = light[y0:y1, x0:x1]
    labels, n = ndimage.label(strip > 125)
    keep = np.zeros_like(strip, bool)
    for i, box in enumerate(ndimage.find_objects(labels), 1):
        part = labels[box] == i
        if part.sum() > 1500 and part.shape[0] > 80:
            keep |= labels == i
    near = ndimage.binary_dilation(keep, iterations=2)
    out = np.zeros((H, W))
    out[y0:y1, x0:x1] = np.where(near, np.clip((strip - 40) / 130, 0, 1), 0)
    return Image.fromarray((out * 255).astype("uint8"))


def cut(mask):
    """Lift the masked shapes off the near-black ground without dark fringes."""
    a = np.asarray(mask).astype(float) / 255
    solid = a > 0.95
    idx = ndimage.distance_transform_edt(~solid, return_distances=False, return_indices=True)
    colour = np.where(solid[..., None], rgb, rgb[idx[0], idx[1]])
    im = Image.fromarray(np.dstack([colour, a * 255]).astype("uint8"), "RGBA")
    return im.crop(mask.point(lambda v: 255 if v > 8 else 0).getbbox())


bars, letters = bars_mask(), letters_mask()
mark = cut(bars)
both = Image.fromarray(np.maximum(np.asarray(bars), np.asarray(letters)))
logo = cut(both)


def shrink(im, w):
    """Three times the size it is shown at: sharp on any phone, and a small download."""
    return im.resize((w, round(w * im.height / im.width)), Image.LANCZOS)


shrink(mark, 168).save(PUBLIC / "mark.webp", quality=90, method=6)
shrink(logo, 560).save(PUBLIC / "logo.webp", quality=88, method=6)


def tile(size, radius, fill):
    """The bars centred on a near-black tile. fill is how much of the width they take."""
    big = size * 4
    im = Image.new("RGBA", (big, big))
    ImageDraw.Draw(im).rounded_rectangle((0, 0, big - 1, big - 1), radius * big, fill=INK + (255,))
    w = round(big * fill)
    m = mark.resize((w, round(w * mark.height / mark.width)), Image.LANCZOS)
    im.alpha_composite(m, ((big - m.width) // 2, (big - m.height) // 2))
    return im.resize((size, size), Image.LANCZOS)


tile(192, 0.22, 0.84).save(APP / "icon.png")
tile(180, 0, 0.72).convert("RGB").save(APP / "apple-icon.png")
# For the installed app. Android cuts the maskable one to its own shape, so the bars stay well inside.
tile(192, 0.22, 0.84).save(PUBLIC / "app-192.png")
tile(512, 0.22, 0.84).save(PUBLIC / "app-512.png")
tile(512, 0, 0.62).convert("RGB").save(PUBLIC / "app-maskable-512.png")


def on_ink(w, h, art_w):
    """The whole banner, fading into a taller frame of the same near-black."""
    art = banner.resize((art_w, round(art_w * H / W)), Image.LANCZOS)
    fade = Image.new("L", art.size, 255)
    d = ImageDraw.Draw(fade)
    n = art.height // 12
    for i in range(n):
        d.line((0, i, art.width, i), fill=255 * i // n)
        d.line((0, art.height - 1 - i, art.width, art.height - 1 - i), fill=255 * i // n)
    out = Image.new("RGB", (w, h), INK)
    out.paste(art, ((w - art.width) // 2, (h - art.height) // 2), fade)
    return out


on_ink(1200, 630, 1200).save(APP / "opengraph-image.png")

# ---- Page background: the mark and the paint, with the words taken out ----
words = ndimage.binary_dilation(np.asarray(letters) > 8, iterations=16)
gap = np.asarray(Image.fromarray((words * 255).astype("uint8")).filter(ImageFilter.GaussianBlur(5))).astype(float)[..., None] / 255
glow = np.asarray(Image.fromarray(np.where(words[..., None], 0, rgb).astype("uint8")).filter(ImageFilter.GaussianBlur(20)))
paint = Image.fromarray(np.clip(rgb * (1 - gap) + glow * gap, 0, 255).astype("uint8"))
SPLASH, SWOOSH, STREAK = (20, 10, 890, 660), (1290, 30, 2172, 330), (850, 395, 1800, 620)


def lay(canvas, box, width, at, turn=0):
    """Lighten a piece of paint onto the canvas, with feathered edges so no crop line shows."""
    piece = paint.crop(box)
    piece = piece.resize((width, round(width * piece.height / piece.width)), Image.LANCZOS)
    f = Image.new("L", piece.size)
    m = min(piece.size) // 9
    ImageDraw.Draw(f).rectangle((m, m, piece.width - m, piece.height - m), fill=255)
    f = f.filter(ImageFilter.GaussianBlur(m / 2.2))
    piece = Image.composite(piece, Image.new("RGB", piece.size), f).rotate(turn, Image.BICUBIC, expand=True)
    layer = Image.new("RGB", canvas.size)
    layer.paste(piece, at)
    return Image.fromarray(np.maximum(np.asarray(canvas), np.asarray(layer)))


wide = Image.new("RGB", (1920, 1080), INK)
wide = lay(wide, SPLASH, 1130, (-210, 290))
wide = lay(wide, SWOOSH, 1000, (980, 40))
wide = lay(wide, STREAK, 1050, (960, 810))
wide.save(PUBLIC / "bg-wide.webp", quality=82, method=6)

tall = Image.new("RGB", (900, 1800), INK)
tall = lay(tall, SWOOSH, 860, (120, 90))
tall = lay(tall, SPLASH, 980, (-150, 800))
tall = lay(tall, STREAK, 900, (120, 1530))
tall.save(PUBLIC / "bg-tall.webp", quality=80, method=6)
