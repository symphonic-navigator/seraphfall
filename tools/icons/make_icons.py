# /// script
# requires-python = ">=3.11"
# dependencies = ["numpy", "pillow"]
# ///
"""Turn painted Higgsfield item renders (object on flat black) into inventory icons.

For each picked raw PNG this:
  1. finds the black background by flood-filling near-black pixels from the image border, plus
     large enclosed dark pockets (ring holes); small dark shadows inside the object stay opaque,
  2. feathers that mask by a pixel so edges do not look cut out,
  3. crops to the object with a little padding, centres it in a square,
  4. downsizes to 128x128 and writes `assets/icons/<name>.webp` with alpha.

Usage:  uv run tools/icons/make_icons.py <raw_dir> <out_dir>
The picks below map an icon name to the take that was chosen (`<name>_<take>.png` in raw_dir).
"""
import sys
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

PICKS = {
    'sword': 1, 'axe': 1, 'wand': 1, 'bow': 1, 'crossbow': 2, 'tome': 1, 'quiver': 1,
    'shield': 1, 'armor': 1,
    'ring_sword': 1, 'ring_bow': 1, 'ring_magic': 1,
    'amulet_sword': 1, 'amulet_bow': 1, 'amulet_magic': 1,
}
SIZE = 128
DARK = 22      # max channel value that still counts as background
HOLE = 0.004   # enclosed dark pockets above this share of the image count as background
PAD = 0.04     # padding around the object, as a fraction of the square side


def cut(src: Image.Image) -> Image.Image:
    rgb = src.convert('RGB')
    a = np.asarray(rgb).max(axis=2)
    dark = Image.fromarray(np.where(a <= DARK, 255, 0).astype(np.uint8))
    framed = Image.new('L', (dark.width + 2, dark.height + 2), 255)
    framed.paste(dark, (1, 1))
    ImageDraw.floodfill(framed, (0, 0), 128)
    # dark pockets enclosed by the object (inside a ring, between bow and string) are background
    # too when they are big; small ones are painted shadows and stay
    big = framed.width * framed.height * HOLE
    for y in range(1, framed.height - 1, 8):
        for x in range(1, framed.width - 1, 8):
            if framed.getpixel((x, y)) != 255: continue
            ImageDraw.floodfill(framed, (x, y), 100)
            ImageDraw.floodfill(framed, (x, y), 128 if framed.histogram()[100] > big else 60)
    bg = (np.asarray(framed)[1:-1, 1:-1] == 128)
    alpha = Image.fromarray(np.where(bg, 0, 255).astype(np.uint8))
    alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(2))
    out = rgb.convert('RGBA'); out.putalpha(alpha)
    box = alpha.point(lambda v: 255 if v > 40 else 0).getbbox()
    out = out.crop(box)
    side = int(max(out.size) * (1 + 2 * PAD))
    sq = Image.new('RGBA', (side, side), (0, 0, 0, 0))
    sq.paste(out, ((side - out.width) // 2, (side - out.height) // 2))
    return sq.resize((SIZE, SIZE), Image.LANCZOS)


def main(raw_dir: str, out_dir: str) -> None:
    raw, out = Path(raw_dir), Path(out_dir)
    out.mkdir(parents=True, exist_ok=True)
    for name, take in PICKS.items():
        icon = cut(Image.open(raw / f'{name}_{take}.png'))
        icon.save(out / f'{name}.webp', quality=88, method=6)
        print(name, (out / f'{name}.webp').stat().st_size, 'bytes')


if __name__ == '__main__':
    main(*sys.argv[1:3])
